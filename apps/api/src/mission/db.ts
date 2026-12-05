import type { FastifyReply } from "fastify";
import type { Pool, PoolClient } from "pg";

export class MissionError extends Error {
  /** details are sent next to the message, e.g. the stored version a 409 conflict was raised against. */
  constructor(readonly status: number, message: string, readonly details?: Record<string, unknown>) { super(message); }
}

export type Queryable = Pick<PoolClient, "query">;

export async function missionTransaction<T>(pool: Pool, action: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query("begin");
    // Serializes graph mutations. Two moves must not both validate against the old hierarchy.
    await client.query("select pg_advisory_xact_lock(84782703)");
    const result = await action(client);
    await client.query("commit");
    return result;
  } catch (error) {
    await client.query("rollback");
    throw error;
  } finally {
    client.release();
  }
}

export function writeAudit(db: Queryable, id: string, action: string, changes: object = {}, origin = "local") {
  return db.query("insert into the_plan.activity_log(task_id,action,changes,origin) values ($1,$2,$3,$4)",
    [id, action, changes, origin]);
}

export function missionFailure(reply: FastifyReply, error: unknown) {
  if (error instanceof MissionError) return reply.code(error.status).send({ ...error.details, message: error.message });
  const code = error && typeof error === "object" && "code" in error ? error.code : "";
  if (code === "23503") return reply.code(400).send({ message: "Il collegamento indicato non esiste." });
  if (code === "23514" || code === "22P02") return reply.code(400).send({ message: "Verifica i valori inseriti." });
  if (code === "23505") return reply.code(409).send({ message: "Il collegamento esiste già." });
  reply.log.error({ code }, "Operazione missioni non riuscita");
  return reply.code(503).send({ message: "Dati missioni non disponibili. Verifica PostgreSQL e le migrazioni." });
}
