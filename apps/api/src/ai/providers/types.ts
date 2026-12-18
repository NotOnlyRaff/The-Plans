import type { AiConnectionStatus, AiModel, AiProviderCapabilities, AiProviderId, AiReasoningEffort } from "@the-plan/contracts";
import { AiError } from "../errors.js";
import type { ProviderEvent } from "../responses.js";

/** Riga di `ai_connections` vista dal Gateway (solo metadati, nessun segreto). */
export interface ConnectionRecord {
  id: string;
  provider: AiProviderId;
  label: string;
  status: AiConnectionStatus;
  planUsageAuthorized: boolean;
  accountSubject: string | null;
}

export interface ChatTurn {
  role: "user" | "assistant";
  content: string;
}

export interface StreamRequest {
  connection: ConnectionRecord;
  model: string;
  /** Persona JARVIS: inviata solo come `instructions`, mai come messaggio role=system. */
  instructions: string;
  /** Turni selezionati dal Context Engine (mai la cronologia completa). */
  input: ChatTurn[];
  reasoningEffort?: AiReasoningEffort | null;
  /** Sprint 05.7 · verifica locale eseguita subito prima di ogni invio (anche dei nuovi tentativi); se fallisce non parte nulla. */
  preflight?: () => Promise<void>;
}

/** Interfaccia minima di un provider (FASE A): capacità dichiarate, modelli, stream, stato. */
export interface AiProvider {
  readonly id: AiProviderId;
  readonly label: string;
  readonly capabilities: Omit<AiProviderCapabilities, "reasoningEfforts"> & { readonly reasoningEfforts: readonly AiReasoningEffort[] };
  /** Campi ammessi nel corpo della richiesta: il Gateway non invia mai altro. */
  readonly allowedFields: readonly string[];
  listModels(connection: ConnectionRecord): Promise<AiModel[]>;
  stream(request: StreamRequest, signal: AbortSignal): AsyncIterable<ProviderEvent>;
  getStatus(connection: ConnectionRecord): Promise<{ status: AiConnectionStatus; detail: string | null }>;
}

/** Campi della Responses API mai inviati in modalità piano ChatGPT (preview-limitations). */
export const planForbiddenFields = [
  "background", "conversation", "max_output_tokens", "max_tool_calls", "metadata", "moderation", "multi_agent", "prompt",
  "prompt_cache_retention", "safety_identifier", "temperature", "top_logprobs", "top_p", "truncation", "user", "previous_response_id",
] as const;

/**
 * Costruisce il corpo della Responses API a partire dalle capacità del provider, mai da un superset di parametri.
 * `store:false` e `stream:true` sempre; cronologia in `input`; persona in `instructions`.
 */
export function buildResponsesBody(provider: Pick<AiProvider, "capabilities" | "allowedFields">, request: StreamRequest) {
  const body: Record<string, unknown> = {
    model: request.model,
    instructions: request.instructions,
    input: request.input.map((turn) => ({ role: turn.role, content: turn.content })),
    store: false,
    stream: true,
  };
  if (request.reasoningEffort) {
    if (!provider.capabilities.reasoningEfforts.includes(request.reasoningEffort)) {
      throw new AiError("unsupported_parameter", "Il livello di ragionamento scelto non è supportato da questa modalità.", { httpStatus: 400 });
    }
    body.reasoning = { effort: request.reasoningEffort };
  }
  for (const key of Object.keys(body)) {
    if (!provider.allowedFields.includes(key)) throw new AiError("unsupported_parameter", `Parametro non ammesso: ${key}.`, { httpStatus: 400 });
  }
  if (request.input.some((turn) => (turn.role as string) === "system")) {
    throw new AiError("unsupported_parameter", "I messaggi di sistema non sono ammessi.", { httpStatus: 400 });
  }
  return body;
}

/** Attesa interrompibile. */
export function wait(ms: number, signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    if (signal.aborted) return reject(new AiError("cancelled", "Generazione annullata.", { httpStatus: 499 }));
    const timer = setTimeout(() => { signal.removeEventListener("abort", onAbort); resolve(); }, ms);
    const onAbort = () => { clearTimeout(timer); reject(new AiError("cancelled", "Generazione annullata.", { httpStatus: 499 })); };
    signal.addEventListener("abort", onAbort, { once: true });
  });
}

/**
 * Backoff limitato con jitter: al massimo `maxRetries` tentativi aggiuntivi e mai oltre `capMs` per attesa.
 * Sprint 08 · un `Retry-After` del provider non viene mai accorciato dal jitter (solo allungato fino al 20%, entro il limite).
 */
export function backoffDelay(attempt: number, retryAfterMs: number | undefined, capMs = 8_000, random = Math.random) {
  if (retryAfterMs !== undefined) return Math.min(capMs, Math.round(retryAfterMs * (1 + random() * 0.2)));
  return Math.min(capMs, Math.round(1_000 * 2 ** attempt * (0.8 + random() * 0.4)));
}
