import { randomUUID } from "node:crypto";
import type { Server } from "node:http";
import type { AiAuthAttempt, AiConnectionStatus } from "@the-plan/contracts";
import type { Pool } from "pg";
import { AiError } from "./errors.js";
import type { FetchLike } from "./responses.js";
import {
  buildAuthorizeUrl, createPkce, exchangeCode, randomToken, refreshTokens, revokeRefreshToken, siwcConfig, startCallbackServer, verifyIdToken,
  type PlanSecret,
} from "./siwc.js";
import { getConnection, insertConnection, listConnections, setStatus, updateConnection } from "./store.js";
import type { SecretVault } from "./vault.js";

interface Attempt {
  id: string;
  connectionId: string;
  createdConnection: boolean;
  previousStatus: AiConnectionStatus;
  state: AiAuthAttempt["state"];
  message: string | null;
  /** URL completo: contiene state/nonce/challenge ed eventualmente id_token_hint; mai inviato al browser come JSON né ai log. */
  authorizeUrl: string;
  redirectUri: string;
  oauthState: string;
  nonce: string;
  verifier: string;
  clientId: string | null;
  server: Server;
  timer: NodeJS.Timeout;
}

const attemptTtlMs = 10 * 60_000;
const refreshMarginMs = 120_000;

/**
 * Gestione Sign in with ChatGPT: un tentativo alla volta, listener locale, verifica dell'ID token,
 * refresh serializzato per connessione con sostituzione atomica, revoca al logout.
 */
export class ChatGptAuth {
  private attempts = new Map<string, Attempt>();
  private refreshing = new Map<string, Promise<string>>();

  constructor(
    private readonly pool: Pool,
    private readonly vault: SecretVault,
    private readonly fetchImpl: FetchLike = fetch,
    private readonly now: () => number = Date.now,
    private readonly callbackPort: number = siwcConfig.preferredPort,
  ) {}

  private secret(connectionId: string) { return this.vault.read<PlanSecret>(connectionId); }

  async startLogin(options: { connectionId?: string; label?: string }): Promise<AiAuthAttempt> {
    for (const attempt of this.attempts.values()) if (attempt.state === "waiting") await this.finish(attempt, "expired", "Sostituito da un nuovo tentativo di accesso.");
    let connectionId = options.connectionId;
    let created = false;
    let previousStatus: AiConnectionStatus = "not_connected";
    let loginHint: string | null = null;
    let consent = false;
    if (connectionId) {
      const connection = await getConnection(this.pool, connectionId);
      if (connection.provider !== "openai-chatgpt-plan") throw new AiError("wrong_provider", "Questa connessione non usa Sign in with ChatGPT.", { httpStatus: 400 });
      previousStatus = connection.status === "authenticating" ? "not_connected" : connection.status;
      loginHint = connection.accountEmail;
      // Il login precedente non ha concesso l'uso del piano: si chiede di nuovo il consenso invece di riusare la concessione.
      consent = connection.status === "plan_not_authorized" || (connection.accountSubject !== null && !connection.planUsageAuthorized);
    } else {
      const connection = await insertConnection(this.pool, { provider: "openai-chatgpt-plan", label: options.label?.trim() || "Account ChatGPT", status: "authenticating" });
      connectionId = connection.id;
      created = true;
    }
    const stored = await this.secret(connectionId);
    const hostId = await this.vault.hostId();
    const pkce = createPkce();
    const oauthState = randomToken();
    const nonce = randomToken();
    const id = randomUUID();
    const { server, redirectUri } = await startCallbackServer((params) => this.handleCallback(id, params), this.callbackPort);
    const authorizeUrl = buildAuthorizeUrl({
      clientId: stored?.clientId ?? null, hostId, redirectUri, state: oauthState, nonce, challenge: pkce.challenge,
      idTokenHint: stored?.idToken ?? null, loginHint, consent,
    });
    const attempt: Attempt = {
      id, connectionId, createdConnection: created, previousStatus, state: "waiting", message: null, authorizeUrl, redirectUri,
      oauthState, nonce, verifier: pkce.verifier, clientId: stored?.clientId ?? null, server,
      timer: setTimeout(() => { void this.finish(attempt, "expired", "Tempo scaduto: avvia di nuovo il collegamento."); }, attemptTtlMs),
    };
    attempt.timer.unref?.();
    this.attempts.set(id, attempt);
    await setStatus(this.pool, connectionId, "authenticating", null);
    return this.describe(attempt);
  }

  describe(attempt: Attempt): AiAuthAttempt {
    return { id: attempt.id, connectionId: attempt.connectionId, state: attempt.state, message: attempt.message, startPath: `/ai/auth/attempts/${attempt.id}/start`, redirectUri: attempt.redirectUri };
  }

  getAttempt(id: string) {
    const attempt = this.attempts.get(id);
    if (!attempt) throw new AiError("attempt_not_found", "Tentativo di accesso non trovato o scaduto.", { httpStatus: 404 });
    return attempt;
  }

  /** Solo la route di redirect locale legge l'URL di autorizzazione. */
  authorizeUrl(id: string) {
    const attempt = this.getAttempt(id);
    if (attempt.state !== "waiting") throw new AiError("attempt_closed", "Tentativo di accesso già concluso.", { httpStatus: 409 });
    return attempt.authorizeUrl;
  }

  async cancel(id: string) {
    const attempt = this.getAttempt(id);
    if (attempt.state === "waiting") await this.finish(attempt, "failed", "Accesso annullato.");
    return this.describe(attempt);
  }

  private async finish(attempt: Attempt, state: AiAuthAttempt["state"], message: string, status?: AiConnectionStatus) {
    if (attempt.state !== "waiting") return;
    attempt.state = state;
    attempt.message = message;
    clearTimeout(attempt.timer);
    // Il listener smette di accettare connessioni; quella in corso riceve ancora la pagina di esito.
    attempt.server.close();
    setTimeout(() => attempt.server.closeAllConnections?.(), 2_000).unref?.();
    attempt.verifier = "";
    attempt.authorizeUrl = "";
    if (state === "completed") return;
    // Tentativo fallito: una connessione nuova mai completata resta "non collegata"; una esistente torna allo stato precedente.
    await setStatus(this.pool, attempt.connectionId, status ?? (attempt.createdConnection ? "not_connected" : attempt.previousStatus), state === "failed" ? message : null).catch(() => undefined);
  }

  async handleCallback(attemptId: string, params: URLSearchParams): Promise<{ ok: boolean; message: string }> {
    const attempt = this.attempts.get(attemptId);
    if (!attempt || attempt.state !== "waiting") return { ok: false, message: "Tentativo di accesso non più valido." };
    if (params.get("state") !== attempt.oauthState) return { ok: false, message: "Parametro state non valido: risposta ignorata." };
    const error = params.get("error");
    if (error) {
      const message = error === "access_denied" ? "Accesso negato o annullato su ChatGPT." : "OpenAI ha restituito un errore di autorizzazione.";
      await this.finish(attempt, "failed", message);
      return { ok: false, message };
    }
    const code = params.get("code");
    if (!code) { await this.finish(attempt, "failed", "Codice di autorizzazione mancante."); return { ok: false, message: "Codice di autorizzazione mancante." }; }
    const returnedClientId = params.get("client_id");
    let clientId = attempt.clientId;
    if (!clientId) {
      if (!returnedClientId || returnedClientId === siwcConfig.registrationClientId) {
        await this.finish(attempt, "failed", "Registrazione non restituita da OpenAI.");
        return { ok: false, message: "Registrazione non restituita da OpenAI." };
      }
      clientId = returnedClientId;
    } else if (returnedClientId && returnedClientId !== clientId) {
      await this.finish(attempt, "failed", "client_id diverso da quello registrato: risposta rifiutata.");
      return { ok: false, message: "client_id diverso da quello registrato: risposta rifiutata." };
    }
    try {
      const { tokens, idToken } = await exchangeCode(this.fetchImpl, { clientId, code, verifier: attempt.verifier, redirectUri: attempt.redirectUri, now: this.now() });
      const claims = await verifyIdToken(this.fetchImpl, idToken, { clientId, nonce: attempt.nonce, now: this.now() });
      const connection = await getConnection(this.pool, attempt.connectionId);
      if (connection.accountSubject && connection.accountSubject !== claims.sub) {
        if (tokens.refreshToken) await revokeRefreshToken(this.fetchImpl, { clientId, refreshToken: tokens.refreshToken });
        throw new AiError("account_mismatch", "Hai scelto un account diverso da quello di questa connessione. Aggiungi un nuovo account invece di riconnettere.", { httpStatus: 409 });
      }
      const others = await listConnections(this.pool, ["openai-chatgpt-plan"]);
      for (const other of others) {
        if (other.id === connection.id) continue;
        const full = await getConnection(this.pool, other.id);
        if (full.accountSubject === claims.sub) {
          if (tokens.refreshToken) await revokeRefreshToken(this.fetchImpl, { clientId, refreshToken: tokens.refreshToken });
          throw new AiError("account_duplicate", `Questo account è già collegato come «${other.label}». Usa Riconnetti su quella connessione.`, { httpStatus: 409 });
        }
      }
      const authorized = tokens.scopes.includes(siwcConfig.planScope);
      const secret: PlanSecret = { kind: "openai-chatgpt-plan", clientId, tokens, idToken };
      await this.vault.write(connection.id, secret);
      await updateConnection(this.pool, connection.id, {
        accountEmail: claims.email, accountSubject: claims.sub, scopes: tokens.scopes, planUsageAuthorized: authorized,
        status: authorized ? "connected" : "plan_not_authorized",
        statusDetail: authorized ? null : "Accesso riuscito, ma lo scope chatgpt.tokens.use.direct non è stato concesso.",
      });
      const message = authorized ? "Account ChatGPT collegato. Puoi tornare a THE PLAN." : "Accesso riuscito ma utilizzo del piano non autorizzato.";
      await this.finish(attempt, "completed", message);
      return { ok: true, message };
    } catch (error) {
      const message = error instanceof AiError ? error.message : "Accesso non completato.";
      await this.finish(attempt, "failed", message);
      return { ok: false, message };
    }
  }

  /** Token di accesso valido. Refresh serializzato per connessione: due richieste non consumano lo stesso refresh token. */
  async accessToken(connectionId: string, options: { force?: boolean } = {}): Promise<string> {
    const pending = this.refreshing.get(connectionId);
    if (pending) return pending;
    const secret = await this.secret(connectionId);
    if (!secret?.tokens || !secret.clientId) {
      throw new AiError("credentials_missing", "Account ChatGPT non collegato o credenziali scadute: ricollega l'account.", { httpStatus: 401, connectionStatus: "credentials_expired" });
    }
    if (!options.force && secret.tokens.expiresAt - this.now() > refreshMarginMs) return secret.tokens.accessToken;
    const started = this.refreshing.get(connectionId);
    if (started) return started;
    const task = this.refresh(connectionId).finally(() => this.refreshing.delete(connectionId));
    this.refreshing.set(connectionId, task);
    return task;
  }

  private async refresh(connectionId: string): Promise<string> {
    const secret = await this.secret(connectionId);
    if (!secret?.tokens?.refreshToken || !secret.clientId) {
      await setStatus(this.pool, connectionId, "credentials_expired", "Credenziali scadute: ricollega l'account.");
      throw new AiError("credentials_missing", "Credenziali scadute: ricollega l'account ChatGPT.", { httpStatus: 401, connectionStatus: "credentials_expired" });
    }
    try {
      const { tokens, idToken } = await refreshTokens(this.fetchImpl, { clientId: secret.clientId, refreshToken: secret.tokens.refreshToken, previous: secret.tokens, now: this.now() });
      // Sostituzione atomica: access token, scadenza, scope e refresh token ruotato insieme.
      await this.vault.write(connectionId, { ...secret, tokens, idToken: idToken ?? secret.idToken } satisfies PlanSecret);
      const authorized = tokens.scopes.includes(siwcConfig.planScope);
      await updateConnection(this.pool, connectionId, { scopes: tokens.scopes, planUsageAuthorized: authorized, ...(authorized ? {} : { status: "plan_not_authorized" as const }) });
      return tokens.accessToken;
    } catch (error) {
      if (error instanceof AiError && error.options.connectionStatus === "credentials_expired") {
        // Token inutilizzabili cancellati; registrazione (client_id), ID token per il suggerimento e host ID restano.
        await this.vault.write(connectionId, { ...secret, tokens: null } satisfies PlanSecret);
        await setStatus(this.pool, connectionId, "credentials_expired", error.message);
      }
      throw error;
    }
  }

  /** Logout: revoca il refresh token, cancella i token, conserva registrazione e host ID. */
  async disconnect(connectionId: string): Promise<{ revoked: boolean }> {
    const secret = await this.secret(connectionId);
    let revoked = true;
    if (secret?.tokens?.refreshToken && secret.clientId) {
      revoked = await revokeRefreshToken(this.fetchImpl, { clientId: secret.clientId, refreshToken: secret.tokens.refreshToken });
    }
    if (secret) await this.vault.write(connectionId, { kind: "openai-chatgpt-plan", clientId: secret.clientId, tokens: null, idToken: null } satisfies PlanSecret);
    await updateConnection(this.pool, connectionId, {
      status: "not_connected", planUsageAuthorized: false, scopes: [],
      statusDetail: revoked ? null : "Revoca non confermata da OpenAI: puoi scollegare l'app anche dalle impostazioni di ChatGPT.",
    });
    return { revoked };
  }

  close() {
    for (const attempt of this.attempts.values()) { clearTimeout(attempt.timer); attempt.server.close(); }
  }
}
