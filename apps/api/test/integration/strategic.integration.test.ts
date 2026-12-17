
import Fastify from "fastify";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { registerStrategicRoutes } from "../../src/strategic/routes.js";

const url = process.env.THE_PLAN_STRATEGIC_TEST_DATABASE_URL;
const suite = url ? describe : describe.skip;
suite("strategic PostgreSQL", () => {
  const app = Fastify();
  let pool: pg.Pool;
  beforeAll(async () => {
    if (new URL(url!).pathname !== "/audit") throw new Error("Serve il database audit.");
    pool = new pg.Pool({ connectionString: url });
    registerStrategicRoutes(app, pool);
  });
  afterAll(async () => { await app.close(); await pool?.end(); });

  it("persiste visione e revisioni, rifiutando una scrittura concorrente", async () => {
    const created = await app.inject({ method: "POST", url: "/strategic/records",
      payload: { kind: "vision", title: "Visione di prova", data: { category: "direction", text: "Prova strategica", time: { kind: "open" } } } });
    expect(created.statusCode).toBe(201);
    const { id } = created.json<{ id: string }>();
    const update = (status: string) => app.inject({ method: "PATCH", url: `/strategic/records/${id}`, payload: { status, version: 1 } });
    expect((await Promise.all([update("paused"), update("archived")])).map((item) => item.statusCode).sort()).toEqual([200, 409]);
    const history = await app.inject(`/strategic/records/${id}/history`);
    expect(history.json().map((entry: { version: number }) => entry.version)).toEqual([2, 1]);
    const newApp = Fastify();
    registerStrategicRoutes(newApp, pool);
    try {
      const reload = await newApp.inject("/strategic/records?kind=vision");
      expect(reload.json().items.find((entry: { id: string }) => entry.id === id)).toMatchObject({ version: 2 });
    } finally { await newApp.close(); }
  });

  it("usa lo stesso obiettivo multi-area, preserva indicatori e controlla i cicli", async () => {
    const make = async (title: string, areaIds: string[]) => {
      const res = await app.inject({ method: "POST", url: "/strategic/goals", payload: { title, areaIds, status: "ACTIVE", targetDate: null } });
      expect(res.statusCode).toBe(201);
      return res.json<{ id: string }>().id;
    };
    const first = await make("Traguardo multidisciplinare", ["musica", "lavoro"]);
    const second = await make("Obiettivo indipendente", []);
    const link = (from: string, to: string) => app.inject({ method: "POST", url: "/strategic/relations", payload: { from, to, kind: "dependency" } });
    expect((await link(first, second)).statusCode).toBe(201);
    expect((await link(second, first)).statusCode).toBe(409);
    const simulated = await app.inject({ method: "POST", url: "/strategic/simulate", payload: {
      from: "2026-12-01", to: "2026-12-02", strategic: { change: "Sospensione ipotetica", goalId: first },
    } });
    expect(simulated.json().affectedGoals).toEqual([expect.objectContaining({ id: second, direct: true })]);
    const list = (await app.inject("/strategic/horizon")).json().entities;
    expect(list.filter((row: { id: string }) => row.id === first)).toEqual([expect.objectContaining({ areaIds: ["lavoro", "musica"], targetDate: null })]);
    expect(list.find((row: { id: string }) => row.id === second)).toMatchObject({ areaIds: [] });
    for (const data of [{ mode: "quantitative", initial: 0, current: 3, target: 7, unit: "brani" }, { mode: "qualitative", observation: "Pratica più fluida" }, { mode: "milestones" }, { mode: "frequency" }]) {
      const result = await app.inject({ method: "POST", url: "/strategic/records", payload: { kind: "indicator", goalId: first, title: data.mode, data } });
      expect(result.statusCode).toBe(201);
    }
    await pool.query("insert into the_plan.milestones(title,goal_id,completed) values('Verifica', $1, true)", [first]);
    expect((await app.inject(`/strategic/goals/${first}/progress`)).json().milestones).toEqual({ total: 1, completed: 1 });
  });

  it("salva simulazioni e revisioni senza scrivere nel piano reale", async () => {
    const count = async () => (await pool.query("select (select count(*) from the_plan.tasks) as tasks, (select count(*) from the_plan.schedule_blocks) as blocks")).rows[0];
    const before = await count();
    const scenario = { from: "2026-12-01", to: "2026-12-02", economic: { currency: "EUR", opening: 500, income: 300, expense: 200, reserve: 300 } };
    expect((await app.inject({ method: "POST", url: "/strategic/simulate", payload: scenario })).statusCode).toBe(200);
    for (const [kind, data] of Object.entries({
      scenario, review: { cadence: "Mensile", date: "2026-12-01", observations: "", nextActions: "" },
      decision: { date: "2026-12-01", decision: "Scelta di prova", context: "", reasons: "", alternatives: "", evidence: "", assumptions: "", risks: "", expected: "", observed: "", lessons: "" },
      season: { mode: "Recovery", from: "2026-12-01", to: "2026-12-30", priorities: "", resources: "", availability: "", constraints: "", observations: "" },
    })) {
      const result = await app.inject({ method: "POST", url: "/strategic/records", payload: { kind, title: "Audit strategico", data } });
      expect(result.statusCode).toBe(201);
    }
    expect(await count()).toEqual(before);
    const balance = await app.inject("/strategic/balance?from=2026-12-01&to=2026-12-02");
    expect(balance.statusCode).toBe(200);
    expect(balance.json()).toMatchObject({ declaredMinutes: null, freeMinutes: null });
  });
});
