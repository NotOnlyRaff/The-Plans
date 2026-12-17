import { afterEach, describe, expect, it, vi } from "vitest";
import { isTransientReadError, missionRequest, mutateMission, RequestError } from "../../src/missions/missionClient";

describe("HOTFIX INFRA-01 · gestione errori e non-ripetizione scritture client", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("distingue errori temporanei di rete/servizio da errori permanenti e conflitti", () => {
    expect(isTransientReadError(new RequestError("API giù", 503, { code: "api_unreachable" }))).toBe(true);
    expect(isTransientReadError(new RequestError("DB giù", 503, { code: "db_unavailable" }))).toBe(true);
    expect(isTransientReadError(new TypeError("Failed to fetch"))).toBe(true);

    expect(isTransientReadError(new RequestError("Password errata", 503, { code: "db_auth_failed" }))).toBe(false);
    expect(isTransientReadError(new RequestError("Migrazioni", 503, { code: "migrations_required" }))).toBe(false);
    expect(isTransientReadError(new RequestError("Conflitto", 409, { code: "VERSION" }))).toBe(false);
    expect(isTransientReadError(new DOMException("Aborted", "AbortError"))).toBe(false);
  });

  it("non ritenta mai automaticamente una scrittura quando la connessione si interrompe", async () => {
    const fetchMock = vi.fn().mockRejectedValue(new TypeError("NetworkError"));
    vi.stubGlobal("fetch", fetchMock);
    vi.stubGlobal("window", { dispatchEvent: vi.fn() });

    await expect(mutateMission("/tasks", "POST", { title: "Test" })).rejects.toMatchObject({
      status: 0,
      details: { code: "api_unreachable" },
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("gestisce risposte 503 strutturate dal proxy Vite senza confonderle con successi", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(Response.json({ status: "unavailable", code: "api_unreachable", message: "API spenta" }, { status: 503 })),
    );

    await expect(missionRequest("/tasks")).rejects.toMatchObject({
      status: 503,
      message: "API spenta",
      details: { code: "api_unreachable" },
    });
  });
});
