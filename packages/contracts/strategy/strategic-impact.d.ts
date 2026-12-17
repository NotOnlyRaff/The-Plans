
export type ImpactEntityKind = "goal" | "project" | "milestone" | "task";
export interface ImpactEntity {
  id: string; kind: ImpactEntityKind; title: string; targetDate: string | null;
  status: string; priority: string | null; revision: string | null; minutes: number | null;
}
export interface ImpactEdge {
  from: string; to: string; kind: "dependency" | "synergy" | "conflict" | "membership" | "shared-resource" | "consequence";
  source: "canonical" | "hypothesis"; detail: string;
}
export interface ImpactSnapshot {
  version: 1; capturedAt: string; fingerprint: string; nodes: ImpactEntity[]; edges: ImpactEdge[]; partial: boolean;
}
export type ImpactChange =
  | { kind: "introduce"; id: string; entityKind: ImpactEntityKind; title: string; targetDate: string | null }
  | { kind: "suspend"; id: string }
  | { kind: "reschedule"; id: string; targetDate: string | null }
  | { kind: "priority" | "resource"; id: string; value: string }
  | { kind: "relate" | "unrelate"; from: string; to: string; relation: Exclude<ImpactEdge["kind"], "membership">; detail: string };
export interface ImpactLink {
  from: "time" | "economy"; change: number; strategyChange: number; explanation: string;
}
export interface ImpactHypotheses { changes: ImpactChange[]; links: ImpactLink[] }
export interface ImpactAnalysis {
  version: 1; snapshot: ImpactSnapshot; input: ImpactHypotheses; edges: ImpactEdge[];
  direct: { entity: ImpactEntity; changes: ImpactChange[] }[];
  indirect: { entity: ImpactEntity; path: string[]; pathTruncated?: boolean; suspendedPrerequisite: boolean; delayedPrerequisite: boolean }[];
  unresolved: string[]; cycleBlocked: string[]; warnings: string[];
}
