import { randomUUID } from "node:crypto";
import pg from "pg";
import { describe, expect, it } from "vitest";
import { createApp } from "../../src/app.js";

const databaseUrl = process.env.THE_PLAN_TEST_DATABASE_URL;

describe("Salvataggi rifiutati per versione obsoleta · PostgreSQL isolato", () => {
  if (!databaseUrl) {
    it.skip("richiede THE_PLAN_TEST_DATABASE_URL", () => {});
    return;
  }

  it("rifiuta con 409 una modifica partita da una versione superata, senza scrivere nulla", async () => {
    const pool = new pg.Pool({ connectionString: databaseUrl, connectionTimeoutMillis: 2500 });
    const app = createApp({ checkDatabase: () => pool.query("select 1"), pool });
    const send = (method: "GET" | "POST" | "PATCH", url: string, payload?: object) => app.inject({ method, url, payload });
    try {
      // Task: version-based check.
      const task = (await send("POST", "/tasks", { title: `Conflitto ${randomUUID()}`, areaId: "rap" })).json<{ id: string; version: number }>();
      expect((await send("PATCH", `/tasks/${task.id}`, { version: task.version, notes: "altra scheda" })).statusCode).toBe(200);
      const stale = await send("PATCH", `/tasks/${task.id}`, { version: task.version, title: "Bozza obsoleta" });
      expect(stale.statusCode).toBe(409);
      const stored = (await send("GET", `/tasks/${task.id}`)).json<{ title: string; notes: string; version: number }>();
      expect(stored.title).not.toBe("Bozza obsoleta");
      expect(stored.notes).toBe("altra scheda");
      expect((await send("PATCH", `/tasks/${task.id}`, { version: stored.version, title: "Bozza confermata" })).statusCode).toBe(200);

      // Area item: updatedAt-based check, optional for callers that do not send it.
      const resource = (await send("POST", "/worlds/rap/resources", { title: `Risorsa ${randomUUID()}` })).json<{ id: string; updatedAt: string }>();
      const url = `/worlds/rap/resources/${resource.id}`;
      const other = await send("PATCH", url, { notes: "altra scheda", expectedUpdatedAt: resource.updatedAt });
      expect(other.statusCode).toBe(200);
      const rejected = await send("PATCH", url, { title: "Bozza obsoleta", expectedUpdatedAt: resource.updatedAt });
      expect(rejected.statusCode).toBe(409);
      expect(rejected.json<{ message: string }>().message).toContain("modificato altrove");
      const current = (await send("GET", url)).json<{ title: string; notes: string; updatedAt: string }>();
      expect(current.title).not.toBe("Bozza obsoleta");
      expect(current.notes).toBe("altra scheda");
      expect((await send("PATCH", url, { title: "Bozza confermata", expectedUpdatedAt: current.updatedAt })).statusCode).toBe(200);
      expect((await send("PATCH", url, { archived: true })).statusCode).toBe(200);
      expect((await send("PATCH", url, { expectedUpdatedAt: "non una data" })).statusCode).toBe(400);
      expect((await send("POST", "/worlds/rap/resources", { title: "x", expectedUpdatedAt: current.updatedAt })).statusCode).toBe(400);
    } finally {
      await app.close();
      await pool.end();
    }
  });
});
