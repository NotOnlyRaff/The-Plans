
export type TimeMode = "macro" | "micro" | "dynamic";
export type TimeGrouping = "day" | "week" | "month" | "year";
export type TimeEffect = "busy" | "rest" | "available" | "unavailable" | "info";
export interface TimeEntry {
  id: string;
  title: string;
  start: string | null;
  end: string | null;
  date: string | null;
  effect: TimeEffect;
  fixed: boolean;
  completed: boolean;
  source: "calendar" | "session" | "recurrence" | "preference" | "hypothesis";
  area: string | null;
  category: string;
  taskId?: string | null;
  frequencyWindow?: string | null;
  revision?: number;
}
export interface TimeFrequency {
  taskId: string; title: string; windowStart: string; windowEnd: string;
  required: number; completed: number; planned: number; unplanned: number;
}
export interface TimeSelection { calendar: boolean; preferences: boolean; recurrences: boolean; seasonId: string | null }
export interface TimeSnapshot {
  version: 1;
  fingerprint: string;
  capturedAt: string;
  from: string;
  to: string;
  selection: TimeSelection;
  entries: TimeEntry[];
  frequencies: TimeFrequency[];
  season: { id: string; title: string; version: number; data: Record<string, unknown> } | null;
}
export type TimeChange =
  | { kind: "remove"; target: string }
  | { kind: "move"; target: string; start: string; end: string }
  | { kind: "suspend"; taskId: string; from: string; to: string }
  | { kind: "add"; title: string; category: string; effect: TimeEffect; start: string; end: string; taskId?: string | null }
  | { kind: "routine"; title: string; category: string; effect: TimeEffect; from: string; to: string; weekdays: number[]; start: string; end: string; taskId?: string | null };
export interface TimeAllocation { category: string; minutes: number; from: string; to: string }
export interface TimeConstraint {
  kind: "min-rest" | "min-free" | "max-category" | "min-frequency";
  threshold: number; required: boolean; category: string; taskId: string | null;
}
export interface TimeHypotheses {
  mode: TimeMode; grouping: TimeGrouping; selection: TimeSelection;
  changes: TimeChange[]; allocations: TimeAllocation[]; constraints: TimeConstraint[];
}
export interface TimeMetrics {
  capacity: number; occupied: number; planned: number; protected: number; completedScheduled: number;
  declared: number | null; free: number | null; nonAllocated: number; overlap: number; protectedOverlap: number;
  unestimated: number; hypotheticalMinutes: number; aggregateExcess: number;
  byArea: Record<string, number>; byCategory: Record<string, number>;
}
export interface TimePeriodResult {
  from: string; to: string; original: TimeMetrics; simulated: TimeMetrics;
}
export interface TimeConflict { first: string; second: string; minutes: number; kind: "overlap" | "protected" }
export interface TimeViolation { constraint: TimeConstraint; from: string; to: string; observed: number | null }
export interface TimeAnalysis {
  version: 1; input: TimeHypotheses; snapshot: TimeSnapshot;
  original: TimeMetrics; simulated: TimeMetrics; periods: TimePeriodResult[];
  entries: TimeEntry[]; conflicts: TimeConflict[]; conflictsTruncated: boolean; violations: TimeViolation[];
  displaced: { title: string; minutes: number }[]; warnings: string[];
  frequencyChanges: (TimeFrequency & { simulatedPlanned: number; partial: boolean })[];
  slotChecks: { id: string; day: string; status: "outside-availability" | "availability-unknown"; minutes: number }[];
  slotChecksTruncated: boolean;
}
