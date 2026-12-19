import type { FastifyInstance } from "fastify";
import type { FocusBranch, FocusOverview, FocusPage, TaskSummary } from "@the-plan/contracts";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../../src/app.js";
import { romeDate } from "../../src/mission/recurrence.js";
import { assertAudit, caller, seedFocusScenario, seedFocusVolume, shiftDay, type Call } from "../fixtures/focus-scenario.js";

const url = process.env.THE_PLAN_FOCUS_TEST_DATABASE_URL;

/** Database dedicato `audit_*`: il test svuota le missioni. */
describe.skipIf(!url)("Sprint 09.2 · missioni in primo piano su PostgreSQL", () => {
  const today = romeDate(new Date());
  let pool: pg.Pool;
  let app: FastifyInstance;
  let call: Call;
  let ids: Record<string, string>;
  const focus = (query = "") => call("GET", `/missions/focus${query}`) as Promise<FocusPage>;
  const overview = () => call("GET", "/missions/overview") as Promise<FocusOverview>;
  const reset = () => pool.query("truncate the_plan.tasks cascade");

  beforeAll(async () => {
    pool = new pg.Pool({ connectionString: url });
    await assertAudit(pool);
    app = createApp({ pool, checkDatabase: () => pool.query("select 1"), environment: "test" });
    call = caller(app);
    await reset();
    ({ ids } = await seedFocusScenario(app, pool, today));
  });
  afterAll(async () => { await app?.close(); await pool?.end(); });

  it("ordina la giornata del collaudo e la racconta uguale a Home, mondi ed elenco", async () => {
    const page = await focus();
    expect(page.items.map((item) => item.id)).toEqual(
      ["portfolio", "demo", "legs", "document", "accountant", "exam", "harmony", "live", "ideas"].map((key) => ids[key]));
    expect(page.counts).toEqual({ main: 9, openSteps: 15, mainToday: 7 });
    expect(page.items[0]!.lead).toMatchObject({ taskId: ids["portfolio.3"], priority: "CRITICAL", reason: { kind: "due-today" } });
    expect(page.items[2]).toMatchObject({ progress: { done: 2, total: 7, of: "session" }, nextStep: { title: "Affondi" }, openSteps: 5 });
    expect(page.items[6]!.lead.reason).toMatchObject({ kind: "rescheduled-today", occurrenceKey: shiftDay(today, -2) });
    const home = await overview();
    expect(home.counts).toEqual(page.counts);
    expect(home.top).toEqual(page.items.slice(0, 3));
    for (const [areaId, world] of Object.entries(home.worlds)) {
      const filtered = await focus(`?areaId=${areaId}`);
      expect(world).toEqual({ counts: filtered.counts, top: filtered.items[0] ?? null });
    }
    expect(home.worlds.musica!.counts.main + home.worlds.rap!.counts.main).toBe(4);
  });

  it("il ramo aperto legge la seduta di oggi per le serie e l'ordine manuale per le altre", async () => {
    const legs = await call("GET", `/missions/focus/${ids.legs}/steps`) as FocusBranch;
    expect(legs).toMatchObject({ of: "session", session: { key: today } });
    expect(legs.steps.map((step) => step.status)).toEqual(["COMPLETED", "COMPLETED", "TODO", "TODO", "TODO", "TODO", "TODO"]);
    const portfolio = await call("GET", `/missions/focus/${ids.portfolio}/steps`) as FocusBranch;
    expect(portfolio.steps.map((step) => step.id)).toEqual([1, 2, 3, 4].map((step) => ids[`portfolio.${step}`]));
    expect(portfolio.steps[0]!.status).toBe("COMPLETED");
    expect((await app.inject({ url: `/missions/focus/${ids["portfolio.3"]}/steps` })).statusCode).toBe(404);
  });

  it("la ricerca che trova solo una figlia restituisce il ramo", async () => {
    const page = await focus("?q=bozza%20al");
    expect(page.items).toHaveLength(1);
    expect(page.items[0]).toMatchObject({ id: ids.portfolio, matches: [{ taskId: ids["portfolio.3"] }] });
  });

  it("pianificata per un giorno passato e non svolta entra in oggi; una nuova data la toglie", async () => {
    const past = shiftDay(today, -5);
    const late = await call("POST", "/tasks", { title: "Sistemare l’archivio", areaId: "lavoro", priority: "HIGH", scheduledOn: past }) as TaskSummary;
    const entry = async () => (await focus()).items.find((item) => item.id === late.id);
    const page = await focus();
    expect(page.counts).toEqual({ main: 10, openSteps: 15, mainToday: 8 });
    // Stessa priorità e stesso giorno: il vincolo scaduto precede l'intenzione non svolta, che precede la scadenza di oggi.
    expect(page.items.slice(3, 6).map((item) => item.id)).toEqual([ids.document, late.id, ids.accountant]);
    expect(await entry()).toMatchObject({ band: "today", lead: { reason: { kind: "planned-past", date: past } } });
    await call("PATCH", `/tasks/${late.id}`, { scheduledOn: shiftDay(today, 1) });
    expect(await entry()).toMatchObject({ band: "other", lead: { reason: { kind: "planned-later", date: shiftDay(today, 1) } } });
    await call("PATCH", `/tasks/${late.id}`, { status: "COMPLETED" });
    expect((await focus()).counts).toEqual({ main: 9, openSteps: 15, mainToday: 7 });
  });

  it("chiudere la seduta la toglie da oggi senza duplicare la serie; ripianificare lo storico la riporta", async () => {
    await call("PATCH", `/tasks/${ids.legs}/occurrences/${today}`, { status: "completed" });
    let page = await focus();
    expect(page.items.filter((item) => item.id === ids.legs)).toMatchObject([{ band: "other", progress: null }]);
    expect(page.counts).toEqual({ main: 9, openSteps: 10, mainToday: 6 });
    await call("PATCH", `/tasks/${ids.harmony}/occurrences/${shiftDay(today, -2)}`, { scheduledDate: shiftDay(today, 1), reschedule: true });
    page = await focus();
    expect(page.items.find((item) => item.id === ids.harmony)!.lead.reason).toMatchObject({ kind: "session-later", date: shiftDay(today, 1) });
    expect(page.counts.mainToday).toBe(5);
  });

  it("oltre 250 righe il padre urgente è primo, anche se la figlia è oltre la prima pagina legacy", async () => {
    await reset();
    const branch = await seedFocusVolume(app, pool, today);
    const legacy = await call("GET", "/tasks?active=true&order=importanza") as TaskSummary[];
    expect(legacy).toHaveLength(250);
    expect(legacy.some((task) => task.id === branch.parentId)).toBe(true);
    expect(legacy.some((task) => task.id === branch.urgentId)).toBe(false);
    const first = await focus("?limit=20");
    expect(first.items[0]).toMatchObject({ id: branch.parentId, lead: { taskId: branch.urgentId } });
    const seen = [...first.items];
    for (let page = first; page.hasMore;) { page = await focus(`?limit=20&offset=${seen.length}`); seen.push(...page.items); }
    expect(new Set(seen.map((item) => item.id)).size).toBe(first.counts.main);
    expect(first.counts.main).toBe(46);
  });

  it("rifiuta ambiti non validi e descrive il vuoto senza inventare", async () => {
    expect((await app.inject({ url: "/missions/focus?areaId=altro" })).statusCode).toBe(400);
    await reset();
    expect(await focus()).toMatchObject({ counts: { main: 0, openSteps: 0, mainToday: 0 }, items: [], hasMore: false });
  });
});
