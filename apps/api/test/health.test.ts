import type { FastifyInstance } from "fastify";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../src/app.js";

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
});
