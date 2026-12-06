
export interface DecisionRef { id: string; version: number }
export type DecisionMetric = "time-free" | "time-margin" | "time-occupied" | "time-overlap" | "economic-minimum" | "economic-closing" | "strategic-affected";
export type DecisionOperator = "lt" | "lte" | "eq" | "gte" | "gt";
export interface DecisionThreshold { operator: DecisionOperator; value: number }
export interface DecisionCriterion {
  id: string; title: string; unit: string; kind: "quantitative" | "qualitative";
  direction: "higher" | "lower"; weight: number; low: number; high: number;
  metric: DecisionMetric | null; required: DecisionThreshold | null;
}
export interface DecisionRating { criterionId: string; value: number | null; evidence: string }
export interface DecisionAlternative {
  id: string; title: string; scenario: DecisionRef | null; ratings: DecisionRating[];
  opportunity: string; reversal: string; reversalMinutes: number | null; reversalCents: number | null;
}
export type Probability = { kind: "known"; percent: number } | { kind: "estimated"; level: "low" | "medium" | "high" } | { kind: "unknown" };
export type Impact = "low" | "medium" | "high";
export interface DecisionRisk {
  id: string; title: string; cause: string; consequence: string; source: string;
  alternativeId: string | null; goalId: string | null;
  impact: Impact; probability: Probability; residualImpact: Impact | null; residualProbability: Probability;
  prevention: string; contingency: string; checkpoint: string | null; status: "open" | "monitoring" | "closed";
}
export interface DecisionCondition {
  id: string; title: string;
  source: DecisionMetric | "date" | "indicator" | "goal-status" | "milestone-completed" | "constraint-violations" | "source-changed";
  alternativeId: string | null; sourceId: string | null; riskId: string | null;
  operator: DecisionOperator; target: number | string | boolean; response: string;
}
export interface DecisionTreeNode {
  id: string; parentId: string | null; title: string; kind: "decision" | "event" | "outcome";
  probabilityBps: number | null; value: number | null; unit: string; condition: string;
}
export interface DecisionStep {
  id: string; title: string; minutes: number | null; prerequisites: string[]; desiredDate: string | null; entityId: string | null;
}
export interface DecisionNote {
  id: string; kind: "strength" | "weakness" | "opportunity" | "threat" | "failure" | "objection";
  statement: string; evidence: string; response: string; alternativeId: string | null; riskId: string | null;
}
export interface DecisionSensitivity {
  alternativeId: string; criterionId: string | null;
  low: number; high: number;
  axis: "weight" | "rating" | "time-allocation" | "economic-opening";
}
export interface DecisionDossierInput {
  mode: "quick" | "advanced"; scoring: boolean;
  description: string; problem: string; context: string; objectives: string; constraints: string;
  evidence: string; unknowns: string; assumptions: string; consequences: string;
  conclusion: string; decision: string; revisit: string; journal: DecisionRef | null;
  alternatives: DecisionAlternative[]; criteria: DecisionCriterion[]; risks: DecisionRisk[];
  conditions: DecisionCondition[]; steps: DecisionStep[]; desiredFinish: string | null;
  tree: DecisionTreeNode[]; notes: DecisionNote[]; sensitivity: DecisionSensitivity | null;
}
export type ConditionStatus = "met" | "unmet" | "unknown";
export interface DecisionCell {
  criterionId: string; value: number | null; normalized: number | null; contribution: number | null;
  source: "manual" | "scenario" | "unknown"; threshold: ConditionStatus | null;
}
export interface DecisionRow {
  id: string; cells: DecisionCell[]; score: number | null; eligibility: "eligible" | "blocked" | "unknown";
}
export interface DecisionScenarioSummary {
  id: string; version: number; title: string; from: string; to: string;
  time: boolean; economy: boolean; strategy: boolean; reserveBreach: string | null;
  metrics: Partial<Record<DecisionMetric, number | null>>; constraints: number | null; warnings: string[];
  changes?: { occupiedMinutes: number | null; closingEuros: number | null; displaced: string[]; opportunities: string[]; constraints: string[] };
}
export interface DecisionPath {
  status: "ok" | "missing-duration" | "cycle" | "empty"; duration: number | null;
  steps: { id: string; start: number; finish: number; latestStart: number; latestFinish: number;
    slack: number; critical: boolean; backcast: string | null }[];
  unresolved: string[];
}
export interface DecisionTreeResult { id: string; expected: number | null; unit: string | null; reason: string | null }
export interface DecisionDossier extends DecisionDossierInput {
  engineVersion: 1;
  result: {
    scenarios: DecisionScenarioSummary[]; matrix: DecisionRow[]; path: DecisionPath; tree: DecisionTreeResult[];
    conditions: { id: string; status: ConditionStatus; observed: number | string | boolean | null }[];
    sensitivity: { variant: string; input: number | null; metric: DecisionMetric | null; observed: number | null;
      delta: number | null; reserveBreach: string | null; rows: DecisionRow[] }[];
  };
}
