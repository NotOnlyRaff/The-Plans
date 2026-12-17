import Fastify from "fastify";
import type { Pool } from "pg";
import { describe, expect, it, vi } from "vitest";
import { registerMemoryRoutes } from "../../src/memory/routes.js";

describe("memory route boundaries", () => {
  it("scopes all reads to the active environment and bounds pagination", async () => {
    const query = vi.fn().mockResolvedValue({ rows: [] });
    const app = Fastify();
    registerMemoryRoutes(app, { query } as unknown as Pool, "demo");
    const response = await app.inject({ method: "GET", url: "/memory?limit=20&q=pianoforte" });
    expect(response.statusCode).toBe(200);
    expect(query.mock.calls[0]?.[1]).toEqual(["demo", null, null, "pianoforte", 20, 0]);
    expect((await app.inject({ method: "GET", url: "/memory?limit=10000" })).statusCode).toBe(400);
    expect(query).toHaveBeenCalledTimes(1);
    await app.close();
  });

  it("does not grant remote sharing on explicit creation", async () => {
    const query = vi.fn().mockResolvedValue({ rows: [{ id: "memory", sharedConnectionIds: [] }] });
    const app = Fastify();
    registerMemoryRoutes(app, { query } as unknown as Pool, "test");
    const response = await app.inject({ method: "POST", url: "/memory", payload: { kind: "preference", content: "Studio piano" } });
    expect(response.statusCode).toBe(201);
    expect(query.mock.calls[0]?.[0]).toContain("'explicit'");
    expect(query.mock.calls[0]?.[1]).toEqual(["test", "preference", "Studio piano", "normal"]);
    await app.close();
  });

  it("requires an exact version for edits and deletion", async () => {
    const query = vi.fn().mockResolvedValue({ rows: [] });
    const app = Fastify();
    registerMemoryRoutes(app, { query } as unknown as Pool, "personal");
    const id = "19e29412-e63a-4cc7-9724-48673b704df3";
    const response = await app.inject({ method: "PATCH", url: `/memory/${id}`, payload: { version: 3, content: "Nuovo" } });
    expect(response.statusCode).toBe(409);
    expect(query.mock.calls[0]?.[1]?.slice(0, 3)).toEqual([id, "personal", 3]);
    expect((await app.inject({ method: "DELETE", url: `/memory/${id}`, payload: {} })).statusCode).toBe(400);
    await app.close();
  });
});
