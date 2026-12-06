
export type StrategicKind = "vision" | "scenario" | "season" | "review" | "decision" | "indicator" | "dossier" | "review-plan";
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
export type StrategicEntityKind = "goal" | "project" | "milestone";
export interface HorizonEntity {
  id: string;
  kind: StrategicEntityKind;
  title: string;
  targetDate: string | null;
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
