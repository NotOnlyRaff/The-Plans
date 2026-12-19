import type { AgentDataCategory, AgentPermissionKey } from "@the-plan/contracts/agent";
import type { ProposalPreviewLine, ProposalSourceRef, WorldProposalPayload } from "@the-plan/contracts/proposals";
import type { Pool, PoolClient } from "pg";

/**
 * Sprint 07 · Personal Worlds extension point of the canonical Proposal Engine (contract v1.0.0).
 * A world registers one handler. The engine (ai/agency/proposals.ts) keeps hashing, idempotent confirmation,
 * permission re-checks at confirmation time, the single transaction and the audit; the handler only knows its own operations.
 */
export type WorldDb = Pick<Pool | PoolClient, "query">;

export interface WorldProposalHandler {
  worldId: string;
  /** Permission required to create and to confirm (re-checked at confirmation). */
  permission: AgentPermissionKey;
  /** Sprint 09.5.B · facoltativo: altri permessi richiesti da queste operazioni, ricontrollati alla conferma. */
  permissionsFor?(operations: WorldProposalPayload["operations"]): AgentPermissionKey[];
  /** Validates and normalises raw operations (closed schema: unknown fields are rejected). Throws on invalid input. */
  parse(operations: unknown): WorldProposalPayload["operations"];
  /** Reads current data: preview lines, conflicts (stale versions, missing records) and the data categories really involved. */
  prepare(db: WorldDb, operations: WorldProposalPayload["operations"]): Promise<{ preview: ProposalPreviewLine[]; conflicts: string[]; sources: ProposalSourceRef[]; categories: AgentDataCategory[] }>;
  /**
   * Sprint 09.5.A · facoltativo: prima della validazione risolve ciò che il modello ha scritto in forma libera (es. i nomi degli
   * esercizi) e aggiunge alle voci escluse ciò che non ha risolto. `detail` passa a `describe`.
   */
  resolve?(db: WorldDb, operations: unknown, unsupported: string[]): Promise<{ operations: unknown; unsupported: string[]; detail?: unknown }>;
  /** Sprint 09.5.A · facoltativo: descrizione leggibile salvata nel payload (solo presentazione, es. `body`). */
  describe?(db: WorldDb, operations: WorldProposalPayload["operations"], detail: unknown): Promise<Partial<Pick<WorldProposalPayload, "body" | "savings">>>;
  /** Sprint 09.5.A · facoltativo: che cosa è cambiato fra due revisioni, in italiano. */
  diff?(before: WorldProposalPayload, after: WorldProposalPayload): { added: string[]; removed: string[]; renamed: { from: string; to: string }[]; changed: string[]; summary: string } | null;
  /** Applies inside the confirmation transaction, with the world's canonical services. Must throw (never partially write) on conflict. */
  apply(db: PoolClient, operations: WorldProposalPayload["operations"]): Promise<{ records: { op: string; id: string }[]; created: string[]; updated: string[] }>;
}

const handlers = new Map<string, WorldProposalHandler>();

export function registerWorldProposalHandler(handler: WorldProposalHandler) {
  if (handlers.has(handler.worldId)) throw new Error(`World proposal handler already registered: ${handler.worldId}`);
  handlers.set(handler.worldId, handler);
}

export function worldProposalHandler(worldId: string) {
  return handlers.get(worldId) ?? null;
}
