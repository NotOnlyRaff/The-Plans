import { EventEmitter } from "node:events";
import type { Pool, PoolClient } from "pg";
import { describe, expect, it, vi } from "vitest";
import { createApp } from "../../src/app.js";
import { connectDatabase, dbTransaction, withDbReadRetry } from "../../src/db/database.js";
import { classifyDatabaseError, isTransientDatabaseError, sanitizeErrorMessage } from "../../src/db/errors.js";

describe("HOTFIX INFRA-01 · resilienza database e classificazione errori", () => {
  it("distingue errori temporanei da errori permanenti di configurazione e schema", () => {
    expect(classifyDatabaseError(Object.assign(new Error("connect ECONNREFUSED"), { code: "ECONNREFUSED" })).kind).toBe("transient_unreachable");
    expect(classifyDatabaseError(Object.assign(new Error("starting up"), { code: "57P03" })).kind).toBe("transient_unreachable");
    expect(classifyDatabaseError(Object.assign(new Error("admin shutdown"), { code: "57P01" })).kind).toBe("transient_unreachable");
    expect(classifyDatabaseError(new Error("Connection terminated unexpectedly")).kind).toBe("transient_unreachable");

    expect(classifyDatabaseError(Object.assign(new Error("password failed"), { code: "28P01" }))).toMatchObject({
      kind: "auth_failed",
      readinessState: "auth_failed",
      apiCode: "db_auth_failed",
    });
    expect(classifyDatabaseError(Object.assign(new Error("db missing"), { code: "3D000" }))).toMatchObject({
      kind: "database_missing",
      readinessState: "database_missing",
      apiCode: "db_missing",
    });
    expect(classifyDatabaseError(Object.assign(new Error("relation missing"), { code: "42P01" }))).toMatchObject({
      kind: "migration_needed",
      readinessState: "migrations_required",
    });
    expect(classifyDatabaseError(Object.assign(new Error("column missing"), { code: "42703" }))).toMatchObject({
      kind: "schema_incompatible",
      readinessState: "schema_incompatible",
    });
    expect(classifyDatabaseError(Object.assign(new Error("duplicate"), { code: "23505" })).kind).toBe("conflict");
    expect(isTransientDatabaseError(new Error("random bug"))).toBe(false);
  });

  it("ritenta solo letture su errori temporanei e si ferma subito su errori permanenti", async () => {
    let attempts = 0;
    const ok = await withDbReadRetry(
      async () => {
        attempts += 1;
        if (attempts < 3) throw Object.assign(new Error("reset"), { code: "ECONNRESET" });
        return "ok";
      },
      { retries: 3, baseDelayMs: 1, sleep: async () => undefined },
    );
    expect(ok).toBe("ok");
    expect(attempts).toBe(3);

    let authAttempts = 0;
    await expect(
      withDbReadRetry(
        async () => {
          authAttempts += 1;
          throw Object.assign(new Error("bad password"), { code: "28P01" });
        },
        { retries: 3, baseDelayMs: 1, sleep: async () => undefined },
      ),
    ).rejects.toThrow("bad password");
    expect(authAttempts).toBe(1);
  });

  it("gestisce rollback sicuro e rilascia scartando il client solo su disconnessione", async () => {
    const release = vi.fn();
    const query = vi.fn().mockImplementation(async (sql: string) => {
      if (sql === "BEGIN") return {};
      if (sql === "ROLLBACK") throw new Error("socket closed");
      throw Object.assign(new Error("Connection terminated unexpectedly"), { code: "ECONNRESET" });
    });
    const pool = { connect: vi.fn().mockResolvedValue({ query, release } as unknown as PoolClient) } as unknown as Pool;

    await expect(dbTransaction(pool, async (c) => c.query("SELECT 1"))).rejects.toThrow("Connection terminated unexpectedly");
    expect(release).toHaveBeenCalledWith(true);

    const releaseOk = vi.fn();
    const queryLogicalErr = vi.fn().mockImplementation(async (sql: string) => {
      if (sql === "BEGIN" || sql === "ROLLBACK") return {};
      throw new Error("regola dominio");
    });
    const pool2 = { connect: vi.fn().mockResolvedValue({ query: queryLogicalErr, release: releaseOk } as unknown as PoolClient) } as unknown as Pool;
    await expect(dbTransaction(pool2, async (c) => c.query("INSERT"))).rejects.toThrow("regola dominio");
    expect(releaseOk).toHaveBeenCalledWith(false);
  });

  it("aggancia un listener di errore sul pool già in connectDatabase per evitare crash del processo", async () => {
    const onPoolError = vi.fn();
    const { pool } = connectDatabase("postgresql://theplan:pw@127.0.0.1:59999/audit_unused", { onPoolError });
    try {
      expect((pool as unknown as EventEmitter).listenerCount("error")).toBeGreaterThan(0);
      (pool as unknown as EventEmitter).emit("error", new Error("client disconnect"));
      expect(onPoolError).toHaveBeenCalledOnce();
    } finally {
      await pool.end();
    }
  });

  it("oscura credenziali nei messaggi di errore e trasforma i guasti DB in 503 strutturati su tutte le rotte", async () => {
    expect(sanitizeErrorMessage("fail postgresql://user:Secret123@127.0.0.1:5433/ThePlan password=abc")).toBe(
      "fail postgresql://***@127.0.0.1:5433/ThePlan password=***",
    );

    const brokenPool = {
      query: vi.fn().mockRejectedValue(Object.assign(new Error("connect ECONNREFUSED"), { code: "ECONNREFUSED" })),
      connect: vi.fn().mockRejectedValue(Object.assign(new Error("connect ECONNREFUSED"), { code: "ECONNREFUSED" })),
      on: vi.fn(),
    } as unknown as Pool;

    const app = createApp({ checkDatabase: async () => undefined, pool: brokenPool, environment: "test" });
    try {
      for (const url of [
        "/tasks",
        "/strategic/horizon",
        "/economic/overview",
        "/memory",
        "/areas",
        "/world/body/overview",
        "/world/academy/overview",
        "/world/briefcase/career/timeline",
        "/world/cypher/dashboard",
        "/world/mind/overview",
        "/world/break/overview",
      ]) {
        const res = await app.inject({ method: "GET", url, headers: { host: "127.0.0.1" } });
        expect(res.statusCode).toBe(503);
        expect(res.json<{ code: string }>().code).toBe("db_unavailable");
      }
    } finally {
      await app.close();
    }
  });
});
