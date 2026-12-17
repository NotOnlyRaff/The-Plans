
import pg from "pg";
import { describe, expect, it } from "vitest";
import { createApp } from "../../src/app.js";
import type { EconomicAnalysis, EconomicSnapshot } from "../../../../packages/contracts/strategy/economic.js";

const url = process.env.THE_PLAN_ECONOMIC_TEST_DATABASE_URL;
describe.skipIf(!url)("Economic Intelligence · PostgreSQL audit", () => {
  it("registra conti, osservazioni, riconciliazioni, aggregati e scenari senza mutare i dati reali", async () => {
    if (new URL(url!).pathname !== "/audit") throw new Error("Serve audit.");
    const pool = new pg.Pool({ connectionString: url });
    const app = createApp({ pool, environment: "test", ai: { environment: "demo" }, checkDatabase: () => pool.query("select 1") });
    const accounts: string[] = [], records: string[] = [], flows: string[] = [], positions: string[] = [], goals: string[] = [];
    async function add(path: string, value: object) {
      const result = await app.inject({ method: "POST", url: path, payload: value });
      expect(result.statusCode, result.body).toBe(201);
      return result.json<{ id: string; version: number }>();
    }
    async function entry(value: object) {
      const result = await add("/economic/entries", { title: "Test", state: "actual", cadence: "once", category: "test economico", ...value });
      flows.push(result.id);
      return result;
    }
    const from = "2038-01-01", to = "2038-03-31";
    try {
      expect((await app.inject({ url: "/economic/overview", headers: { origin: "https://example.invalid" } })).statusCode).toBe(403);
      const a = await add("/economic/accounts", { title: "Audit conto", kind: "account" }); accounts.push(a.id);
      const b = await add("/economic/accounts", { title: "Audit contanti", kind: "cash" }); accounts.push(b.id);
      const stale = await app.inject({ method: "PATCH", url: `/economic/accounts/${a.id}`, payload: { title: "Obsoleto", kind: "account", version: 2 } });
      expect(stale.statusCode).toBe(409);
      const goal = await add("/strategic/goals", { title: "Obiettivo economico audit", areaIds: [], status: "ACTIVE", targetDate: null });
      goals.push(goal.id);
      const fund = await add("/economic/positions", { title: "Fondo audit", kind: "savings", goalId: goal.id, cents: 1000, targetCents: 5000 });
      positions.push(fund.id);
      expect((await app.inject(`/economic/goal/${goal.id}/savings`)).json()).toMatchObject({ id: fund.id, goalId: goal.id, cents: 1000 });
      await entry({ kind: "observation", cents: 100000, accountId: a.id, day: "2037-12-30" });
      await entry({ kind: "observation", cents: -1000, accountId: b.id, day: "2037-12-30" });
      await entry({ kind: "transfer", cents: 2000, accountId: a.id, toAccountId: b.id, day: "2037-12-31" });
      const plan = await entry({ kind: "income", state: "planned", cadence: "monthly", cents: 20000, accountId: a.id, day: "2038-01-31" });
      await entry({ kind: "income", cents: 20000, accountId: a.id, day: "2038-01-31", occurrenceDay: "2038-01-31", sourceId: plan.id });
      await entry({ kind: "aggregate-income", state: "planned", cents: 25000, day: from, until: "2038-01-31" });
      const expense = await entry({ kind: "expense", cents: 1000, accountId: a.id, day: "2038-01-07" });
      await entry({ kind: "aggregate-expense", cents: 3000, day: from, until: "2038-01-31" });
      await entry({ kind: "transfer", cents: 10000, accountId: a.id, toAccountId: b.id, day: "2038-02-10" });
      await entry({ kind: "expense", state: "cancelled", cents: 999, accountId: a.id, day: "2038-02-11" });
      const selection = { ledger: true, positions: false, accountIds: [] };
      const request = { from, to, selection };
      const result = await app.inject({ method: "POST", url: "/economic/snapshot", payload: request });
      expect(result.statusCode, result.body).toBe(200);
      const snapshot = result.json<EconomicSnapshot>();
      expect(snapshot.openingCents).toBe(99000);
      expect(snapshot.accounts.find((item) => item.id === b.id)?.openingCents).toBe(1000);
      expect(snapshot.flows.filter((item) => item.entryId === plan.id).map((item) => item.day)).toEqual(["2038-02-28", "2038-03-31"]);
      expect(snapshot.flows.find((item) => item.periodStart && item.kind === "income")?.cents).toBe(5000);
      expect(snapshot.flows.find((item) => item.periodStart && item.kind === "expense")?.cents).toBe(2000);
      const counted = async () => (await pool.query("select count(*)::int as n from the_plan.economic_entries")).rows[0]!.n;
      const before = await counted();
      const economicStudy = { selection, fingerprint: snapshot.fingerprint, mode: "dynamic", grouping: "month", opening: null, reserveCents: 80000,
        debts: [], links: [{ timeChange: 0, economicChange: 0, explanation: "Meno ore, ipotesi esplicita sul reddito" }],
        changes: [{ kind: "replace", entryId: plan.id, from: "2038-02-01", to, amount: 15000 },
          { kind: "add", title: "Acquisto", day: "2038-02-01", direction: "expense", amount: { low: 70000, central: 75000, high: 80000 } }] };
      const temporalStudy = { mode: "macro", grouping: "month", selection: { calendar: false, recurrences: false, preferences: false, seasonId: null },
        changes: [{ kind: "add", title: "Studio", category: "Studio", effect: "busy", start: "2038-02-01T10:00+01:00", end: "2038-02-01T11:00+01:00" }], allocations: [], constraints: [] };
      const data = { from, to, economicStudy, temporalStudy, strategic: { change: "Valutare acquisto" } };
      for (const mask of [1, 2, 3, 4, 5, 6, 7]) {
        const combination = await app.inject({ method: "POST", url: "/strategic/simulate", payload: {
          from, to, temporalStudy: mask & 1 ? temporalStudy : null, economicStudy: mask & 2 ? { ...economicStudy, links: [] } : null,
          strategic: mask & 4 ? data.strategic : null,
        } });
        expect(combination.statusCode, combination.body).toBe(200);
        const result = combination.json();
        expect(Boolean(result.temporalAnalysis)).toBe(Boolean(mask & 1));
        expect(Boolean(result.economicAnalysis)).toBe(Boolean(mask & 2));
        expect(Boolean(result.strategic)).toBe(Boolean(mask & 4));
      }
      const preview = await app.inject({ method: "POST", url: "/strategic/simulate", payload: data });
      expect(preview.statusCode, preview.body).toBe(200);
      const analysis = preview.json<{ economicAnalysis: EconomicAnalysis; temporalAnalysis: { simulated: { occupied: number } } }>();
      expect(analysis.temporalAnalysis.simulated.occupied).toBe(60);
      expect(analysis.economicAnalysis.prudent).toMatchObject({ actualIncome: 20000, actualExpense: 3000, expectedIncome: 35000, expectedExpense: 75000,
        firstBelowReserve: "2038-02-01", closing: 76000 });
      const saved = await add("/strategic/records", { kind: "scenario", title: "Audit economia", data }); records.push(saved.id);
      const duplicate = await add("/strategic/records", { kind: "scenario", title: "Audit alternativa", data: {
        ...data, economicStudy: { ...economicStudy, changes: economicStudy.changes.slice(0, 1), reuse: saved },
      } }); records.push(duplicate.id);
      expect(await counted()).toBe(before);
      const list = (await app.inject("/strategic/records?kind=scenario")).json().items;
      expect(list.find((item: { id: string }) => item.id === duplicate.id).data.economicAnalysis.prudent.closing).toBe(151000);
      expect((await app.inject(`/strategic/economic/${saved.id}/freshness`)).json()).toMatchObject({ changed: false });
      const update = await app.inject({ method: "PATCH", url: `/economic/entries/${expense.id}`, payload: {
        kind: "expense", title: "Correzione", state: "actual", category: "test economico", cents: 2000, accountId: a.id, day: "2038-01-07", version: 1,
      } });
      expect(update.statusCode, update.body).toBe(200);
      expect((await app.inject(`/economic/entries/${expense.id}/history`)).json().map((row: { version: number }) => row.version)).toEqual([2, 1]);
      expect((await app.inject(`/strategic/economic/${saved.id}/freshness`)).json()).toMatchObject({ changed: true });
    } finally {
      await app.close();
      await pool.query("delete from the_plan.strategic_revisions where record_id=any($1::uuid[])", [records]);
      await pool.query("delete from the_plan.strategic_records where id=any($1::uuid[])", [records]);
      await pool.query("delete from the_plan.economic_entries where id=any($1::uuid[]) and source_id is not null", [flows]);
      await pool.query("delete from the_plan.economic_entries where id=any($1::uuid[])", [flows]);
      await pool.query("delete from the_plan.economic_accounts where id=any($1::uuid[])", [accounts]);
      await pool.query("delete from the_plan.economic_positions where id=any($1::uuid[])", [positions]);
      await pool.query("delete from the_plan.goals where id=any($1::uuid[])", [goals]);
      await pool.query("delete from the_plan.economic_revisions where record_id=any($1::uuid[])", [[...accounts, ...flows, ...positions]]);
      await pool.end();
    }
  });
});
