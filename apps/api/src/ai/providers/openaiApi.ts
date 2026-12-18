import type { AiModel } from "@the-plan/contracts";
import { AiError, apiError } from "../errors.js";
import { describeModel } from "../models.js";
import type { FetchLike } from "../responses.js";
import { catalogFetch, guardedFetch, streamWithRetry } from "./http.js";
import { buildResponsesBody, type AiProvider, type ConnectionRecord, type StreamRequest } from "./types.js";

export interface ApiSecret {
  kind: "openai-api";
  apiKey: string;
  /** Admin key facoltativa, solo per leggere i costi registrati da OpenAI. */
  adminKey: string | null;
}

export interface ApiKeySource { apiSecret(connectionId: string): Promise<ApiSecret> }

const apiBase = "https://api.openai.com/v1";

/**
 * Platform API a consumo (chiave di progetto). Disattivata di default: va abilitata esplicitamente nelle impostazioni.
 * Nessun fallback automatico verso questa modalità.
 */
export class OpenAiApiProvider implements AiProvider {
  readonly id = "openai-api" as const;
  readonly label = "OpenAI API (a consumo)";
  // reasoning.effort è documentato per i modelli di ragionamento della Platform API: inviato solo se scelto esplicitamente.
  // Sprint 08 · unione dei livelli documentati; il Gateway invia solo quelli del modello scelto (src/ai/models.ts).
  readonly capabilities = { reasoningEfforts: ["none", "minimal", "low", "medium", "high", "xhigh", "max"], reportsTokenUsage: true, reportsRateLimitHeaders: true, billing: "openai-api-credit" } as const satisfies AiProvider["capabilities"];
  readonly allowedFields = ["model", "instructions", "input", "store", "stream", "reasoning"] as const;

  constructor(private readonly keys: ApiKeySource, private readonly fetchImpl: FetchLike = fetch) {}

  async listModels(connection: ConnectionRecord): Promise<AiModel[]> {
    const { apiKey } = await this.keys.apiSecret(connection.id);
    const response = await catalogFetch(this.fetchImpl, `${apiBase}/models`, { headers: { Authorization: `Bearer ${apiKey}`, Accept: "application/json" } });
    if (!response.ok) {
      const body = await response.json().catch(() => ({})) as { error?: { code?: string } };
      throw apiError(body.error?.code ?? "", response.status);
    }
    const body = await response.json() as { data?: { id?: string }[] };
    return (body.data ?? [])
      .filter((model): model is { id: string } => typeof model.id === "string")
      .map((model) => describeModel(this.id, { id: model.id, label: model.id }))
      .sort((a, b) => a.id.localeCompare(b.id));
  }

  async *stream(request: StreamRequest, signal: AbortSignal) {
    const body = JSON.stringify(buildResponsesBody(this, request));
    const { apiKey } = await this.keys.apiSecret(request.connection.id);
    yield* streamWithRetry({
      signal,
      preflight: request.preflight,
      map: apiError,
      maxRetries: 2,
      send: (_attempt, attemptSignal) => guardedFetch(this.fetchImpl, `${apiBase}/responses`, {
        method: "POST",
        headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json", Accept: "text/event-stream" },
        body,
        signal: attemptSignal,
      }),
    });
  }

  async getStatus(connection: ConnectionRecord) {
    return { status: connection.status, detail: null };
  }

  /** Costi registrati da OpenAI nel mese (Admin key, sola lettura). Non sono addebiti: OpenAI fattura separatamente. */
  async recordedCosts(connectionId: string, since: Date): Promise<number> {
    const { adminKey } = await this.keys.apiSecret(connectionId);
    if (!adminKey) throw new AiError("admin_key_missing", "Nessuna Admin key configurata per leggere i costi registrati.", { httpStatus: 400 });
    let total = 0;
    let page: string | null = null;
    for (let i = 0; i < 10; i++) {
      const url = new URL(`${apiBase}/organization/costs`);
      url.searchParams.set("start_time", String(Math.floor(since.getTime() / 1000)));
      url.searchParams.set("limit", "31");
      if (page) url.searchParams.set("page", page);
      const response = await catalogFetch(this.fetchImpl, url.toString(), { headers: { Authorization: `Bearer ${adminKey}`, Accept: "application/json" } });
      if (!response.ok) {
        const body = await response.json().catch(() => ({})) as { error?: { code?: string } };
        if (response.status === 401 || response.status === 403) throw new AiError("admin_key_rejected", "Admin key non accettata per la lettura dei costi.", { httpStatus: 400 });
        throw apiError(body.error?.code ?? "", response.status);
      }
      const body = await response.json() as { data?: { results?: { amount?: { value?: number } }[] }[]; has_more?: boolean; next_page?: string | null };
      for (const bucket of body.data ?? []) for (const result of bucket.results ?? []) total += Number(result.amount?.value ?? 0);
      if (!body.has_more || !body.next_page) break;
      page = body.next_page;
    }
    return Math.round(total * 1e6) / 1e6;
  }
}
