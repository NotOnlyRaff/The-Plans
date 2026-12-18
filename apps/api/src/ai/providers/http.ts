import { AiError, networkFailure, providerTimeout, streamStalled } from "../errors.js";
import { abortError, errorFromResponse, isAbort, responsesEvents, type ErrorMapper, type ProviderEvent } from "../responses.js";
import { backoffDelay, wait } from "./types.js";

/** Sprint 08 · tempi del trasporto verso il provider (sovrascrivibili nei test). */
export const transportTimeouts = {
  /** Dalla partenza della richiesta alle intestazioni della risposta (accettazione iniziale). */
  responseMs: 45_000,
  /** Massimo silenzio fra due chunk dello stream (i modelli con ragionamento lungo possono tacere a lungo). */
  idleMs: 120_000,
  /** Attesa massima rispettata per un `Retry-After`: oltre, nessun nuovo tentativo automatico. */
  maxRetryWaitMs: 8_000,
};

/**
 * Invio con tentativi limitati: solo per errori dichiarati ritentabili e sicuri (503 temporanei, 429 di frequenza, connessione mai
 * aperta) e solo finché non è arrivato testo. Quota, billing, limiti d'uso, autorizzazioni ed esiti ambigui (connessione caduta
 * dopo l'invio, timeout di risposta, stream interrotto) non vengono mai ritentati: OpenAI potrebbe aver ricevuto la richiesta.
 * `Retry-After` è rispettato; se supera `maxRetryWaitMs` l'errore torna all'utente invece di riprovare prima del dovuto.
 */
export async function* streamWithRetry(options: {
  /** Ogni tentativo riceve il proprio segnale: annullamento dell'utente o timeout del trasporto. */
  send: (attempt: number, signal: AbortSignal) => Promise<Response>;
  map: ErrorMapper;
  signal: AbortSignal;
  maxRetries?: number;
  /** Chiamato una volta quando il token è stato rifiutato: se restituisce true si ritenta subito. */
  onAuthRejected?: (error: AiError) => Promise<boolean>;
  random?: () => number;
  /** Sprint 05.7 · rivalidazione locale prima di ogni tentativo (permessi, fonti, connessione, annullamento). */
  preflight?: () => Promise<void>;
  timeouts?: Partial<typeof transportTimeouts>;
}): AsyncGenerator<ProviderEvent> {
  const maxRetries = options.maxRetries ?? 2;
  const limits = { ...transportTimeouts, ...options.timeouts };
  let authRetried = false;
  for (let attempt = 0; ; attempt++) {
    let emitted = false;
    await options.preflight?.();
    const local = new AbortController();
    let expired: AiError | null = null;
    let timer: NodeJS.Timeout | undefined;
    const arm = (ms: number, error: () => AiError) => {
      clearTimeout(timer);
      timer = setTimeout(() => { expired = error(); local.abort(); }, ms);
      timer.unref?.();
    };
    const signal = AbortSignal.any([options.signal, local.signal]);
    try {
      arm(limits.responseMs, providerTimeout);
      const response = await options.send(attempt, signal);
      if (!response.ok) { clearTimeout(timer); throw await errorFromResponse(response, options.map); }
      arm(limits.idleMs, streamStalled);
      for await (const event of responsesEvents(response, options.map, signal, () => arm(limits.idleMs, streamStalled))) {
        if (event.type === "delta") emitted = true;
        yield event;
      }
      return;
    } catch (error) {
      if (options.signal.aborted) throw isAbort(error) ? error : abortError();
      if (expired) throw expired;
      if (isAbort(error)) throw error;
      const aiError = error as AiError;
      if (!aiError?.options) throw error;
      if (!emitted && aiError.options.authRejected && !authRetried && options.onAuthRejected) {
        authRetried = true;
        if (await options.onAuthRejected(aiError)) { attempt--; continue; }
      }
      if (emitted || aiError.options.ambiguous || !aiError.options.retryable || attempt >= maxRetries) throw error;
      if (aiError.options.retryAfterMs !== undefined && aiError.options.retryAfterMs > limits.maxRetryWaitMs) throw error;
      await wait(backoffDelay(attempt, aiError.options.retryAfterMs, limits.maxRetryWaitMs, options.random), options.signal);
    } finally {
      clearTimeout(timer);
    }
  }
}

/**
 * fetch con segnale di annullamento; gli errori di rete diventano errori normalizzati senza dettagli interni.
 * Sprint 08 · distingue la connessione mai aperta (ritentabile) dalla connessione caduta dopo l'invio (ambigua).
 */
export async function guardedFetch(fetchImpl: (url: string, init?: RequestInit) => Promise<Response>, url: string, init: RequestInit) {
  try {
    return await fetchImpl(url, init);
  } catch (error) {
    if (init.signal?.aborted || (error instanceof Error && error.name === "AbortError")) throw error;
    throw networkFailure(error);
  }
}

/** Sprint 08 · tempo massimo per il catalogo dei modelli e le altre letture di metadati. */
export const catalogTimeoutMs = 15_000;

/** Lettura di metadati (catalogo, costi) con un tempo massimo: oltre, il catalogo risulta non raggiungibile, non vuoto. */
export async function catalogFetch(fetchImpl: (url: string, init?: RequestInit) => Promise<Response>, url: string, init: RequestInit = {}) {
  const signal = AbortSignal.timeout(catalogTimeoutMs);
  try {
    return await guardedFetch(fetchImpl, url, { ...init, signal });
  } catch (error) {
    if (signal.aborted) throw new AiError("catalog_timeout", "Catalogo dei modelli non raggiungibile entro il tempo previsto. Riprova con «Aggiorna».", { httpStatus: 504, connectionStatus: "unavailable" });
    if (error instanceof AiError && error.code === "network_ambiguous") {
      // Una lettura non ha effetti remoti: la connessione caduta equivale a un catalogo non raggiungibile.
      throw new AiError("network", "OpenAI non raggiungibile. Verifica la connessione di rete.", { httpStatus: 503, connectionStatus: "unavailable", retryable: true });
    }
    throw error;
  }
}
