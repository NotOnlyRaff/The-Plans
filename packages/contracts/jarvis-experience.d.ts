/** Presentation shape of Agency events. The backend remains authoritative for every operation. */
export interface JarvisActivityEvent {
  type: "activity";
  v: 1;
  runId: string;
  kind: "context" | "tool" | "generation" | "limit";
  status: "started" | "completed" | "denied" | "failed" | "limit_reached";
  label: string;
  tool?: string;
}

export interface JarvisSourceRef {
  kind: string;
  id: string;
  revision: string | null;
  title: string | null;
}

export interface JarvisSourcesEvent {
  type: "sources";
  v: 1;
  runId: string;
  sources: JarvisSourceRef[];
  contextSources: { kind: string; id: string; revision: string | null }[];
}

export interface JarvisProposalPreview {
  text: string;
  entity: "task" | "dependency" | "checklist" | "schedule";
  targetId: string | null;
  ref: string | null;
}

export interface JarvisProposal {
  id: string;
  kind: "missions" | "planning";
  status: "draft" | "awaiting_confirmation" | "applied" | "rejected" | "expired" | "failed";
  title: string;
  rationale: string;
  revision: number;
  hash: string;
  preview: JarvisProposalPreview[];
  sources: JarvisSourceRef[];
  conflicts: string[];
  expiresAt: string | null;
  error: { code: string; message: string } | null;
}

export type JarvisAgentEvent = JarvisActivityEvent | JarvisSourcesEvent |
  { type: "proposal"; v: 1; runId: string; proposal: Pick<JarvisProposal, "id" | "kind" | "status" | "title" | "revision" | "hash" | "preview" | "expiresAt"> & { entities: string[] } } |
  { type: "usage"; v: 1; runId: string; connectionId: string; callKind: "inference"; inputTokens: number | null; outputTokens: number | null; estimatedCostUsd: number | null; measured: boolean } |
  { type: "run"; v: 1; run: { id: string; status: string; stopReason: string | null }; message: unknown };
