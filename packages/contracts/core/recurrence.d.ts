export type RecurrenceKind = "once" | "daily" | "weekly" | "monthly" | "weekly-target";

export interface RecurrenceRuleInput {
  kind: RecurrenceKind;
  anchorDate: string;
  interval?: number;
  weekdays?: number[];
  timesPerWeek?: number;
  endDate?: string | null;
  maxOccurrences?: number | null;
  time?: string | null;
}

export interface RecurrenceRule {
  kind: RecurrenceKind;
  anchorDate: string;
  interval: number;
  weekdays: number[];
  timesPerWeek: number | null;
  endDate: string | null;
  maxOccurrences: number | null;
  time: string | null;
}

export type OccurrenceStatus = "pending" | "completed" | "skipped";

/** Sprint 09.1 · stato leggibile della singola seduta (distingue prevista, parziale, completata, non svolta e saltata). */
export type OccurrenceSessionState = "planned" | "partial" | "completed" | "missed" | "skipped";

export interface OccurrenceStepState {
  id: string;
  title: string;
  sortOrder: number;
  completed: boolean;
  completedAt: string | null;
}

export interface RecurrenceOccurrence {
  key: string;
  kind: "scheduled" | "weekly-target";
  originalDate: string | null;
  windowStart: string | null;
  windowEnd: string | null;
  slot: number | null;
  scheduledDate: string | null;
  scheduledTime: string | null;
  scheduledAt: string | null;
  status: OccurrenceStatus;
  completedAt: string | null;
  notes: string | null;
  overdue: boolean;
  /** Sprint 03.4.3 · version of the stored change of this occurrence; 0 while it only follows the rule. */
  version: number;
  /** Sprint 09.1 · stato derivato della seduta (es. Parziale · 3/7 o Non svolta). */
  sessionState?: OccurrenceSessionState;
  /** True quando la seduta è stata spostata o ripianificata su una data diversa dall'originale. */
  isRescheduled?: boolean;
  /** Istante di ripianificazione esplicita (se registrato). */
  rescheduledAt?: string | null;
  /** Numero di passi pertinenti a questa specifica seduta (snapshot o passi vigenti a quella data). */
  stepCount?: number;
  /** Passi completati in questa specifica seduta. */
  completedStepCount?: number;
  /** Elenco ordinato dei passi della seduta con esito indipendente per data. */
  steps?: OccurrenceStepState[];
  /** True quando la struttura dei passi della seduta è congelata nello storico. */
  snapshotLocked?: boolean;
}

export interface OccurrencePatch {
  status?: OccurrenceStatus;
  scheduledDate?: string | null;
  scheduledTime?: string | null;
  notes?: string | null;
}

/** Sprint 03.4.3 · what to do with a future occurrence changed by hand that the new rule no longer generates. */
export type OccurrenceResolution = "keep" | "retire";

/** Sprint 03.4.3 + 09.1 · body of a whole-series edit: rule + version control + explicit effectiveFrom + choices. */
export interface RecurrenceRuleUpdate extends RecurrenceRuleInput {
  /** Version of the rule the editor was opened with; null when it showed no rule. */
  expectedVersion?: number | null;
  /** Sprint 09.1 · giorno da cui applicare la nuova regola («Questa e le successive»); i giorni precedenti restano immutati. */
  effectiveFrom?: string | null;
  resolutions?: Record<string, OccurrenceResolution>;
}

export interface RecurrenceRuleState {
  rule: RecurrenceRule | null;
  version: number | null;
  /** First day governed by the current rule after a whole-series edit; earlier days keep the earlier rule. */
  effectiveFrom: string | null;
}

/** Body of a 409 on a recurrence or occurrence edit that needs the user to choose or resolve a collision. */
export interface RecurrenceConflict {
  message: string;
  code: "VERSION" | "OCCURRENCE_CHOICE" | "OCCURRENCE_COLLISION" | "OUTSIDE_SERIES";
  current?: RecurrenceRuleState;
  occurrences?: RecurrenceOccurrence[];
  conflictingKey?: string;
  conflictingDate?: string;
}

export interface OccurrencePatchRequest extends OccurrencePatch {
  /** Version of the occurrence the user acted on (0 when it only followed the rule). */
  expectedVersion?: number;
  /** Sprint 09.1 · true per recupero esplicito («Ripianifica») di una seduta trascorsa (anche oltre il termine serie). */
  reschedule?: boolean;
  /** Se false, rifiuta una data fuori dal periodo [anchorDate, endDate] con 409 OUTSIDE_SERIES. */
  allowOutsideRange?: boolean;
}

export interface OccurrenceStepPatchRequest {
  completed: boolean;
  expectedVersion?: number;
}

export interface RecurrencePreview {
  totalCount: number | null;
  firstDate: string | null;
  lastDate: string | null;
  dates: string[];
  truncated: boolean;
  summary: string;
}
