/**
 * Sprint 05.3 · Proposal Engine di JARVIS (branch Agency).
 * Una proposta descrive operazioni previste: non crea né modifica nulla finché il proprietario locale non la conferma
 * con un'azione esplicita (rotta dedicata con revisione e impronta esatte). Il testo di una conversazione non è mai una conferma.
 */

/** Stati condivisi con il branch Mind (contratto parallelo dello Sprint 05). */
export type ProposalStatus = "draft" | "awaiting_confirmation" | "applied" | "rejected" | "expired" | "failed";

export type ProposalKind = "missions" | "planning" | "strategy" | "world";

/**
 * Sprint 07 · proposal of a Personal World (contract: docs/worlds/sprint-07-parallel-contract.md).
 * The world module owns the operation schema, the preview and the apply step; the Proposal Engine owns hashing,
 * confirmation, idempotency, permission re-checks and the transaction.
 */
export interface WorldProposalPayload {
  worldId: string;
  operations: { op: string; [key: string]: unknown }[];
  /** Parts of the request that this world cannot apply, stated explicitly. */
  unsupported: string[];
  /** Sprint 09.5.A · THE BODY: la scheda proposta in forma leggibile (giorni, prescrizioni, esiti dei nomi). Solo presentazione. */
  body?: import("../worlds/world-body.js").BodyDraftView;
  /** Sprint 09.5.B · missioni di risparmio: saldo prima e dopo ogni operazione (solo presentazione). */
  savings?: import("../strategy/savings.js").SavingsDraftView;
}

/** Chi ha costruito la proposta. Il modello non può approvarla, qualunque sia l'origine. */
export type ProposalOrigin = "agent" | "suggestion" | "owner";

/** Riferimento temporaneo a una missione creata nella stessa proposta: `$` seguito da lettere, cifre, `-` o `_`. */
export type ProposalRef = `$${string}`;

/** Campi di una missione proponibili. Nessun completamento implicito: lo stato iniziale è solo TODO, IN_PROGRESS o WAITING. */
export interface ProposedMissionFields {
  title?: string;
  description?: string;
  notes?: string;
  areaId?: string | null;
  projectId?: string | null;
  goalId?: string | null;
  priority?: "CRITICAL" | "HIGH" | "MEDIUM" | "LOW";
  importance?: number | null;
  dueOn?: string | null;
  scheduledOn?: string | null;
  estimatedMinutes?: number | null;
  status?: "TODO" | "IN_PROGRESS" | "WAITING" | "BLOCKED" | "COMPLETED" | "CANCELLED";
}

export type MissionOperation =
  | {
    op: "create";
    ref: ProposalRef;
    fields: ProposedMissionFields & { title: string };
    parentId?: string | null;
    parentRef?: ProposalRef;
    checklist?: string[];
    /**
     * Sprint 08.4 · il mondo (`areaId`) è un'ipotesi di JARVIS, da mostrare come tale e facilmente correggibile.
     * Solo presentazione: non è un campo della missione e non viene salvato.
     */
    areaAssumed?: boolean;
  }
  | {
    op: "update";
    id: string;
    /** Versione letta quando la proposta è stata costruita: diversa al momento della conferma = conflitto, nulla viene scritto. */
    expectedVersion: number;
    fields: ProposedMissionFields & { parentId?: string | null };
  }
  | { op: "addDependency"; task: string | ProposalRef; dependsOn: string | ProposalRef }
  | { op: "addChecklist"; task: string | ProposalRef; items: string[] }
  | {
    op: "setRecurrence";
    task: string | ProposalRef;
    rule: import("../core/recurrence.js").RecurrenceRuleInput;
    effectiveFrom?: string | null;
    expectedVersion?: number | null;
  }
  | {
    op: "patchOccurrence";
    task: string;
    occurrenceKey: string;
    patch: import("../core/recurrence.js").OccurrencePatch;
    expectedVersion?: number;
    reschedule?: boolean;
  };

/**
 * Sprint 06.5 · strategic operations. Each one reuses the canonical write service of its entity and runs in the
 * confirmation transaction. No deletion, no actual economic movement (only planned or estimated flows), no payment.
 */
export type StrategyGoalFields = { title?: string; status?: "PLANNED" | "ACTIVE" | "PAUSED" | "COMPLETED"; targetDate?: string | null; horizon?: "SHORT" | "MEDIUM" | "LONG" | null; areaIds?: string[] };
export type StrategyOperation =
  | { op: "goal.create"; ref: ProposalRef; fields: StrategyGoalFields & { title: string } }
  | { op: "goal.update"; goalId: string; expectedRevision: string; fields: StrategyGoalFields; reason?: string; direction?: boolean }
  | { op: "relation.create"; from: string | ProposalRef; to: string | ProposalRef; kind: "dependency" | "synergy" | "conflict" | "shared-resource" | "consequence"; note?: string }
  | { op: "indicator.create"; goal: string | ProposalRef; title: string; data: Record<string, unknown> }
  | { op: "season.create"; title: string; data: Record<string, unknown> }
  | { op: "review-plan.create"; title: string; data: Record<string, unknown> }
  | { op: "project.create" | "milestone.create"; areaId: string; data: Record<string, unknown> }
  | { op: "mission.create"; ref: ProposalRef; fields: ProposedMissionFields & { title: string }; goal?: string | ProposalRef }
  | { op: "economic.planned-flow"; data: Record<string, unknown> };
export interface StrategyProposalPayload {
  operations: StrategyOperation[];
  /** Scenario version the proposal derives from: a newer version or changed sources make the proposal stale. */
  scenario: { id: string; version: number } | null;
  analysisId: string | null;
  /** Parts of the scenario or request that cannot be applied by this engine, stated explicitly. */
  unsupported: string[];
  /** For each operation, the indexes of the operations it depends on ($ref). A partial selection must include them. */
  dependencies: number[][];
}

export interface PlanningProposalItem {
  taskId: string;
  title: string;
  startsAt: string;
  endsAt: string;
  occurrenceKey?: string;
  /** Alternativa a una sessione esistente: stesso ID e versione attesa. */
  blockId?: string;
  version?: number;
  reason: string;
}

export interface PlanningProposalPayload {
  from: string;
  to: string;
  pause: number;
  maxDailyMinutes: number | null;
  rescheduleId: string | null;
  /** Impronta dei dati temporali usata dalla conferma transazionale dello Smart Planning (Sprint 04). */
  snapshot: string;
  items: PlanningProposalItem[];
  excluded: { taskId: string; title: string; reason: string }[];
}

/** Fonte di una proposta: entità realmente lette o sorgenti importate. */
export interface ProposalSourceRef {
  kind: "task" | "calendar" | "import_item" | "conversation_message" | "situation" | "strategic_record" | "goal" | "world_record";
  id: string;
  revision: string | null;
  title: string | null;
}

/** Sprint 09.4 · una modifica leggibile: `before`/`after` null = «nessuno». Uguali = campo invariato. */
export interface ProposalFieldChange {
  field: string;
  label: string;
  before: string | null;
  after: string | null;
}

export interface ProposalPreviewLine {
  /** Operazione leggibile, già risolta: «Crea “Ripasso analisi” sotto “Esame”». */
  text: string;
  entity: "task" | "dependency" | "checklist" | "schedule" | "recurrence" | "occurrence" | "goal" | "relation" | "indicator" | "season" | "review-plan" | "project" | "milestone" | "economic" | "world";
  /** Sprint 06.5 · value before the change, when the entity exists. */
  before?: string | null;
  /**
   * Sprint 09.4 · modifiche campo per campo con il valore attuale e quello proposto, già in italiano
   * («Scadenza: 12 mar 2026 → 20 mar 2026»). Presente per modifiche, ricorrenze e singole sedute. Solo presentazione.
   */
  changes?: ProposalFieldChange[];
  targetId: string | null;
  ref: string | null;
}

export interface AgentProposal {
  id: string;
  environment: import("../core/environment.js").DataEnvironment;
  origin: ProposalOrigin;
  kind: ProposalKind;
  status: ProposalStatus;
  title: string;
  /** Motivazione sintetica basata su fatti (scritta dal modello o dal motore deterministico). */
  rationale: string;
  revision: number;
  /** SHA-256 del contenuto normalizzato: la conferma deve citarlo. */
  hash: string;
  operations: MissionOperation[] | null;
  planning: PlanningProposalPayload | null;
  strategy: StrategyProposalPayload | null;
  /** Sprint 07 · Personal World proposal payload (kind `world`). */
  world: WorldProposalPayload | null;
  preview: ProposalPreviewLine[];
  sources: ProposalSourceRef[];
  conflicts: string[];
  conversationId: string | null;
  runId: string | null;
  expiresAt: string | null;
  createdAt: string;
  updatedAt: string;
  decidedAt: string | null;
  result: ProposalApplyResult | null;
  error: { code: string; message: string } | null;
  /**
   * Sprint 08.4 · risposta della conversazione accanto alla quale mostrare la bozza: quella che ha prodotto la revisione
   * corrente o, se creata con un messaggio («crea le missioni»), la risposta a quel messaggio. Solo presentazione.
   */
  anchorMessageId?: string | null;
}

/** Sprint 08.4 · differenza leggibile fra due revisioni di una bozza di missioni (calcolata dal server). */
export interface MissionDraftChange {
  fromRevision: number;
  toRevision: number;
  added: string[];
  removed: string[];
  renamed: { from: string; to: string }[];
  changed: string[];
  /** Una frase breve: «Rimossa «Definire contenuti» · Modificata «Realizzare il sito»». */
  summary: string;
}

/** Sprint 08.4 · bozza mostrata nella chat al momento dell'invio: lega «crea le missioni» alla revisione vista. */
export interface ShownMissionDraft {
  proposalId: string;
  revision: number;
  hash: string;
}

export interface ProposalConfirmRequest {
  revision: number;
  hash: string;
  /** Chiave di idempotenza della conferma: ripetere la stessa conferma restituisce lo stesso esito. */
  confirmationKey: string;
  /** Sprint 06.5 · strategic proposals only: indexes of the operations to apply (partial application). Omitted = all. */
  selected?: number[];
}

export interface ProposalApplyResult {
  operationId: string;
  appliedAt: string;
  /** Riferimenti temporanei risolti dal backend: `$ref` → ID reale creato. */
  refs: Record<string, string>;
  created: string[];
  updated: string[];
  dependencies: { taskId: string; dependsOn: string }[];
  checklistItems: string[];
  schedules: { id: string; version: number }[];
  /** Sprint 06.5 · strategic proposals: what was really applied and what was left out by the owner's selection. */
  strategy?: { applied: number[]; skipped: number[]; records: { op: string; id: string }[] };
  /** Sprint 07 · world proposals: records written by the world module. */
  world?: { worldId: string; records: { op: string; id: string }[] };
  /** Annullamento: non esiste un undo universale; le modifiche si correggono con le funzioni ordinarie. */
  undo: "not_supported";
}

/** Evento di applicazione: distinto dalla proposta. */
export interface AgentOperation {
  id: string;
  proposalId: string;
  proposalRevision: number;
  proposalHash: string;
  status: "applied" | "failed";
  result: ProposalApplyResult | null;
  error: { code: string; message: string } | null;
  createdAt: string;
}
