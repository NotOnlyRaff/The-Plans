import type { FastifyInstance, FastifyReply } from "fastify";
import type { Pool } from "pg";
import { createHash } from "node:crypto";
import { httpDatabaseFailure, safeRelease, safeRollback } from "../db/errors.js";

const kinds = ["fact", "preference", "interest", "principle", "decision", "habit", "goal", "other"];
const statuses = ["proposed", "confirmed", "suspended", "superseded", "deleted"];
const editableStatuses = statuses.filter((status) => status !== "deleted");
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const columns = `id,kind,content,status,sensitivity,provenance,source,shared_connection_ids as "sharedConnectionIds",valid_from as "validFrom",valid_until as "validUntil",supersedes_id as "supersedesId",version,created_at as "createdAt",updated_at as "updatedAt"`;

type Environment = import("@the-plan/contracts").DataEnvironment;
type MemoryRow = { id: string; kind: string; content: string; status: string; version: number };
function validContent(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0 && value.trim().length <= 4000;
}

/** Local memory API. The Agency composition root mounts this module during integration. */
export function registerMemoryRoutes(app: FastifyInstance, pool: Pool, environmentSource: Environment | (() => Environment)) {
  // Sprint 05.7 · stesso ambiente del runtime AI (personale, demo o test), letto a ogni richiesta.
  const environmentOf = typeof environmentSource === "function" ? environmentSource : () => environmentSource;
  const respond = async (reply: FastifyReply, action: () => Promise<unknown>) => {
    try {
      return await action();
    } catch (error) {
      return httpDatabaseFailure(reply, error, { label: "Operazione memoria" });
    }
  };

  app.get<{ Params: { kind: string; id: string } }>("/memory/sources/:kind/:id", async ({ params }, reply) => respond(reply, async () => {
    if (!uuid.test(params.id) || params.kind !== "conversation_message") return reply.code(400).send({ code: "unsupported_source" });
    const { rows } = await pool.query<{ messageId: string; conversationId: string; title: string; status: string; createdAt: Date }>(
      `select m.id as "messageId",m.conversation_id as "conversationId",c.title,m.status,m.created_at as "createdAt"
       from the_plan.ai_messages m join the_plan.ai_conversations c on c.id=m.conversation_id
       where m.id=$1 and c.deleted_at is null`, [params.id]);
    if (!rows[0]) return reply.code(404).send({ code: "source_unavailable", message: "La conversazione sorgente non è più disponibile." });
    return rows[0];
  }));

  app.get<{ Querystring: { q?: string; role?: string; from?: string; to?: string; limit?: string; offset?: string } }>("/memory/conversations/search", async ({ query }, reply) => respond(reply, async () => {
    const limit = Number(query.limit ?? 30), offset = Number(query.offset ?? 0);
    if (!Number.isInteger(limit) || limit < 1 || limit > 100 || !Number.isInteger(offset) || offset < 0 || offset > 1_000_000) return reply.code(400).send({ code: "invalid_page" });
    if (query.role && !["user", "assistant"].includes(query.role)) return reply.code(400).send({ code: "invalid_role" });
    const from = query.from ? new Date(query.from) : null, to = query.to ? new Date(query.to) : null;
    if ((from && Number.isNaN(from.getTime())) || (to && Number.isNaN(to.getTime())) || (from && to && from > to)) return reply.code(400).send({ code: "invalid_range" });
    const q = query.q?.trim().slice(0, 200) ?? "";
    const { rows } = await pool.query(`select m.id as "messageId",m.conversation_id as "conversationId",m.seq,
      m.role,m.status,m.created_at as "createdAt",c.title,
      left(m.content,300) as excerpt from the_plan.ai_messages m
      join the_plan.ai_conversations c on c.id=m.conversation_id
      where c.deleted_at is null and ($1::text='' or
        to_tsvector('italian',m.content) @@ websearch_to_tsquery('italian',$1) or
        to_tsvector('italian',c.title) @@ websearch_to_tsquery('italian',$1))
        and ($2::text is null or m.role=$2) and ($3::timestamptz is null or m.created_at >= $3)
        and ($4::timestamptz is null or m.created_at <= $4)
      order by m.created_at desc,m.seq desc limit $5 offset $6`,
    [q, query.role ?? null, from?.toISOString() ?? null, to?.toISOString() ?? null, limit, offset]);
    return { items: rows, limit, offset, hasMore: rows.length === limit };
  }));

  app.get<{ Params: { id: string }; Querystring: { limit?: string; beforeSeq?: string } }>("/memory/conversations/:id/messages", async ({ params, query }, reply) => respond(reply, async () => {
    const limit = Number(query.limit ?? 50);
    if (!uuid.test(params.id) || !Number.isInteger(limit) || limit < 1 || limit > 100 || (query.beforeSeq && !/^\d+$/.test(query.beforeSeq))) return reply.code(400).send({ code: "invalid_page" });
    const { rows } = await pool.query(`select m.id,m.conversation_id as "conversationId",m.seq,m.role,m.content,m.status,
      m.created_at as "createdAt" from the_plan.ai_messages m join the_plan.ai_conversations c on c.id=m.conversation_id
      where c.deleted_at is null and c.id=$1 and ($2::bigint is null or m.seq<$2)
      order by m.seq desc limit $3`, [params.id, query.beforeSeq ?? null, limit]);
    return { items: rows, hasMore: rows.length === limit };
  }));

  app.get<{ Querystring: { q?: string; kind?: string; status?: string; limit?: string; offset?: string } }>("/memory", async ({ query }, reply) => respond(reply, async () => {
    const environment = environmentOf();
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
  }));

  app.post<{ Body: { kind?: string; content?: string; sourceMessageId?: string } }>("/memory/proposals", async ({ body }, reply) => respond(reply, async () => {
    const environment = environmentOf();
    if (!body || !kinds.includes(body.kind ?? "") || !validContent(body.content) || !uuid.test(body.sourceMessageId ?? ""))
      return reply.code(400).send({ code: "invalid_proposal" });
    const { rows: sources } = await pool.query<{ id: string; seq: string; content: string; title: string; createdAt: Date }>(
      `select m.id,m.seq,m.content,c.title,m.created_at as "createdAt" from the_plan.ai_messages m
       join the_plan.ai_conversations c on c.id=m.conversation_id
       where m.id=$1 and m.role='user' and m.status='completed' and c.deleted_at is null`, [body.sourceMessageId]);
    const source = sources[0];
    if (!source) return reply.code(404).send({ code: "source_unavailable", message: "Il messaggio originale non è disponibile." });
    const revision = createHash("sha256").update(String(source.seq)).update("\0").update(source.content).digest("hex");
    const ref = { kind: "conversation_message", id: source.id, revision, title: source.title, location: null,
      observedAt: source.createdAt.toISOString(), environment };
    const { rows } = await pool.query<MemoryRow>(`insert into the_plan.personal_memories
      (environment,kind,content,status,sensitivity,provenance,source)
      values ($1,$2,$3,'proposed','sensitive','extracted',$4::jsonb) returning ${columns}`,
    [environment, body.kind, body.content.trim(), JSON.stringify(ref)]);
    return reply.code(201).send(rows[0]);
  }));

  app.post<{ Body: { kind?: string; content?: string; sensitivity?: string } }>("/memory", async ({ body }, reply) => respond(reply, async () => {
    const environment = environmentOf();
    if (!body || !kinds.includes(body.kind ?? "") || !validContent(body.content)) return reply.code(400).send({ code: "invalid_memory" });
    const sensitivity = body.sensitivity ?? "normal";
    if (sensitivity !== "normal" && sensitivity !== "sensitive") return reply.code(400).send({ code: "invalid_sensitivity" });
    const { rows } = await pool.query<MemoryRow>(`insert into the_plan.personal_memories
      (environment,kind,content,status,sensitivity,provenance)
      values ($1,$2,$3,'confirmed',$4,'explicit') returning ${columns}`,
    [environment, body.kind, body.content.trim(), sensitivity]);
    return reply.code(201).send(rows[0]);
  }));

  app.post<{ Params: { id: string }; Body: { version?: number; content?: string; kind?: string } }>("/memory/:id/replace", async ({ params, body }, reply) => respond(reply, async () => {
    const environment = environmentOf();
    if (!uuid.test(params.id) || !body || !Number.isInteger(body.version) || Number(body.version) < 1 || !validContent(body.content)
      || (body.kind !== undefined && !kinds.includes(body.kind))) return reply.code(400).send({ code: "invalid_replacement" });
    const client = await pool.connect();
    let failure: unknown;
    try {
      await client.query("begin");
      const previous = await client.query<{ kind: string; sensitivity: string; status: string; version: number }>(
        `select kind,sensitivity,status,version from the_plan.personal_memories where id=$1 and environment=$2 for update`, [params.id, environment]);
      const old = previous.rows[0];
      if (!old || old.version !== body.version || old.status !== "confirmed") {
        await safeRollback(client);
        return reply.code(409).send({ code: "version_conflict", message: "Il ricordo è cambiato. Ricarica prima di sostituirlo." });
      }
      const replacement = await client.query<MemoryRow>(`insert into the_plan.personal_memories
        (environment,kind,content,status,sensitivity,provenance,supersedes_id)
        values ($1,$2,$3,'confirmed',$4,'explicit',$5) returning ${columns}`,
      [environment, body.kind ?? old.kind, body.content.trim(), old.sensitivity, params.id]);
      await client.query(`update the_plan.personal_memories set status='superseded', shared_connection_ids='[]'::jsonb,
        version=version+1,updated_at=now() where id=$1`, [params.id]);
      await client.query("commit");
      return reply.code(201).send(replacement.rows[0]);
    } catch (error) {
      failure = error;
      await safeRollback(client);
      throw error;
    } finally { safeRelease(client, failure); }
  }));

  app.patch<{ Params: { id: string }; Body: { version?: number; content?: string; status?: string; sensitivity?: string; sharedConnectionIds?: string[] } }>("/memory/:id", async ({ params, body }, reply) => respond(reply, async () => {
    const environment = environmentOf();
    if (!uuid.test(params.id) || !body || !Number.isInteger(body.version) || Number(body.version) < 1) return reply.code(400).send({ code: "invalid_version" });
    if (body.content !== undefined && !validContent(body.content)) return reply.code(400).send({ code: "invalid_content" });
    if (body.status !== undefined && !editableStatuses.includes(body.status)) return reply.code(400).send({ code: "invalid_status" });
    if (body.sensitivity !== undefined && !["normal", "sensitive"].includes(body.sensitivity)) return reply.code(400).send({ code: "invalid_sensitivity" });
    if (body.sharedConnectionIds !== undefined && (!Array.isArray(body.sharedConnectionIds) || body.sharedConnectionIds.length > 20 || !body.sharedConnectionIds.every((id) => typeof id === "string" && uuid.test(id)))) return reply.code(400).send({ code: "invalid_connections" });
    if (body.sharedConnectionIds?.length) {
      const unique = [...new Set(body.sharedConnectionIds)];
      if (unique.length !== body.sharedConnectionIds.length) return reply.code(400).send({ code: "duplicate_connections" });
      const { rows } = await pool.query<{ id: string }>(
        "select id from the_plan.ai_connections where id=any($1::uuid[]) and removed_at is null", [unique]);
      if (rows.length !== unique.length) return reply.code(400).send({ code: "unknown_connection", message: "Una connessione non è più disponibile." });
    }
    if (body.status === "confirmed") {
      const { rows } = await pool.query<{ provenance: string; source: { kind: string; id: string; revision: string } | null }>(
        "select provenance,source from the_plan.personal_memories where id=$1 and environment=$2 and version=$3 and status<>'deleted'",
        [params.id, environment, body.version]);
      const prior = rows[0];
      if (!prior) return reply.code(409).send({ code: "version_conflict" });
      if (prior.provenance !== "explicit") {
        if (prior.source?.kind !== "conversation_message" || !uuid.test(prior.source.id) || !prior.source.revision)
          return reply.code(409).send({ code: "source_unavailable" });
        const { rows: messages } = await pool.query<{ seq: string; content: string }>(
          `select m.seq,m.content from the_plan.ai_messages m join the_plan.ai_conversations c on c.id=m.conversation_id
           where m.id=$1 and m.role='user' and m.status='completed' and c.deleted_at is null`, [prior.source.id]);
        const message = messages[0];
        const revision = message && createHash("sha256").update(String(message.seq)).update("\0").update(message.content).digest("hex");
        if (revision !== prior.source.revision) return reply.code(409).send({ code: "source_changed", message: "La fonte del ricordo è cambiata o è stata rimossa." });
      }
    }
    const { rows } = await pool.query<MemoryRow>(`update the_plan.personal_memories set
      content=coalesce($4,content), status=coalesce($5,status), sensitivity=coalesce($6,sensitivity),
      shared_connection_ids=coalesce($7::jsonb,shared_connection_ids),version=version+1,updated_at=now()
      where id=$1 and environment=$2 and version=$3 and status<>'deleted' returning ${columns}`,
    [params.id, environment, body.version, body.content?.trim() ?? null, body.status ?? null, body.sensitivity ?? null,
      body.sharedConnectionIds === undefined ? null : JSON.stringify(body.sharedConnectionIds)]);
    if (!rows[0]) return reply.code(409).send({ code: "version_conflict", message: "La memoria è cambiata. Ricarica prima di salvare." });
    return rows[0];
  }));

  app.delete<{ Params: { id: string }; Body: { version?: number } }>("/memory/:id", async ({ params, body }, reply) => respond(reply, async () => {
    const environment = environmentOf();
    if (!uuid.test(params.id) || !body || !Number.isInteger(body.version)) return reply.code(400).send({ code: "invalid_version" });
    const { rows } = await pool.query<MemoryRow>(`update the_plan.personal_memories set status='deleted',shared_connection_ids='[]'::jsonb,
      version=version+1,updated_at=now() where id=$1 and environment=$2 and version=$3 and status<>'deleted' returning ${columns}`,
    [params.id, environment, body.version]);
    if (!rows[0]) return reply.code(409).send({ code: "version_conflict", message: "La memoria è cambiata. Ricarica prima di eliminare." });
    return rows[0];
  }));
}
