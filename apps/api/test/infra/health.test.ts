import type { FastifyInstance } from "fastify";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../../src/app.js";

describe("Stato dell'API", () => {
  let app: FastifyInstance | undefined;

  afterEach(async () => {
    await app?.close();
  });

  it("risponde al controllo di attività senza interrogare PostgreSQL", async () => {
    const checkDatabase = vi.fn().mockRejectedValue(new Error("Database offline"));
    app = createApp({ checkDatabase });

    const response = await app.inject({ method: "GET", url: "/health" });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ status: "ok" });
    expect(checkDatabase).not.toHaveBeenCalled();
  });

  it("conferma che PostgreSQL risponde", async () => {
    const checkDatabase = vi.fn().mockResolvedValue(undefined);
    app = createApp({ checkDatabase });

    const response = await app.inject({ method: "GET", url: "/ready" });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ status: "ready" });
    expect(checkDatabase).toHaveBeenCalledOnce();
  });

  it("risponde 503 senza esporre il dettaglio dell'errore PostgreSQL", async () => {
    app = createApp({ checkDatabase: vi.fn().mockRejectedValue(new Error("Errore interno")) });

    const response = await app.inject({ method: "GET", url: "/ready" });

    expect(response.statusCode).toBe(503);
    expect(response.json()).toEqual({ status: "unavailable" });
  });

  it("espone stati diagnostici granulari su /ready senza esporre credenziali", async () => {
    app = createApp({
      checkDatabase: async () => undefined,
      environment: "personal",
      databaseName: "ThePlan",
      checkReadiness: async () => ({
        ready: false,
        state: "migrations_required",
        environment: "personal",
        database: "ThePlan",
        pendingMigrations: 2,
        message: "2 migrazioni pendenti.",
      }),
    });

    const response = await app.inject({ method: "GET", url: "/ready" });
    expect(response.statusCode).toBe(503);
    expect(response.json()).toMatchObject({
      status: "unavailable",
      state: "migrations_required",
      environment: "personal",
      database: "ThePlan",
      pendingMigrations: 2,
    });
  });

  it("classifica errori di autenticazione o DB mancante su checkReadiness come 503 sicuro", async () => {
    app = createApp({
      checkDatabase: async () => undefined,
      environment: "personal",
      checkReadiness: async () => {
        throw Object.assign(new Error("password authentication failed for user theplan"), { code: "28P01" });
      },
    });

    const response = await app.inject({ method: "GET", url: "/ready" });
    expect(response.statusCode).toBe(503);
    expect(response.json()).toMatchObject({
      status: "unavailable",
      state: "auth_failed",
    });
    expect(response.body).not.toContain("postgresql://");
  });
});
