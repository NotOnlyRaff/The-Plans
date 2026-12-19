import type { FastifyInstance } from "fastify";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { CalendarRange, TaskSummary } from "@the-plan/contracts";
import { createApp } from "../../src/app.js";
import { romeDate } from "../../src/mission/recurrence.js";

/**
 * Sprint 09.3 · la Timeline legge una settimana in una richiesta: sedute con stato e progresso della propria data,
 * stima dei blocchi, estremo `to` escluso. Senza `sessions` la risposta resta quella dei chiamanti esistenti.
 */
const url = process.env.THE_PLAN_TEST_DATABASE_URL;
const shift = (date: string, days: number) => { const d = new Date(date + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + days); return d.toISOString().slice(0, 10); };
const weekday = (date: string) => new Date(date + "T12:00:00Z").getUTCDay() || 7;

describe.skipIf(!url)("Sprint 09.3 · lettura della settimana per la Timeline", () => {
  let pool: pg.Pool;
  let app: FastifyInstance;
  const today = romeDate(new Date());
  const ids: string[] = [];
  let series = "";
  const steps: string[] = [];
  let work = "";

  async function call<T>(method: "GET" | "POST" | "PUT" | "PATCH", path: string, payload?: object): Promise<T> {
    const response = await app.inject({ method, url: path, payload });
    if (response.statusCode >= 300) throw new Error(`${method} ${path}: ${response.statusCode} ${response.body}`);
    return response.json() as T;
  }
  const week = (extra = "") => call<CalendarRange>("GET", `/calendar?from=${shift(today, -6)}&to=${shift(today, 7)}&taskId=${series}${extra}`);

  beforeAll(async () => {
    pool = new pg.Pool({ connectionString: url });
    app = createApp({ pool, checkDatabase: () => pool.query("select 1"), environment: "test" });
    series = (await call<TaskSummary>("POST", "/tasks", { title: "Timeline 09.3 · serie", estimatedMinutes: 50 })).id;
    ids.push(series);
    for (const title of ["Uno", "Due", "Tre", "Quattro"]) {
      const step = await call<TaskSummary>("POST", "/tasks", { title, parentId: series });
      steps.push(step.id); ids.push(step.id);
    }
    // I passi esistono prima delle sedute del collaudo.
    await pool.query("update the_plan.tasks set created_at=now() - interval '30 days' where id = any($1::uuid[])", [ids]);
    const days = [shift(today, -4), shift(today, -2), shift(today, 2)];
    await call("PUT", `/tasks/${series}/recurrence`, { kind: "weekly", anchorDate: shift(today, -14), weekdays: [...new Set(days.map(weekday))].sort(), time: "18:00", endDate: shift(today, 21) });
    for (const step of steps.slice(0, 2)) await call("PATCH", `/tasks/${series}/occurrences/${days[0]}/steps/${step}`, { completed: true });
    await call("PATCH", `/tasks/${series}/occurrences/${days[1]}`, { scheduledDate: shift(today, 1), scheduledTime: "10:00", reschedule: true });
    work = (await call<TaskSummary>("POST", "/tasks", { title: "Timeline 09.3 · lavoro", estimatedMinutes: 45 })).id;
    ids.push(work);
    await call("POST", "/schedule-blocks", { taskId: work, date: shift(today, 3), flexibility: "FLEXIBLE" });
  });
  afterAll(async () => {
    if (ids.length) await pool.query("update the_plan.tasks set deleted_at=now() where id = any($1::uuid[])", [ids]);
    await app?.close(); await pool?.end();
  });

  it("ogni seduta porta lo stato e il progresso della propria data", async () => {
    const { occurrences } = await week("&sessions=1");
    const partial = occurrences.find((o) => o.key === shift(today, -4))!;
    expect(partial).toMatchObject({ sessionState: "partial", stepCount: 4, completedStepCount: 2 });
    expect(partial).not.toHaveProperty("steps");
    const moved = occurrences.filter((o) => o.key === shift(today, -2));
    expect(moved).toHaveLength(1);
    expect(moved[0]).toMatchObject({ scheduledDate: shift(today, 1), originalDate: shift(today, -2), isRescheduled: true });
  });

  it("senza sessions la risposta dei chiamanti esistenti non cambia", async () => {
    const { occurrences } = await week();
    expect(occurrences.every((o) => o.stepCount === undefined)).toBe(true);
  });

  it("asOf fissa l'orologio: una seduta futura non è trascorsa, la stessa vista dopo lo è", async () => {
    const future = shift(today, 2);
    const before = (await week("&sessions=1")).occurrences.find((o) => o.key === future)!;
    expect(before.sessionState).toBe("planned");
    const later = (await week(`&sessions=1&asOf=${shift(today, 3)}T12:00:00%2B01:00`)).occurrences.find((o) => o.key === future)!;
    expect(later.sessionState).toBe("missed");
  });

  it("l'estremo to è escluso e i blocchi portano la stima della missione", async () => {
    const day = shift(today, 3);
    const inside = await call<CalendarRange>("GET", `/calendar?from=${day}&to=${shift(day, 1)}&taskId=${work}`);
    expect(inside.blocks).toHaveLength(1);
    expect(inside.blocks[0]).toMatchObject({ date: day, estimatedMinutes: 45 });
    const outside = await call<CalendarRange>("GET", `/calendar?from=${shift(day, -1)}&to=${day}&taskId=${work}`);
    expect(outside.blocks).toHaveLength(0);
  });
});
