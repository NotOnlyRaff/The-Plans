/**
 * Sprint 05.1 · JARVIS Intelligence Foundation.
 * Contratti tra console Jarvis (browser) e AI Gateway (API locale). Nessun segreto attraversa questi tipi:
 * token, chiavi e ID token restano nel vault del backend.
 */

/** `mock` esiste solo nei test e nel Demo Universe, ed è sempre etichettato come tale. */
export type AiProviderId = "openai-chatgpt-plan" | "openai-api" | "mock";

export type AiConnectionStatus =
  | "not_connected"
  | "authenticating"
  | "connected"
  | "plan_not_authorized"
  | "credentials_expired"
  | "limit_reached"
  | "unavailable"
  | "error";

export type AiMode = "rapida" | "bilanciata" | "approfondita";

/**
 * Sprint 08 · valori di `reasoning.effort` della Responses API (developers.openai.com/api/docs/guides/reasoning, 2026-12).
 * Ogni modello ne supporta un sottoinsieme: il Gateway invia solo i livelli dichiarati per la coppia connessione·modello.
 */
export type AiReasoningEffort = "none" | "minimal" | "low" | "medium" | "high" | "xhigh" | "max";

export interface AiProviderCapabilities {
  /** Livelli di reasoning effort documentati e quindi inviabili; vuoto = parametro mai inviato. */
  reasoningEfforts: AiReasoningEffort[];
  /** Il provider restituisce `usage` con i token nel completamento. */
  reportsTokenUsage: boolean;
  /** Intestazioni x-ratelimit-* presenti nelle risposte. */
  reportsRateLimitHeaders: boolean;
  /** Etichetta per l'interfaccia: chi paga il consumo. */
  billing: "chatgpt-subscription" | "openai-api-credit" | "none";
}

export interface AiProviderInfo {
  id: AiProviderId;
  label: string;
  enabled: boolean;
  /** Spiega perché il provider non è disponibile (per esempio disattivato di default). */
  disabledReason?: string;
  capabilities: AiProviderCapabilities;
}

export interface AiModeBinding {
  model: string | null;
  reasoningEffort?: AiReasoningEffort | null;
}

export interface AiConnection {
  id: string;
  provider: AiProviderId;
  label: string;
  /** Email mostrata (dall'ID token verificato); null per API e mock. */
  accountEmail: string | null;
  status: AiConnectionStatus;
  statusDetail: string | null;
  scopes: string[];
  planUsageAuthorized: boolean;
  active: boolean;
  /** Per la modalità API: ultime 4 cifre della chiave, mai la chiave intera. */
  keyHint: string | null;
  hasAdminKey: boolean;
  modes: Record<AiMode, AiModeBinding>;
  createdAt: string;
  updatedAt: string;
  lastUsedAt: string | null;
}

export interface AiModel {
  id: string;
  label: string;
  /** Sprint 08 · livelli di ragionamento inviabili per questa coppia connessione·modello; vuoto = parametro mai inviato. */
  reasoningEfforts?: AiReasoningEffort[];
  /** Sprint 08 · fascia documentata dal provider (solo informativa, mai una scelta automatica). */
  tier?: "flagship" | "balanced" | "fast" | "efficient" | null;
  /** Sprint 08 · profilo per cui il modello è un candidato documentato, se presente nel catalogo della connessione. */
  suggestedFor?: AiMode[];
}

export interface AiModelList {
  connectionId: string;
  models: AiModel[];
  fetchedAt: string;
  /** Elenco servito dalla cache della connessione (nessuna chiamata al provider). */
  cached?: boolean;
}

export interface AiStatusResponse {
  environment: import("../core/environment.js").DataEnvironment;
  providers: AiProviderInfo[];
  activeConnectionId: string | null;
  connections: AiConnection[];
  /** Conversazioni con una generazione in corso. */
  generating: string[];
}

export interface AiAuthAttempt {
  id: string;
  connectionId: string;
  state: "waiting" | "completed" | "failed" | "expired";
  /** Pagina locale che reindirizza al consenso OpenAI (l'URL completo resta nel backend). */
  startPath: string;
  message: string | null;
  redirectUri: string;
}

export type AiMessageStatus = "pending" | "streaming" | "completed" | "partial" | "failed" | "cancelled";

export interface AiMessage {
  id: string;
  conversationId: string;
  role: "user" | "assistant";
  content: string;
  status: AiMessageStatus;
  connectionId: string | null;
  connectionLabel: string | null;
  provider: AiProviderId | null;
  model: string | null;
  mode: AiMode | null;
  /** Sprint 08 · livello di ragionamento fissato all'invio (null = parametro non inviato). */
  reasoningEffort?: AiReasoningEffort | null;
  errorCode: string | null;
  errorMessage: string | null;
  createdAt: string;
  completedAt: string | null;
}

export interface AiConversationSummary {
  connectionId?: string | null;
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  messageCount: number;
  generating: boolean;
}

export interface AiConversation extends AiConversationSummary {
  messages: AiMessage[];
  /** Sprint 08 · con `?limit=`: esistono messaggi precedenti a quelli restituiti (`?before=<id>` per caricarli). */
  hasEarlier?: boolean;
}

export interface AiSendRequest {
  content: string;
  /** Generata dal client per ogni messaggio: un secondo invio con la stessa chiave non duplica nulla. */
  idempotencyKey: string;
  connectionId?: string;
  /** Reject a binding changed since the user chose it. */
  model?: string;
  mode?: AiMode;
  /** Sprint 08 · livello mostrato all'utente: se il profilo è cambiato nel frattempo l'invio è un conflitto (`model_changed`). */
  reasoningEffort?: AiReasoningEffort | null;
  /** Sprint 06.5 · JARVIS Strategic Advisor mode and perspectives for this message (same conversation engine). */
  strategic?: import("./agent.js").StrategicRunOptions;
  /**
   * Sprint 08.4 · bozze di missioni confermabili che la chat mostrava quando l'utente ha scritto (al massimo 5).
   * Solo un nuovo messaggio scritto nel composer le porta: «crea le missioni» applica esattamente quella revisione.
   */
  shownDrafts?: import("./proposals.js").ShownMissionDraft[];
}

/**
 * Eventi SSE di `POST /ai/conversations/:id/messages`.
 * Sprint 08 · la stessa `idempotencyKey` con lo stesso contenuto riproduce l'invio già accettato (`replayed: true`) e termina
 * con lo stato persistito: `done`/`error` se concluso, `in_progress` se la generazione prosegue (il client riconcilia dalla
 * cronologia, nessun secondo stream). La stessa chiave con un contenuto diverso è un conflitto `idempotency_conflict`.
 */
export type AiStreamEvent =
  | { type: "accepted"; userMessage: AiMessage; assistantMessage: AiMessage; replayed?: boolean }
  | { type: "delta"; text: string }
  | { type: "done"; message: AiMessage; timings?: AiRunTimings }
  | { type: "in_progress"; message: AiMessage }
  | { type: "error"; message: AiMessage | null; code: string; text: string; timings?: AiRunTimings };

/**
 * Sprint 08 · tempi dell'esecuzione misurati dall'API in millisecondi dalla ricezione dell'invio (solo numeri, nessun
 * contenuto). `null` se la fase non è avvenuta (per esempio nessun testo prima dell'errore).
 */
export interface AiRunTimings {
  acceptedMs: number;
  providerStartMs: number | null;
  /** Sprint 08.4 · tempo trascorso nel provider (somma dei passaggi generativi), distinto dal resto. */
  providerMs?: number | null;
  /** Sprint 08.4 · validazione e anteprima delle bozze (esecuzione di prova con rollback). */
  previewMs?: number | null;
  /** Sprint 08.4 · applicazione sul database di una bozza confermata nella chat. */
  applyMs?: number | null;
  firstDeltaMs: number | null;
  terminalMs: number;
}

/** Sprint 08 · selezione corrente restituita con un conflitto `model_changed` (409). */
export interface AiSelection {
  connectionId: string;
  label: string;
  provider: AiProviderId;
  mode: AiMode;
  model: string | null;
  reasoningEffort: AiReasoningEffort | null;
}

/** Sprint 08 · `POST /ai/conversations/:id/abort`: senza identificatori interrompe la generazione della conversazione (compatibilità). */
export interface AiAbortRequest {
  /** Risposta da interrompere: una richiesta tardiva non ferma un'esecuzione successiva. */
  messageId?: string;
  /** Invio da interrompere quando l'ID della risposta non è ancora noto. */
  idempotencyKey?: string;
}

export interface AiAbortResult {
  aborted: boolean;
  /** stopping = arresto locale avviato; not_running = nessuna esecuzione con quell'identità; already_finished = già conclusa. */
  state: "stopping" | "not_running" | "already_finished";
}

export interface AiPersona {
  name: string;
  instructions: string;
  updatedAt: string | null;
  isDefault: boolean;
}

export interface AiPriceEntry {
  /** USD per 1M token. */
  input: number;
  output: number;
  cachedInput?: number;
}

export interface AiPriceList {
  /** Data del listino inserita dall'utente: le stime valgono solo rispetto a questa data. */
  updatedOn: string | null;
  currency: "USD";
  models: Record<string, AiPriceEntry>;
}

export interface AiLimits {
  warnRequestsPerDay: number | null;
  maxRequestsPerDay: number | null;
  warnTokensPerMonth: number | null;
  maxTokensPerMonth: number | null;
  warnEstimatedCostPerMonth: number | null;
  maxEstimatedCostPerMonth: number | null;
}

export interface AiSettings {
  openaiApiEnabled: boolean;
  priceList: AiPriceList;
  limits: Record<string, AiLimits>;
}

export interface AiUsageRow {
  id: string;
  createdAt: string;
  connectionId: string | null;
  connectionLabel: string | null;
  provider: AiProviderId;
  model: string | null;
  outcome: string;
  /** Misurato: token restituiti da OpenAI in `usage` (null se non forniti). */
  inputTokens: number | null;
  outputTokens: number | null;
  /** Stima locale da listino configurato. */
  estimatedCostUsd: number | null;
}

export interface AiUsageConnectionSummary {
  connectionId: string;
  label: string;
  provider: AiProviderId;
  billing: AiProviderCapabilities["billing"];
  requestsToday: number;
  requestsMonth: number;
  /** Misurati. */
  inputTokensMonth: number;
  outputTokensMonth: number;
  /** Stimato (listino locale); null se il listino non copre i modelli usati. */
  estimatedCostMonthUsd: number | null;
  /** Costo registrato da OpenAI (solo via Admin key facoltativa); null = non disponibile. */
  recordedCostMonthUsd: number | null;
  recordedCostCheckedAt: string | null;
  limits: AiLimits;
  warnings: string[];
  blocked: string | null;
  rateLimit: Record<string, string> | null;
}

export interface AiUsageResponse {
  connections: AiUsageConnectionSummary[];
  recent: AiUsageRow[];
  priceListUpdatedOn: string | null;
  /** Voci non disponibili tramite API pubbliche: sempre con link alla pagina OpenAI. */
  unavailable: { label: string; link: string }[];
}
