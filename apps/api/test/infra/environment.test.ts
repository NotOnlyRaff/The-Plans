import { describe, expect, it } from "vitest";
import { resolve } from "node:path";
import { decideEnvironment, EnvironmentError, resolveEnvironment, type DatabaseFacts } from "../../src/environment.js";
import { createApp } from "../../src/app.js";
import { createAiRuntime } from "../../src/ai/runtime.js";
import type { Pool } from "pg";

/** Sprint 05.8 · fonte canonica dell'ambiente: decisioni pure sui fatti del database, senza toccare nessun database reale. */
const facts = (database: string, extra: Partial<DatabaseFacts> = {}): DatabaseFacts => ({ database, demoMarker: false, liveMarker: false, schema: true, ...extra });
const personalEnv = { POSTGRES_DB: "ThePlan" };
const appData = { APPDATA: "C:/Users/test/AppData/Roaming" };
const liveEnv = { ...appData, THE_PLAN_ENV: "live", THE_PLAN_SECRETS_DIR: "C:/Users/test/AppData/Roaming/ThePlan/live-secrets", PLAN_ATTACHMENT_DIR: "C:/tmp/live-attachments" };

describe("Sprint 05.8 · identificazione degli ambienti", () => {
  it("riconosce personale, demo, test e collaudo live", () => {
    expect(decideEnvironment(facts("ThePlan"), {}, personalEnv)).toBe("personal");
    expect(decideEnvironment(facts("ThePlanDemo", { demoMarker: true }), {}, personalEnv)).toBe("demo");
    expect(decideEnvironment(facts("ThePlanDemo", { demoMarker: true }), { THE_PLAN_ENV: "demo" }, personalEnv)).toBe("demo");
    expect(decideEnvironment(facts("audit"), {}, personalEnv)).toBe("test");
    expect(decideEnvironment(facts("audit_mind"), { THE_PLAN_ENV: "test", THE_PLAN_AI_MOCK: "1" }, personalEnv)).toBe("test");
    expect(decideEnvironment(facts("ThePlanLive", { liveMarker: true }), liveEnv, personalEnv)).toBe("live");
  });

  it("si ferma su configurazioni contraddittorie invece di ricadere nel personale", () => {
    const fails = (f: DatabaseFacts, env: NodeJS.ProcessEnv) => expect(() => decideEnvironment(f, env, personalEnv)).toThrow(EnvironmentError);
    fails(facts("ThePlan"), { THE_PLAN_ENV: "demo" }); // demo dichiarata, database senza marcatore
    fails(facts("ThePlanDemo", { demoMarker: true }), { THE_PLAN_ENV: "personal" });
    fails(facts("audit"), { THE_PLAN_ENV: "personal" });
    fails(facts("ThePlan"), { THE_PLAN_ENV: "live" });
    fails(facts("ThePlanLive", { liveMarker: true }), {}); // il collaudo live va dichiarato
    fails(facts("x", { demoMarker: true, liveMarker: true }), {});
    fails(facts("ThePlan"), { THE_PLAN_ENV: "produzione" });
    fails(facts("ThePlan"), { THE_PLAN_AI_MOCK: "1" }); // simulatore solo su database di test
    fails(facts("ThePlan", { demoMarker: true }), {}); // un database demo con il nome del personale
  });

  it("il collaudo live esige vault e allegati propri, mai quelli personali, e nessun simulatore", () => {
    const fails = (env: NodeJS.ProcessEnv) => expect(() => decideEnvironment(facts("ThePlanLive", { liveMarker: true }), env, personalEnv)).toThrow(EnvironmentError);
    fails({ ...liveEnv, THE_PLAN_SECRETS_DIR: undefined });
    fails({ ...liveEnv, THE_PLAN_SECRETS_DIR: resolve(appData.APPDATA, "ThePlan", "secrets") });
    fails({ ...liveEnv, PLAN_ATTACHMENT_DIR: undefined });
    fails({ ...liveEnv, THE_PLAN_AI_MOCK: "1" });
  });

  it("database irraggiungibile: solo il personale parte in modalità degradata", async () => {
    const down = { query: async () => { throw new Error("ECONNREFUSED"); } } as unknown as Pool;
    await expect(resolveEnvironment(down, {})).resolves.toEqual({ environment: "personal", database: null });
    await expect(resolveEnvironment(down, { THE_PLAN_ENV: "demo" })).rejects.toThrow(EnvironmentError);
    await expect(resolveEnvironment(down, { THE_PLAN_ENV: "live" })).rejects.toThrow(EnvironmentError);
  });

  it("demo e test dichiarati: solo simulatore e vault disattivato (nessun accesso alle credenziali personali)", () => {
    const pool = { query: async () => ({ rows: [{ db: "audit" }] }) } as unknown as Pool;
    for (const environment of ["demo", "test"] as const) {
      const runtime = createAiRuntime(pool, { environment });
      expect([...runtime.providers.keys()]).toEqual(["mock"]);
      expect(runtime.vault.kind).toBe("disabled");
      expect(runtime.auth).toBeNull();
      runtime.close();
    }
    const live = createAiRuntime(pool, { environment: "live" });
    expect([...live.providers.keys()].sort()).toEqual(["openai-api", "openai-chatgpt-plan"]);
    live.close();
  });

  it("/environment espone ambiente, database, provider e vault effettivi in modo coerente", async () => {
    const pool = { query: async () => ({ rows: [] }), on: () => undefined } as unknown as Pool;
    const app = createApp({ checkDatabase: async () => undefined, pool, environment: "demo", databaseName: "ThePlanDemo" });
    const body = (await app.inject({ method: "GET", url: "/environment", headers: { host: "127.0.0.1" } })).json();
    expect(body).toMatchObject({ mode: "demo", database: "ThePlanDemo", ai: { providers: ["mock"], realProviders: false, vault: "disabled" } });
    await app.close();
  });
});
