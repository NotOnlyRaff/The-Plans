/**
 * Sprint 05.3 · Agent Runtime, Tool Registry e Permission Engine di JARVIS (branch Agency).
 * Il modello non ha autorità sul database: legge solo tramite strumenti autorizzati e propone modifiche che il proprietario conferma.
 */
import type { AiMessage, AiProviderId } from "./ai.js";
import type { AgentProposal, ProposalSourceRef } from "./proposals.js";

/**
 * Sprint 05.7 · categorie di dati su cui il proprietario concede autorizzazioni persistenti.
 * I risultati degli strumenti e i frammenti del Context Engine seguono la categoria dei dati che contengono.
 */
export type AgentDataCategory = "missions" | "areas" | "calendar" | "history" | "imports" | "memory" | "conversations" | "strategy" | "economy"
  /** Sprint 07 · Personal Worlds (see docs/worlds/sprint-07-parallel-contract.md). `health` is the sensitive part of THE BODY. */
  | "body" | "health" | "academy" | "briefcase" | "break" | "cypher" | "mind";

/**
 * Sprint 05.7 · tre livelli distinti (personale: tutti disattivati di default; demo e test: attivi, dati fittizi e solo simulatore).
 * - `read.<categoria>`: JARVIS può consultare localmente quei dati (nessun invio).
 * - `share.<categoria>`: i dati consultati possono essere inviati alla connessione AI selezionata. Richiede anche `read.*`.
 * - `propose.*`: JARVIS può preparare proposte di modifica; ogni proposta concreta richiede comunque la conferma esplicita.
 * Il modello non può modificare le autorizzazioni: si cambiano solo dalla rotta locale del proprietario.
 */
export type AgentPermissionKey =
  | `read.${AgentDataCategory}`
  | `share.${AgentDataCategory}`
  | "propose.missions"
  | "propose.planning"
  | "propose.strategy"
  | "propose.economy"
  /** Sprint 07 · world proposals (kind `world`), one key per world. */
  | "propose.body"
  | "propose.academy" | "propose.briefcase" | "propose.break" | "propose.cypher" | "propose.mind";

/**
 * Sprint 06.5 · behaviours of the same JARVIS (not four agents). Observer, Advisor and Strategic Guardian never propose changes;
 * Architect may prepare proposals, which still need the owner's explicit confirmation.
 */
export type StrategicMode = "observer" | "advisor" | "architect" | "strategic-guardian";
/** Reasoning lenses applied inside one generation: never one model call per perspective. */
export type StrategicPerspective = "architect" | "analyst" | "strategist" | "red-team" | "opportunity-scout" | "mediator" | "advisor";
export interface StrategicRunOptions { mode: StrategicMode; perspectives?: StrategicPerspective[]; analysisId?: string | null }

export interface AgentPermission {
  permission: AgentPermissionKey;
  /** `null` = tutte le connessioni; altrimenti solo quella connessione (una concessione specifica prevale). */
  connectionId: string | null;
  granted: boolean;
  updatedAt: string | null;
}

export interface AgentPermissionsResponse {
  environment: import("../core/environment.js").DataEnvironment;
  defaults: Record<AgentPermissionKey, boolean>;
  grants: AgentPermission[];
  descriptions: Record<AgentPermissionKey, string>;
  /** Sprint 05.7 · etichette delle categorie per l'interfaccia. */
  categories: { id: AgentDataCategory; label: string; consumers: string[] }[];
}

/** Limiti applicativi di un'esecuzione. Raggiungerli produce uno stato esplicito, mai una prosecuzione automatica. */
export interface AgentLimits {
  maxGenerativeCalls: number;
  maxToolCalls: number;
  maxSteps: number;
  maxDurationMs: number;
  maxResultChars: number;
  /** Solo modalità API: costo stimato massimo per esecuzione (listino locale). `null` = nessun limite per esecuzione. */
  maxRunEstimatedCostUsd: number | null;
}

export type AgentRunStatus = "running" | "completed" | "limit_reached" | "failed" | "cancelled" | "timeout";

export interface AgentRun {
  id: string;
  conversationId: string | null;
  messageId: string | null;
  connectionId: string | null;
  provider: AiProviderId | null;
  model: string | null;
  status: AgentRunStatus;
  stopReason: string | null;
  generativeCalls: number;
  toolCalls: number;
  steps: number;
  limits: AgentLimits;
  contextMode: "context-engine" | "fallback-current-message";
  startedAt: string;
  endedAt: string | null;
}

export type AgentToolCategory = "read" | "propose" | "write" | "deterministic";

export interface AgentToolInfo {
  name: string;
  description: string;
  category: AgentToolCategory;
  permissions: AgentPermissionKey[];
  persistentEffects: "none" | "proposal-only" | "canonical-after-confirmation";
  requiresConfirmation: boolean;
  /** Il modello può richiederlo (le scritture canoniche non sono mai esposte al modello). */
  modelCallable: boolean;
  maxResults: number | null;
  parameters: Record<string, string>;
}

export interface AgentToolInvocation {
  id: string;
  runId: string;
  seq: number;
  tool: string;
  category: AgentToolCategory | "unknown";
  status: "completed" | "denied" | "invalid" | "failed" | "limit_reached";
  errorCode: string | null;
  resultChars: number;
  durationMs: number;
  createdAt: string;
}

/** Come il runtime parla con un provider: dichiarato, mai simulato. */
export interface AgentCapabilityProfile {
  provider: AiProviderId;
  /** Protocollo testuale di azioni JSON validate dal backend; nessun parametro `tools` inviato al provider. */
  toolCalling: "text-protocol" | "none";
  nativeFunctionCalling: false;
  structuredOutputs: false;
  /** Dimensione massima del contesto dichiarata dal provider, se nota. */
  contextWindowTokens: number | null;
  notes: string[];
}

/** Eventi SSE aggiuntivi e versionati (v1). Il client ignora i tipi sconosciuti; `activity` non è mai un'operazione conclusa. */
export type AgentStreamEvent =
  | { type: "activity"; v: 1; runId: string; kind: "context" | "tool" | "generation" | "limit"; status: "started" | "completed" | "denied" | "failed" | "limit_reached"; label: string; tool?: string }
  | { type: "sources"; v: 1; runId: string; sources: ProposalSourceRef[]; contextSources: { kind: string; id: string; revision: string | null }[] }
  | { type: "proposal"; v: 1; runId: string; proposal: Pick<AgentProposal, "id" | "kind" | "status" | "title" | "revision" | "hash" | "preview" | "expiresAt"> & { entities: string[] };
    /** Sprint 08.4 · revisione di una bozza: cosa è cambiato rispetto alla revisione precedente. */
    change?: import("./proposals.js").MissionDraftChange | null;
    /** Sprint 08.4 · bozza creata da un messaggio («crea le missioni»): esito verificato dal server. */
    result?: import("./proposals.js").ProposalApplyResult | null }
  | { type: "usage"; v: 1; runId: string; connectionId: string; callKind: "inference"; inputTokens: number | null; outputTokens: number | null; estimatedCostUsd: number | null; measured: boolean }
  | { type: "run"; v: 1; run: AgentRun; message: AiMessage | null }
  /** Sprint 09.4 · JARVIS ha chiesto una capacità non concessa: il riquadro della chat dice quale permesso manca e per quale account. */
  | { type: "permission_required"; v: 1; runId: string; need: AgentPermissionNeed };

/**
 * Sprint 09.4 · un permesso mancante incontrato da una risposta. Calcolato dal backend (registro degli strumenti e permessi
 * effettivi), mai dal testo del modello. `resolved` vale nella lettura successiva: true se ora tutto è concesso.
 */
export interface AgentPermissionNeed {
  runId: string;
  messageId: string | null;
  tool: string;
  /** Ciò che lo strumento permette di fare, in parole («preparare schede e sessioni di THE BODY»). */
  capability: string;
  missing: AgentPermissionKey[];
  connectionId: string | null;
  connectionLabel: string | null;
  /** Rifiuto per revoca durante la risposta (`permission_revoked`) invece che per permesso mai concesso. */
  revoked?: boolean;
  resolved?: boolean;
}

/** Sprint 09.4 · esiti per risposta di una conversazione (`GET /ai/conversations/:id/outcomes`). */
export interface AgentConversationOutcomes {
  conversationId: string;
  needs: AgentPermissionNeed[];
}

export interface AgentSettings {
  limits: AgentLimits;
  /** Proattività deterministica durante l'uso (briefing e situazioni calcolati localmente all'apertura). Disattivata di default. */
  proactiveOnOpen: boolean;
}

/* ---------- Proactive Intelligence (05.6): solo calcoli locali deterministici ---------- */

export type SituationKind =
  | "deadline_soon"
  | "overdue"
  | "calendar_conflict"
  | "frequency_incomplete"
  | "blocked"
  | "stalled_goal"
  | "sessions_today"
  | "availability"
  | "overload";

export interface Situation {
  /** Chiave stabile: lo stesso fatto produce la stessa chiave (usata per ignorare o sospendere). */
  key: string;
  kind: SituationKind;
  severity: "info" | "attention" | "warning";
  title: string;
  facts: string[];
  refs: ProposalSourceRef[];
  suggestion: { label: string; action: "planning-proposal" | "open-mission" | "open-calendar" | "none" } | null;
}

export interface DailyBriefing {
  date: string;
  timezone: "Europe/Rome";
  generatedAt: string;
  /** Impronta dei fatti: una sintesi in linguaggio naturale viene riusata finché i fatti non cambiano. */
  factsHash: string;
  sessions: { id: string; taskId: string | null; title: string; startsAt: string | null; endsAt: string | null; date: string | null; flexibility: string }[];
  events: { id: string; title: string; startsAt: string | null; endsAt: string | null; allDay: boolean; occupancy: "BUSY" | "INFO" | "REST" }[];
  deadlines: { taskId: string; title: string; dueOn: string | null; dueAt: string | null; status: string }[];
  overdue: { taskId: string; title: string; dueOn: string | null; dueAt: string | null }[];
  conflicts: { first: string; second: string }[];
  frequencies: { taskId: string; title: string; required: number; completed: number; planned: number; unplanned: number }[];
  /** Minuti liberi solo dentro le fasce di disponibilità dichiarate: un giorno vuoto non è considerato libero. */
  availableMinutes: number | null;
  occupiedMinutes: number;
  situations: Situation[];
  limitations: string[];
}

export interface WeeklySummary {
  weekStart: string;
  weekEnd: string;
  completed: { taskId: string; title: string; completedAt: string }[];
  activeCount: number;
  createdCount: number;
  sessions: { planned: number; completed: number; cancelled: number };
  /** Tempo pianificato (sessioni con orario), mai presentato come tempo effettivo. */
  plannedMinutesByArea: Record<string, number>;
  /** Tempo effettivo solo se registrato nelle missioni (`actualMinutes`), altrimenti null. */
  recordedActualMinutes: number | null;
  frequencies: { taskId: string; title: string; required: number; completed: number }[];
  conflicts: number;
  goals: { goalId: string; title: string; completedInWeek: number; active: number }[];
  limitations: string[];
}

export interface SuggestionState {
  key: string;
  status: "dismissed" | "snoozed";
  until: string | null;
}

export interface BriefingSynthesis {
  date: string;
  factsHash: string;
  text: string;
  connectionId: string;
  model: string;
  cached: boolean;
  createdAt: string;
}
