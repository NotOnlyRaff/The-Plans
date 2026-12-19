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
  entity: "task" | "dependency" | "checklist" | "schedule" | "recurrence" | "occurrence" | "goal" | "relation" | "indicator" | "season" | "review-plan" | "project" | "milestone" | "economic" | "world";
  targetId: string | null;
  ref: string | null;
  /** Sprint 06.5 · previous values of the fields a strategic operation changes. */
  before?: string | null;
  /** Sprint 09.4 · modifiche campo per campo, prima → dopo, già leggibili. */
  changes?: import("./proposals.js").ProposalFieldChange[];
}

export interface JarvisProposal {
  id: string;
  kind: "missions" | "planning" | "strategy" | "world";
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
  /** Sprint 06.5 · strategic proposals: operations, dependencies and parts that cannot be applied. */
  strategy?: import("./proposals.js").StrategyProposalPayload | null;
  origin?: "agent" | "suggestion" | "owner";
  /** Sprint 08.4 · bozze di missioni: operazioni (albero), esito, conversazione e risposta accanto a cui mostrarle. */
  operations?: import("./proposals.js").MissionOperation[] | null;
  /** Sprint 09.4 · proposte dei mondi: operazioni, parti non incluse (es. esercizi non trovati nel catalogo). */
  world?: import("./proposals.js").WorldProposalPayload | null;
  result?: import("./proposals.js").ProposalApplyResult | null;
  conversationId?: string | null;
  anchorMessageId?: string | null;
  createdAt?: string;
  updatedAt?: string;
}

export type JarvisAgentEvent = JarvisActivityEvent | JarvisSourcesEvent |
  { type: "proposal"; v: 1; runId: string; proposal: Pick<JarvisProposal, "id" | "kind" | "status" | "title" | "revision" | "hash" | "preview" | "expiresAt"> & { entities: string[] };
    change?: import("./proposals.js").MissionDraftChange | null; result?: import("./proposals.js").ProposalApplyResult | null } |
  { type: "usage"; v: 1; runId: string; connectionId: string; callKind: "inference"; inputTokens: number | null; outputTokens: number | null; estimatedCostUsd: number | null; measured: boolean } |
  { type: "run"; v: 1; run: { id: string; status: string; stopReason: string | null }; message: unknown } |
  { type: "permission_required"; v: 1; runId: string; need: import("./agent.js").AgentPermissionNeed };
