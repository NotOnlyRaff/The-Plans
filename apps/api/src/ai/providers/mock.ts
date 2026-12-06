import type { AiModel } from "@the-plan/contracts";
import { AiError, planError } from "../errors.js";
import { streamWithRetry } from "./http.js";
import { buildResponsesBody, planForbiddenFields, type AiProvider, type ConnectionRecord, type StreamRequest } from "./types.js";

/**
 * Simulatore SOLO per test e Demo Universe: nessuna rete, nessuna AI reale, nessun costo.
 * Produce eventi nel formato SSE della Responses API, così il Gateway percorre lo stesso codice dei provider reali.
 * Comandi nel testo dell'ultimo messaggio: #mock:limit, #mock:auth, #mock:expire, #mock:unavailable, #mock:truncate,
 * #mock:incomplete, #mock:slow, #mock:fail-after-text.
 */
export class MockProvider implements AiProvider {
  readonly id = "mock" as const;
  readonly label = "Simulatore di test · nessuna AI reale";
  readonly capabilities = { reasoningEfforts: [], reportsTokenUsage: true, reportsRateLimitHeaders: false, billing: "none" } as const;
  // Stesse restrizioni della modalità piano: il simulatore verifica che il Gateway non invii mai campi non ammessi.
  readonly allowedFields = ["model", "instructions", "input", "store", "stream"] as const;
  readonly bodies: Record<string, unknown>[] = [];
  models: AiModel[] = [{ id: "mock-bilanciato", label: "Mock bilanciato" }, { id: "mock-rapido", label: "Mock rapido" }];
  delayMs = 15;
  /** Sprint 05.3 · risposte predefinite (test): ciascuna chiamata ne consuma una, spezzata in frammenti di 7 caratteri. */
  readonly script: string[] = [];
  /** Sprint 05.7 · richieste HTTP simulate effettivamente partite (tentativi inclusi): misura, non stima, delle chiamate. */
  requests = 0;
  /** Sprint 05.7 · i prossimi N tentativi falliscono con un 503 ritentabile (verifica della rivalidazione prima del nuovo tentativo). */
  failNextAttempts = 0;
  /** Sprint 05.7 · hook di test eseguito a ogni tentativo partito. */
  onSend: ((attempt: number) => Promise<void>) | null = null;

  async listModels(connection: ConnectionRecord): Promise<AiModel[]> {
    if (connection.status === "credentials_expired") throw new AiError("credentials_expired", "Credenziali scadute: ricollega l'account.", { httpStatus: 401, connectionStatus: "credentials_expired" });
    return this.models;
  }

  async *stream(request: StreamRequest, signal: AbortSignal) {
    const body = buildResponsesBody(this, request);
    for (const field of planForbiddenFields) if (field in body) throw new AiError("unsupported_parameter", `Campo vietato: ${field}`, { httpStatus: 400 });
    this.bodies.push(body);
    const last = [...request.input].reverse().find((turn) => turn.role === "user")?.content ?? "";
    const command = /#mock:([a-z-]+)/u.exec(last)?.[1] ?? "";
    if (command === "expire") throw new AiError("refresh_token_expired", "Credenziali scadute: ricollega l'account ChatGPT.", { httpStatus: 401, connectionStatus: "credentials_expired" });
    if (!this.models.some((model) => model.id === request.model)) throw planError("model_not_found", 404);
    const scripted = this.script.shift();
    const words = scripted !== undefined
      ? Array.from({ length: Math.ceil(scripted.length / 7) }, (_, i) => scripted.slice(i * 7, i * 7 + 7))
      : `Risposta simulata (mock) a: ${last.replace(/#mock:[a-z-]+/gu, "").trim() || "messaggio vuoto"}`.split(" ");
    const slow = command === "slow";
    const total = slow ? words.concat(Array.from({ length: 60 }, (_, i) => `parola${i}`)) : words;
    const delay = slow ? 120 : this.delayMs;
    yield* streamWithRetry({
      signal,
      preflight: request.preflight,
      map: planError,
      maxRetries: 1,
      random: () => 0,
      send: async (attempt) => {
        this.requests++;
        await this.onSend?.(attempt);
        if (this.failNextAttempts > 0) { this.failNextAttempts--; return json(503, { error: { code: "subscription_sharing_user_unavailable" } }); }
        if (command === "limit") return json(429, { error: { code: "subscription_sharing_usage_limit_exceeded" } });
        if (command === "auth") return json(401, { error: { code: "subscription_sharing_invalid_user" } });
        if (command === "unavailable") return json(503, { error: { code: "subscription_sharing_user_unavailable" } });
        const encoder = new TextEncoder();
        const stream = new ReadableStream<Uint8Array>({
          async start(controller) {
            const send = (payload: object) => controller.enqueue(encoder.encode(`event: ${(payload as { type: string }).type}\ndata: ${JSON.stringify(payload)}\n\n`));
            send({ type: "response.created" });
            for (let i = 0; i < total.length; i++) {
              if (signal.aborted) { controller.close(); return; }
              send({ type: "response.output_text.delta", delta: (i && scripted === undefined ? " " : "") + total[i] });
              await new Promise((resolve) => setTimeout(resolve, delay));
              if (command === "fail-after-text" && i === 3) { send({ type: "response.failed", response: { error: { code: "subscription_sharing_usage_limit_exceeded" } } }); controller.close(); return; }
              if (command === "truncate" && i === 3) { controller.close(); return; }
              if (command === "incomplete" && i === 3) { send({ type: "response.incomplete", response: {} }); controller.close(); return; }
            }
            const input = request.input.reduce((sum, turn) => sum + turn.content.split(/\s+/u).length, 0) + request.instructions.split(/\s+/u).length;
            send({ type: "response.completed", response: { usage: { input_tokens: input, output_tokens: total.length } } });
            controller.close();
          },
        });
        return new Response(stream, { status: 200, headers: { "Content-Type": "text/event-stream" } });
      },
    });
  }

  async getStatus(connection: ConnectionRecord) {
    return { status: connection.status, detail: "Simulatore: nessuna richiesta reale." };
  }
}

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}
