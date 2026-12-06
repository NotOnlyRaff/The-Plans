import type { AiError } from "../errors.js";
import { errorFromResponse, isAbort, responsesEvents, type ErrorMapper, type ProviderEvent } from "../responses.js";
import { backoffDelay, wait } from "./types.js";

/**
 * Invio con tentativi limitati: solo per errori dichiarati ritentabili (503 temporanei, 429 di frequenza) e solo
 * finché non è arrivato testo. Quota, billing, limiti d'uso e autorizzazioni non vengono mai ritentati.
 */
export async function* streamWithRetry(options: {
  send: (attempt: number) => Promise<Response>;
  map: ErrorMapper;
  signal: AbortSignal;
  maxRetries?: number;
  /** Chiamato una volta quando il token è stato rifiutato: se restituisce true si ritenta subito. */
  onAuthRejected?: (error: AiError) => Promise<boolean>;
  random?: () => number;
  /** Sprint 05.7 · rivalidazione locale prima di ogni tentativo (permessi, fonti, connessione, annullamento). */
  preflight?: () => Promise<void>;
}): AsyncGenerator<ProviderEvent> {
  const maxRetries = options.maxRetries ?? 2;
  let authRetried = false;
  for (let attempt = 0; ; attempt++) {
    let emitted = false;
    await options.preflight?.();
    try {
      const response = await options.send(attempt);
      if (!response.ok) throw await errorFromResponse(response, options.map);
      for await (const event of responsesEvents(response, options.map, options.signal)) {
        if (event.type === "delta") emitted = true;
        yield event;
      }
      return;
    } catch (error) {
      if (isAbort(error) || options.signal.aborted) throw error;
      const aiError = error as AiError;
      if (!aiError?.options) throw error;
      if (!emitted && aiError.options.authRejected && !authRetried && options.onAuthRejected) {
        authRetried = true;
        if (await options.onAuthRejected(aiError)) { attempt--; continue; }
      }
      if (emitted || !aiError.options.retryable || attempt >= maxRetries) throw error;
      await wait(backoffDelay(attempt, aiError.options.retryAfterMs, 8_000, options.random), options.signal);
    }
  }
}

/** fetch con segnale di annullamento; gli errori di rete diventano errori normalizzati senza dettagli interni. */
export async function guardedFetch(fetchImpl: (url: string, init?: RequestInit) => Promise<Response>, url: string, init: RequestInit, onNetworkError: () => AiError) {
  try {
    return await fetchImpl(url, init);
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") throw error;
    throw onNetworkError();
  }
}
