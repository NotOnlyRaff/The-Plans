import type { FastifyInstance, FastifyReply, FastifyRequest, RouteShorthandOptions } from "fastify";
import type { Pool, PoolClient } from "pg";
import { dbTransaction } from "../db/database.js";
import { missionFailure } from "../mission/db.js";

/**
 * Sprint 07 · shared conventions of world routes (contract v1.0.0):
 * - errors: `MissionError(status, message, details)` → `{ message, ...details }` (409 carries `current`), DB codes mapped by missionFailure;
 * - validation with mission/validation.ts helpers; writes in `worldTransaction`;
 * - every route under `/world/<id>`.
 */
export type WorldHandler = (request: FastifyRequest, reply: FastifyReply) => Promise<unknown>;

export function worldRoute(app: FastifyInstance, method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE", url: string, handler: WorldHandler, options: RouteShorthandOptions = {}) {
  app.route({
    method, url, ...options,
    async handler(request, reply) {
      try {
        const result = await handler(request, reply);
        return reply.sent ? reply : result;
      } catch (error) { return missionFailure(reply, error); }
    },
  });
}

/** Transaction for world writes; `lockKey` serialises a world's structural writes when needed. */
export function worldTransaction<T>(pool: Pool, action: (client: PoolClient) => Promise<T>, lockKey?: number): Promise<T> {
  return dbTransaction(pool, action, { lockKey });
}
