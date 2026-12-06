/**
 * Sprint 05.3 · Proposal Engine di JARVIS (branch Agency).
 * Una proposta descrive operazioni previste: non crea né modifica nulla finché il proprietario locale non la conferma
 * con un'azione esplicita (rotta dedicata con revisione e impronta esatte). Il testo di una conversazione non è mai una conferma.
 */

/** Stati condivisi con il branch Mind (contratto parallelo dello Sprint 05). */
export type ProposalStatus = "draft" | "awaiting_confirmation" | "applied" | "rejected" | "expired" | "failed";

export type ProposalKind = "missions" | "planning";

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
  }
  | {
    op: "update";
    id: string;
    /** Versione letta quando la proposta è stata costruita: diversa al momento della conferma = conflitto, nulla viene scritto. */
    expectedVersion: number;
    fields: ProposedMissionFields & { parentId?: string | null };
  }
  | { op: "addDependency"; task: string | ProposalRef; dependsOn: string | ProposalRef }
  | { op: "addChecklist"; task: string | ProposalRef; items: string[] };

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
  kind: "task" | "calendar" | "import_item" | "conversation_message" | "situation";
  id: string;
  revision: string | null;
  title: string | null;
}

export interface ProposalPreviewLine {
  /** Operazione leggibile, già risolta: «Crea “Ripasso analisi” sotto “Esame”». */
  text: string;
  entity: "task" | "dependency" | "checklist" | "schedule";
  targetId: string | null;
  ref: string | null;
}

export interface AgentProposal {
  id: string;
  environment: import("./environment.js").DataEnvironment;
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
}

export interface ProposalConfirmRequest {
  revision: number;
  hash: string;
  /** Chiave di idempotenza della conferma: ripetere la stessa conferma restituisce lo stesso esito. */
  confirmationKey: string;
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
