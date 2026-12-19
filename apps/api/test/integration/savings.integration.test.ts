import { randomUUID } from "node:crypto";
import type { FastifyInstance } from "fastify";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { SavingsHistory, SavingsMission } from "@the-plan/contracts/savings";
import { createApp } from "../../src/app.js";
import { romeDate } from "../../src/mission/recurrence.js";

/**
 * Sprint 09.5.B · missioni di risparmio (solo database `audit*`).
 * Prove di accettazione 1-6 e 8 della specifica: versamenti, correzioni, prelievi, riuso di un'entrata, superamento,
 * risparmi preesistenti e missioni eliminate o annullate. Le prove con JARVIS sono in savings-jarvis.integration.test.ts.
 */
const url = process.env.THE_PLAN_TEST_DATABASE_URL;

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- risposte JSON eterogenee lette dai test
type Json = any;

const today = romeDate(new Date());
const shift = (days: number) => new Date(Date.parse(today) + days * 86_400_000).toISOString().slice(0, 10);

describe.skipIf(!url)("Sprint 09.5.B · missioni di risparmio", () => {
  let pool: pg.Pool;
  let app: FastifyInstance;
  const tasks: string[] = [];
  const positions: string[] = [];
  const entries: string[] = [];
  const accounts: string[] = [];

  async function req(method: "GET" | "POST" | "PATCH" | "DELETE", path: string, body?: object, status = 200): Promise<Json> {
    const response = await app.inject({ method, url: path, payload: body });
    expect(response.statusCode, `${method} ${path}: ${response.body}`).toBe(status);
    return response.body ? response.json() : null;
  }
  async function mission(title: string, extra: object = {}) {
    const task = await req("POST", "/tasks", { title, ...extra }, 201);
    tasks.push(task.id);
    return task;
  }
  async function saving(taskId: string, targetCents: number, extra: object = {}): Promise<SavingsMission> {
    const created: SavingsMission = await req("POST", `/savings/mission/${taskId}`, { targetCents, ...extra }, 201);
    positions.push(created.positionId);
    return created;
  }
  const move = (current: SavingsMission, body: object, status = 201) =>
    req("POST", `/savings/${current.positionId}/contributions`, { version: current.version, kind: "deposit", ...body }, status);
  const history = (positionId: string, query = ""): Promise<SavingsHistory> => req("GET", `/savings/${positionId}/contributions${query}`);
  async function income(cents: number, title = "Stipendio sintetico") {
    if (!accounts.length) accounts.push((await req("POST", "/economic/accounts", { title: "Conto sintetico", kind: "account" }, 201)).id);
    const entry = await req("POST", "/economic/entries", { title, kind: "income", state: "actual", day: shift(-3), cents, category: "stipendio", accountId: accounts[0] }, 201);
    entries.push(entry.id);
    return entry;
  }

  beforeAll(async () => {
    pool = new pg.Pool({ connectionString: url });
    expect((await pool.query("select current_database() as db")).rows[0].db).toMatch(/^audit(?:_[a-z]+)?$/u);
    app = createApp({ pool, checkDatabase: () => pool.query("select 1") });
  });

  afterAll(async () => {
    if (pool) {
      const own = [...positions, ...(await pool.query("select id from the_plan.economic_positions where task_id=any($1::uuid[])", [tasks])).rows.map((row) => row.id)];
      await pool.query("delete from the_plan.savings_contributions where position_id=any($1::uuid[])", [own]);
      await pool.query("delete from the_plan.economic_positions where id=any($1::uuid[])", [own]);
      await pool.query("delete from the_plan.economic_entries where id=any($1::uuid[])", [entries]);
      await pool.query("delete from the_plan.economic_accounts where id=any($1::uuid[])", [accounts]);
      await pool.query("delete from the_plan.economic_revisions where record_id=any($1::uuid[])", [[...own, ...entries, ...accounts]]);
      await pool.query("update the_plan.tasks set deleted_at=now() where id=any($1::uuid[]) or parent_id=any($1::uuid[])", [tasks]);
    }
    await app?.close();
    await pool?.end();
  });

  it("1 · due versamenti: 150 / 1.000 €, 15%, ritmo dalla scadenza e lo stesso accantonato nel Centro Economico", async () => {
    const before = (await req("GET", "/savings")) as { earmarkedCents: number | null };
    const task = await mission("Accumulare 1.000 €", { dueOn: shift(50) });
    expect(await req("GET", `/savings/mission/${task.id}`)).toEqual({ savings: null });
    const created = await saving(task.id, 100_000);
    expect(created).toMatchObject({ savedCents: 0, openingCents: 0, percent: 0, reached: false, due: shift(50), dueFromMission: true, mission: { id: task.id, status: "TODO" } });

    const monday = await move(created, { cents: 10_000, day: shift(-4), note: "Lunedì" });
    const friday = await move(monday.savings, { cents: 5_000 });
    expect(friday.savings).toMatchObject({
      savedCents: 15_000, targetCents: 100_000, remainingCents: 85_000, overCents: 0, percent: 15, reached: false,
      pace: { days: 50, weekCents: 11_900, monthCents: Math.ceil((85_000 * 30.4375) / 50) },
    });
    const items = (await history(created.positionId)).items;
    expect(items.map((item) => [item.day, item.cents, item.note])).toEqual([[today, 5_000, ""], [shift(-4), 10_000, "Lunedì"]]);

    const overview = await req("GET", "/savings");
    expect(overview.earmarkedCents).toBe((before.earmarkedCents ?? 0) + 15_000);
    expect((await req("GET", "/economic/overview")).earmarked).toBe(overview.earmarkedCents);
    const listed = (await req("GET", "/economic/positions")).items.find((item: Json) => item.id === created.positionId);
    expect(listed).toMatchObject({ cents: 15_000, openingCents: 0, taskId: task.id, taskTitle: "Accumulare 1.000 €" });
  });

  it("2 · correzione da 100 a 120 €: totale aggiornato, correzione leggibile e nessuna riga persa", async () => {
    const created = await saving((await mission("Correggere un versamento")).id, 100_000);
    const first = await move(created, { cents: 10_000, day: shift(-2) });
    const second = await move(first.savings, { cents: 5_000 });
    const fixed = await req("POST", `/savings/contributions/${first.id}/correct`, { version: second.savings.version, cents: 12_000 });
    expect(fixed.savings).toMatchObject({ savedCents: 17_000, percent: 17 });
    const again = await req("POST", `/savings/contributions/${fixed.id}/correct`, { version: fixed.savings.version, day: shift(-1) });
    const { items, total } = await history(created.positionId);
    expect(total).toBe(2);
    const row = items.find((item) => item.id === again.id)!;
    expect(row).toMatchObject({ cents: 12_000, day: shift(-1), corrections: [
      { fromCents: 10_000, toCents: 12_000, fromDay: shift(-2), toDay: shift(-2) }, { fromCents: 12_000, toCents: 12_000, fromDay: shift(-2), toDay: shift(-1) },
    ] });
    const stored = await pool.query("select state,cents::int from the_plan.savings_contributions where position_id=$1 order by created_at,cents", [created.positionId]);
    expect(stored.rows.filter((entry) => entry.state === "corrected")).toHaveLength(2);
    expect(stored.rows).toHaveLength(4);
    // Una riga già corretta non si corregge due volte; una correzione senza differenze non crea righe.
    await req("POST", `/savings/contributions/${first.id}/correct`, { version: again.savings.version, cents: 1 }, 409);
    await req("POST", `/savings/contributions/${again.id}/correct`, { version: again.savings.version, cents: 12_000 }, 400);
    // Ogni scrittura ha la sua istantanea tra le revisioni economiche.
    const revisions = await pool.query("select version,(snapshot->>'cents')::int as cents from the_plan.economic_revisions where entity='positions' and record_id=$1 order by version", [created.positionId]);
    expect(revisions.rows.map((entry) => entry.cents)).toEqual([0, 10_000, 15_000, 17_000, 17_000]);
  });

  it("3 · un prelievo non porta mai sotto zero; storno visibile; date future e doppio invio rifiutati", async () => {
    const created = await saving((await mission("Prelevare")).id, 50_000);
    const deposit = await move(created, { cents: 10_000 });
    expect(await move(deposit.savings, { kind: "withdrawal", cents: 10_001 }, 409)).toMatchObject({ code: "OVERDRAW", savedCents: 10_000 });
    const withdrawal = await move(deposit.savings, { kind: "withdrawal", cents: 4_000 });
    expect(withdrawal.savings.savedCents).toBe(6_000);
    // Stornare il versamento lascerebbe −40 €.
    await req("POST", `/savings/contributions/${deposit.id}/reverse`, { version: withdrawal.savings.version }, 409);
    await req("POST", `/savings/contributions/${deposit.id}/correct`, { version: withdrawal.savings.version, cents: 3_999 }, 409);
    const reversed = await req("POST", `/savings/contributions/${withdrawal.id}/reverse`, { version: withdrawal.savings.version });
    expect(reversed.savings.savedCents).toBe(10_000);
    expect((await history(created.positionId)).items.find((item) => item.id === withdrawal.id)).toMatchObject({ state: "reversed", cents: 4_000 });

    await move(reversed.savings, { cents: 100, day: shift(1) }, 400);
    await move(reversed.savings, { cents: 0 }, 400);
    await move(reversed.savings, { cents: 100, extra: true }, 400);
    const twice = await Promise.all([0, 1].map(() => app.inject({ method: "POST", url: `/savings/${created.positionId}/contributions`, payload: { version: reversed.savings.version, kind: "deposit", cents: 2_500 } })));
    expect(twice.map((response) => response.statusCode).sort()).toEqual([201, 409]);
    const conflict = twice.find((response) => response.statusCode === 409)!.json();
    expect(conflict).toMatchObject({ code: "VERSION", current: { savedCents: 12_500, version: reversed.savings.version + 1 } });
  });

  it("4 · riuso di uno stipendio su due risparmi senza superarlo e senza cambiare i redditi", async () => {
    const entry = await income(150_000);
    const month = await req("GET", "/economic/overview");
    const [a, b] = [await saving((await mission("Primo salvadanaio")).id, 100_000), await saving((await mission("Secondo salvadanaio")).id, 100_000)];
    const first = await move(a, { cents: 15_000, sourceEntryId: entry.id });
    const second = await move(b, { cents: 5_000, sourceEntryId: entry.id });
    expect((await history(a.positionId)).items[0]).toMatchObject({ day: shift(-3), source: { entryId: entry.id, title: "Stipendio sintetico", cents: 150_000 } });
    expect((await req("GET", "/savings/sources?q=sintetico")).items.find((item: Json) => item.entryId === entry.id)).toMatchObject({ remainingCents: 130_000 });
    expect(await move(second.savings, { cents: 140_000, sourceEntryId: entry.id }, 409)).toMatchObject({ code: "SOURCE", remainingCents: 130_000 });
    const fixed = await req("POST", `/savings/contributions/${first.id}/correct`, { version: first.savings.version, cents: 145_000 });
    expect(fixed.savings.savedCents).toBe(145_000);
    await req("POST", `/savings/contributions/${fixed.id}/correct`, { version: fixed.savings.version, cents: 145_001 }, 409);
    await move(second.savings, { kind: "withdrawal", cents: 1, sourceEntryId: entry.id }, 400);

    const after = await req("GET", "/economic/overview");
    expect([after.actualIncome, after.actualExpense, after.liquid]).toEqual([month.actualIncome, month.actualExpense, month.liquid]);
    // L'entrata non si riduce sotto la quota destinata, né si annulla.
    const body = { title: entry.title, kind: "income", day: entry.day, category: "stipendio", accountId: accounts[0], version: entry.version };
    expect((await req("PATCH", `/economic/entries/${entry.id}`, { ...body, state: "actual", cents: 149_999 }, 409)).message).toContain("destinata a un risparmio");
    await req("PATCH", `/economic/entries/${entry.id}`, { ...body, state: "cancelled", cents: 150_000 }, 409);
    await req("PATCH", `/economic/entries/${entry.id}`, { ...body, state: "actual", cents: 160_000 });
    await expect(pool.query("update the_plan.economic_entries set cents=100 where id=$1", [entry.id])).rejects.toMatchObject({ code: "23514" });
  });

  it("5 · cifra raggiunta e superata: la missione resta aperta e in primo piano compaiono gli euro accanto ai passi", async () => {
    const task = await mission("Superare la cifra", { areaId: "lavoro", dueOn: today });
    await mission("Un passo", { parentId: task.id });
    const created = await saving(task.id, 100_000, { openingCents: 95_000 });
    const over = await move(created, { cents: 10_000 });
    expect(over.savings).toMatchObject({ savedCents: 105_000, openingCents: 95_000, remainingCents: 0, overCents: 5_000, percent: 105, reached: true, pace: null, mission: { status: "TODO" } });
    expect((await req("GET", `/tasks/${task.id}`)).status).toBe("TODO");
    const page = await req("GET", "/missions/focus?q=Superare%20la%20cifra");
    expect(page.items[0]).toMatchObject({ id: task.id, progress: { done: 0, total: 1, of: "steps" }, savings: { savedCents: 105_000, targetCents: 100_000, percent: 105, reached: true } });
    const [other] = (await req("GET", "/missions/focus?q=Prelevare")).items;
    expect(other.savings).toMatchObject({ savedCents: 12_500 });
  });

  it("6 · un risparmio preesistente conserva il valore e diventa il saldo iniziale; poi il saldo non si scrive più a mano", async () => {
    const manual = await req("POST", "/economic/positions", { title: "Fondo viaggio", kind: "savings", cents: 42_500, targetCents: 80_000 }, 201);
    positions.push(manual.id);
    const unlinked = (await req("GET", "/savings")).unlinked.find((item: Json) => item.positionId === manual.id);
    expect(unlinked).toMatchObject({ savedCents: 42_500, openingCents: 42_500, taskId: null });
    const body = { title: "Fondo viaggio", kind: "savings", targetCents: 80_000 };
    const edited = await req("PATCH", `/economic/positions/${manual.id}`, { ...body, cents: 43_000, version: manual.version });

    const task = await mission("Viaggio");
    await req("POST", `/savings/mission/${task.id}`, { positionId: manual.id, version: manual.version }, 409);
    const linked = await req("POST", `/savings/mission/${task.id}`, { positionId: manual.id, version: edited.version }, 201);
    expect(linked).toMatchObject({ savedCents: 43_000, openingCents: 43_000, targetCents: 80_000, mission: { id: task.id } });
    expect((await req("PATCH", `/economic/positions/${manual.id}`, { ...body, cents: 50_000, version: linked.version }, 409)).message).toContain("deriva dai versamenti");
    await req("PATCH", `/economic/positions/${manual.id}`, { ...body, cents: 43_000, targetCents: null, version: linked.version }, 409);
    const renamed = await req("PATCH", `/economic/positions/${manual.id}`, { ...body, title: "Viaggio a Lisbona", cents: 43_000, version: linked.version });
    // Una missione ha un solo obiettivo economico e un risparmio una sola missione.
    await req("POST", `/savings/mission/${task.id}`, { targetCents: 1_000 }, 409);
    await req("POST", `/savings/mission/${(await mission("Altra missione")).id}`, { positionId: manual.id, version: renamed.version }, 409);

    const resized = await req("PATCH", `/savings/${manual.id}`, { version: renamed.version, targetCents: 90_000, due: shift(10) });
    expect(resized).toMatchObject({ targetCents: 90_000, due: shift(10), dueFromMission: false });
    const released = await req("POST", `/savings/${manual.id}/unlink`, { version: resized.version });
    expect(released).toMatchObject({ taskId: null, mission: null, savedCents: 43_000 });
    // Il database rifiuta comunque un saldo che il registro non spiega.
    await expect(pool.query("update the_plan.economic_positions set cents=1 where id=$1", [manual.id])).rejects.toMatchObject({ code: "23514" });
  });

  it("8 · missione eliminata o annullata: collegamento sciolto, saldo e storico intatti", async () => {
    for (const how of ["trash", "cancel"] as const) {
      const task = await mission(`Da chiudere ${how} ${randomUUID().slice(0, 4)}`);
      const deposit = await move(await saving(task.id, 10_000), { cents: 2_500, note: "Resta" });
      if (how === "trash") await req("DELETE", `/tasks/${task.id}`);
      else await req("PATCH", `/tasks/${task.id}`, { status: "CANCELLED", version: task.version });
      const kept = await history(deposit.savings.positionId);
      expect(kept).toMatchObject({ savings: { savedCents: 2_500, taskId: null, mission: null }, items: [{ cents: 2_500, note: "Resta" }] });
      await req("POST", `/savings/mission/${task.id}`, { targetCents: 1_000 }, how === "trash" ? 404 : 409);
    }
  });

  it("storico paginato, voci inesistenti e id non validi", async () => {
    const created = await saving((await mission("Pagine")).id, 100_000);
    let current = created;
    for (let index = 1; index <= 5; index += 1) current = (await move(current, { cents: index * 100, day: shift(-index) })).savings;
    const first = await history(created.positionId, "?limit=2");
    const last = await history(created.positionId, "?limit=2&offset=4");
    expect([first.items.map((item) => item.cents), first.hasMore, first.total]).toEqual([[100, 200], true, 5]);
    expect([last.items.map((item) => item.cents), last.hasMore]).toEqual([[500], false]);
    await req("GET", `/savings/${randomUUID()}/contributions`, undefined, 404);
    await req("GET", "/savings/mission/non-valido", undefined, 400);
    await req("POST", `/savings/mission/${randomUUID()}`, { targetCents: 100 }, 404);
    await req("POST", `/savings/mission/${(await mission("Senza cifra")).id}`, { targetCents: 0 }, 400);
  });
});
