import type { FastifyInstance } from "fastify";
import type { Pool } from "pg";

const kinds = ["fact", "preference", "interest", "principle", "decision", "habit", "goal", "other"];
const statuses = ["proposed", "confirmed", "suspended", "superseded", "deleted"];
const editableStatuses = statuses.filter((status) => status !== "deleted");
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const columns = `id,kind,content,status,sensitivity,provenance,source,shared_connection_ids as "sharedConnectionIds",valid_from as "validFrom",valid_until as "validUntil",supersedes_id as "supersedesId",version,created_at as "createdAt",updated_at as "updatedAt"`;

type Environment = "personal" | "demo" | "test";
type MemoryRow = { id: string; kind: string; content: string; status: string; version: number };
function validContent(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0 && value.trim().length <= 4000;
}

/** Local memory API. The Agency composition root mounts this module during integration. */
export function registerMemoryRoutes(app: FastifyInstance, pool: Pool, environment: Environment) {
  app.get<{ Querystring: { q?: string; kind?: string; status?: string; limit?: string; offset?: string } }>("/memory", async ({ query }, reply) => {
    const limit = Number(query.limit ?? 30), offset = Number(query.offset ?? 0);
    if (!Number.isInteger(limit) || limit < 1 || limit > 100 || !Number.isInteger(offset) || offset < 0 || offset > 1_000_000) return reply.code(400).send({ code: "invalid_page" });
    if (query.kind && !kinds.includes(query.kind)) return reply.code(400).send({ code: "invalid_kind" });
    if (query.status && !statuses.includes(query.status)) return reply.code(400).send({ code: "invalid_status" });
    const q = query.q?.trim().slice(0, 200) ?? "";
    const { rows } = await pool.query<MemoryRow>(`select ${columns} from the_plan.personal_memories
      where environment=$1 and status<>'deleted' and ($2::text is null or kind=$2) and ($3::text is null or status=$3)
      and ($4::text='' or to_tsvector('italian',content) @@ websearch_to_tsquery('italian',$4)
        or content ilike '%' || $4 || '%')
      order by updated_at desc,id limit $5 offset $6`,
    [environment, query.kind ?? null, query.status ?? null, q, limit, offset]);
    return { items: rows, limit, offset, hasMore: rows.length === limit };
  });

  app.post<{ Body: { kind?: string; content?: string; sensitivity?: string } }>("/memory", async ({ body }, reply) => {
    if (!body || !kinds.includes(body.kind ?? "") || !validContent(body.content)) return reply.code(400).send({ code: "invalid_memory" });
    const sensitivity = body.sensitivity ?? "normal";
    if (sensitivity !== "normal" && sensitivity !== "sensitive") return reply.code(400).send({ code: "invalid_sensitivity" });
    const { rows } = await pool.query<MemoryRow>(`insert into the_plan.personal_memories
      (environment,kind,content,status,sensitivity,provenance)
      values ($1,$2,$3,'confirmed',$4,'explicit') returning ${columns}`,
    [environment, body.kind, body.content.trim(), sensitivity]);
    return reply.code(201).send(rows[0]);
  });

  app.patch<{ Params: { id: string }; Body: { version?: number; content?: string; status?: string; sensitivity?: string; sharedConnectionIds?: string[] } }>("/memory/:id", async ({ params, body }, reply) => {
    if (!uuid.test(params.id) || !body || !Number.isInteger(body.version) || Number(body.version) < 1) return reply.code(400).send({ code: "invalid_version" });
    if (body.content !== undefined && !validContent(body.content)) return reply.code(400).send({ code: "invalid_content" });
    if (body.status !== undefined && !editableStatuses.includes(body.status)) return reply.code(400).send({ code: "invalid_status" });
    if (body.sensitivity !== undefined && !["normal", "sensitive"].includes(body.sensitivity)) return reply.code(400).send({ code: "invalid_sensitivity" });
    if (body.sharedConnectionIds !== undefined && (!Array.isArray(body.sharedConnectionIds) || body.sharedConnectionIds.length > 20 || !body.sharedConnectionIds.every((id) => typeof id === "string" && uuid.test(id)))) return reply.code(400).send({ code: "invalid_connections" });
    const { rows } = await pool.query<MemoryRow>(`update the_plan.personal_memories set
      content=coalesce($4,content), status=coalesce($5,status), sensitivity=coalesce($6,sensitivity),
      shared_connection_ids=coalesce($7::jsonb,shared_connection_ids),version=version+1,updated_at=now()
      where id=$1 and environment=$2 and version=$3 and status<>'deleted' returning ${columns}`,
    [params.id, environment, body.version, body.content?.trim() ?? null, body.status ?? null, body.sensitivity ?? null,
      body.sharedConnectionIds === undefined ? null : JSON.stringify(body.sharedConnectionIds)]);
    if (!rows[0]) return reply.code(409).send({ code: "version_conflict", message: "La memoria è cambiata. Ricarica prima di salvare." });
    return rows[0];
  });

  app.delete<{ Params: { id: string }; Body: { version?: number } }>("/memory/:id", async ({ params, body }, reply) => {
    if (!uuid.test(params.id) || !body || !Number.isInteger(body.version)) return reply.code(400).send({ code: "invalid_version" });
    const { rows } = await pool.query<MemoryRow>(`update the_plan.personal_memories set status='deleted',shared_connection_ids='[]'::jsonb,
      version=version+1,updated_at=now() where id=$1 and environment=$2 and version=$3 and status<>'deleted' returning ${columns}`,
    [params.id, environment, body.version]);
    if (!rows[0]) return reply.code(409).send({ code: "version_conflict", message: "La memoria è cambiata. Ricarica prima di eliminare." });
    return rows[0];
  });
}
