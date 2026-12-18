import { randomUUID } from "node:crypto";
import type { FastifyInstance } from "fastify";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { AiConnection, AiConversation, AiMessage, AiStatusResponse, AiUsageResponse } from "@the-plan/contracts";
import { createApp } from "../../src/app.js";
import { MockProvider } from "../../src/ai/providers/mock.js";
import { createAiRuntime, type AiRuntime } from "../../src/ai/runtime.js";
import { resetDiscoveryCache, type PlanSecret } from "../../src/ai/siwc.js";
import { MemoryVault } from "../../src/ai/vault.js";
import { completedText, fakeFetch, jsonResponse, signIdToken, sseResponse, testKeys, type RecordedCall } from "../ai-support.js";

const url = process.env.THE_PLAN_TEST_DATABASE_URL;
const key = () => randomUUID().replaceAll("-", "");

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- risposte JSON eterogenee lette dai test
type Inject = (method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE", path: string, body?: object, status?: number) => Promise<any>;

/** Corpo SSE → eventi. */
function events(body: string) {
  return body.split("\n\n").filter(Boolean).map((block) => JSON.parse(block.split("\n").find((line) => line.startsWith("data: "))!.slice(6)));
}

describe.skipIf(!url)("JARVIS · AI Gateway su PostgreSQL audit (simulatore e fetch finto, nessuna richiesta reale)", () => {
  let pool: pg.Pool;
  let app: FastifyInstance;
  let runtime: AiRuntime;
  let mock: MockProvider;
  let vault: MemoryVault;
  let req: Inject;
  let clock = Date.now();
  const output: string[] = [];
  const bodies: string[] = [];
  let openaiCalls: RecordedCall[] = [];
  let tokenHandler: (call: RecordedCall) => Response = () => jsonResponse(500, {});
  let nextNonce = "";
  let refreshCount = 0;
  const subject = `sub-${randomUUID()}`;

  beforeAll(async () => {
    pool = new pg.Pool({ connectionString: url });
    expect((await pool.query("select current_database() as db")).rows[0].db).toMatch(/^audit(?:_[a-z]+)?$/u);
    mock = new MockProvider();
    vault = new MemoryVault();
    resetDiscoveryCache();
    const fake = fakeFetch((call) => {
      if (call.url.endsWith("/.well-known/openid-configuration")) return jsonResponse(200, { issuer: "https://auth.openai.com", jwks_uri: "https://auth.openai.com/.well-known/jwks.json", revocation_endpoint: "https://auth.openai.com/api/accounts/oauth/revoke" });
      if (call.url.endsWith("/jwks.json")) return jsonResponse(200, { keys: [testKeys.jwk] });
      if (call.url.endsWith("/oauth/token")) return tokenHandler(call);
      if (call.url.endsWith("/oauth/revoke")) return new Response("", { status: 200 });
      if (call.url === "https://api.openai.com/v1/models") return jsonResponse(200, { models: [{ slug: "gpt-plan", display_name: "GPT Plan", visibility: "list" }, { slug: "nascosto", visibility: "hide" }] });
      if (call.url === "https://api.openai.com/v1/responses") return sseResponse(completedText("Risposta dal piano"));
      return jsonResponse(404, {});
    });
    openaiCalls = fake.calls;
    runtime = createAiRuntime(pool, { vault, mock, fetchImpl: fake.impl, callbackPort: 0, now: () => clock });
    await runtime.ready;
    app = createApp({ pool, checkDatabase: () => pool.query("select 1"), logger: { level: "debug", stream: { write: (line: string) => { output.push(line); } } }, ai: runtime });
    req = async (method, path, body, status = 200) => {
      const response = await app.inject({ method, url: path, payload: body });
      bodies.push(response.body);
      expect(response.statusCode, `${method} ${path}: ${response.body}`).toBe(status);
      return response.statusCode === 204 ? null : response.headers["content-type"]?.toString().includes("event-stream") ? events(response.body) : response.json();
    };
  });

  afterAll(async () => {
    await req?.("PUT", "/ai/settings", { openaiApiEnabled: false, limits: {} }).catch(() => undefined);
    await app?.close();
    await pool?.end();
  });

  async function mockConnection(label: string) {
    const connection: AiConnection = await req("POST", "/ai/connections", { provider: "mock", label }, 201);
    await req("PATCH", `/ai/connections/${connection.id}`, { modes: { bilanciata: { model: "mock-bilanciato" }, rapida: { model: "mock-rapido" } } });
    return connection;
  }

  async function send(conversationId: string, content: string, extra: object = {}, status = 200) {
    return req("POST", `/ai/conversations/${conversationId}/messages`, { content, idempotencyKey: key(), ...extra }, status);
  }

  it("ambiente di test: simulatore etichettato, nessuna connessione reale richiesta, app senza AI funzionante", async () => {
    const status: AiStatusResponse = await req("GET", "/ai/status");
    expect(status.environment).toBe("test");
    expect(status.providers.find((p) => p.id === "mock")?.label).toMatch(/nessuna AI reale/u);
    expect(status.providers.find((p) => p.id === "openai-api")).toMatchObject({ enabled: false });
    expect((await app.inject({ url: "/health" })).statusCode).toBe(200);
    expect((await app.inject({ url: "/tasks/stats" })).statusCode).toBe(200);
  });

  it("crea, invia in streaming, persiste e rilegge la cronologia dopo un riavvio", async () => {
    const connection = await mockConnection("Mock A");
    await req("POST", `/ai/connections/${connection.id}/activate`);
    const conversation: AiConversation = await req("POST", "/ai/conversations", {}, 201);
    const first = await send(conversation.id, "Prima domanda");
    expect(first[0].type).toBe("accepted");
    expect(first.filter((e: { type: string }) => e.type === "delta").length).toBeGreaterThan(2);
    const done = first.at(-1);
    expect(done.type).toBe("done");
    expect(done.message).toMatchObject({ status: "completed", connectionId: connection.id, connectionLabel: "Mock A", model: "mock-bilanciato", mode: "bilanciata" });
    await send(conversation.id, "Seconda domanda", { mode: "rapida" });
    // Sprint 05.3 · contesto dal Context Engine; senza il modulo Mind vale il fallback del contratto: solo il messaggio corrente
    // (nessuna cronologia completa riaggiunta). Persona in `instructions`, nessun messaggio di sistema.
    const body = mock.bodies.at(-1)!;
    expect(body.input).toEqual([{ role: "user", content: "Seconda domanda" }]);
    expect(body.instructions).toMatch(/Sei JARVIS/u);
    expect(body.model).toBe("mock-rapido");
    expect(body).toMatchObject({ store: false, stream: true });
    expect(Object.keys(body).sort()).toEqual(["input", "instructions", "model", "store", "stream"]);
    // Nuova istanza dell'API sullo stesso database.
    const reopened = createApp({ pool, checkDatabase: () => pool.query("select 1"), ai: createAiRuntime(pool, { vault, mock, fetchImpl: async () => jsonResponse(500, {}) }) });
    const reloaded: AiConversation = (await reopened.inject({ url: `/ai/conversations/${conversation.id}` })).json();
    await reopened.close();
    expect(reloaded.title).toBe("Prima domanda");
    expect(reloaded.messages.map((m) => [m.role, m.status])).toEqual([["user", "completed"], ["assistant", "completed"], ["user", "completed"], ["assistant", "completed"]]);
    expect((await req("GET", "/ai/conversations")).some((c: { id: string }) => c.id === conversation.id)).toBe(true);
    await req("PATCH", `/ai/conversations/${conversation.id}`, { title: "Rinominata" });
    expect((await req("GET", `/ai/conversations/${conversation.id}`)).title).toBe("Rinominata");
  });

  it("idempotenza: lo stesso invio non duplica i messaggi", async () => {
    const conversation: AiConversation = await req("POST", "/ai/conversations", {}, 201);
    const idempotencyKey = key();
    await req("POST", `/ai/conversations/${conversation.id}/messages`, { content: "Una volta", idempotencyKey });
    // Sprint 08 · la stessa chiave riprende l'invio già accettato invece di rifiutarlo.
    const duplicate = await req("POST", `/ai/conversations/${conversation.id}/messages`, { content: "Una volta", idempotencyKey });
    expect(duplicate[0]).toMatchObject({ type: "accepted", replayed: true });
    expect((await req("GET", `/ai/conversations/${conversation.id}`)).messages).toHaveLength(2);
  });

  it("un solo stream per conversazione; annulla conserva il testo parziale come annullato", async () => {
    const conversation: AiConversation = await req("POST", "/ai/conversations", {}, 201);
    const pending = app.inject({ method: "POST", url: `/ai/conversations/${conversation.id}/messages`, payload: { content: "Racconta #mock:slow", idempotencyKey: key() } });
    for (let i = 0; i < 100 && !runtime.streams.has(conversation.id); i++) await new Promise((r) => setTimeout(r, 20));
    await new Promise((r) => setTimeout(r, 400));
    expect((await send(conversation.id, "Intanto un'altra", {}, 409)).code).toBe("busy");
    const deleting = await req("DELETE", `/ai/conversations/${conversation.id}`, undefined, 409);
    expect(deleting.code).toBe("conversation_busy");
    expect((await req("POST", `/ai/conversations/${conversation.id}/abort`)).aborted).toBe(true);
    const result = events((await pending).body);
    expect(result.at(-1)).toMatchObject({ type: "error", code: "cancelled" });
    const saved: AiMessage = (await req("GET", `/ai/conversations/${conversation.id}`)).messages[1];
    expect(saved.status).toBe("cancelled");
    expect(saved.content.length).toBeGreaterThan(0);
    // Eliminazione controllata dopo l'annullamento.
    await req("DELETE", `/ai/conversations/${conversation.id}`, undefined, 204);
    await req("GET", `/ai/conversations/${conversation.id}`, undefined, 404);
    expect((await pool.query("select count(*)::int as n from the_plan.ai_messages where conversation_id = $1", [conversation.id])).rows[0].n).toBe(2);
  });

  it("errori: troncamento e incomplete → parziale; limiti, autenticazione, indisponibilità e scadenza aggiornano lo stato", async () => {
    const connection = await mockConnection("Mock errori");
    await req("POST", `/ai/connections/${connection.id}/activate`);
    const conversation: AiConversation = await req("POST", "/ai/conversations", {}, 201);
    const last = async (content: string) => (await send(conversation.id, content)).at(-1);
    const statusOf = async () => (await req("GET", "/ai/status") as AiStatusResponse).connections.find((c) => c.id === connection.id)!;
    expect(await last("Testo #mock:truncate")).toMatchObject({ type: "error", code: "stream_truncated", message: { status: "partial" } });
    expect(await last("Testo #mock:incomplete")).toMatchObject({ code: "incomplete", message: { status: "partial" } });
    expect(await last("Testo #mock:fail-after-text")).toMatchObject({ code: "subscription_sharing_usage_limit_exceeded", message: { status: "partial" } });
    expect(await last("Testo #mock:limit")).toMatchObject({ code: "subscription_sharing_usage_limit_exceeded", message: { status: "failed" } });
    expect((await statusOf()).status).toBe("limit_reached");
    expect(await last("Testo #mock:unavailable")).toMatchObject({ code: "subscription_sharing_user_unavailable" });
    expect((await statusOf()).status).toBe("unavailable");
    expect(await last("Testo #mock:auth")).toMatchObject({ code: "subscription_sharing_invalid_user" });
    expect((await statusOf()).status).toBe("error");
    expect(await last("Ora funziona")).toMatchObject({ type: "done" });
    expect((await statusOf()).status).toBe("connected");
    expect(await last("Testo #mock:expire")).toMatchObject({ code: "refresh_token_expired" });
    expect((await statusOf()).status).toBe("credentials_expired");
    expect((await send(conversation.id, "Dopo la scadenza", {}, 409)).code).toBe("credentials_expired");
  });

  it("modello non disponibile e modello non scelto vengono rifiutati prima dell'invio", async () => {
    const connection = await mockConnection("Mock modelli");
    const conversation: AiConversation = await req("POST", "/ai/conversations", {}, 201);
    await req("PATCH", `/ai/connections/${connection.id}`, { modes: { bilanciata: { model: "mock-ritirato" } } });
    const before = mock.bodies.length;
    expect((await send(conversation.id, "Ciao", { connectionId: connection.id }, 409)).code).toBe("model_unavailable");
    expect((await send(conversation.id, "Ciao", { connectionId: connection.id, mode: "approfondita" }, 409)).code).toBe("model_not_selected");
    expect(mock.bodies.length).toBe(before);
    expect((await req("PATCH", `/ai/connections/${connection.id}`, { modes: { rapida: { model: "mock-rapido", reasoningEffort: "high" } } }, 400)).code).toBe("unsupported_parameter");
    expect((await req("GET", `/ai/connections/${connection.id}/models?refresh=1`)).models.map((m: { id: string }) => m.id)).toEqual(["mock-bilanciato", "mock-rapido", "mock-ragionamento"]);
  });

  it("cambio account e isolamento: ogni messaggio registra la propria connessione, nessuna rotazione automatica", async () => {
    const a = await mockConnection("Account uno");
    const b = await mockConnection("Account due");
    const conversation: AiConversation = await req("POST", "/ai/conversations", {}, 201);
    await req("POST", `/ai/connections/${a.id}/activate`);
    await send(conversation.id, "Con il primo");
    await req("POST", `/ai/connections/${b.id}/activate`);
    expect((await send(conversation.id, "Con il secondo", {}, 409)).code).toBe("connection_mismatch");
    const separate: AiConversation = await req("POST", "/ai/conversations", {}, 201);
    expect((await send(separate.id, "Modello cambiato", { connectionId:b.id, model:"altro" }, 409)).code).toBe("model_changed");
    await send(separate.id, "Con il secondo", {connectionId:b.id,model:"mock-bilanciato"});
    expect((await req("GET", `/ai/conversations/${separate.id}`)).messages.map((m:AiMessage)=>m.connectionLabel)).toEqual([null,"Account due"]);
    const status: AiStatusResponse = await req("GET", "/ai/status");
    expect(status.connections.filter((c) => c.active).map((c) => c.id)).toEqual([b.id]);
    const messages = (await req("GET", `/ai/conversations/${conversation.id}`)).messages.filter((m: AiMessage) => m.role === "assistant");
    expect(messages.map((m: AiMessage) => m.connectionLabel)).toEqual(["Account uno"]);
    // Rimuovendo l'account (rimozione logica) i messaggi restano con l'etichetta storica.
    await req("DELETE", `/ai/connections/${a.id}`);
    const after = (await req("GET", `/ai/conversations/${conversation.id}`)).messages.filter((m: AiMessage) => m.role === "assistant");
    expect(after.map((m: AiMessage) => m.connectionLabel)).toEqual(["Account uno"]);
    expect((await req("GET", "/ai/status") as AiStatusResponse).connections.some((c) => c.id === a.id)).toBe(false);
    await req("POST", `/ai/connections/${a.id}/activate`, undefined, 404);
  });

  it("soglie locali: blocco duro per connessione e registro consumi separato", async () => {
    const connection = await mockConnection("Mock soglie");
    const conversation: AiConversation = await req("POST", "/ai/conversations", {}, 201);
    await send(conversation.id, "Uno", { connectionId: connection.id });
    await req("PUT", "/ai/settings", { limits: { [connection.id]: { maxRequestsPerDay: 1, warnRequestsPerDay: 1 } } });
    const blocked = await send(conversation.id, "Due", { connectionId: connection.id }, 429);
    expect(blocked.code).toBe("local_limit");
    const usage: AiUsageResponse = await req("GET", "/ai/usage");
    const summary = usage.connections.find((c) => c.connectionId === connection.id)!;
    expect(summary).toMatchObject({ requestsToday: 1, billing: "none", estimatedCostMonthUsd: null, recordedCostMonthUsd: null });
    expect(summary.blocked).toMatch(/Soglia locale/u);
    expect(summary.warnings.join(" ")).toMatch(/Avviso/u);
    expect(summary.inputTokensMonth).toBeGreaterThan(0);
    expect(usage.unavailable.map((u) => u.link)).toContain("https://chatgpt.com/settings/usage");
    await req("PUT", "/ai/settings", { limits: {} });
  });

  it("modalità API disattivata di default; nessun fallback a pagamento quando ChatGPT non è utilizzabile", async () => {
    expect((await req("POST", "/ai/connections", { provider: "openai-api", apiKey: "sk-testSECRETabcdefghijklmnop1234" }, 403)).code).toBe("api_disabled");
    const { rows } = await pool.query("insert into the_plan.ai_connections(provider,label,status,modes) values ('openai-chatgpt-plan','ChatGPT scaduto','credentials_expired','{\"bilanciata\":{\"model\":\"gpt-plan\"}}') returning id");
    await req("POST", `/ai/connections/${rows[0].id}/activate`);
    const conversation: AiConversation = await req("POST", "/ai/conversations", {}, 201);
    const before = openaiCalls.length;
    const usageBefore = (await pool.query("select count(*)::int as n from the_plan.ai_usage_events where provider = 'openai-api'")).rows[0].n;
    expect((await send(conversation.id, "Ciao", {}, 409)).code).toBe("credentials_expired");
    expect(openaiCalls.length).toBe(before);
    expect((await pool.query("select count(*)::int as n from the_plan.ai_usage_events where provider = 'openai-api'")).rows[0].n).toBe(usageBefore);
    await req("DELETE", `/ai/connections/${rows[0].id}`);
  });

  it("Sign in with ChatGPT: login, verifica, scope, modelli, inferenza, refresh serializzato, scadenza, logout e riautenticazione", async () => {
    let issued = 0;
    tokenHandler = (call) => {
      const form = new URLSearchParams(call.body);
      if (form.get("grant_type") === "authorization_code") {
        issued++;
        const idToken = signIdToken({ iss: "https://auth.openai.com", aud: "oaiapp_test", sub: subject, email: "raffa@example.it", nonce: nextNonce, exp: Math.floor(clock / 1000) + 3600 });
        return jsonResponse(200, { access_token: `at-SECRET-${issued}`, refresh_token: `rt-SECRET-${issued}`, id_token: idToken, expires_in: 3600, scope: "openid profile email offline_access resource.invoke chatgpt.tokens.use.direct" });
      }
      refreshCount++;
      if (form.get("refresh_token")?.startsWith("rt-SECRET-")) return jsonResponse(200, { access_token: `at-SECRET-r${refreshCount}`, refresh_token: `rt-ROTATED-${refreshCount}`, expires_in: 3600 });
      return jsonResponse(400, { error: "refresh_token_reused" });
    };
    const attempt = await req("POST", "/ai/connections/chatgpt/login", { label: "ChatGPT personale" }, 201);
    expect(attempt.redirectUri).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/auth\/callback$/u);
    expect(JSON.stringify(attempt)).not.toContain("code_challenge");
    const start = await app.inject({ url: `/ai/auth/attempts/${attempt.id}/start` });
    expect(start.statusCode).toBe(302);
    const authorize = new URL(start.headers.location as string);
    expect(authorize.searchParams.get("client_id")).toBe("dynamic_agent_client");
    expect(authorize.searchParams.get("ext_agent_host_id")).toMatch(/^urn:uuid:/u);
    nextNonce = authorize.searchParams.get("nonce")!;
    // Stato errato: ignorato senza scambiare il codice.
    expect((await fetch(`${attempt.redirectUri}?code=x&state=sbagliato&client_id=oaiapp_test`)).status).toBe(400);
    const callback = await fetch(`${attempt.redirectUri}?code=abc&state=${authorize.searchParams.get("state")}&client_id=oaiapp_test&scope=openid`);
    expect(callback.status).toBe(200);
    expect((await req("GET", `/ai/auth/attempts/${attempt.id}`)).state).toBe("completed");
    const exchange = new URLSearchParams(openaiCalls.find((c) => c.url.endsWith("/oauth/token"))!.body);
    expect(exchange.get("code_verifier")).toBeTruthy();
    expect(exchange.get("redirect_uri")).toBe(attempt.redirectUri);
    let connection = (await req("GET", "/ai/status") as AiStatusResponse).connections.find((c) => c.id === attempt.connectionId)!;
    expect(connection).toMatchObject({ status: "connected", planUsageAuthorized: true, accountEmail: "raffa@example.it" });
    const secret = await vault.read<PlanSecret>(connection.id);
    expect(secret).toMatchObject({ clientId: "oaiapp_test", tokens: { accessToken: "at-SECRET-1", refreshToken: "rt-SECRET-1" } });

    const models = await req("GET", `/ai/connections/${connection.id}/models`);
    expect(models.models).toEqual([{ id: "gpt-plan", label: "GPT Plan", reasoningEfforts: [], tier: null, suggestedFor: [] }]);
    await req("PATCH", `/ai/connections/${connection.id}`, { modes: { bilanciata: { model: "gpt-plan" } } });
    await req("POST", `/ai/connections/${connection.id}/activate`);
    const conversation: AiConversation = await req("POST", "/ai/conversations", {}, 201);
    expect((await send(conversation.id, "Ciao dal piano")).at(-1)).toMatchObject({ type: "done", message: { content: "Risposta dal piano", provider: "openai-chatgpt-plan" } });
    const inference = openaiCalls.filter((c) => c.url.endsWith("/v1/responses")).at(-1)!;
    expect(inference.headers.authorization).toBe("Bearer at-SECRET-1");
    expect(Object.keys(JSON.parse(inference.body)).sort()).toEqual(["input", "instructions", "model", "store", "stream"]);
    expect(openaiCalls.some((c) => c.url.includes("backend-api") || c.url.includes("chatgpt.com"))).toBe(false);

    // Scadenza dell'access token: due richieste concorrenti → un solo refresh, rotazione salvata.
    clock += 3_600_000;
    await Promise.all([runtime.auth!.accessToken(connection.id), runtime.auth!.accessToken(connection.id)]);
    expect(refreshCount).toBe(1);
    expect((await vault.read<PlanSecret>(connection.id))!.tokens).toMatchObject({ accessToken: "at-SECRET-r1", refreshToken: "rt-ROTATED-1" });
    const refreshForm = new URLSearchParams(openaiCalls.filter((c) => c.url.endsWith("/oauth/token")).at(-1)!.body);
    expect(refreshForm.has("scope")).toBe(false);
    expect(refreshForm.get("client_id")).toBe("oaiapp_test");

    // Refresh terminale → credenziali scadute, token cancellati, registrazione conservata.
    clock += 3_600_000;
    expect((await send(conversation.id, "Dopo un'ora")).at(-1)).toMatchObject({ type: "error", code: "refresh_token_reused" });
    connection = (await req("GET", "/ai/status") as AiStatusResponse).connections.find((c) => c.id === connection.id)!;
    expect(connection.status).toBe("credentials_expired");
    expect(await vault.read<PlanSecret>(connection.id)).toMatchObject({ clientId: "oaiapp_test", tokens: null });

    // Riautenticazione con client_id salvato e id_token_hint.
    const reauth = await req("POST", `/ai/connections/${connection.id}/reauth`, undefined, 201);
    const again = new URL((await app.inject({ url: `/ai/auth/attempts/${reauth.id}/start` })).headers.location as string);
    expect(again.searchParams.get("client_id")).toBe("oaiapp_test");
    expect(again.searchParams.has("agent_name_hint")).toBe(false);
    expect(again.searchParams.get("id_token_hint")).toBeTruthy();
    nextNonce = again.searchParams.get("nonce")!;
    expect((await fetch(`${reauth.redirectUri}?code=def&state=${again.searchParams.get("state")}`)).status).toBe(200);
    expect((await req("GET", "/ai/status") as AiStatusResponse).connections.find((c) => c.id === connection.id)!.status).toBe("connected");

    // Logout: revoca del refresh token, token cancellati, registrazione e host ID conservati, nessun id_token_hint.
    const hostBefore = await vault.hostId();
    expect((await req("POST", `/ai/connections/${connection.id}/disconnect`)).revoked).toBe(true);
    const revoke = new URLSearchParams(openaiCalls.filter((c) => c.url.endsWith("/oauth/revoke")).at(-1)!.body);
    expect(Object.fromEntries(revoke)).toEqual({ token: "rt-SECRET-2", token_type_hint: "refresh_token", client_id: "oaiapp_test" });
    expect(await vault.read<PlanSecret>(connection.id)).toEqual({ kind: "openai-chatgpt-plan", clientId: "oaiapp_test", tokens: null, idToken: null });
    expect(await vault.hostId()).toBe(hostBefore);
    const afterLogout = await req("POST", `/ai/connections/${connection.id}/reauth`, undefined, 201);
    const third = new URL((await app.inject({ url: `/ai/auth/attempts/${afterLogout.id}/start` })).headers.location as string);
    expect(third.searchParams.get("client_id")).toBe("oaiapp_test");
    expect(third.searchParams.has("id_token_hint")).toBe(false);
    await req("POST", `/ai/auth/attempts/${afterLogout.id}/cancel`);
    expect((await req("GET", "/ai/status") as AiStatusResponse).connections.find((c) => c.id === connection.id)!.status).toBe("not_connected");

    // Stesso account su una nuova connessione: rifiutato (si usa Riconnetti).
    const duplicate = await req("POST", "/ai/connections/chatgpt/login", { label: "Doppione" }, 201);
    const dupUrl = new URL((await app.inject({ url: `/ai/auth/attempts/${duplicate.id}/start` })).headers.location as string);
    nextNonce = dupUrl.searchParams.get("nonce")!;
    expect((await fetch(`${duplicate.redirectUri}?code=ghi&state=${dupUrl.searchParams.get("state")}&client_id=oaiapp_test`)).status).toBe(400);
    expect((await req("GET", `/ai/auth/attempts/${duplicate.id}`)).message).toMatch(/già collegato/u);
    await req("DELETE", `/ai/connections/${duplicate.connectionId}`);
    await req("DELETE", `/ai/connections/${connection.id}`);
    expect(await vault.read(connection.id)).toBeNull();
  });

  it("login riuscito senza chatgpt.tokens.use.direct → utilizzo del piano non autorizzato, invio bloccato", async () => {
    tokenHandler = () => jsonResponse(200, {
      access_token: "at-SECRET-noscope", refresh_token: "rt-SECRET-noscope", expires_in: 3600, scope: "openid profile email",
      id_token: signIdToken({ iss: "https://auth.openai.com", aud: "oaiapp_other", sub: `sub-${randomUUID()}`, email: "altro@example.it", nonce: nextNonce, exp: Math.floor(clock / 1000) + 3600 }),
    });
    const attempt = await req("POST", "/ai/connections/chatgpt/login", {}, 201);
    const authorize = new URL((await app.inject({ url: `/ai/auth/attempts/${attempt.id}/start` })).headers.location as string);
    nextNonce = authorize.searchParams.get("nonce")!;
    expect((await fetch(`${attempt.redirectUri}?code=x&state=${authorize.searchParams.get("state")}&client_id=oaiapp_other`)).status).toBe(200);
    const connection = (await req("GET", "/ai/status") as AiStatusResponse).connections.find((c) => c.id === attempt.connectionId)!;
    expect(connection).toMatchObject({ status: "plan_not_authorized", planUsageAuthorized: false });
    await pool.query("update the_plan.ai_connections set modes = '{\"bilanciata\":{\"model\":\"gpt-plan\"}}' where id = $1", [connection.id]);
    const conversation: AiConversation = await req("POST", "/ai/conversations", {}, 201);
    const before = openaiCalls.filter((c) => c.url.endsWith("/v1/responses")).length;
    expect((await send(conversation.id, "Ciao", { connectionId: connection.id }, 409)).code).toBe("plan_not_authorized");
    expect(openaiCalls.filter((c) => c.url.endsWith("/v1/responses")).length).toBe(before);
    await req("DELETE", `/ai/connections/${connection.id}`);
  });

  it("OpenAI API: attivazione esplicita, chiave mostrata solo con le ultime 4 cifre, usage e stima", async () => {
    await req("PUT", "/ai/settings", { openaiApiEnabled: true, priceList: { updatedOn: "2026-12-01", currency: "USD", models: { "gpt-api": { input: 1, output: 4 } } } });
    const connection: AiConnection = await req("POST", "/ai/connections", { provider: "openai-api", label: "Progetto", apiKey: "sk-testSECRETabcdefghijklmnop1234" }, 201);
    expect(connection.keyHint).toBe("1234");
    expect(JSON.stringify(connection)).not.toContain("SECRET");
    await req("PUT", `/ai/connections/${connection.id}/admin-key`, { adminKey: "sk-admin-SECRETadminkey123456789" });
    expect((await req("PUT", `/ai/connections/${connection.id}/api-key`, { apiKey: "non-valida" }, 400)).code).toBe("invalid_key");
    const usage: AiUsageResponse = await req("GET", "/ai/usage");
    expect(usage.connections.find((c) => c.connectionId === connection.id)!.warnings.join(" ")).toMatch(/Limite di spesa del progetto OpenAI non verificabile/u);
    await req("DELETE", `/ai/connections/${connection.id}`);
    await req("PUT", "/ai/settings", { openaiApiEnabled: false });
  });

  it("messaggi lasciati in corso da un processo precedente risultano interrotti", async () => {
    const conversation: AiConversation = await req("POST", "/ai/conversations", {}, 201);
    await pool.query("insert into the_plan.ai_messages(conversation_id,role,content,status,created_at) values ($1,'assistant','Mezza risposta','streaming', now() - interval '1 hour')", [conversation.id]);
    const fresh = createApp({ pool, checkDatabase: () => pool.query("select 1"), ai: createAiRuntime(pool, { vault: new MemoryVault(), mock: new MockProvider() }) });
    const reloaded: AiConversation = (await fresh.inject({ url: `/ai/conversations/${conversation.id}` })).json();
    await fresh.close();
    expect(reloaded.messages[0]).toMatchObject({ status: "partial", errorCode: "interrupted", content: "Mezza risposta" });
  });

  it("Demo Universe: solo simulatore, vault mai aperto, Sign in with ChatGPT non disponibile", async () => {
    const demo = createApp({ pool, checkDatabase: () => pool.query("select 1"), environment: "demo" });
    const status: AiStatusResponse = (await demo.inject({ url: "/ai/status" })).json();
    expect(status.providers.map((p) => p.id)).toEqual(["mock"]);
    expect(status.connections.every((c) => c.provider === "mock")).toBe(true);
    expect((await demo.inject({ method: "POST", url: "/ai/connections/chatgpt/login", payload: {} })).statusCode).toBe(409);
    await demo.close();
  });

  it("nessun segreto in risposte, log o PostgreSQL", async () => {
    const secrets = ["sk-testSECRET", "sk-admin-SECRET", "at-SECRET", "rt-SECRET", "rt-ROTATED", "eyJ"];
    const responses = bodies.join("\n");
    const logs = output.join("");
    expect(logs.length).toBeGreaterThan(0);
    const dump = (await pool.query(`select string_agg(t::text, ' ') as all from (
      select row_to_json(c)::text as t from the_plan.ai_connections c union all select row_to_json(m)::text from the_plan.ai_messages m
      union all select row_to_json(u)::text from the_plan.ai_usage_events u union all select row_to_json(s)::text from the_plan.ai_settings s) x`)).rows[0].all as string;
    for (const secret of secrets) {
      expect(responses.includes(secret), `risposte: ${secret}`).toBe(false);
      expect(logs.includes(secret), `log: ${secret}`).toBe(false);
      expect(dump.includes(secret), `database: ${secret}`).toBe(false);
    }
  });
});
