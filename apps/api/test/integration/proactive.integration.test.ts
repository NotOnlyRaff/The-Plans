import { randomUUID } from "node:crypto";
import type { FastifyInstance } from "fastify";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { AiConnection, TaskSummary } from "@the-plan/contracts";
import { createApp } from "../../src/app.js";
import { MockProvider } from "../../src/ai/providers/mock.js";
import { createAiRuntime, type AiRuntime } from "../../src/ai/runtime.js";
import { MemoryVault } from "../../src/ai/vault.js";
import { invokeTool, toolCatalog } from "../../src/ai/agency/tools.js";

/**
 * Sprint 05.6 · Proactive Intelligence deterministica: situazioni, briefing, riepilogo settimanale, suggerimenti
 * ignorabili/sospendibili, proposta da suggerimento mai applicata da sola, sintesi solo su richiesta e in cache (simulatore).
 */
const url = process.env.THE_PLAN_TEST_DATABASE_URL;
const key = () => randomUUID().replaceAll("-", "");
const romeDay = (offset: number) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Rome" }).format(new Date(Date.now() + offset * 86400000));
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- risposte JSON eterogenee lette dai test
type Json = any;

describe.skipIf(!url)("JARVIS Proactive · calcoli locali deterministici (nessuna AI salvo sintesi esplicita col simulatore)", () => {
  let pool: pg.Pool;
  let app: FastifyInstance;
  let runtime: AiRuntime;
  let mock: MockProvider;
  let connection: AiConnection;
  const tag = randomUUID().slice(0, 8);
  const created: string[] = [];
  const preferences: { id: string; version: number }[] = [];

  async function req(method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE", path: string, body?: object, status = 200): Promise<Json> {
    const response = await app.inject({ method, url: path, payload: body });
    expect(response.statusCode, `${method} ${path}: ${response.body}`).toBe(status);
    return response.statusCode === 204 ? null : response.json();
  }
  async function task(fields: object): Promise<TaskSummary> {
    const row = await req("POST", "/tasks", fields, 201);
    created.push(row.id);
    return row;
  }
  const situations = async (all = false) => (await req("GET", `/ai/situations${all ? "?all=1" : ""}`)) as Json[];

  beforeAll(async () => {
    pool = new pg.Pool({ connectionString: url });
    expect((await pool.query("select current_database() as db")).rows[0].db).toMatch(/^audit(?:_[a-z]+)?$/u);
    mock = new MockProvider();
    mock.delayMs = 0;
    runtime = createAiRuntime(pool, { vault: new MemoryVault(), mock, callbackPort: 0 });
    await runtime.ready;
    app = createApp({ pool, checkDatabase: () => pool.query("select 1"), ai: runtime });
    connection = await req("POST", "/ai/connections", { provider: "mock", label: `Proactive ${tag}` }, 201);
    await req("PATCH", `/ai/connections/${connection.id}`, { modes: { rapida: { model: "mock-rapido" } } });
    await pool.query("delete from the_plan.ai_agent_permissions where environment='test'");
  });

  afterAll(async () => {
    if (app) {
      // le sessioni pianificate dai test non devono occupare le fasce delle esecuzioni successive
      await pool.query("update the_plan.schedule_blocks set status='CANCELLED' where task_id=any($1::uuid[]) and status='PLANNED'", [created]).catch(() => undefined);
      for (const id of created) await app.inject({ method: "PATCH", url: `/tasks/${id}`, payload: { status: "CANCELLED" } }).catch(() => undefined);
      for (const pref of preferences) await app.inject({ method: "DELETE", url: `/time-preferences/${pref.id}?version=${pref.version}` }).catch(() => undefined);
      await pool.query("delete from the_plan.ai_suggestion_states where environment='test' and key like '%'||$1||'%'", [tag]).catch(() => undefined);
      await req("PUT", "/ai/agent/settings", { proactiveOnOpen: false }).catch(() => undefined);
      await app.close();
    }
    await pool?.end();
  });

  it("situazioni: scaduta, scadenza vicina, bloccata; nessuna chiamata AI, nessun punteggio personale", async () => {
    const before = mock.bodies.length;
    const late = await task({ title: `In ritardo ${tag}`, dueOn: romeDay(-2), estimatedMinutes: 30 });
    const soon = await task({ title: `Imminente ${tag}`, dueOn: romeDay(1) });
    const stuck = await task({ title: `Ferma ${tag}`, status: "BLOCKED" });
    const list = await situations();
    const of = (id: string) => list.filter((s) => s.refs.some((ref: Json) => ref.id === id)).map((s) => s.kind);
    expect(of(late.id)).toContain("overdue");
    expect(of(soon.id)).toContain("deadline_soon");
    expect(of(stuck.id)).toContain("blocked");
    expect(list.find((s) => s.kind === "availability")).toBeTruthy();
    expect(JSON.stringify(list)).not.toMatch(/produttivit|punteggio|score|pigr|motivaz/iu);
    expect(mock.bodies.length).toBe(before);
  });

  it("suggerimenti: ignorati o sospesi non tornano; ripristino esplicito; chiavi e date validate", async () => {
    const late = await task({ title: `Ignorabile ${tag}`, dueOn: romeDay(-1) });
    const situation = (await situations()).find((s) => s.refs.some((ref: Json) => ref.id === late.id))!;
    const keyPath = encodeURIComponent(situation.key);
    await req("POST", `/ai/suggestions/${keyPath}/dismiss`);
    expect((await situations()).some((s) => s.key === situation.key)).toBe(false);
    expect((await situations(true)).some((s) => s.key === situation.key)).toBe(true);
    await req("DELETE", `/ai/suggestions/${keyPath}`, undefined, 204);
    expect((await situations()).some((s) => s.key === situation.key)).toBe(true);
    await req("POST", `/ai/suggestions/${keyPath}/snooze`, { until: new Date(Date.now() - 1000).toISOString() }, 400);
    await req("POST", `/ai/suggestions/${keyPath}/snooze`, { until: new Date(Date.now() + 86400000).toISOString() });
    expect((await situations()).some((s) => s.key === situation.key)).toBe(false);
    // scaduta la sospensione il suggerimento torna visibile
    await pool.query("update the_plan.ai_suggestion_states set until=now()-interval '1 minute' where environment='test' and key=$1", [situation.key]);
    expect((await situations()).some((s) => s.key === situation.key)).toBe(true);
    await req("POST", `/ai/suggestions/${encodeURIComponent("DROP TABLE")}/dismiss`, undefined, 400);
  });

  it("briefing: deterministico, disponibilità solo nelle fasce dichiarate, apertura rispettosa dell'impostazione", async () => {
    const day = romeDay(20);
    const pref = await req("POST", "/time-preferences", { date: day, kind: "AVAILABLE", start: "09:00", end: "12:00", title: "Studio" }, 201);
    preferences.push(pref);
    const first = await req("GET", `/ai/briefing?date=${day}`);
    const second = await req("GET", `/ai/briefing?date=${day}`);
    expect(first.factsHash).toBe(second.factsHash);
    expect(first.timezone).toBe("Europe/Rome");
    expect(first.availableMinutes).toBeLessThanOrEqual(180);
    expect(first.availableMinutes).toBeGreaterThan(0);
    const weekly = (await pool.query("select count(*)::int as n from the_plan.time_preferences where kind='AVAILABLE' and date is null")).rows[0].n;
    const empty = await req("GET", `/ai/briefing?date=${romeDay(23)}`);
    if (weekly === 0) {
      expect(empty.availableMinutes).toBeNull();
      expect(empty.limitations.join(" ")).toMatch(/Nessuna fascia/u);
    }
    await req("GET", "/ai/briefing?date=2026-02-30", undefined, 400);
    await req("PUT", "/ai/agent/settings", { proactiveOnOpen: false });
    await req("GET", "/ai/briefing?trigger=open", undefined, 204);
    await req("PUT", "/ai/agent/settings", { proactiveOnOpen: true });
    expect((await req("GET", "/ai/briefing?trigger=open")).date).toBe(romeDay(0));
  });

  it("riepilogo settimanale: completate reali, tempo pianificato distinto da quello effettivo (mai inventato)", async () => {
    const done = await task({ title: `Completata ${tag}`, estimatedMinutes: 40 });
    await req("PATCH", `/tasks/${done.id}`, { status: "COMPLETED", actualMinutes: 25 });
    const summary = await req("GET", "/ai/summary/weekly");
    expect(summary.weekStart <= romeDay(0) && summary.weekEnd > romeDay(0)).toBe(true);
    expect(summary.completed.some((item: Json) => item.taskId === done.id)).toBe(true);
    expect(summary.recordedActualMinutes).toBeGreaterThanOrEqual(25);
    expect(summary.limitations.join(" ")).toMatch(/non è tempo effettivamente svolto/u);
    const past = await req("GET", "/ai/summary/weekly?weekStart=2001-01-03");
    expect(past.weekStart).toBe("2001-01-01");
    expect(past.completed).toEqual([]);
    expect(past.recordedActualMinutes).toBeNull();
  });

  it("dal suggerimento alla proposta: origine «suggestion», nessuna applicazione senza conferma esplicita", async () => {
    const pref = await req("POST", "/time-preferences", { date: romeDay(1), kind: "AVAILABLE", start: "15:00", end: "18:00", title: "Pomeriggio" }, 201);
    preferences.push(pref);
    const exam = await task({ title: `Consegna ${tag}`, dueOn: romeDay(2), estimatedMinutes: 60 });
    const situation = (await situations()).find((s) => s.kind === "deadline_soon" && s.refs.some((ref: Json) => ref.id === exam.id))!;
    expect(situation.suggestion.action).toBe("planning-proposal");
    const result = await req("POST", `/ai/suggestions/${encodeURIComponent(situation.key)}/propose`, undefined, 201);
    expect(result.proposal.origin).toBe("suggestion");
    expect(result.proposal.status).toBe("awaiting_confirmation");
    expect((await pool.query("select count(*)::int as n from the_plan.schedule_blocks where task_id=$1", [exam.id])).rows[0].n).toBe(0);
    const applied = await req("POST", `/ai/proposals/${result.proposal.id}/confirm`, { revision: result.proposal.revision, hash: result.proposal.hash, confirmationKey: key() });
    expect(applied.operation.status).toBe("applied");
    expect((await pool.query("select count(*)::int as n from the_plan.schedule_blocks where task_id=$1 and status='PLANNED'", [exam.id])).rows[0].n).toBe(1);
    const stuck = await task({ title: `Bloccata ${tag}`, status: "BLOCKED" });
    const blocked = (await situations()).find((s) => s.kind === "blocked" && s.refs.some((ref: Json) => ref.id === stuck.id))!;
    await req("POST", `/ai/suggestions/${encodeURIComponent(blocked.key)}/propose`, undefined, 409);
    await req("POST", `/ai/suggestions/${encodeURIComponent(`overdue:${randomUUID()}:x`)}/propose`, undefined, 404);
  });

  it("strumenti deterministici nel registro, soggetti ai permessi di lettura", async () => {
    const names = toolCatalog().filter((tool) => tool.category === "deterministic").map((tool) => tool.name);
    expect(names).toEqual(expect.arrayContaining(["briefing.daily", "summary.weekly", "situations.list"]));
    const context = { pool, environment: runtime.environment, connectionId: connection.id, conversationId: null, runId: null, signal: new AbortController().signal, permissions: new Set(["read.calendar", "read.missions", "share.calendar", "share.missions"]) } as Json;
    const result = await invokeTool(context, "briefing.daily", {});
    expect(result.status).toBe("completed");
    expect((result.output!.data as Json).factsHash).toMatch(/^[0-9a-f]{64}$/u);
    expect((await invokeTool({ ...context, permissions: new Set(["read.missions"]) }, "situations.list", {})).status).toBe("denied");
  });

  it("sintesi del briefing: solo su richiesta esplicita, riusata finché i fatti non cambiano, consumo registrato", async () => {
    const before = mock.bodies.length;
    await req("POST", "/ai/briefing/synthesis", {}, 400);
    mock.script.push("Oggi hai poche scadenze: nessuna fascia libera inventata.");
    const first = await req("POST", "/ai/briefing/synthesis", { connectionId: connection.id });
    expect(first.cached).toBe(false);
    expect(first.text).toContain("scadenze");
    expect(mock.bodies.length).toBe(before + 1);
    const sent = JSON.stringify(mock.bodies.at(-1));
    expect(sent).toContain("FATTI LOCALI");
    const again = await req("POST", "/ai/briefing/synthesis", { connectionId: connection.id });
    expect(again.cached).toBe(true);
    expect(again.text).toBe(first.text);
    expect(mock.bodies.length).toBe(before + 1);
    const usage = await pool.query("select call_kind from the_plan.ai_usage_events where connection_id=$1 and outcome='briefing'", [connection.id]);
    expect(usage.rows.map((row) => row.call_kind)).toEqual(["inference"]);
    // fatti cambiati → nuova impronta → la cache non viene riusata
    await task({ title: `Nuova scadenza ${tag}`, dueOn: romeDay(0) });
    mock.script.push("Aggiornato.");
    expect((await req("POST", "/ai/briefing/synthesis", { connectionId: connection.id })).cached).toBe(false);
  });
});
