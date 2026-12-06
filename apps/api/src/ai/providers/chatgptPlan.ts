import type { AiModel } from "@the-plan/contracts";
import { AiError, planError } from "../errors.js";
import type { FetchLike } from "../responses.js";
import { guardedFetch, streamWithRetry } from "./http.js";
import { buildResponsesBody, type AiProvider, type ConnectionRecord, type StreamRequest } from "./types.js";

export interface PlanCredentials {
  /** Token di accesso valido; rinnova se scade a breve. `force` impone un refresh (dopo un 401). */
  accessToken(connectionId: string, options?: { force?: boolean }): Promise<string>;
}

const apiBase = "https://api.openai.com/v1";

const unreachable = () => new AiError("network", "OpenAI non raggiungibile. Verifica la connessione di rete.", { httpStatus: 503, connectionStatus: "unavailable", retryable: true });

/**
 * Modalità preferenziale: abbonamento ChatGPT tramite Sign in with ChatGPT.
 * Solo `GET /v1/models` e `POST /v1/responses` su api.openai.com: mai backend-api di ChatGPT, cookie o token di Codex.
 */
export class ChatGptPlanProvider implements AiProvider {
  readonly id = "openai-chatgpt-plan" as const;
  readonly label = "Abbonamento ChatGPT";
  // Reasoning effort non documentato per questa modalità: mai esposto né inviato.
  readonly capabilities = { reasoningEfforts: [], reportsTokenUsage: false, reportsRateLimitHeaders: false, billing: "chatgpt-subscription" } as const;
  readonly allowedFields = ["model", "instructions", "input", "store", "stream"] as const;

  constructor(private readonly credentials: PlanCredentials, private readonly fetchImpl: FetchLike = fetch) {}

  private assertAuthorized(connection: ConnectionRecord) {
    if (!connection.planUsageAuthorized) {
      throw new AiError("plan_not_authorized", "Utilizzo del piano non autorizzato: l'accesso non ha concesso chatgpt.tokens.use.direct.", { httpStatus: 403, connectionStatus: "plan_not_authorized" });
    }
  }

  async listModels(connection: ConnectionRecord): Promise<AiModel[]> {
    this.assertAuthorized(connection);
    const request = async (force: boolean) => guardedFetch(this.fetchImpl, `${apiBase}/models`, {
      headers: { Authorization: `Bearer ${await this.credentials.accessToken(connection.id, { force })}`, Accept: "application/json" },
    }, unreachable);
    let response = await request(false);
    if (response.status === 401) response = await request(true);
    if (!response.ok) {
      const body = await response.json().catch(() => ({})) as { error?: { code?: string } };
      throw planError(body.error?.code ?? "", response.status);
    }
    const body = await response.json() as { models?: { slug?: string; display_name?: string; visibility?: string }[] };
    // Ordine del server conservato; solo i modelli visibili in elenco.
    return (body.models ?? [])
      .filter((model) => model.visibility === "list" && typeof model.slug === "string")
      .map((model) => ({ id: model.slug!, label: model.display_name || model.slug! }));
  }

  async *stream(request: StreamRequest, signal: AbortSignal) {
    this.assertAuthorized(request.connection);
    const body = JSON.stringify(buildResponsesBody(this, request));
    let force = false;
    yield* streamWithRetry({
      signal,
      preflight: request.preflight,
      map: planError,
      maxRetries: 2,
      onAuthRejected: async () => { force = true; return true; },
      send: async () => {
        const token = await this.credentials.accessToken(request.connection.id, { force });
        force = false;
        return guardedFetch(this.fetchImpl, `${apiBase}/responses`, {
          method: "POST",
          headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", Accept: "text/event-stream" },
          body,
          signal,
        }, unreachable);
      },
    });
  }

  async getStatus(connection: ConnectionRecord) {
    return { status: connection.status, detail: null };
  }
}
