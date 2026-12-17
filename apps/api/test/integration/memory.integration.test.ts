import Fastify from "fastify";
import pg from "pg";
import { afterAll, describe, expect, it } from "vitest";
import { registerMemoryRoutes } from "../../src/memory/routes.js";
import { composeContext } from "../../src/context/compose.js";
import { authorizeContextForEgress } from "../../src/context/authorize.js";
import { createContextComposer } from "../../src/context/index.js";

const url = process.env.THE_PLAN_TEST_DATABASE_URL;
const suite = url ? describe : describe.skip;

suite("memory persistence in isolated PostgreSQL", () => {
  const pool = new pg.Pool({ connectionString: url });
  afterAll(() => pool.end());

  it("creates, searches, versions, and hides a deleted memory", async () => {
    const database = await pool.query<{ name: string }>("select current_database() as name");
    expect(database.rows[0]?.name).toMatch(/^audit(?:_[a-z]+)?$/u);
    const app = Fastify();
    registerMemoryRoutes(app, pool, "test");
    try {
      const created = await app.inject({ method: "POST", url: "/memory", payload: { kind: "preference", content: "Studio pianoforte con calma" } });
      expect(created.statusCode).toBe(201);
      const first = created.json<{ id: string; version: number }>();
      const found = await app.inject({ method: "GET", url: "/memory?q=pianoforte" });
      expect(found.json<{ items: { id: string }[] }>().items.some((item) => item.id === first.id)).toBe(true);
      const changed = await app.inject({ method: "PATCH", url: `/memory/${first.id}`, payload: { version: first.version, content: "Studio musica con calma" } });
      expect(changed.statusCode).toBe(200);
      const second = changed.json<{ version: number }>();
      expect(second.version).toBe(first.version + 1);
      expect((await app.inject({ method: "PATCH", url: `/memory/${first.id}`, payload: { version: first.version, content: "Vecchio" } })).statusCode).toBe(409);
      const removed = await app.inject({ method: "DELETE", url: `/memory/${first.id}`, payload: { version: second.version } });
      expect(removed.statusCode).toBe(200);
      const after = await app.inject({ method: "GET", url: "/memory?q=musica" });
      expect(after.json<{ items: { id: string }[] }>().items.some((item) => item.id === first.id)).toBe(false);
    } finally {
      await app.close();
    }
  });

  it("finds a conversation passage and pages its original messages", async () => {
    const app = Fastify();
    registerMemoryRoutes(app, pool, "test");
    const { rows } = await pool.query<{ id: string }>(`insert into the_plan.ai_conversations(title)
      values ('Studio della musica') returning id`);
    const id = rows[0]!.id;
    try {
      await pool.query(`insert into the_plan.ai_messages(conversation_id,role,content,status)
        values ($1,'user','Parliamo di pianoforte e armonia','completed'),
        ($1,'assistant','Cominciamo dalle scale','completed')`, [id]);
      const search = await app.inject({ method: "GET", url: "/memory/conversations/search?q=armonia&role=user" });
      expect(search.statusCode).toBe(200);
      expect(search.json<{ items: { conversationId: string }[] }>().items.some((item) => item.conversationId === id)).toBe(true);
      const page = await app.inject({ method: "GET", url: `/memory/conversations/${id}/messages?limit=1` });
      expect(page.json<{ items: unknown[] }>().items).toHaveLength(1);
      const messageId = (page.json<{ items: { id: string }[] }>().items[0])!.id;
      const source = await app.inject({ method: "GET", url: `/memory/sources/conversation_message/${messageId}` });
      expect(source.json<{ conversationId: string; messageId: string }>()).toMatchObject({ conversationId: id, messageId });
      await pool.query("update the_plan.ai_conversations set deleted_at=now() where id=$1", [id]);
      expect((await app.inject({ method: "GET", url: `/memory/sources/conversation_message/${messageId}` })).statusCode).toBe(404);
    } finally {
      await pool.query("delete from the_plan.ai_conversations where id=$1", [id]);
      await app.close();
    }
  });

  it("replaces a confirmed memory atomically and revokes inherited sharing", async () => {
    const app = Fastify();
    registerMemoryRoutes(app, pool, "test");
    const created = await app.inject({ method: "POST", url: "/memory", payload: { kind: "fact", content: "Versione precedente" } });
    const first = created.json<{ id: string; version: number }>();
    try {
      const replaced = await app.inject({ method: "POST", url: `/memory/${first.id}/replace`, payload: { version: first.version, content: "Versione corretta" } });
      expect(replaced.statusCode).toBe(201);
      const second = replaced.json<{ id: string; supersedesId: string; sharedConnectionIds: string[] }>();
      expect(second.supersedesId).toBe(first.id);
      expect(second.sharedConnectionIds).toEqual([]);
      const { rows } = await pool.query<{ status: string; shared_connection_ids: string[] }>(
        "select status,shared_connection_ids from the_plan.personal_memories where id=$1", [first.id]);
      expect(rows[0]).toMatchObject({ status: "superseded", shared_connection_ids: [] });
      expect((await app.inject({ method: "POST", url: `/memory/${first.id}/replace`, payload: { version: first.version, content: "Stale" } })).statusCode).toBe(409);
    } finally {
      await pool.query("delete from the_plan.personal_memories where id=$1 or supersedes_id=$1", [first.id]);
      await app.close();
    }
  });

  it("scopes context to a connection and fails closed after revocation", async () => {
    const app = Fastify();
    registerMemoryRoutes(app, pool, "test");
    const { rows: connections } = await pool.query<{ id: string }>(`insert into the_plan.ai_connections(provider,label,status)
      values ('mock','Audit A','connected'),('mock','Audit B','connected') returning id`);
    const firstConnection = connections[0]!.id, secondConnection = connections[1]!.id;
    const created = await app.inject({ method: "POST", url: "/memory", payload: { kind: "preference", content: "Preferisco pianoforte" } });
    const memory = created.json<{ id: string; version: number }>();
    const input = { environment: "test" as const, localOwnerId: "local", conversationId: crypto.randomUUID(),
      conversationRevision: "1", currentMessage: "pianoforte", currentMessageId: crypto.randomUUID(),
      connectionId: firstConnection, allowConversation: false, allowPersonalMemories: true, maxInputTokens: 6000 };
    try {
      const grant = await app.inject({ method: "PATCH", url: `/memory/${memory.id}`,
        payload: { version: memory.version, sharedConnectionIds: [firstConnection] } });
      expect(grant.statusCode).toBe(200);
      const signal = new AbortController().signal;
      const selected = await createContextComposer(pool)(input, signal);
      expect(selected.sharedSources.map((source) => source.id)).toContain(memory.id);
      expect((await composeContext(pool, { ...input, connectionId: secondConnection }, signal)).sharedSources).toEqual([]);
      const revocation = await app.inject({ method: "PATCH", url: `/memory/${memory.id}`,
        payload: { version: grant.json<{ version: number }>().version, sharedConnectionIds: [] } });
      expect(revocation.statusCode).toBe(200);
      await expect(authorizeContextForEgress(pool, input, selected, signal)).rejects.toThrow("Autorizzazione");
      expect((await composeContext(pool, input, signal)).sharedSources).toEqual([]);
    } finally {
      await pool.query("delete from the_plan.personal_memories where id=$1", [memory.id]);
      await pool.query("delete from the_plan.ai_connections where id=any($1::uuid[])", [[firstConnection, secondConnection]]);
      await app.close();
    }
  });

  it("keeps extracted memories private until confirmed and invalidates a removed source", async () => {
    const app = Fastify();
    registerMemoryRoutes(app, pool, "test");
    const { rows: conversations } = await pool.query<{ id: string }>(
      "insert into the_plan.ai_conversations(title) values ('Fonte audit') returning id");
    const conversationId = conversations[0]!.id;
    const { rows: messages } = await pool.query<{ id: string }>(`insert into the_plan.ai_messages(conversation_id,role,content,status)
      values ($1,'user','Preferisco studiare musica al mattino','completed') returning id`, [conversationId]);
    const created = await app.inject({ method: "POST", url: "/memory/proposals", payload: {
      kind: "preference", content: "Studio musica al mattino", sourceMessageId: messages[0]!.id,
    } });
    expect(created.statusCode).toBe(201);
    const memory = created.json<{ id: string; version: number; source: { id: string }; status: string; sensitivity: string; sharedConnectionIds: string[] }>();
    try {
      expect(memory).toMatchObject({ status: "proposed", sensitivity: "sensitive", sharedConnectionIds: [], source: { id: messages[0]!.id } });
      const confirmed = await app.inject({ method: "PATCH", url: `/memory/${memory.id}`,
        payload: { version: memory.version, status: "confirmed" } });
      expect(confirmed.statusCode).toBe(200);
      await pool.query("update the_plan.ai_conversations set deleted_at=now() where id=$1", [conversationId]);
      const revoked = await app.inject({ method: "PATCH", url: `/memory/${memory.id}`,
        payload: { version: confirmed.json<{ version: number }>().version, status: "confirmed" } });
      expect(revoked.statusCode).toBe(409);
    } finally {
      await pool.query("delete from the_plan.personal_memories where id=$1", [memory.id]);
      await pool.query("delete from the_plan.ai_conversations where id=$1", [conversationId]);
      await app.close();
    }
  });
});
