import { afterEach, describe, expect, it, vi } from "vitest";
import { readSystemDiagnostics, readSystemStatus } from "../../src/status";

const signal = new AbortController().signal;

describe("Stato dei servizi nel frontend", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("conferma lo stato operativo dei due servizi", async () => {
    vi.stubGlobal("fetch", vi.fn().mockImplementation((path: string) => {
      return Promise.resolve(Response.json({ status: path === "/api/health" ? "ok" : "ready" }));
    }));

    await expect(readSystemStatus(signal)).resolves.toEqual({ api: "available", database: "available" });
  });

  it("distingue un guasto PostgreSQL da un guasto API", async () => {
    vi.stubGlobal("fetch", vi.fn().mockImplementation((path: string) => {
      return Promise.resolve(path === "/api/health"
        ? Response.json({ status: "ok" })
        : Response.json({ status: "unavailable" }, { status: 503 }));
    }));

    await expect(readSystemStatus(signal)).resolves.toEqual({ api: "available", database: "unavailable" });
  });

  it("lascia lo stato PostgreSQL indeterminato quando l'API è irraggiungibile", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("Offline")));

    await expect(readSystemStatus(signal)).resolves.toEqual({ api: "unavailable", database: "unknown" });
  });

  it("diagnostica migrazioni pendenti, autenticazione fallita e API non raggiungibile dal proxy Vite", async () => {
    vi.stubGlobal("fetch", vi.fn().mockImplementation((path: string) => {
      if (path === "/api/health") {
        return Promise.resolve(Response.json({ status: "unavailable", code: "api_unreachable" }, { status: 503 }));
      }
      if (path === "/api/ready") {
        return Promise.resolve(Response.json({ status: "unavailable", code: "api_unreachable" }, { status: 503 }));
      }
      return Promise.resolve(Response.json({ status: "unavailable" }, { status: 503 }));
    }));
    await expect(readSystemDiagnostics(signal)).resolves.toMatchObject({
      api: "unavailable",
      database: "unknown",
      databaseState: "unknown",
    });

    vi.stubGlobal("fetch", vi.fn().mockImplementation((path: string) => {
      if (path === "/api/health") return Promise.resolve(Response.json({ status: "ok" }));
      if (path === "/api/ready") {
        return Promise.resolve(
          Response.json(
            { status: "unavailable", state: "migrations_required", environment: "personal", database: "ThePlan", pendingMigrations: 2, message: "Applica migrazioni" },
            { status: 503 },
          ),
        );
      }
      return Promise.resolve(Response.json({ mode: "personal", label: "Ambiente personale", database: "ThePlan" }));
    }));
    await expect(readSystemDiagnostics(signal)).resolves.toMatchObject({
      api: "available",
      database: "unavailable",
      databaseState: "migrations_required",
      environment: "personal",
      databaseName: "ThePlan",
      pendingMigrations: 2,
    });
  });
});
