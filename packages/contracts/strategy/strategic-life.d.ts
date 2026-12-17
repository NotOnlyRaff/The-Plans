import type { ConditionStatus, DecisionCondition, DecisionOperator, DecisionRef } from "./decision-lab.js";
import type { GoalRelationKind, StrategicRecord } from "./strategic.js";

/**
 * Sprint 06.4 · Strategic Life Management.
 * Typed contracts for goals history, relations, indicators, seasons, reviews and signals.
 * They are read-only views of canonical PostgreSQL records. The future JARVIS Strategic Advisor (06.5)
 * consumes them through `readStrategicLife`; nothing here applies a change to the real plan.
 */

/** Distinguishes what an indicator value means. A completed mission is never an achieved result by itself. */
export type IndicatorEvidence = "actual" | "planned" | "estimate" | "hypothesis" | "missing";
export type IndicatorNature = "activity" | "result";
export type IndicatorMode = "quantitative" | "qualitative" | "milestones" | "frequency";
export interface IndicatorThreshold { operator: DecisionOperator; value: number; response: string }
export interface IndicatorReading {
  mode: IndicatorMode; nature: IndicatorNature; evidence: IndicatorEvidence; leading: boolean;
  measuredAt: string | null; every: "week" | "month" | null;
  unit?: string; initial?: number; current?: number; target?: number; observation?: string;
  thresholds: IndicatorThreshold[]; note: string;
}
export interface IndicatorStatus {
  id: string; goalId: string; goalTitle: string; goalTargetDate: string | null; goalStatus: string; title: string; version: number;
  mode: IndicatorMode; nature: IndicatorNature; evidence: IndicatorEvidence; leading: boolean;
  unit: string | null; initial: number | null; current: number | null; target: number | null; observation: string | null;
  /** Distance still to cover, not a score. Null when the value or the target is unknown. */
  remaining: number | null; reached: boolean | null;
  measuredAt: string | null; every: "week" | "month" | null; nextExpected: string | null; stale: boolean | null;
  thresholds: (IndicatorThreshold & { status: ConditionStatus })[];
  goalOverdue: boolean;
  measurements: number;
  /** Milestones and frequencies come from canonical missions and milestones, not from this record. */
  derived: { completed: number; total: number } | null;
}

export type GoalEventAction =
  | "created" | "updated" | "rescheduled" | "suspended" | "reactivated" | "completed" | "archived" | "restored" | "direction-changed";
export interface StrategicEvent {
  id: string; subjectKind: "goal" | "relation"; subjectId: string; action: string;
  detail: Record<string, unknown>; createdAt: string;
}
export interface GoalRelation { from: string; to: string; kind: GoalRelationKind; note: string; updatedAt: string }
export type RelationIssueCode = "archived-reference" | "dependency-cycle" | "conflicting-pair" | "delayed-prerequisite" | "inactive-prerequisite" | "orphan";
export interface RelationIssue { code: RelationIssueCode; from: string; to: string; kind: GoalRelationKind; message: string }

export type SeasonMode = "Focus" | "Balance" | "Growth" | "Recovery" | "Transition" | "Custom";
export type SeasonMetric =
  | "time-free-minutes" | "time-occupied-minutes" | "time-conflicts" | "time-rest-overlap"
  | "frequency-shortfalls" | "economic-minimum-eur" | "economic-closing-eur";
export interface SeasonRule {
  id: string; title: string; role: "minimum" | "limit" | "qualitative"; domain: "time" | "economy" | "frequency" | "qualitative";
  metric: SeasonMetric | null; operator: DecisionOperator | null; value: number | null; note: string;
}
export interface SeasonData {
  from: string; to: string; mode: SeasonMode;
  /** Free text kept for qualitative information that cannot be formalised. */
  priorities: string; resources: string; availability: string; constraints: string; observations: string;
  focusAreas: string[];
  priorityOrder: { kind: "area" | "goal"; id: string; rank: number }[];
  goalIds: string[]; indicatorIds: string[];
  resourcesAvailable: { weeklyMinutes: number | null; monthlyBudgetEur: number | null; note: string };
  desiredFrequencies: { id: string; title: string; goalId: string | null; areaId: string | null; times: number; per: "week" | "month" }[];
  rules: SeasonRule[];
  reevaluation: DecisionCondition[];
}
export interface SeasonRuleResult { rule: SeasonRule; status: ConditionStatus | "manual"; observed: number | null }
/** Desired (configuration), planned (calendar and projections) and observed (completed) are kept apart. */
export interface SeasonSituation {
  seasonId: string; version: number; from: string; to: string; clipped: boolean; generatedAt: string;
  desired: { mode: SeasonMode; focusAreas: string[]; weeklyMinutes: number | null; monthlyBudgetEur: number | null; frequencies: SeasonData["desiredFrequencies"] };
  planned: { occupiedMinutes: number; plannedMinutes: number; declaredMinutes: number | null; freeMinutes: number | null; overlapMinutes: number;
    frequencies: { title: string; required: number; planned: number }[] } | null;
  observed: { completedScheduledMinutes: number; frequencies: { title: string; required: number; completed: number }[] } | null;
  economy: { minimumEur: number | null; closingEur: number | null; firstBelowReserve: string | null } | null;
  rules: SeasonRuleResult[];
  reevaluation: { condition: DecisionCondition; status: ConditionStatus; observed: number | string | boolean | null }[];
  incompatibilities: string[];
  unavailable: string[];
}

export type ReviewCadence = "Settimanale" | "Mensile" | "Trimestrale" | "Semestrale" | "Annuale" | "Personalizzata" | "Straordinaria";
export type ReviewOrigin = "manual" | "periodic" | "adaptive";
export interface ReviewPlanData {
  cadence: Exclude<ReviewCadence, "Straordinaria">; intervalDays: number | null; anchor: string;
  periodic: boolean; adaptive: boolean; note: string;
}
export type SignalStatus = "open" | "snoozed" | "dismissed" | "cleared" | "reviewed";
export interface StrategicSignal {
  id: string; key: string; origin: "periodic" | "adaptive" | "checkpoint";
  subjectKind: string; subjectId: string | null; title: string; reason: string; evidence: Record<string, unknown>;
  status: SignalStatus; seenCount: number; firstSeenAt: string; lastSeenAt: string; snoozedUntil: string | null;
  handledAt: string | null; reviewId: string | null; version: number;
}
export interface SignalEvaluation {
  evaluatedAt: string; open: StrategicSignal[]; snoozed: number; dismissed: number;
  /** Conditions that could not be evaluated. They are neither met nor unmet. */
  unevaluable: { source: string; title: string; reason: string }[];
  skipped: string[];
}

export interface ReviewSnapshot {
  version: 1; capturedAt: string; period: { from: string; to: string };
  goals: { id: string; title: string; status: string; targetDate: string | null; areaIds: string[] }[];
  goalsTruncated: boolean;
  time: { from: string; to: string; occupied: number; free: number | null; declared: number | null; overlap: number; completedScheduled: number } | { unavailable: string };
  economy: { from: string; to: string; minimumEur: number | null; closingEur: number | null; firstBelowReserve: string | null } | { unavailable: string };
  indicators: { id: string; goalId: string; title: string; mode: IndicatorMode; nature: IndicatorNature; evidence: IndicatorEvidence;
    current: number | null; target: number | null; unit: string | null; observation: string | null; measuredAt: string | null; reached: boolean | null }[];
  season: { id: string; version: number; title: string; mode: SeasonMode; from: string; to: string; rules: { title: string; status: string }[] } | null;
  decisions: { id: string; version: number; title: string; date: string; decision: string }[];
  dossiers: { id: string; version: number; title: string; conditions: { title: string; status: ConditionStatus }[] }[];
  scenarios: { id: string; version: number; title: string }[];
  risks: { dossierId: string; title: string; status: string; impact: string; checkpoint: string | null }[];
  triggered: { source: string; title: string; detail: string }[];
  signals: { key: string; title: string; reason: string }[];
}
export interface ReviewDiff {
  previous: { id: string; version: number; date: string } | null;
  goals: { added: string[]; removed: string[]; changed: { title: string; from: string; to: string }[] };
  indicators: { title: string; from: number | string | null; to: number | string | null }[];
  newDecisions: string[]; newSignals: string[]; clearedSignals: string[];
  economyClosingEur: { from: number | null; to: number | null } | null;
  freeMinutes: { from: number | null; to: number | null } | null;
}
export interface ReviewData {
  cadence: ReviewCadence; origin: ReviewOrigin; phase: "draft" | "completed";
  date: string; period: { from: string; to: string } | null; planId: string | null;
  observations: string; reflections: string; observedResults: string; desiredChanges: string; nextActions: string;
  checkpoints: { id: string; date: string; title: string }[]; next: string | null;
  signalKeys: string[];
  snapshot: ReviewSnapshot | null; diff: ReviewDiff | null;
}
export interface ReviewWorkspace extends ReviewSnapshot {
  previous: { id: string; version: number; date: string; snapshot: ReviewSnapshot | null } | null;
  diff: ReviewDiff | null;
  signalEvaluation: SignalEvaluation | null;
}

export interface DossierOutcome {
  id: string; version: number; currentVersion: number; archivedAt: string;
  archived: { conditions: { id: string; status: ConditionStatus; observed: unknown }[]; scores: Record<string, number | null> };
  current: { conditions: { id: string; status: ConditionStatus; observed: unknown }[]; scores: Record<string, number | null> } | null;
  changed: boolean; unavailable: string | null;
}
export interface DecisionJournalData {
  date: string; context: string; reasons: string; alternatives: string; evidence: string; assumptions: string;
  risks: string; decision: string; expected: string; observed: string; lessons: string;
  dossier: DecisionRef | null; reevaluation: DecisionCondition[];
  expectedAt: string | null; outcomeStatus: "pending" | "as-expected" | "partial" | "different" | "unknown";
}
export interface RecordLinks {
  outbound: { id: string; version: number; kind: string; title: string; role: string }[];
  inbound: { id: string; version: number; kind: string; title: string; role: string }[];
}

/** Typed, read-only context for the JARVIS Strategic Advisor. Sections carry their sensitivity: sharing with a provider stays a separate permission. */
export type StrategicLifeSection = "vision" | "goals" | "relations" | "indicators" | "seasons" | "reviews" | "decisions" | "risks" | "conditions" | "simulations";
export interface StrategicLifeContext {
  version: 1; generatedAt: string; sections: StrategicLifeSection[];
  sensitivity: Record<StrategicLifeSection, "personal" | "economic-or-personal">;
  /** Always false: reading locally does not authorise sending anything to a provider. */
  sharedWithProvider: false;
  vision?: StrategicRecord[];
  goals?: { id: string; title: string; status: string; targetDate: string | null; areaIds: string[] }[];
  relations?: GoalRelation[];
  indicators?: IndicatorStatus[];
  seasons?: { id: string; version: number; title: string; status: string; data: SeasonData }[];
  reviews?: { id: string; version: number; title: string; status: string; data: ReviewData; open: StrategicSignal[] }[];
  decisions?: { id: string; version: number; title: string; status: string; data: DecisionJournalData }[];
  risks?: ReviewSnapshot["risks"];
  conditions?: ReviewSnapshot["triggered"];
  simulations?: { id: string; version: number; title: string; status: string }[];
  truncated: boolean;
}
