/**
 * Sprint 07 · Personal Worlds shared contract (versioned in docs/worlds/sprint-07-parallel-contract.md, v1.0.0).
 * Types shared by every specialised world (THE BODY, THE ACADEMY, …). A world never edits another world's types.
 */
import type { AreaId } from "../core/worlds.js";

/** Stable world identifiers. A new world adds its id here through the integration owner. */
export type WorldId = "body" | "academy" | "briefcase" | "break" | "cypher" | "mind";

/** Static description of a world, exposed by GET /world-registry and mirrored by the web manifest. */
export interface WorldDescriptor {
  id: WorldId;
  /** Area of the Living Universe this world deepens (the sphere that opens it). */
  areaId: AreaId;
  title: string;
  codename: string;
  /** API prefix owned by the world: `/world/<id>`. */
  apiPrefix: `/world/${string}`;
  /** Data categories the world exposes to JARVIS (see AgentDataCategory). */
  categories: string[];
}

/** Error body of every world route (same shape as the mission routes). */
export interface WorldErrorBody {
  message: string;
  /** Present on 409: the current version, so the client can keep its draft and compare. */
  current?: unknown;
}

/** Paged list convention for world collections. */
export interface WorldPage<T> {
  items: T[];
  total: number;
  limit: number;
  offset: number;
}

/** Provenance of a world record or content block (catalog, user, import, demo). */
export interface ContentProvenance {
  origin: "catalog" | "user" | "import" | "demo";
  /** Import source, e.g. `notion-export`. */
  source?: string | null;
  externalId?: string | null;
}
