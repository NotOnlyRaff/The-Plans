import type { FastifyReply } from "fastify";
import type { Pool, PoolClient } from "pg";
import { dbTransaction } from "../db/database.js";
import { httpDatabaseFailure } from "../db/errors.js";

export class MissionError extends Error {
  /** details are sent next to the message, e.g. the stored version a 409 conflict was raised against. */
  constructor(readonly status: number, message: string, readonly details?: Record<string, unknown>) { super(message); }
}

export type Queryable = Pick<PoolClient, "query">;

export function missionTransaction<T>(pool: Pool, action: (client: PoolClient) => Promise<T>): Promise<T> {
  // Serializes graph mutations. Two moves must not both validate against the old hierarchy.
  return dbTransaction(pool, action, { lockKey: 84782703 });
}

export function writeAudit(db: Queryable, id: string, action: string, changes: object = {}, origin = "local") {
  return db.query("insert into the_plan.activity_log(task_id,action,changes,origin) values ($1,$2,$3,$4)",
    [id, action, changes, origin]);
}

export function missionFailure(reply: FastifyReply, error: unknown) {
  if (error instanceof MissionError) return reply.code(error.status).send({ ...error.details, message: error.message });
  return httpDatabaseFailure(reply, error, {
    label: "Operazione missioni",
    conflictMessage: "Il collegamento esiste già.",
  });
}
