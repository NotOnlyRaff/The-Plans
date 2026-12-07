import type { FastifyInstance, FastifyReply, FastifyRequest, RouteShorthandOptions } from "fastify";
import type { Pool, PoolClient } from "pg";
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
export async function worldTransaction<T>(pool: Pool, action: (client: PoolClient) => Promise<T>, lockKey?: number): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query("begin");
    if (lockKey !== undefined) await client.query("select pg_advisory_xact_lock($1)", [lockKey]);
    const result = await action(client);
    await client.query("commit");
    return result;
  } catch (error) {
    await client.query("rollback").catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}
