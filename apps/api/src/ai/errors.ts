import type { AiConnectionStatus } from "@the-plan/contracts";

/**
 * Errore normalizzato dell'AI Gateway. `message` è sempre un testo per l'utente, mai il corpo grezzo della risposta
 * (che potrebbe contenere dati di diagnostica): niente token, chiavi o header.
 */
export class AiError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly options: {
      httpStatus?: number;
      /** Nuovo stato della connessione, se l'errore lo cambia. */
      connectionStatus?: AiConnectionStatus;
      /** Ammessi pochi tentativi con attesa limitata (solo prima di ricevere testo). */
      retryable?: boolean;
      retryAfterMs?: number;
      /** Il token di accesso non è stato accettato: può valere un refresh forzato. */
      authRejected?: boolean;
      /**
       * Sprint 08 · la richiesta potrebbe essere arrivata al provider (connessione caduta dopo l'invio, timeout di risposta):
       * nessun nuovo tentativo automatico, il client riconcilia prima di proporre un nuovo invio.
       */
      ambiguous?: boolean;
      /** Sprint 08 · dati non sensibili restituiti con l'errore (per esempio la selezione corrente in un conflitto). */
      details?: Record<string, unknown>;
    } = {},
  ) { super(message); }
  get httpStatus() { return this.options.httpStatus ?? 502; }
}

export const usageLink = "https://chatgpt.com/settings/usage";
export const billingLink = "https://platform.openai.com/settings/organization/billing/overview";

/** Codici ufficiali della modalità Sign in with ChatGPT (developers.openai.com/siwc/token-sharing-open-source/errors-and-recovery). */
export function planError(code: string, status: number, retryAfterMs?: number): AiError {
  switch (code) {
    case "subscription_sharing_usage_limit_exceeded":
      return new AiError(code, `Limite raggiunto per l'abbonamento ChatGPT. Consulta ${usageLink}: THE PLAN non stima quando si azzera.`, { httpStatus: 429, connectionStatus: "limit_reached" });
    case "subscription_sharing_usage_unavailable":
    case "subscription_sharing_user_unavailable":
      return new AiError(code, "Servizio ChatGPT temporaneamente non disponibile. Le credenziali restano salvate; riprova più tardi.", { httpStatus: 503, connectionStatus: "unavailable", retryable: true, retryAfterMs });
    case "subscription_sharing_invalid_user":
      return new AiError(code, "OpenAI non ha accettato l'identità dell'account. Verifica l'account o ricollega ChatGPT.", { httpStatus: 401, connectionStatus: "error", authRejected: true });
    case "subscription_sharing_user_not_eligible":
      return new AiError(code, "Questo account non è idoneo all'uso del piano ChatGPT in THE PLAN. Nessun nuovo tentativo automatico.", { httpStatus: 403, connectionStatus: "error" });
    case "subscription_sharing_unsupported_capability":
      return new AiError(code, "La richiesta usa una funzione non supportata da questa modalità; non viene reinviata uguale.", { httpStatus: 400 });
    case "subscription_sharing_route_not_supported":
      return new AiError(code, "Endpoint non supportato in modalità piano ChatGPT.", { httpStatus: 403, connectionStatus: "error" });
    case "chatpass_v2_scope_not_authorized":
    case "chatpass_v2_invalid_authorization_context":
      return new AiError(code, "Utilizzo del piano non autorizzato per questa registrazione. Ricollega l'account concedendo l'uso del piano.", { httpStatus: 403, connectionStatus: "plan_not_authorized" });
    case "model_not_found":
      return new AiError("model_unavailable", "Il modello selezionato non è disponibile per questo account. Aggiorna l'elenco dei modelli.", { httpStatus: 404 });
    default:
      if (status === 401) return new AiError("unauthorized", "Accesso non accettato da OpenAI. Verifica l'account o ricollega ChatGPT.", { httpStatus: 401, authRejected: true });
      if (status === 403) return new AiError("forbidden", "OpenAI ha rifiutato la richiesta per un controllo di policy o di permessi (ad esempio la regione).", { httpStatus: 403 });
      if (status === 404) return new AiError("model_unavailable", "Il modello selezionato non è disponibile per questo account.", { httpStatus: 404 });
      if (status === 429) return new AiError("rate_limited", "Troppe richieste ravvicinate. Riprova tra poco.", { httpStatus: 429, retryable: true, retryAfterMs });
      if (status >= 500) return new AiError("unavailable", "Servizio OpenAI non disponibile al momento.", { httpStatus: 503, connectionStatus: "unavailable", retryable: true, retryAfterMs });
      return new AiError(code || "request_failed", "Richiesta non accettata da OpenAI.", { httpStatus: status >= 400 && status < 500 ? status : 502 });
  }
}

/** Codici della Platform API a pagamento. Quota e billing non vengono mai ritentati. */
export function apiError(code: string, status: number, retryAfterMs?: number): AiError {
  switch (code) {
    case "insufficient_quota":
    case "credit_balance_exhausted":
    case "billing_hard_limit_reached":
    case "organization_spend_limit_exceeded":
    case "project_spend_limit_exceeded":
    case "api_key_spend_limit_exceeded":
      return new AiError(code, `Credito o limite di spesa OpenAI esaurito. Nessun nuovo tentativo e nessuna ricarica automatica: verifica in ${billingLink}.`, { httpStatus: 402, connectionStatus: "limit_reached" });
    case "invalid_api_key":
      return new AiError(code, "Chiave API non valida o revocata. Inserisci una nuova chiave di progetto.", { httpStatus: 401, connectionStatus: "credentials_expired" });
    case "model_not_found":
      return new AiError("model_unavailable", "Il modello selezionato non è disponibile per questo progetto.", { httpStatus: 404 });
    default:
      if (status === 401) return new AiError("unauthorized", "Chiave API non accettata. Verifica la chiave di progetto.", { httpStatus: 401, connectionStatus: "credentials_expired" });
      if (status === 403) return new AiError("forbidden", "Accesso negato dal progetto OpenAI (permessi o regione).", { httpStatus: 403 });
      if (status === 404) return new AiError("model_unavailable", "Il modello selezionato non è disponibile per questo progetto.", { httpStatus: 404 });
      if (status === 429) return new AiError(code || "rate_limited", "Limite di frequenza OpenAI raggiunto. Riprova tra poco.", { httpStatus: 429, retryable: true, retryAfterMs });
      if (status >= 500) return new AiError("unavailable", "Servizio OpenAI non disponibile al momento.", { httpStatus: 503, connectionStatus: "unavailable", retryable: true, retryAfterMs });
      return new AiError(code || "request_failed", "Richiesta non accettata da OpenAI.", { httpStatus: status >= 400 && status < 500 ? status : 502 });
  }
}

/** Rimuove dai testi qualsiasi cosa somigli a una credenziale (per log ed errori). */
export function redact(text: string): string {
  return text
    .replace(/\b(sk-[A-Za-z0-9_-]{4})[A-Za-z0-9_-]+/gu, "$1…")
    .replace(/\beyJ[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]*/gu, "[token]")
    .replace(/(id_token_hint|refresh_token|access_token|code_verifier|code|token)=([^&\s]+)/giu, "$1=[redatto]")
    .replace(/(Bearer\s+)[^\s"]+/giu, "$1[redatto]");
}

/**
 * Sprint 08 · errori di trasporto verso il provider, classificati per sicurezza del nuovo tentativo.
 * - `network`: la connessione non si è mai aperta (DNS, rifiuto, timeout di connessione): la richiesta non è partita,
 *   un nuovo tentativo limitato è sicuro.
 * - `network_ambiguous`: la connessione è caduta dopo l'apertura, prima della risposta: OpenAI potrebbe averla ricevuta.
 * - `stream_interrupted`: lo stream si è interrotto dopo la risposta iniziale: esito remoto non dimostrabile.
 * - `provider_timeout` / `stream_stalled`: nessuna risposta o nessun evento entro i tempi previsti.
 */
const connectPhaseCodes = new Set(["ECONNREFUSED", "ENOTFOUND", "EAI_AGAIN", "ENETUNREACH", "EHOSTUNREACH", "UND_ERR_CONNECT_TIMEOUT", "ERR_TLS_CERT_ALTNAME_INVALID", "CERT_HAS_EXPIRED"]);

function causeCode(error: unknown): string {
  let current: unknown = error;
  for (let depth = 0; depth < 4 && current && typeof current === "object"; depth++) {
    const record = current as { code?: unknown; cause?: unknown; errors?: unknown[] };
    if (typeof record.code === "string" && record.code !== "UND_ERR") return record.code;
    if (Array.isArray(record.errors) && record.errors[0]) { current = record.errors[0]; continue; }
    current = record.cause;
  }
  return "";
}

export function networkFailure(error: unknown): AiError {
  const code = causeCode(error);
  if (connectPhaseCodes.has(code)) {
    return new AiError("network", "OpenAI non raggiungibile. Verifica la connessione di rete.", { httpStatus: 503, connectionStatus: "unavailable", retryable: true });
  }
  return new AiError("network_ambiguous", "La connessione con OpenAI si è interrotta dopo l'invio: la richiesta potrebbe essere stata ricevuta. Controlla la cronologia prima di riprovare.", { httpStatus: 502, ambiguous: true });
}

export const streamInterrupted = () => new AiError("stream_interrupted", "La connessione con OpenAI si è interrotta durante la risposta: il testo ricevuto è conservato, l'esito remoto non è verificabile.", { httpStatus: 502, ambiguous: true });
export const providerTimeout = () => new AiError("provider_timeout", "OpenAI non ha risposto entro il tempo previsto: la richiesta potrebbe essere stata ricevuta. Nessun nuovo tentativo automatico.", { httpStatus: 504, ambiguous: true });
export const streamStalled = () => new AiError("stream_stalled", "Lo stream di OpenAI è fermo da troppo tempo: risposta interrotta, il testo ricevuto è conservato.", { httpStatus: 504, ambiguous: true });
