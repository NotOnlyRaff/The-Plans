import { describe, expect, it } from "vitest";
import { AiError, apiError, networkFailure, planError } from "../../src/ai/errors.js";
import { describeModel, effortsFor } from "../../src/ai/models.js";
import { streamWithRetry } from "../../src/ai/providers/http.js";
import { OpenAiApiProvider } from "../../src/ai/providers/openaiApi.js";
import { readSse, responsesEvents, retryAfterMs, type ProviderEvent } from "../../src/ai/responses.js";
import { completedText, fakeFetch, jsonResponse, sseResponse } from "../ai-support.js";

/** Sprint 08 · caso 4 della ricognizione: rifiuto esplicito del provider ≠ connessione caduta dopo un possibile invio. */
async function collect<T>(iterable: AsyncIterable<T>) {
  const out: T[] = [];
  for await (const item of iterable) out.push(item);
  return out;
}
async function failure(run: () => Promise<unknown>, seen: ProviderEvent[] = []) {
  try { await run(); } catch (error) { return error as AiError; }
  throw new Error(`atteso un errore, ricevuti ${seen.length} eventi`);
}
/** Un chunk per lettura; alla fine chiude oppure fa fallire la socket (dopo aver consegnato i chunk precedenti). */
function chunks(parts: (string | Uint8Array)[], end: "close" | "error" = "close") {
  const encoder = new TextEncoder();
  const queue = parts.map((part) => typeof part === "string" ? encoder.encode(part) : part);
  return new ReadableStream<Uint8Array>({
    pull(controller) {
      const next = queue.shift();
      if (next) controller.enqueue(next);
      else if (end === "close") controller.close();
      else controller.error(new TypeError("terminated"));
    },
  }, { highWaterMark: 0 });
}
const networkError = (code: string) => Object.assign(new TypeError("fetch failed"), { cause: Object.assign(new Error(code), { code }) });

describe("SSE dal provider", () => {
  it("ricompone frame spezzati, UTF-8 frammentato, più eventi per chunk, CRLF ed eventi sconosciuti", async () => {
    const encoded = new TextEncoder().encode(`data: {"type":"response.output_text.delta","delta":"città è"}\r\n\r\n`);
    const cut = encoded.indexOf(0xc3) + 1; // a metà del carattere «à»
    const stream = chunks([
      encoded.slice(0, cut), encoded.slice(cut),
      `event: response.reasoning\ndata: {"type":"response.reasoning_summary.delta"}\n\ndata: {"type":"response.output_text.delta","delta":" ok"}\n\n`,
      `: commento\n\ndata: {"type":"response.completed","response":{"usage":{"input_tokens":3,"output_tokens":2}}}\n\n`,
    ]);
    const events = await collect(responsesEvents(new Response(stream), planError));
    expect(events.filter((e) => e.type === "delta").map((e) => (e as { text: string }).text).join("")).toBe("città è ok");
    expect(events.at(-1)).toMatchObject({ type: "completed", usage: { inputTokens: 3, outputTokens: 2 } });
  });

  it("socket chiusa con errore dopo il testo → stream_interrupted ambiguo, testo già consegnato", async () => {
    const seen: ProviderEvent[] = [];
    const error = await failure(async () => {
      for await (const event of responsesEvents(new Response(chunks([`data: {"type":"response.output_text.delta","delta":"Mezza"}\n\n`], "error")), planError)) seen.push(event);
    }, seen);
    expect(seen).toEqual([{ type: "delta", text: "Mezza" }]);
    expect(error).toMatchObject({ code: "stream_interrupted", options: { ambiguous: true } });
  });

  it("chiusura senza evento terminale → stream_truncated ambiguo", async () => {
    const error = await failure(() => collect(readSse(chunks([`data: {}\n\n`]))).then(() => collect(responsesEvents(new Response(chunks([`data: {"type":"response.created"}\n\n`])), planError))));
    expect(error).toMatchObject({ code: "stream_truncated", options: { ambiguous: true } });
  });

  it("Retry-After in secondi, data HTTP o retry-after-ms", () => {
    expect(retryAfterMs(new Headers({ "retry-after": "2" }))).toBe(2000);
    expect(retryAfterMs(new Headers({ "retry-after-ms": "350" }))).toBe(350);
    const now = Date.parse("2026-12-18T10:00:00Z");
    expect(retryAfterMs(new Headers({ "retry-after": "Fri, 18 Dec 2026 10:00:05 GMT" }), now)).toBe(5000);
    expect(retryAfterMs(new Headers({ "retry-after": "boh" }))).toBeUndefined();
  });
});

describe("Tentativi del trasporto", () => {
  const signal = new AbortController().signal;
  const base = { signal, map: apiError, random: () => 0, timeouts: { responseMs: 200, idleMs: 200, maxRetryWaitMs: 100 } };

  it("connessione mai aperta (ECONNREFUSED): la richiesta non è partita, un nuovo tentativo è sicuro", async () => {
    let calls = 0;
    const events = await collect(streamWithRetry({ ...base, send: async () => { if (++calls === 1) throw networkFailure(networkError("ECONNREFUSED")); return sseResponse(completedText("ok")); } }));
    expect(calls).toBe(2);
    expect(events.at(-1)).toMatchObject({ type: "completed" });
  });

  it("connessione caduta dopo l'invio (ECONNRESET): nessun nuovo tentativo, esito ambiguo", async () => {
    let calls = 0;
    const error = await failure(() => collect(streamWithRetry({ ...base, send: async () => { calls++; throw networkFailure(networkError("ECONNRESET")); } })));
    expect(calls).toBe(1);
    expect(error).toMatchObject({ code: "network_ambiguous", options: { ambiguous: true } });
  });

  it("stream interrotto prima del testo: nessun nuovo tentativo (potrebbe essere stato accettato)", async () => {
    let calls = 0;
    const error = await failure(() => collect(streamWithRetry({ ...base, send: async () => { calls++; return new Response(chunks([`data: {"type":"response.created"}\n\n`], "error")); } })));
    expect(calls).toBe(1);
    expect(error.code).toBe("stream_interrupted");
  });

  it("nessuna risposta entro il tempo previsto → provider_timeout, nessun nuovo tentativo", async () => {
    let calls = 0;
    const error = await failure(() => collect(streamWithRetry({ ...base, send: (_attempt, attemptSignal) => { calls++; return new Promise<Response>((_resolve, reject) => attemptSignal.addEventListener("abort", () => reject(Object.assign(new Error("aborted"), { name: "AbortError" })))); } })));
    expect(calls).toBe(1);
    expect(error).toMatchObject({ code: "provider_timeout", options: { ambiguous: true } });
  });

  it("stream fermo dopo l'apertura → stream_stalled", async () => {
    const error = await failure(() => collect(streamWithRetry({ ...base, send: async (_attempt, attemptSignal) => new Response(new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new TextEncoder().encode(`data: {"type":"response.created"}\n\n`));
        attemptSignal.addEventListener("abort", () => controller.close());
      },
    })) })));
    expect(error.code).toBe("stream_stalled");
  });

  it("rispetta Retry-After entro il limite; oltre il limite restituisce l'errore invece di anticipare", async () => {
    let calls = 0;
    const started = Date.now();
    await collect(streamWithRetry({ ...base, send: async () => (++calls === 1 ? jsonResponse(429, { error: { code: "rate_limit_exceeded" } }, { "retry-after-ms": "60" }) : sseResponse(completedText("ok"))) }));
    expect(calls).toBe(2);
    expect(Date.now() - started).toBeGreaterThanOrEqual(55);
    calls = 0;
    const error = await failure(() => collect(streamWithRetry({ ...base, send: async () => { calls++; return jsonResponse(429, { error: { code: "rate_limit_exceeded" } }, { "retry-after": "30" }); } })));
    expect(calls).toBe(1);
    expect(error).toMatchObject({ code: "rate_limit_exceeded", options: { retryAfterMs: 30_000 } });
  });

  it("quota esaurita, autenticazione e modello rimosso non vengono ritentati", async () => {
    for (const [status, code, expected] of [[429, "insufficient_quota", "insufficient_quota"], [401, "invalid_api_key", "invalid_api_key"], [404, "model_not_found", "model_unavailable"]] as const) {
      let calls = 0;
      const error = await failure(() => collect(streamWithRetry({ ...base, send: async () => { calls++; return jsonResponse(status, { error: { code } }); } })));
      expect([calls, error.code]).toEqual([1, expected]);
    }
  });

  it("un errore dopo il testo non viene ritentato e conserva lo stato parziale a valle", async () => {
    let calls = 0;
    const seen: ProviderEvent[] = [];
    const error = await failure(async () => {
      for await (const event of streamWithRetry({ ...base, send: async () => { calls++; return new Response(chunks([`data: {"type":"response.output_text.delta","delta":"Testo"}\n\n`, `data: {"type":"error","code":"server_error"}\n\n`])); } })) seen.push(event);
    }, seen);
    expect(calls).toBe(1);
    expect(seen).toEqual([{ type: "delta", text: "Testo" }]);
    expect(error.options.retryable).toBe(false);
  });
});

describe("Capacità per modello", () => {
  it("livelli di ragionamento solo dove documentati, mai per ChatGPT o modelli sconosciuti", () => {
    expect(describeModel("openai-api", { id: "gpt-6.3-astra", label: "x" })).toMatchObject({ tier: "flagship", reasoningEfforts: ["low", "medium", "high", "xhigh", "max"], suggestedFor: ["approfondita"] });
    expect(describeModel("openai-api", { id: "gpt-6.1-terra-2026-11-20", label: "x" }).reasoningEfforts).toContain("none");
    expect(describeModel("openai-api", { id: "gpt-6.2-sol", label: "x" }).reasoningEfforts).not.toContain("none");
    expect(describeModel("openai-api", { id: "modello-futuro", label: "x" })).toMatchObject({ reasoningEfforts: [], tier: null });
    expect(describeModel("openai-chatgpt-plan", { id: "gpt-6.3-astra", label: "x" })).toMatchObject({ reasoningEfforts: [], tier: "flagship" });
    expect(effortsFor([describeModel("mock", { id: "mock-ragionamento", label: "x" })], "mock-ragionamento")).toEqual(["low", "medium", "high"]);
  });

  it("il catalogo OpenAI API riporta capacità e la richiesta invia solo il livello scelto", async () => {
    const { impl, calls } = fakeFetch((call) => call.url.endsWith("/models") ? jsonResponse(200, { data: [{ id: "gpt-6.2-sol" }, { id: "text-embedding-x" }] }) : sseResponse(completedText("ok")));
    const api = new OpenAiApiProvider({ apiSecret: async () => ({ kind: "openai-api", apiKey: "sk-test-000000000000000000000", adminKey: null }) }, impl);
    const models = await api.listModels({ id: "c", provider: "openai-api", label: "x", status: "connected", planUsageAuthorized: false, accountSubject: null });
    expect(models.find((m) => m.id === "gpt-6.2-sol")?.reasoningEfforts).toEqual(["low", "medium", "high", "xhigh", "max"]);
    await collect(api.stream({ connection: { id: "c", provider: "openai-api", label: "x", status: "connected", planUsageAuthorized: false, accountSubject: null }, model: "gpt-6.2-sol", instructions: "i", input: [{ role: "user", content: "Ciao" }], reasoningEffort: "xhigh" }, new AbortController().signal));
    expect(JSON.parse(calls.at(-1)!.body)).toMatchObject({ model: "gpt-6.2-sol", reasoning: { effort: "xhigh" }, store: false, stream: true });
  });
});
