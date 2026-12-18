import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { AiError, apiError, planError, redact } from "../../src/ai/errors.js";
import { ChatGptPlanProvider } from "../../src/ai/providers/chatgptPlan.js";
import { streamWithRetry } from "../../src/ai/providers/http.js";
import { MockProvider } from "../../src/ai/providers/mock.js";
import { OpenAiApiProvider } from "../../src/ai/providers/openaiApi.js";
import { backoffDelay, buildResponsesBody, planForbiddenFields, type ConnectionRecord, type StreamRequest } from "../../src/ai/providers/types.js";
import { responsesEvents, type ProviderEvent } from "../../src/ai/responses.js";
import { buildAuthorizeUrl, createPkce, exchangeCode, refreshTokens, resetDiscoveryCache, siwcConfig, verifyIdToken } from "../../src/ai/siwc.js";
import { estimateCost } from "../../src/ai/usage.js";
import { FileVault, MemoryVault, assertOutsideRepo } from "../../src/ai/vault.js";
import { completedText, fakeFetch, jsonResponse, signIdToken, sse, sseResponse, testKeys } from "../ai-support.js";

const connection: ConnectionRecord = { id: "c1", provider: "openai-chatgpt-plan", label: "Test", status: "connected", planUsageAuthorized: true, accountSubject: "sub-1" };
const request: StreamRequest = { connection, model: "gpt-test", instructions: "Sei JARVIS.", input: [{ role: "user", content: "Ciao" }, { role: "assistant", content: "Salve" }, { role: "user", content: "Come va?" }] };

async function collect(iterable: AsyncIterable<ProviderEvent>) {
  const events: ProviderEvent[] = [];
  for await (const event of iterable) events.push(event);
  return events;
}

async function failure(promise: Promise<unknown>) {
  try { await promise; } catch (error) { return error as AiError; }
  throw new Error("atteso un errore");
}

describe("AI Gateway · costruzione delle richieste", () => {
  it("in modalità piano invia solo i campi ammessi, con store:false, stream:true, persona in instructions", () => {
    const plan = new ChatGptPlanProvider({ accessToken: async () => "x" });
    const body = buildResponsesBody(plan, request);
    expect(Object.keys(body).sort()).toEqual(["input", "instructions", "model", "store", "stream"]);
    expect(body).toMatchObject({ store: false, stream: true, instructions: "Sei JARVIS." });
    for (const field of planForbiddenFields) expect(body).not.toHaveProperty(field);
    expect((body.input as { role: string }[]).every((turn) => turn.role !== "system")).toBe(true);
  });

  it("non espone il reasoning effort dove non è documentato e lo invia solo se scelto in modalità API", () => {
    const plan = new ChatGptPlanProvider({ accessToken: async () => "x" });
    expect(plan.capabilities.reasoningEfforts).toEqual([]);
    expect(() => buildResponsesBody(plan, { ...request, reasoningEffort: "high" })).toThrow(AiError);
    const api = new OpenAiApiProvider({ apiSecret: async () => ({ kind: "openai-api", apiKey: "sk-x", adminKey: null }) });
    expect(buildResponsesBody(api, request)).not.toHaveProperty("reasoning");
    expect(buildResponsesBody(api, { ...request, reasoningEffort: "low" }).reasoning).toEqual({ effort: "low" });
  });

  it("rifiuta messaggi role=system", () => {
    const plan = new ChatGptPlanProvider({ accessToken: async () => "x" });
    expect(() => buildResponsesBody(plan, { ...request, input: [{ role: "system" as "user", content: "x" }] })).toThrow(/sistema/u);
  });
});

describe("AI Gateway · stream della Responses API", () => {
  const ok = (events: object[]) => new Response(sse(events), { status: 200 });
  it("considera riuscito solo response.completed e legge usage", async () => {
    const events = await collect(responsesEvents(ok(completedText("Ciao mondo", { input_tokens: 10, output_tokens: 2, input_tokens_details: { cached_tokens: 4 } })), planError));
    expect(events.filter((e) => e.type === "delta").map((e) => (e as { text: string }).text).join("")).toBe("Ciao mondo");
    expect(events.at(-1)).toMatchObject({ type: "completed", usage: { inputTokens: 10, outputTokens: 2, cachedTokens: 4 } });
  });
  it("tratta failed, incomplete, error e chiusura anticipata come fallimenti", async () => {
    const failed = await failure(collect(responsesEvents(ok([{ type: "response.output_text.delta", delta: "a" }, { type: "response.failed", response: { error: { code: "subscription_sharing_usage_limit_exceeded" } } }]), planError)));
    expect(failed.code).toBe("subscription_sharing_usage_limit_exceeded");
    expect(failed.options.connectionStatus).toBe("limit_reached");
    expect(failed.message).toContain("https://chatgpt.com/settings/usage");
    expect((await failure(collect(responsesEvents(ok([{ type: "response.incomplete", response: {} }]), planError)))).code).toBe("incomplete");
    expect((await failure(collect(responsesEvents(ok([{ type: "error", code: "subscription_sharing_user_unavailable" }]), planError)))).code).toBe("subscription_sharing_user_unavailable");
    expect((await failure(collect(responsesEvents(ok([{ type: "response.output_text.delta", delta: "a" }]), planError)))).code).toBe("stream_truncated");
  });
});

describe("AI Gateway · tentativi e mappatura errori", () => {
  const signal = new AbortController().signal;
  it("ritenta un 503 temporaneo con backoff limitato, poi riesce", async () => {
    let calls = 0;
    const events = await collect(streamWithRetry({
      signal, map: planError, random: () => 0, maxRetries: 2,
      send: async () => (++calls < 2 ? jsonResponse(503, { error: { code: "subscription_sharing_user_unavailable" } }) : sseResponse(completedText("ok"))),
    }));
    expect(calls).toBe(2);
    expect(events.at(-1)?.type).toBe("completed");
  });
  it("si ferma dopo i tentativi massimi e non ritenta limiti d'uso, idoneità o quota", async () => {
    let calls = 0;
    const unavailable = await failure(collect(streamWithRetry({ signal, map: planError, random: () => 0, maxRetries: 1, send: async () => { calls++; return jsonResponse(503, { error: { code: "subscription_sharing_usage_unavailable" } }); } })));
    expect(unavailable.options.connectionStatus).toBe("unavailable");
    expect(calls).toBe(2);
    for (const [code, status, map] of [["subscription_sharing_usage_limit_exceeded", 429, planError], ["subscription_sharing_user_not_eligible", 403, planError], ["subscription_sharing_unsupported_capability", 400, planError], ["insufficient_quota", 429, apiError], ["project_spend_limit_exceeded", 429, apiError], ["credit_balance_exhausted", 402, apiError]] as const) {
      calls = 0;
      await failure(collect(streamWithRetry({ signal, map, random: () => 0, send: async () => { calls++; return jsonResponse(status, { error: { code } }); } })));
      expect(calls, code).toBe(1);
    }
  });
  it("mappa gli stati della connessione richiesti", () => {
    expect(planError("subscription_sharing_usage_limit_exceeded", 429).options.connectionStatus).toBe("limit_reached");
    expect(planError("subscription_sharing_user_unavailable", 503).options.retryable).toBe(true);
    expect(planError("subscription_sharing_invalid_user", 401).options.authRejected).toBe(true);
    expect(planError("chatpass_v2_scope_not_authorized", 403).options.connectionStatus).toBe("plan_not_authorized");
    expect(apiError("insufficient_quota", 429).options.retryable).toBeFalsy();
    expect(apiError("rate_limit_exceeded", 429, 2000).options).toMatchObject({ retryable: true, retryAfterMs: 2000 });
    expect(backoffDelay(5, 60_000, 8_000, () => 0.5)).toBe(8_000);
  });
  it("con un 401 forza un solo refresh del token e ritenta", async () => {
    const tokens: boolean[] = [];
    const { impl, calls } = fakeFetch(() => (calls.length === 1 ? jsonResponse(401, { error: { code: "subscription_sharing_invalid_user" } }) : sseResponse(completedText("ok"))));
    const plan = new ChatGptPlanProvider({ accessToken: async (_id, options) => { tokens.push(Boolean(options?.force)); return options?.force ? "new" : "old"; } }, impl);
    await collect(plan.stream(request, signal));
    expect(tokens).toEqual([false, true]);
    expect(calls.map((call) => call.headers.authorization)).toEqual(["Bearer old", "Bearer new"]);
    expect(calls.every((call) => call.url === "https://api.openai.com/v1/responses")).toBe(true);
  });
  it("elenca i modelli del piano filtrando visibility=list e conservando l'ordine", async () => {
    const { impl, calls } = fakeFetch(() => jsonResponse(200, { models: [{ slug: "b", display_name: "B", visibility: "list" }, { slug: "hidden", visibility: "hide" }, { slug: "a", display_name: "A", visibility: "list" }] }));
    const plan = new ChatGptPlanProvider({ accessToken: async () => "tok" }, impl);
    expect((await plan.listModels(connection)).map(({ id, label }) => ({ id, label }))).toEqual([{ id: "b", label: "B" }, { id: "a", label: "A" }]);
    expect(calls[0]).toMatchObject({ url: "https://api.openai.com/v1/models", headers: { authorization: "Bearer tok" } });
    await expect(plan.listModels({ ...connection, planUsageAuthorized: false })).rejects.toMatchObject({ code: "plan_not_authorized" });
  });
});

describe("Sign in with ChatGPT", () => {
  afterEach(() => resetDiscoveryCache());
  it("costruisce l'URL del primo accesso e della riautenticazione", () => {
    const { challenge, verifier } = createPkce();
    expect(verifier.length).toBeGreaterThanOrEqual(43);
    const first = new URL(buildAuthorizeUrl({ clientId: null, hostId: "urn:uuid:1", redirectUri: "http://127.0.0.1:1455/auth/callback", state: "s", nonce: "n", challenge }));
    expect(first.origin + first.pathname).toBe("https://auth.openai.com/api/accounts/authorize");
    expect(Object.fromEntries(first.searchParams)).toMatchObject({
      client_id: "dynamic_agent_client", agent_name_hint: "THE PLAN", ext_agent_host_id: "urn:uuid:1", response_type: "code",
      redirect_uri: "http://127.0.0.1:1455/auth/callback", scope: "openid profile email offline_access resource.invoke chatgpt.tokens.use.direct",
      resource: "https://api.openai.com/v1", state: "s", nonce: "n", code_challenge_method: "S256", code_challenge: challenge,
    });
    const again = new URL(buildAuthorizeUrl({ clientId: "oaiapp_1", hostId: "urn:uuid:1", redirectUri: "http://127.0.0.1:50000/auth/callback", state: "s2", nonce: "n2", challenge, idTokenHint: "hint", loginHint: "a@b.it" }));
    expect(again.searchParams.get("client_id")).toBe("oaiapp_1");
    expect(again.searchParams.has("agent_name_hint")).toBe(false);
    expect(again.searchParams.get("id_token_hint")).toBe("hint");
    expect(again.searchParams.get("redirect_uri")).not.toContain("localhost");
    expect(again.searchParams.has("prompt")).toBe(false);
    // Sprint 08 · piano non concesso al login precedente: nuova richiesta di consenso documentata, mai al primo login.
    const consent = new URL(buildAuthorizeUrl({ clientId: "oaiapp_1", hostId: "urn:uuid:1", redirectUri: "http://127.0.0.1:1455/auth/callback", state: "s3", nonce: "n3", challenge, consent: true }));
    expect(consent.searchParams.get("prompt")).toBe("consent");
    expect(new URL(buildAuthorizeUrl({ clientId: null, hostId: "urn:uuid:1", redirectUri: "http://127.0.0.1:1455/auth/callback", state: "s", nonce: "n", challenge, consent: true })).searchParams.has("prompt")).toBe(false);
  });

  it("verifica firma RS256, issuer, audience, scadenza e nonce dell'ID token", async () => {
    const { impl } = fakeFetch((call) => call.url.endsWith("openid-configuration")
      ? jsonResponse(200, { issuer: "https://auth.openai.com", jwks_uri: "https://auth.openai.com/.well-known/jwks.json", revocation_endpoint: siwcConfig.revocationEndpoint })
      : jsonResponse(200, { keys: [testKeys.jwk] }));
    const now = Date.now();
    const claims = { iss: "https://auth.openai.com", aud: "oaiapp_1", sub: "user-1", email: "r@example.it", nonce: "n", exp: Math.floor(now / 1000) + 600 };
    expect(await verifyIdToken(impl, signIdToken(claims), { clientId: "oaiapp_1", nonce: "n" })).toEqual({ sub: "user-1", email: "r@example.it" });
    await expect(verifyIdToken(impl, signIdToken({ ...claims, aud: "altro" }), { clientId: "oaiapp_1", nonce: "n" })).rejects.toThrow(/audience/u);
    await expect(verifyIdToken(impl, signIdToken({ ...claims, iss: "https://evil" }), { clientId: "oaiapp_1", nonce: "n" })).rejects.toThrow(/issuer/u);
    await expect(verifyIdToken(impl, signIdToken({ ...claims, nonce: "x" }), { clientId: "oaiapp_1", nonce: "n" })).rejects.toThrow(/nonce/u);
    await expect(verifyIdToken(impl, signIdToken({ ...claims, exp: 1 }), { clientId: "oaiapp_1", nonce: "n" })).rejects.toThrow(/scaduto/u);
    await expect(verifyIdToken(impl, signIdToken(claims, { alg: "HS256" }), { clientId: "oaiapp_1", nonce: "n" })).rejects.toThrow(/algoritmo/u);
    const forged = signIdToken(claims).split(".");
    forged[1] = Buffer.from(JSON.stringify({ ...claims, sub: "intruso" })).toString("base64url");
    await expect(verifyIdToken(impl, forged.join("."), { clientId: "oaiapp_1", nonce: "n" })).rejects.toThrow(/firma/u);
  });

  it("scambia il codice senza client secret e rinnova senza scope; errori terminali → credenziali scadute", async () => {
    const { impl, calls } = fakeFetch((call) => {
      const form = new URLSearchParams(call.body);
      if (form.get("grant_type") === "authorization_code") return jsonResponse(200, { access_token: "a1", refresh_token: "r1", id_token: "id", expires_in: 3600, scope: "openid chatgpt.tokens.use.direct" });
      if (form.get("refresh_token") === "r1") return jsonResponse(200, { access_token: "a2", refresh_token: "r2", expires_in: 3600 });
      return jsonResponse(400, { error: "refresh_token_reused" });
    });
    const { tokens } = await exchangeCode(impl, { clientId: "oaiapp_1", code: "c", verifier: "v", redirectUri: "http://127.0.0.1:1455/auth/callback", now: 0 });
    const exchange = new URLSearchParams(calls[0]!.body);
    expect(calls[0]!.url).toBe("https://auth.openai.com/api/accounts/oauth/token");
    expect(exchange.has("client_secret")).toBe(false);
    expect(Object.fromEntries(exchange)).toMatchObject({ client_id: "oaiapp_1", code_verifier: "v", resource: "https://api.openai.com/v1" });
    expect(tokens).toMatchObject({ accessToken: "a1", refreshToken: "r1", expiresAt: 3_600_000, scopes: ["openid", "chatgpt.tokens.use.direct"] });
    const refreshed = await refreshTokens(impl, { clientId: "oaiapp_1", refreshToken: "r1", previous: tokens, now: 0 });
    expect(new URLSearchParams(calls[1]!.body).has("scope")).toBe(false);
    expect(refreshed.tokens).toMatchObject({ accessToken: "a2", refreshToken: "r2", scopes: tokens.scopes });
    const terminal = await failure(refreshTokens(impl, { clientId: "oaiapp_1", refreshToken: "r1-old", previous: tokens, now: 0 }));
    expect(terminal.options.connectionStatus).toBe("credentials_expired");
  });
});

describe("Protezione delle credenziali", () => {
  it("redige chiavi, token JWT, bearer e parametri sensibili", () => {
    const text = redact("Bearer sk-proj-ABCDEFGHIJKLMNOPQRSTUV id_token_hint=eyJhbGciOi.eyJzdWIiOiIx.sig refresh_token=r123 key sk-ABCDEFGHIJKLMNOPQRSTUVWXYZ");
    expect(text).not.toContain("ABCDEFGHIJKLMNOPQRSTUV");
    expect(text).not.toContain("r123");
    expect(text).not.toContain("eyJzdWIiOiIx");
  });
  it("il vault su file scrive in modo atomico, cifra e rifiuta cartelle nel repository", async () => {
    const dir = await mkdtemp(join(tmpdir(), "theplan-vault-"));
    try {
      const reversed = { protect: async (data: Buffer) => Buffer.from([...data].reverse()), unprotect: async (data: Buffer) => Buffer.from([...data].reverse()) };
      const vault = new FileVault(dir, reversed);
      await vault.write("conn-1", { apiKey: "sk-segreto" });
      await vault.write("conn-1", { apiKey: "sk-segreto-2" });
      expect(await new FileVault(dir, reversed).read("conn-1")).toEqual({ apiKey: "sk-segreto-2" });
      expect((await readdir(dir)).filter((name) => name.endsWith(".tmp"))).toEqual([]);
      expect((await readFile(join(dir, "conn-1.dpapi"))).includes(Buffer.from("sk-segreto"))).toBe(false);
      expect(await vault.hostId()).toMatch(/^urn:uuid:/u);
      expect(await vault.hostId()).toBe(await new FileVault(dir, reversed).hostId());
      expect(() => assertOutsideRepo(join(process.cwd(), "secrets"))).toThrow(/fuori dal repository/u);
    } finally { await rm(dir, { recursive: true, force: true }); }
  });
  it.skipIf(process.platform !== "win32")("cifra davvero con DPAPI dell'utente Windows", async () => {
    const dir = await mkdtemp(join(tmpdir(), "theplan-dpapi-"));
    try {
      await new FileVault(dir).write("conn-2", { refreshToken: "rt-segreto-123" });
      expect((await readFile(join(dir, "conn-2.dpapi"))).includes(Buffer.from("rt-segreto"))).toBe(false);
      expect(await new FileVault(dir).read("conn-2")).toEqual({ refreshToken: "rt-segreto-123" });
    } finally { await rm(dir, { recursive: true, force: true }); }
  }, 20_000);
  it("il vault in memoria rifiuta identificatori non validi", async () => {
    await expect(new MemoryVault().write("../x", {})).rejects.toThrow();
  });
});

describe("Consumi stimati e simulatore", () => {
  it("stima il costo dal listino locale considerando l'input in cache", () => {
    const prices = { updatedOn: "2026-12-01", currency: "USD" as const, models: { m: { input: 2, output: 8, cachedInput: 0.5 } } };
    expect(estimateCost(prices, "m", { inputTokens: 1_000_000, outputTokens: 500_000, cachedTokens: 200_000, reasoningTokens: null })).toBe(1.6 + 0.1 + 4);
    expect(estimateCost(prices, "sconosciuto", { inputTokens: 1, outputTokens: 1, cachedTokens: null, reasoningTokens: null })).toBeNull();
  });
  it("il simulatore è etichettato e non accetta modelli inesistenti", async () => {
    const mock = new MockProvider();
    expect(mock.label).toMatch(/nessuna AI reale/u);
    await expect(collect(mock.stream({ ...request, connection: { ...connection, provider: "mock" }, model: "inesistente" }, new AbortController().signal))).rejects.toMatchObject({ code: "model_unavailable" });
  });
});
