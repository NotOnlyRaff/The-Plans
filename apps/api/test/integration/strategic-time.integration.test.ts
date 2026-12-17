
import Fastify from "fastify";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { TimeAnalysis, TimeHypotheses, TimeSnapshot } from "../../../../packages/contracts/strategy/strategic-time.js";
import { registerStrategicRoutes } from "../../src/strategic/routes.js";

const url = process.env.THE_PLAN_STRATEGIC_TEST_DATABASE_URL;
const suite = url ? describe : describe.skip;
suite("Temporal Intelligence PostgreSQL", () => {
  const app = Fastify();
  let pool: pg.Pool;
  beforeAll(() => {
    if (new URL(url!).pathname !== "/audit") throw new Error("Serve il database audit.");
    pool = new pg.Pool({ connectionString: url });
    registerStrategicRoutes(app, pool);
  });
  afterAll(async () => { await app.close(); await pool?.end(); });

  it("preserva la fotografia, confronta alternative e non scrive sul calendario reale", async () => {
    const from = "2034-03-26", to = "2034-03-27"; // In Europe/Rome la domenica ha 23 ore.
    const { rows } = await pool.query<{ id: string; occupancy: string }>(`
      insert into the_plan.calendar_events(title, starts_at, ends_at, occupancy, flexibility,status) values
        ('Impegno A','2034-03-26T09:00+02','2034-03-26T11:00+02','BUSY','FIXED','PLANNED'),
        ('Impegno B','2034-03-26T10:00+02','2034-03-26T12:00+02','BUSY','FLEXIBLE','PLANNED'),
        ('Avviso','2034-03-26T09:00+02','2034-03-26T12:00+02','INFO','FIXED','PLANNED'),
        ('Riposo','2034-03-26T11:00+02','2034-03-26T13:00+02','REST','FIXED','PLANNED'),
        ('Annullato','2034-03-26T09:00+02','2034-03-26T14:00+02','BUSY','FIXED','CANCELLED'),
        ('Notte','2034-03-26T23:30+02','2034-03-27T00:30+02','BUSY','FLEXIBLE','COMPLETED')
      returning id,occupancy`);
    const ids = rows.map((row) => row.id);
    const selection = { calendar: true, preferences: true, recurrences: true, seasonId: null };
    await pool.query(`insert into the_plan.time_preferences(date,kind,title,"start","end")
      values ('2034-03-26','AVAILABLE','Fascia test','09:00','14:00')`);
    const { rows: tasks } = await pool.query<{ id: string }>("insert into the_plan.tasks(title,estimated_minutes,area_id) values ('Frequenza test',30,'musica') returning id");
    const task = tasks[0]!.id;
    const records: string[] = [];
    try {
      await pool.query("insert into the_plan.task_areas(task_id,area_id) values($1,'lavoro')", [task]);
      await pool.query(`insert into the_plan.recurrence_rules(task_id,kind,anchor_date,times_per_week)
        values ($1,'weekly-target','2034-03-20',3)`, [task]);
      const snapshotRes = await app.inject({ method: "POST", url: "/strategic/time/snapshot", payload: { from, to, selection } });
      expect(snapshotRes.statusCode, snapshotRes.body).toBe(200);
      const snapshot = snapshotRes.json<TimeSnapshot>();
      expect(snapshot.entries.some((item) => item.title === "Annullato")).toBe(false);
      expect(snapshot.frequencies.some((item) => item.taskId === task && item.required === 3)).toBe(true);
      const study: TimeHypotheses = { mode: "micro", grouping: "day", selection, changes: [], allocations: [], constraints: [] };
      const simulate = (changes: TimeHypotheses["changes"]) => app.inject({ method: "POST", url: "/strategic/simulate",
        payload: { from, to, temporalStudy: { ...study, changes, fingerprint: snapshot.fingerprint } } });
      const move = { kind: "move", target: rows[1]!.id, start: "2034-03-26T12:30+02:00", end: "2034-03-26T13:30+02:00" } as const;
      const preview = await simulate([move]);
      expect(preview.statusCode, preview.body).toBe(200);
      const { temporalAnalysis: analysis } = preview.json<{ temporalAnalysis: TimeAnalysis }>();
      expect(analysis.original).toMatchObject({ capacity: 2820, occupied: 240, completedScheduled: 60, overlap: 60, protectedOverlap: 60, declared: 300, free: 60 });
      expect(analysis.simulated).toMatchObject({ occupied: 240, overlap: 0, protectedOverlap: 30, free: 30 });
      expect(analysis.periods.map((item) => item.original.completedScheduled)).toEqual([30, 30]);
      expect(analysis.conflicts).toEqual([expect.objectContaining({ kind: "protected", minutes: 30 })]);
      expect(analysis.slotChecks).toEqual([]);
      const projection = await simulate([{ kind: "add", title: "Sessione", category: "Musica", effect: "busy", taskId: task,
        start: "2034-03-27T09:00+02:00", end: "2034-03-27T09:30+02:00" }]);
      expect(projection.json<{ temporalAnalysis: TimeAnalysis }>().temporalAnalysis.frequencyChanges)
        .toContainEqual(expect.objectContaining({ taskId: task, windowStart: "2034-03-27", simulatedPlanned: 1 }));
      expect(projection.json<{ temporalAnalysis: TimeAnalysis }>().temporalAnalysis.slotChecks)
        .toEqual([expect.objectContaining({ status: "availability-unknown", minutes: 30 })]);
      expect((await simulate([{ kind: "remove", target: rows[0]!.id }])).statusCode).toBe(400);
      async function save(title: string, temporalStudy: object) {
        const response = await app.inject({ method: "POST", url: "/strategic/records",
          payload: { kind: "scenario", title, data: { from, to, temporalStudy } } });
        expect(response.statusCode, response.body).toBe(201);
        const row = response.json<{ id: string; version: number; data: { temporalAnalysis: TimeAnalysis } }>();
        records.push(row.id);
        return row;
      }
      const saved = await save("Alternativa A", { ...study, changes: [move], fingerprint: snapshot.fingerprint });
      const duplicate = await save("Alternativa B", { ...study, reuse: { id: saved.id, version: saved.version } });
      expect(duplicate.data.temporalAnalysis.snapshot).toEqual(saved.data.temporalAnalysis.snapshot);
      expect(duplicate.data.temporalAnalysis.simulated.free).toBe(60);
      const reload = await app.inject("/strategic/records?kind=scenario");
      expect(reload.json().items).toContainEqual(expect.objectContaining({ id: saved.id, version: 1 }));
      expect((await app.inject(`/strategic/time/${saved.id}/freshness`)).json()).toMatchObject({ changed: false });
      const updated = await app.inject({ method: "PATCH", url: `/strategic/records/${saved.id}`,
        payload: { version: 1, data: { from, to, temporalStudy: { ...study, reuse: { id: saved.id, version: 1 } } } } });
      expect(updated.statusCode, updated.body).toBe(200);
      expect(updated.json().data.temporalAnalysis.snapshot.fingerprint).toBe(snapshot.fingerprint);
      expect((await pool.query("select starts_at from the_plan.calendar_events where id=$1", [move.target])).rows[0]!.starts_at.toISOString()).toBe("2034-03-26T08:00:00.000Z");
      await pool.query("update the_plan.calendar_events set title='Fonte cambiata',version=version+1 where id=$1", [move.target]);
      const freshness = await app.inject(`/strategic/time/${saved.id}/freshness`);
      expect(freshness.json()).toMatchObject({ changed: true });
      expect((await simulate([move])).statusCode).toBe(409);
    } finally {
      await pool.query("delete from the_plan.strategic_revisions where record_id=any($1::uuid[])", [records]);
      await pool.query("delete from the_plan.strategic_records where id=any($1::uuid[])", [records]);
      await pool.query("delete from the_plan.recurrence_rules where task_id=$1", [task]);
      await pool.query("delete from the_plan.task_areas where task_id=$1", [task]);
      await pool.query("delete from the_plan.tasks where id=$1", [task]);
      await pool.query("delete from the_plan.time_preferences where date=$1 and title='Fascia test'", [from]);
      await pool.query("delete from the_plan.calendar_events where id=any($1::uuid[])", [ids]);
    }
  });
});
