import { randomUUID } from "node:crypto";
import pg from "pg";
import { describe, expect, it } from "vitest";
import { createApp } from "../../src/app.js";

const databaseUrl = process.env.THE_PLAN_TEST_DATABASE_URL;

describe("Mission Experience · PostgreSQL isolato", () => {
  if (!databaseUrl) {
    it.skip("richiede THE_PLAN_TEST_DATABASE_URL", () => {});
    return;
  }

  it("mantiene un solo task per ogni nodo e ripristina i due ambiti del cestino", async () => {
    const pool = new pg.Pool({ connectionString: databaseUrl, connectionTimeoutMillis: 2500 });
    const app = createApp({ checkDatabase: () => pool.query("select 1"), pool });
    const title = `Missione test ${randomUUID()}`;
    let rootId: string | undefined;
    let completedId: string | undefined;

    async function request(method: "GET" | "POST" | "PATCH" | "DELETE", url: string, payload?: object) {
      const response = await app.inject({ method, url, payload });
      expect(response.statusCode, `${method} ${url}: ${response.body}`).toBeGreaterThanOrEqual(200);
      expect(response.statusCode, `${method} ${url}: ${response.body}`).toBeLessThan(300);
      return response.json() as Record<string, unknown> | Record<string, unknown>[];
    }

    try {
      const root = await request("POST", "/tasks", { title, areaId: "musica" }) as Record<string, unknown>;
      rootId = String(root.id);
      const child = await request("POST", "/tasks", { title: "Figlio test", parentId: rootId, areaId: "musica" }) as Record<string, unknown>;
      const grandchild = await request("POST", "/tasks", { title: "Nipote test", parentId: child.id, areaId: "musica" }) as Record<string, unknown>;
      const tree = await request("GET", `/tasks/${rootId}/tree`) as Record<string, unknown>[];
      expect(tree.map((row) => row.depth)).toEqual([0, 1, 2]);

      const updated = await request("PATCH", `/tasks/${child.id}`, { priority: "HIGH", notes: "Nota test" }) as Record<string, unknown>;
      expect(updated.priority).toBe("HIGH");
      const areaTasks = await request("GET", "/tasks?areaId=musica") as Record<string, unknown>[];
      expect(areaTasks.filter((row) => row.id === child.id)).toHaveLength(1);
      const completed = await request("POST", "/tasks", { title: `Completata ${randomUUID()}`, areaId: "musica", status: "COMPLETED" }) as Record<string, unknown>;
      completedId = String(completed.id);
      const activePreview = await request("GET", "/tasks/preview?state=active") as Record<string, unknown>[];
      const completedPreview = await request("GET", "/tasks/preview?state=completed") as Record<string, unknown>[];
      expect(activePreview.every((row) => row.status !== "COMPLETED")).toBe(true);
      expect(completedPreview.some((row) => row.id === completedId)).toBe(true);

      const ambiguous = await app.inject({ method: "DELETE", url: `/tasks/${rootId}` });
      expect(ambiguous.statusCode).toBe(409);
      await request("DELETE", `/tasks/${rootId}?scope=only`);
      const detached = await request("GET", `/tasks/${child.id}`) as Record<string, unknown>;
      expect(detached.parentId).toBeNull();
      await request("POST", `/tasks/${rootId}/restore?scope=branch`);
      const reattached = await request("GET", `/tasks/${child.id}`) as Record<string, unknown>;
      expect(reattached.parentId).toBe(rootId);

      await request("DELETE", `/tasks/${rootId}?scope=branch`);
      const trashed = await request("GET", `/tasks/${grandchild.id}`) as Record<string, unknown>;
      expect(trashed.deletedAt).not.toBeNull();
      await request("POST", `/tasks/${rootId}/restore?scope=branch`);
      const restored = await request("GET", `/tasks/${grandchild.id}`) as Record<string, unknown>;
      expect(restored.deletedAt).toBeNull();
      const outside = await app.inject({ method: "POST", url: `/tasks/${rootId}/complete`, payload: { descendantIds: [randomUUID()] } });
      expect(outside.statusCode).toBe(400);
      const completion = await request("POST", `/tasks/${rootId}/complete`, { descendantIds: [grandchild.id] }) as Record<string, unknown>;
      expect(completion.completedIds).toEqual(expect.arrayContaining([rootId, grandchild.id]));
      expect((await request("GET", `/tasks/${child.id}`) as Record<string, unknown>).status).toBe("TODO");
      expect((await request("GET", `/tasks/${grandchild.id}`) as Record<string, unknown>).status).toBe("COMPLETED");
    } finally {
      if (rootId) await app.inject({ method: "DELETE", url: `/tasks/${rootId}?scope=branch` });
      if (completedId) await app.inject({ method: "DELETE", url: `/tasks/${completedId}` });
      await app.close();
      await pool.end();
    }
  });
});
