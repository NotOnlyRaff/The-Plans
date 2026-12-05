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
}

export interface OccurrencePatch {
  status?: OccurrenceStatus;
  scheduledDate?: string | null;
  scheduledTime?: string | null;
  notes?: string | null;
}

/** Sprint 03.4.3 · what to do with a future occurrence changed by hand that the new rule no longer generates. */
export type OccurrenceResolution = "keep" | "retire";

/** Sprint 03.4.3 · body of a whole-series edit: the rule plus version control and explicit choices. */
export interface RecurrenceRuleUpdate extends RecurrenceRuleInput {
  /** Version of the rule the editor was opened with; null when it showed no rule. */
  expectedVersion?: number | null;
  resolutions?: Record<string, OccurrenceResolution>;
}

export interface RecurrenceRuleState {
  rule: RecurrenceRule | null;
  version: number | null;
  /** First day governed by the current rule after a whole-series edit; earlier days keep the earlier rule. */
  effectiveFrom: string | null;
}

/** Body of a 409 on a whole-series edit that needs the user to choose. */
export interface RecurrenceConflict {
  message: string;
  code: "VERSION" | "OCCURRENCE_CHOICE";
  current?: RecurrenceRuleState;
  occurrences?: RecurrenceOccurrence[];
}

export interface OccurrencePatchRequest extends OccurrencePatch {
  /** Version of the occurrence the user acted on (0 when it only followed the rule). */
  expectedVersion?: number;
}
