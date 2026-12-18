import { AiError, streamInterrupted } from "./errors.js";

/** Evento normalizzato prodotto da un provider durante lo stream. */
export type ProviderEvent =
  | { type: "delta"; text: string }
  | { type: "completed"; usage: TokenUsage | null; rateLimit: Record<string, string> | null };

export interface TokenUsage {
  inputTokens: number | null;
  outputTokens: number | null;
  cachedTokens: number | null;
  reasoningTokens: number | null;
}

export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

/**
 * Analizza un flusso text/event-stream: restituisce coppie evento/dati già decodificate.
 * Tollera blocchi spezzati fra chunk, più eventi nello stesso chunk e UTF-8 frammentato (TextDecoder in modalità stream).
 * Sprint 08 · un errore di lettura del socket diventa `stream_interrupted` (esito remoto incerto), mai un errore interno.
 * `onActivity` segnala ogni chunk ricevuto (timeout di inattività del chiamante).
 */
export async function* readSse(body: ReadableStream<Uint8Array>, signal?: AbortSignal, onActivity?: () => void): AsyncGenerator<{ event: string | null; data: string }> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  const onAbort = () => { void reader.cancel().catch(() => undefined); };
  signal?.addEventListener("abort", onAbort, { once: true });
  try {
    for (;;) {
      if (signal?.aborted) throw abortError();
      let chunk: ReadableStreamReadResult<Uint8Array>;
      try { chunk = await reader.read(); } catch (error) {
        if (signal?.aborted) throw abortError();
        if (error instanceof AiError) throw error;
        throw streamInterrupted();
      }
      const { value, done } = chunk;
      if (signal?.aborted) throw abortError();
      if (done) break;
      onActivity?.();
      buffer += decoder.decode(value, { stream: true }).replace(/\r\n?/gu, "\n");
      let index: number;
      while ((index = buffer.indexOf("\n\n")) >= 0) {
        const block = buffer.slice(0, index);
        buffer = buffer.slice(index + 2);
        const parsed = parseBlock(block);
        if (parsed) yield parsed;
      }
    }
    const tail = parseBlock((buffer + decoder.decode()).trim());
    if (tail) yield tail;
  } finally {
    signal?.removeEventListener("abort", onAbort);
    reader.releaseLock();
  }
}

function parseBlock(block: string) {
  if (!block) return null;
  let event: string | null = null;
  const data: string[] = [];
  for (const line of block.split("\n")) {
    if (line.startsWith(":")) continue;
    if (line.startsWith("event:")) event = line.slice(6).trim();
    else if (line.startsWith("data:")) data.push(line.slice(5).replace(/^ /u, ""));
  }
  return data.length ? { event, data: data.join("\n") } : null;
}

export function abortError() {
  return new AiError("cancelled", "Generazione annullata.", { httpStatus: 499 });
}

export function isAbort(error: unknown) {
  return error instanceof AiError ? error.code === "cancelled" : error instanceof Error && error.name === "AbortError";
}

/** Intestazioni x-ratelimit-* della Platform API (solo lettura, nessun valore sensibile). */
export function rateLimitHeaders(headers: Headers): Record<string, string> | null {
  const out: Record<string, string> = {};
  headers.forEach((value, name) => { if (name.toLowerCase().startsWith("x-ratelimit-")) out[name.toLowerCase()] = value; });
  return Object.keys(out).length ? out : null;
}

export function parseUsage(raw: unknown): TokenUsage | null {
  if (!raw || typeof raw !== "object") return null;
  const usage = raw as Record<string, unknown>;
  const num = (value: unknown) => typeof value === "number" && Number.isFinite(value) ? value : null;
  const details = (key: string, inner: string) => {
    const value = usage[key];
    return value && typeof value === "object" ? num((value as Record<string, unknown>)[inner]) : null;
  };
  return {
    inputTokens: num(usage.input_tokens),
    outputTokens: num(usage.output_tokens),
    cachedTokens: details("input_tokens_details", "cached_tokens"),
    reasoningTokens: details("output_tokens_details", "reasoning_tokens"),
  };
}

export type ErrorMapper = (code: string, status: number, retryAfterMs?: number) => AiError;

/** `Retry-After` in secondi o come data HTTP; `retry-after-ms` (OpenAI) se presente. Valori assenti o non validi → undefined. */
export function retryAfterMs(headers: Headers, now = Date.now()): number | undefined {
  const ms = Number(headers.get("retry-after-ms"));
  if (Number.isFinite(ms) && ms > 0) return ms;
  const raw = headers.get("retry-after");
  if (!raw) return undefined;
  const seconds = Number(raw);
  if (Number.isFinite(seconds)) return seconds > 0 ? seconds * 1000 : undefined;
  const at = Date.parse(raw);
  return Number.isFinite(at) && at > now ? at - now : undefined;
}

/** Legge il corpo di errore senza mai propagarlo: solo `error.code`/`error.type` servono alla mappatura. */
export async function errorFromResponse(response: Response, map: ErrorMapper): Promise<AiError> {
  let code = "";
  try {
    const body = await response.json() as { error?: { code?: unknown; type?: unknown } };
    const candidate = body?.error?.code ?? body?.error?.type;
    if (typeof candidate === "string") code = candidate;
  } catch { /* corpo non JSON, per esempio {"detail": ...} testuale */ }
  return map(code, response.status, retryAfterMs(response.headers));
}

/**
 * Consuma lo stream della Responses API. Successo solo con `response.completed`; `response.failed`,
 * `response.incomplete`, `error` o uno stream chiuso prima del completamento sono fallimenti.
 */
export async function* responsesEvents(response: Response, map: ErrorMapper, signal?: AbortSignal, onActivity?: () => void): AsyncGenerator<ProviderEvent> {
  if (!response.body) throw new AiError("stream_truncated", "Risposta di OpenAI senza contenuto.", { httpStatus: 502, ambiguous: true });
  const rateLimit = rateLimitHeaders(response.headers);
  for await (const { event, data } of readSse(response.body, signal, onActivity)) {
    if (data === "[DONE]") continue;
    let payload: Record<string, unknown>;
    try { payload = JSON.parse(data) as Record<string, unknown>; } catch { continue; }
    const type = (typeof payload.type === "string" ? payload.type : event) ?? "";
    if (type === "response.output_text.delta" && typeof payload.delta === "string") {
      yield { type: "delta", text: payload.delta };
    } else if (type === "response.completed") {
      const body = payload.response as Record<string, unknown> | undefined;
      yield { type: "completed", usage: parseUsage(body?.usage), rateLimit };
      return;
    } else if (type === "response.failed") {
      const body = payload.response as { error?: { code?: unknown } } | undefined;
      const code = typeof body?.error?.code === "string" ? body.error.code : "response_failed";
      const mapped = map(code, 500);
      throw new AiError(mapped.code === "unavailable" ? code : mapped.code, mapped.message, { ...mapped.options, retryable: false });
    } else if (type === "response.incomplete") {
      throw new AiError("incomplete", "La risposta di OpenAI è stata interrotta prima del completamento.", { httpStatus: 502 });
    } else if (type === "response.output_text.done" || type === "response.created" || type === "response.in_progress") {
      // Eventi noti senza testo nuovo: il testo resta provvisorio fino a response.completed.
      continue;
    } else if (type === "error") {
      const code = typeof payload.code === "string" ? payload.code
        : typeof (payload.error as { code?: unknown } | undefined)?.code === "string" ? (payload.error as { code: string }).code : "stream_error";
      const mapped = map(code, 500);
      throw new AiError(mapped.code === "unavailable" ? code : mapped.code, mapped.message, { ...mapped.options, retryable: false });
    }
  }
  // Socket chiusa senza evento terminale: esito remoto non dimostrabile.
  throw new AiError("stream_truncated", "Lo stream di OpenAI si è chiuso senza completamento.", { httpStatus: 502, ambiguous: true });
}
