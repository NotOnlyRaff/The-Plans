import { afterEach, describe, expect, it, vi } from "vitest";
import { readSystemStatus } from "../src/status";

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
});
