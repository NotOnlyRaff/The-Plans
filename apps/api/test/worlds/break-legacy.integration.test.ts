import { randomUUID } from "node:crypto";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import type { BreakLegacyImportReport } from "@the-plan/contracts/world-break-catalog";
import { createApp } from "../../src/app.js";
import { legacyItemId } from "../../src/worlds/break/legacy-routes.js";

const database = process.env.THE_PLAN_BREAK_TEST_DATABASE_URL;
describe.skipIf(!database)("THE BREAK · persistenza del backup legacy", () => {
  let pool: pg.Pool;
  let app: FastifyInstance;
  const marker = `audit-${randomUUID()}`;
  const legacyIds = [legacyItemId(`journal:${marker}`), legacyItemId(`journal:${marker}-2`)];
  const fixture = (title: string, extra = false) => JSON.stringify({ format: "the-break-v1", state: {
    journal: [{ id: marker, title, text: "Test sintetico", category: "Test", date: "8/12/2026" },
      ...(extra ? [{ id: `${marker}-2`, title: "Seconda nota", text: "Test sintetico", category: "Test", date: "8/12/2026" }] : [])],
  }});

  beforeAll(async () => {
    const url = new URL(database!);
    if (!["127.0.0.1", "localhost"].includes(url.hostname) || !/^\/audit(?:_break(?:_[a-z0-9]+)*)?$/u.test(url.pathname)) {
      throw new Error("Serve un database di collaudo isolato.");
    }
    pool = new pg.Pool({ connectionString: database });
    app = createApp({ pool, environment: "test", databaseName: url.pathname.slice(1), checkDatabase: () => pool.query("select 1") });
  });
  afterAll(async () => {
    if (pool) await pool.query("DELETE FROM the_plan.break_items WHERE id=ANY($1::uuid[])", [legacyIds]);
    await app?.close();
    await pool?.end();
  });

  async function post(action: "preview" | "apply", content: string, digest?: string, status = 200) {
    const response = await app.inject({ method: "POST", url: `/world/break/legacy/${action}`, payload: { content, ...(digest && { digest, confirm: true }) } });
    expect(response.statusCode, response.body).toBe(status);
    if (status === 200) expect(response.headers["cache-control"]).toBe("no-store");
    return response.json<BreakLegacyImportReport>();
  }

  it("anteprima senza scritture, applicazione confermata idempotente, conflitti senza sovrascrittura", async () => {
    const initial = fixture("Titolo originale");
    const preview = await post("preview", initial);
    expect(preview).toMatchObject({ insert: 1, unchanged: 0, conflicts: [] });
    expect((await pool.query("SELECT id FROM the_plan.break_items WHERE id=$1", [legacyIds[0]])).rowCount).toBe(0);
    await post("apply", initial, undefined, 400);
    await post("apply", fixture("Titolo cambiato"), preview.digest, 409);
    const concurrent = await Promise.all([post("apply", initial, preview.digest), post("apply", initial, preview.digest)]);
    expect(concurrent.map((report) => report.insert).sort()).toEqual([0, 1]);
    const changed = fixture("Titolo cambiato", true);
    const another = await post("preview", changed);
    expect(another).toMatchObject({ insert: 1, unchanged: 0, conflicts: [{ legacyId: `journal:${marker}`, kind: "journal" }] });
    await post("apply", changed, another.digest);
    const { rows } = await pool.query("SELECT kind, title FROM the_plan.break_items WHERE id=ANY($1::uuid[]) ORDER BY title", [legacyIds]);
    expect(rows).toEqual([{ kind: "legacy", title: "Seconda nota" }, { kind: "legacy", title: "Titolo originale" }]);
  });
});
