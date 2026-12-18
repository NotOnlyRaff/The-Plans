import { createHash, createPublicKey, randomBytes, verify, type JsonWebKey } from "node:crypto";
import { createServer, type Server } from "node:http";
import { AiError } from "./errors.js";
import type { FetchLike } from "./responses.js";

/**
 * Sprint 05.1 · Sign in with ChatGPT, flusso documentato per client open-source/locali
 * (developers.openai.com/siwc/token-sharing-open-source/*). Nessun DevKit ufficiale individuato: flusso HTTP implementato qui.
 */
export const siwcConfig = {
  issuer: "https://auth.openai.com",
  discovery: "https://auth.openai.com/.well-known/openid-configuration",
  authorizationEndpoint: "https://auth.openai.com/api/accounts/authorize",
  tokenEndpoint: "https://auth.openai.com/api/accounts/oauth/token",
  /** Valori di riserva: a runtime prevale la discovery. */
  revocationEndpoint: "https://auth.openai.com/api/accounts/oauth/revoke",
  jwksUri: "https://auth.openai.com/.well-known/jwks.json",
  resource: "https://api.openai.com/v1",
  scope: "openid profile email offline_access resource.invoke chatgpt.tokens.use.direct",
  planScope: "chatgpt.tokens.use.direct",
  registrationClientId: "dynamic_agent_client",
  agentNameHint: "THE PLAN",
  callbackPath: "/auth/callback",
  preferredPort: 1455,
} as const;

export interface PlanTokens {
  accessToken: string;
  refreshToken: string | null;
  /** epoch ms */
  expiresAt: number;
  earliestRefreshAt: number | null;
  scopes: string[];
}

/** Record cifrato nel vault per una connessione ChatGPT. */
export interface PlanSecret {
  kind: "openai-chatgpt-plan";
  /** client_id rilasciato alla prima registrazione: conservato anche dopo il logout. */
  clientId: string | null;
  tokens: PlanTokens | null;
  /** Ultimo ID token valido: serve solo come id_token_hint per la riautenticazione; cancellato al logout. */
  idToken: string | null;
}

export function base64url(buffer: Buffer) {
  return buffer.toString("base64").replace(/\+/gu, "-").replace(/\//gu, "_").replace(/=+$/u, "");
}

export function createPkce() {
  const verifier = base64url(randomBytes(48));
  const challenge = base64url(createHash("sha256").update(verifier).digest());
  return { verifier, challenge };
}

export function randomToken() { return base64url(randomBytes(32)); }

export function buildAuthorizeUrl(options: {
  clientId: string | null;
  hostId: string;
  redirectUri: string;
  state: string;
  nonce: string;
  challenge: string;
  idTokenHint?: string | null;
  loginHint?: string | null;
  endpoint?: string;
  /** Sprint 08 · nuova richiesta di consenso (piano non concesso al login precedente): `prompt=consent` documentato. */
  consent?: boolean;
}) {
  const url = new URL(options.endpoint ?? siwcConfig.authorizationEndpoint);
  const firstLogin = !options.clientId;
  url.searchParams.set("client_id", options.clientId ?? siwcConfig.registrationClientId);
  if (firstLogin) url.searchParams.set("agent_name_hint", siwcConfig.agentNameHint);
  url.searchParams.set("ext_agent_host_id", options.hostId);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("redirect_uri", options.redirectUri);
  url.searchParams.set("scope", siwcConfig.scope);
  url.searchParams.set("resource", siwcConfig.resource);
  url.searchParams.set("state", options.state);
  url.searchParams.set("nonce", options.nonce);
  url.searchParams.set("code_challenge_method", "S256");
  url.searchParams.set("code_challenge", options.challenge);
  if (!firstLogin && options.idTokenHint) url.searchParams.set("id_token_hint", options.idTokenHint);
  if (!firstLogin && options.loginHint) url.searchParams.set("login_hint", options.loginHint);
  if (!firstLogin && options.consent) url.searchParams.set("prompt", "consent");
  return url.toString();
}

interface TokenResponse {
  access_token?: string;
  refresh_token?: string;
  id_token?: string;
  expires_in?: number;
  scope?: string;
  earliest_refresh_at?: number;
  error?: string;
}

/** Codici di refresh terminali: le credenziali vanno sostituite con un nuovo login. */
export const terminalRefreshErrors = new Set([
  "invalid_grant", "invalid_refresh_token", "token_expired", "refresh_token_expired", "refresh_token_invalidated", "refresh_token_reused",
]);

export function tokensFrom(body: TokenResponse, now: number, previous?: PlanTokens | null): PlanTokens {
  if (!body.access_token) throw new AiError("token_response_invalid", "Risposta del server di autenticazione incompleta.", { httpStatus: 502 });
  const scopes = typeof body.scope === "string" ? body.scope.split(/\s+/u).filter(Boolean) : previous?.scopes ?? [];
  const earliest = typeof body.earliest_refresh_at === "number" ? body.earliest_refresh_at * (body.earliest_refresh_at < 1e12 ? 1000 : 1) : null;
  return {
    accessToken: body.access_token,
    // Il refresh token ruota: si conserva sempre l'ultimo restituito.
    refreshToken: body.refresh_token ?? previous?.refreshToken ?? null,
    expiresAt: now + (typeof body.expires_in === "number" ? body.expires_in : 3600) * 1000,
    earliestRefreshAt: earliest,
    scopes,
  };
}

async function tokenRequest(fetchImpl: FetchLike, endpoint: string, form: Record<string, string>) {
  let response: Response;
  try {
    response = await fetchImpl(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
      body: new URLSearchParams(form).toString(),
    });
  } catch {
    throw new AiError("auth_unreachable", "Server di autenticazione OpenAI non raggiungibile. Le credenziali restano salvate.", { httpStatus: 503, connectionStatus: "unavailable", retryable: true });
  }
  const body = await response.json().catch(() => ({})) as TokenResponse;
  return { ok: response.ok, status: response.status, body };
}

export async function exchangeCode(fetchImpl: FetchLike, options: { clientId: string; code: string; verifier: string; redirectUri: string; now: number }) {
  const result = await tokenRequest(fetchImpl, siwcConfig.tokenEndpoint, {
    grant_type: "authorization_code",
    client_id: options.clientId,
    code: options.code,
    code_verifier: options.verifier,
    redirect_uri: options.redirectUri,
    resource: siwcConfig.resource,
  });
  if (!result.ok) {
    const code = typeof result.body.error === "string" ? result.body.error : "token_exchange_failed";
    throw new AiError(code, code === "invalid_grant" ? "Codice di autorizzazione non valido o scaduto: ripeti l'accesso." : "Scambio del codice di autorizzazione non riuscito.", { httpStatus: 502 });
  }
  if (!result.body.id_token) throw new AiError("token_response_invalid", "Il server di autenticazione non ha restituito l'ID token.", { httpStatus: 502 });
  return { tokens: tokensFrom(result.body, options.now), idToken: result.body.id_token };
}

/** Refresh senza `scope`: mantiene la concessione esistente. */
export async function refreshTokens(fetchImpl: FetchLike, options: { clientId: string; refreshToken: string; previous: PlanTokens; now: number }) {
  const result = await tokenRequest(fetchImpl, siwcConfig.tokenEndpoint, {
    grant_type: "refresh_token",
    client_id: options.clientId,
    refresh_token: options.refreshToken,
    resource: siwcConfig.resource,
  });
  if (!result.ok) {
    const code = typeof result.body.error === "string" ? result.body.error : "";
    if (terminalRefreshErrors.has(code) || (result.status === 400 && code === "")) {
      throw new AiError(code || "refresh_rejected", "Credenziali scadute: ricollega l'account ChatGPT.", { httpStatus: 401, connectionStatus: "credentials_expired" });
    }
    if (code === "invalid_client") throw new AiError(code, "Registrazione del client non valida: ricollega l'account.", { httpStatus: 401, connectionStatus: "credentials_expired" });
    throw new AiError("refresh_unavailable", "Rinnovo delle credenziali temporaneamente non riuscito. Le credenziali restano salvate.", { httpStatus: 503, connectionStatus: "unavailable", retryable: true });
  }
  return { tokens: tokensFrom(result.body, options.now, options.previous), idToken: result.body.id_token ?? null };
}

let discoveryCache: { at: number; value: { revocation_endpoint?: string; jwks_uri?: string } } | null = null;

export async function discover(fetchImpl: FetchLike, now = Date.now()) {
  if (discoveryCache && now - discoveryCache.at < 3_600_000) return discoveryCache.value;
  try {
    const response = await fetchImpl(siwcConfig.discovery, { headers: { Accept: "application/json" } });
    if (response.ok) {
      const value = await response.json() as { revocation_endpoint?: string; jwks_uri?: string; issuer?: string };
      if (value.issuer === siwcConfig.issuer) { discoveryCache = { at: now, value }; return value; }
    }
  } catch { /* si usano i valori documentati */ }
  return { revocation_endpoint: siwcConfig.revocationEndpoint, jwks_uri: siwcConfig.jwksUri };
}

export function resetDiscoveryCache() { discoveryCache = null; jwksCache = null; }

/** Revoca del refresh token: successo = HTTP 200 (anche se il token era già invalido). */
export async function revokeRefreshToken(fetchImpl: FetchLike, options: { clientId: string; refreshToken: string }): Promise<boolean> {
  const meta = await discover(fetchImpl);
  const endpoint = meta.revocation_endpoint?.startsWith("https://auth.openai.com/") ? meta.revocation_endpoint : siwcConfig.revocationEndpoint;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const response = await fetchImpl(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ token: options.refreshToken, token_type_hint: "refresh_token", client_id: options.clientId }).toString(),
      });
      if (response.ok) return true;
      if (response.status < 500) return false;
    } catch { /* rete: nuovo tentativo */ }
    await new Promise((resolve) => setTimeout(resolve, 300 * 2 ** attempt));
  }
  return false;
}

let jwksCache: { at: number; keys: (JsonWebKey & { kid?: string })[] } | null = null;

async function jwks(fetchImpl: FetchLike, forceReload: boolean) {
  const now = Date.now();
  if (!forceReload && jwksCache && now - jwksCache.at < 3_600_000) return jwksCache.keys;
  const meta = await discover(fetchImpl);
  const uri = meta.jwks_uri?.startsWith("https://auth.openai.com/") ? meta.jwks_uri : siwcConfig.jwksUri;
  const response = await fetchImpl(uri, { headers: { Accept: "application/json" } }).catch(() => null);
  if (!response?.ok) throw new AiError("jwks_unavailable", "Chiavi di firma OpenAI non raggiungibili: accesso non completato.", { httpStatus: 503 });
  const body = await response.json() as { keys?: (JsonWebKey & { kid?: string })[] };
  jwksCache = { at: now, keys: body.keys ?? [] };
  return jwksCache.keys;
}

export interface IdTokenClaims { sub: string; email: string | null }

function decodeSegment(segment: string) {
  return JSON.parse(Buffer.from(segment, "base64url").toString("utf8")) as Record<string, unknown>;
}

/** Verifica firma RS256 (JWKS OpenAI), issuer, audience = client_id rilasciato, scadenza e nonce. */
export async function verifyIdToken(fetchImpl: FetchLike, idToken: string, options: { clientId: string; nonce: string | null; now?: number; allowExpired?: boolean }): Promise<IdTokenClaims> {
  const invalid = (reason: string) => new AiError("id_token_invalid", `ID token non valido (${reason}): accesso non completato.`, { httpStatus: 401 });
  const parts = idToken.split(".");
  if (parts.length !== 3) throw invalid("formato");
  let header: Record<string, unknown>;
  let claims: Record<string, unknown>;
  try { header = decodeSegment(parts[0]!); claims = decodeSegment(parts[1]!); } catch { throw invalid("formato"); }
  if (header.alg !== "RS256") throw invalid("algoritmo");
  let keys = await jwks(fetchImpl, false);
  let jwk = keys.find((key) => key.kid === header.kid);
  if (!jwk) { keys = await jwks(fetchImpl, true); jwk = keys.find((key) => key.kid === header.kid); }
  if (!jwk) throw invalid("chiave sconosciuta");
  const valid = verify("RSA-SHA256", Buffer.from(`${parts[0]}.${parts[1]}`), createPublicKey({ key: jwk, format: "jwk" }), Buffer.from(parts[2]!, "base64url"));
  if (!valid) throw invalid("firma");
  if (claims.iss !== siwcConfig.issuer) throw invalid("issuer");
  const audience = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
  if (!audience.includes(options.clientId)) throw invalid("audience");
  const now = Math.floor((options.now ?? Date.now()) / 1000);
  if (!options.allowExpired && (typeof claims.exp !== "number" || claims.exp + 60 < now)) throw invalid("scaduto");
  if (options.nonce !== null && claims.nonce !== options.nonce) throw invalid("nonce");
  if (typeof claims.sub !== "string" || !claims.sub) throw invalid("soggetto");
  return { sub: claims.sub, email: typeof claims.email === "string" ? claims.email : null };
}

/** Listener HTTP locale su 127.0.0.1 (mai "localhost"), avviato prima di aprire il browser. */
export async function startCallbackServer(onCallback: (params: URLSearchParams) => Promise<{ ok: boolean; message: string }>, preferredPort: number = siwcConfig.preferredPort) {
  const server: Server = createServer((request, response) => {
    const url = new URL(request.url ?? "/", "http://127.0.0.1");
    if (request.method !== "GET" || url.pathname !== siwcConfig.callbackPath) {
      response.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" }).end("Non trovato.");
      return;
    }
    void onCallback(url.searchParams).then(
      (result) => respondPage(response, result.ok, result.message),
      () => respondPage(response, false, "Accesso non completato."),
    );
  });
  const listen = (port: number) => new Promise<number>((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", () => {
      server.off("error", reject);
      const address = server.address();
      resolve(typeof address === "object" && address ? address.port : port);
    });
  });
  let port: number;
  try { port = await listen(preferredPort); } catch { port = await listen(0); }
  return { server, port, redirectUri: `http://127.0.0.1:${port}${siwcConfig.callbackPath}` };
}

function respondPage(response: import("node:http").ServerResponse, ok: boolean, message: string) {
  const escaped = message.replace(/[&<>"']/gu, (c) => `&#${c.charCodeAt(0)};`);
  response.writeHead(ok ? 200 : 400, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" })
    .end(`<!doctype html><html lang="it"><meta charset="utf-8"><title>THE PLAN · ChatGPT</title><body style="font-family:system-ui;background:#06121c;color:#e5f8fa;padding:48px"><h1>${ok ? "Accesso completato" : "Accesso non completato"}</h1><p>${escaped}</p><p>Puoi chiudere questa finestra e tornare a THE PLAN.</p></body></html>`);
}
