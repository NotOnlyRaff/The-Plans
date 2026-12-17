
export type StrategicKind = "vision" | "scenario" | "season" | "review" | "decision" | "indicator" | "dossier" | "review-plan" | "analysis";
export type StrategicStatus = "active" | "paused" | "archived";
export type VisionCategory = "vision" | "value" | "principle" | "aspiration" | "direction" | "priority" | "constraint";
export type Horizon = "1m" | "3m" | "6m" | "1y" | "3y" | "5y" | "custom";
export type VisionTime =
  | { kind: "open" }
  | { kind: "date"; date: string }
  | { kind: "period"; horizon: Horizon; from: string; to: string };

export interface VisionData {
  category: VisionCategory;
  text: string;
  time: VisionTime;
  /** Sprint 06.4 · goals this vision item orients. References to canonical goals, never copies. */
  goalIds?: string[];
}
export interface StrategicRecord<T = Record<string, unknown>> {
  id: string;
  kind: StrategicKind;
  goalId: string | null;
  title: string;
  status: StrategicStatus;
  data: T;
  version: number;
  updatedAt: string;
}
/** Goal timing: a precise date (`targetDate`), an indicative period (`horizon`) or neither (no deadline). */
export type GoalHorizon = "SHORT" | "MEDIUM" | "LONG";
export interface VisionLinks { goalIds: string[] }
export type StrategicEntityKind = "goal" | "project" | "milestone";
export interface HorizonEntity {
  id: string;
  kind: StrategicEntityKind;
  title: string;
  targetDate: string | null;
  /** Sprint 06.4 · indicative period of a goal without a precise date (existing `goals.horizon`). Null for projects and milestones. */
  horizon: GoalHorizon | null;
  areaIds: string[];
  status: string;
  parentIds: string[];
  revision: string;
}
export interface HorizonData {
  entities: HorizonEntity[];
  areas: { id: string; title: string; accent: string }[];
  relations: { from: string; to: string; kind: GoalRelationKind; note?: string }[];
  hasMore: boolean;
}
export type GoalRelationKind = "dependency" | "synergy" | "conflict" | "shared-resource" | "consequence";

/** Future JARVIS clients use local reads and hand proposed changes to the existing Proposal Engine. */
export type StrategicJarvisMode = "observer" | "advisor" | "architect" | "strategic-guardian";
export type StrategicReadOperation = "horizon" | "scenario" | "season-balance" | "review";
export interface StrategicSourceRef { id: string; version: number; kind: StrategicKind }
export interface StrategicScenarioProposalRef {
  scenario: StrategicSourceRef & { kind: "scenario" };
  baseline: string;
  affectedGoalIds: string[];
}

/**
 * Sprint 06.5 · Guided Analysis: the third Scenario Lab mode. A versioned strategic record (kind "analysis") that
 * references the conversation, scenarios, dossier and proposals it uses; it never copies them or keeps its own chat history.
 */
export type GuidedStepKey = "problem" | "goals" | "information" | "alternatives" | "dimensions" | "hypotheses" | "simulation"
  | "results" | "risks" | "comparison" | "dossier" | "conclusions";
export interface GuidedAnalysisData {
  question: string; mode: StrategicJarvisMode; perspectives: import("../jarvis/agent.js").StrategicPerspective[];
  conversationId: string | null;
  steps: { key: GuidedStepKey; status: "todo" | "done" | "skipped"; note: string }[];
  goalIds: string[];
  information: { text: string; kind: "fact" | "estimate" | "hypothesis" | "missing" }[];
  dimensions: { time: boolean; economy: boolean; strategy: boolean };
  alternatives: { id: string; title: string; scenario: { id: string; version: number } | null }[];
  findings: { text: string; basis: "deterministic" | "qualitative" | "generative"; source: string | null }[];
  risks: string; dossier: { id: string; version: number } | null; conclusion: string; proposalIds: string[];
  phase: "open" | "paused" | "concluded";
}
