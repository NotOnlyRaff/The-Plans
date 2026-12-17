import { randomUUID } from "node:crypto";
import type { FastifyInstance } from "fastify";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../../src/app.js";
import { occupiedSlots, planContext, plusDay } from "../../src/mission/planning.js";
import { romeDate } from "../../src/mission/recurrence.js";

const url = process.env.THE_PLAN_TEST_DATABASE_URL;
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- risposte JSON eterogenee lette dai test
type Json = any;

describe.skipIf(!url)("Sprint 06.0 · disponibilità degli eventi, missioni annullate, route strategiche", () => {
  let pool: pg.Pool;
  let app: FastifyInstance;
  const events: string[] = [];
  const tasks: string[] = [];
  const prefs: string[] = [];
  async function req(method: "GET" | "POST" | "PUT" | "PATCH", path: string, body?: object, status = 200): Promise<Json> {
    const response = await app.inject({ method, url: path, payload: body });
    expect(response.statusCode, `${method} ${path}: ${response.body}`).toBe(status);
    return response.json();
  }
  beforeAll(async () => {
    pool = new pg.Pool({ connectionString: url });
    expect((await pool.query("select current_database() as db")).rows[0].db).toBe("audit");
    app = createApp({ pool, checkDatabase: () => pool.query("select 1") });
  });
  afterAll(async () => {
    await pool.query("delete from the_plan.calendar_events where id=any($1::uuid[])", [events]);
    await pool.query("delete from the_plan.time_preferences where id=any($1::uuid[])", [prefs]);
    await pool.query("update the_plan.tasks set deleted_at=now() where id=any($1::uuid[])", [tasks]);
    await app.close();
    await pool.end();
  });

  it("distingue impegno, evento informativo e riposo protetto senza inventare disponibilità", async () => {
    // Giorno lontano e casuale: nessun altro dato di test.
    const day = plusDay("2040-01-01", Math.floor(Math.random() * 3000)), next = plusDay(day, 1);
    const read = async () => {
      const calendar = await req("GET", `/calendar?from=${day}&to=${next}`);
      const balance = await req("GET", `/strategic/balance?from=${day}&to=${day}`);
      const blocked = occupiedSlots(await planContext(pool, day, next)).some((slot) => Date.parse(slot.end) - Date.parse(slot.start) >= 23 * 3600000);
      return { occupied: calendar.occupiedMinutes, balance: balance.occupiedMinutes, free: balance.freeMinutes, blocked };
    };
    const { id } = await req("POST", "/calendar-events", { title: "Giornata libera", date: day, allDay: true, occupancy: "INFO" }, 201);
    events.push(id);
    expect(await read()).toMatchObject({ occupied: 0, balance: 0, blocked: false });
    const pref = await req("POST", "/time-preferences", { date: day, kind: "AVAILABLE", title: "Fascia", start: "10:00", end: "12:00" }, 201);
    prefs.push(pref.id);
    const info = await read();
    expect(info.free).toBeGreaterThan(0);
    expect(info.free).toBeLessThanOrEqual(120); // solo la fascia dichiarata, mai 24 ore
    await req("PATCH", `/calendar-events/${id}`, { version: 1, occupancy: "REST" });
    expect(await read()).toEqual({ occupied: 0, balance: 0, free: 0, blocked: true });
    await req("PATCH", `/calendar-events/${id}`, { version: 2, title: "Titolo diverso" });
    expect((await read()).occupied).toBe(0); // una modifica parziale conserva la scelta
    await req("PATCH", `/calendar-events/${id}`, { version: 3, occupancy: "BUSY" });
    const busy = await read();
    expect(busy.occupied).toBeGreaterThanOrEqual(23 * 60);
    expect(busy).toMatchObject({ free: 0, blocked: true });
    await req("PATCH", `/calendar-events/${id}`, { version: 4, occupancy: "ALTRO" }, 400);
  });

  it("toglie scadenze e ricorrenze future delle missioni annullate e le ritrova al ripristino", async () => {
    const day = plusDay(romeDate(new Date()), 3);
    const past = plusDay(day, -10);
    const task = await req("POST", "/tasks", { title: `Annullabile ${randomUUID()}`, dueOn: day, estimatedMinutes: 30 }, 201);
    tasks.push(task.id);
    await req("PUT", `/tasks/${task.id}/recurrence`, { kind: "daily", anchorDate: past, time: "09:00", expectedVersion: null });
    const read = async () => {
      const calendar = await req("GET", `/calendar?from=${day}&to=${plusDay(day, 1)}&taskId=${task.id}`);
      return [calendar.deadlines.length, calendar.occurrences.length, calendar.occupiedMinutes];
    };
    expect(await read()).toEqual([1, 1, 30]);
    await req("PATCH", `/tasks/${task.id}`, { status: "CANCELLED" });
    expect(await read()).toEqual([0, 0, 0]);
    expect((await req("GET", `/calendar?from=${past}&to=${plusDay(past, 1)}&taskId=${task.id}`)).occurrences).toHaveLength(1);
    expect((await req("GET", `/tasks/${task.id}`)).dueOn).toBe(day);
    await req("PATCH", `/tasks/${task.id}`, { status: "TODO" });
    expect(await read()).toEqual([1, 1, 30]);
  });

  it("applica alle route strategiche la protezione di rete locale", async () => {
    const payload = { kind: "vision", title: "Esterna", data: { category: "vision", text: "", time: { kind: "open" } } };
    for (const headers of [{ origin: "https://esterno.example" }, { host: "esterno.example" }]) {
      const response = await app.inject({ method: "POST", url: "/strategic/records", headers, payload });
      expect(response.statusCode, response.body).toBe(403);
    }
  });
});
