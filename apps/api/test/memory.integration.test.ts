import Fastify from "fastify";
import pg from "pg";
import { afterAll, describe, expect, it } from "vitest";
import { registerMemoryRoutes } from "../src/memory/routes.js";

const url = process.env.THE_PLAN_TEST_DATABASE_URL;
const suite = url ? describe : describe.skip;

suite("memory persistence in isolated PostgreSQL", () => {
  const pool = new pg.Pool({ connectionString: url });
  afterAll(() => pool.end());

  it("creates, searches, versions, and hides a deleted memory", async () => {
    const database = await pool.query<{ name: string }>("select current_database() as name");
    expect(database.rows[0]?.name).toBe("audit_mind");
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
});
