import type { WorldDescriptor } from "@the-plan/contracts/world-registry";
import type { FastifyInstance } from "fastify";
import type { Pool } from "pg";
import { academyWorld } from "./academy/index.js";
import { bodyWorld } from "./body/index.js";
import { briefcaseWorld } from "./briefcase/index.js";
import { breakWorld } from "./break/index.js";
import { cypherWorld } from "./cypher/index.js";
import { mindWorld } from "./mind/index.js";

/**
 * Sprint 07 · Personal Worlds registry (contract v1.0.0, docs/worlds/sprint-07-parallel-contract.md).
 * Each world owns `src/worlds/<id>/` and the `/world/<id>/*` prefix. This list is the only shared line per world:
 * it was written once by the shared foundation, so neither world needs to edit app.ts again.
 */
export interface WorldApiModule {
  descriptor: WorldDescriptor;
  /** Routes that accept application/octet-stream uploads (checked by the local request guard). */
  binaryRoutes?: RegExp[];
  /** Registers routes, JARVIS tools and the proposal handler. Called once per app instance. */
  register(app: FastifyInstance, pool: Pool): void;
}

export const worldModules: readonly WorldApiModule[] = [bodyWorld, academyWorld, briefcaseWorld, breakWorld, cypherWorld, mindWorld].filter((world): world is WorldApiModule => world !== null);

export function worldBinaryRoutes() {
  return worldModules.flatMap((world) => world.binaryRoutes ?? []);
}

export function registerWorldModules(app: FastifyInstance, pool: Pool) {
  app.get("/world-registry", async () => ({ worlds: worldModules.map((world) => world.descriptor) }));
  for (const world of worldModules) world.register(app, pool);
}
