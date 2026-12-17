
import { describe, expect, it } from "vitest";
import type { EconomicHypotheses, EconomicPosition, EconomicSnapshot } from "../../../../packages/contracts/strategy/economic.js";
import { amortize } from "../../src/economic/debt.js";
import { occurrences } from "../../src/economic/dates.js";
import { evaluateEconomy } from "../../src/economic/projection.js";

const select = { ledger: false, positions: true, accountIds: [] };
const base: EconomicSnapshot = { version: 1, currency: "EUR", from: "2028-01-31", to: "2028-03-31", fingerprint: "test",
  capturedAt: "2028-01-30T00:00:00Z", selection: select, openingCents: 50000, accounts: [], flows: [], warnings: [], positions: [] };
const input: EconomicHypotheses = { selection: select, mode: "dynamic", grouping: "month", opening: null, reserveCents: 30000, changes: [], debts: [], links: [] };
const debt: EconomicPosition = {
  id: "00000000-0000-4000-8000-000000000001", title: "Prestito", kind: "debt", goalId: null, cents: 10000, targetCents: null, due: null,
  initialCents: 10000, monthlyCents: 6000, firstDue: "2028-01-31", nominalBps: 1200, aprBps: 3300, feesCents: 0, datePrecision: "exact", version: 1,
};
describe("Economic Intelligence", () => {
  it("mantiene l’ancora di fine mese e il 29 febbraio negli anni bisestili", () => {
    expect([...occurrences("2028-01-31", "monthly", null, "2028-02-01", "2028-04-30")])
      .toEqual(["2028-02-29", "2028-03-31", "2028-04-30"]);
    expect([...occurrences("2028-02-29", "yearly", null, "2029-01-01", "2032-04-01")])
      .toEqual(["2029-02-28", "2030-02-28", "2031-02-28", "2032-02-29"]);
  });
  it("arrotonda gli interessi al centesimo, chiude con rata residua e non usa TAEG come tasso", () => {
    const plan = amortize(debt);
    expect(plan.payments).toEqual([
      { day: "2028-01-31", payment: 6000, principal: 5900, interest: 100, fee: 0, remaining: 4100 },
      { day: "2028-02-29", payment: 4141, principal: 4100, interest: 41, fee: 0, remaining: 0 },
    ]);
    expect(amortize({ ...debt, nominalBps: null }).totalInterest).toBeNull();
    expect(amortize(debt, [{ positionId: debt.id, day: "2028-01-31", extraCents: 0, payoff: true }])).toMatchObject({ end: "2028-01-31", totalInterest: 100 });
  });
  it("espone liquidità iniziale ignota, traiettorie e prima violazione della riserva", () => {
    const changes: EconomicHypotheses["changes"] = [
      { kind: "add", title: "Affitto", direction: "expense", day: "2028-02-29", until: null, cadence: "once", amount: { low: 25000, central: 30001, high: 55000 } },
      { kind: "add", title: "Entrata", direction: "income", day: "2028-03-01", until: null, cadence: "once", amount: { low: 15000, central: 30000, high: 50000 } },
    ];
    const result = evaluateEconomy(base, { ...input, changes });
    expect(result.prudent).toMatchObject({ minimum: 19999, firstBelowReserve: "2028-02-29", firstNegative: null, closing: 49999 });
    expect(result.adverse).toMatchObject({ firstNegative: "2028-02-29", closing: 10000 });
    expect(result.favorable.closing).toBe(75000);
    expect(evaluateEconomy({ ...base, openingCents: null }, { ...input, changes }).prudent.closing).toBeNull();
  });
  it("segnala il rischio intragiornaliero senza inventare l’ordine dei movimenti", () => {
    const amounts = (n: number) => ({ low: n, central: n, high: n });
    const data = evaluateEconomy(base, { ...input, changes: [
      { kind: "add", title: "Uscita", direction: "expense", day: "2028-02-01", until: null, cadence: "once", amount: amounts(60000) },
      { kind: "add", title: "Entrata", direction: "income", day: "2028-02-01", until: null, cadence: "once", amount: amounts(20000) },
    ] });
    expect(data.prudent).toMatchObject({ closing: 10000, possibleIntradayShortfall: "2028-02-01", firstNegative: null });
    expect(data.prudent.periods.reduce((sum, item) => sum + item.net, 0)).toBe(-40000);
  });
  it("calcola obiettivo e contributi senza accrescere la liquidità", () => {
    const target: EconomicPosition = { ...debt, kind: "savings", title: "Fondo", cents: 2500, targetCents: 10000, firstDue: "2028-01-31",
      due: "2028-03-31", monthlyCents: 2500 };
    const result = evaluateEconomy({ ...base, positions: [target] }, input);
    expect(result.savings[0]).toMatchObject({ firstTarget: "2028-03-31", nextContribution: 2500, late: false });
    expect(result.prudent.closing).toBe(base.openingCents);
  });
  it("blocca il ricalcolo teorico quando le rate sono già nei flussi", () => {
    const source: EconomicSnapshot = { ...base, positions: [debt], flows: [{ key: "r1", entryId: "e1", positionId: debt.id, kind: "expense", accountId: null,
      toAccountId: null, day: "2028-02-29", state: "planned", title: "Rata", category: "debito", cents: 6000 }] };
    const payoff = { positionId: debt.id, day: "2028-01-31", extraCents: 0, payoff: true };
    expect(() => evaluateEconomy(source, { ...input, debts: [payoff] })).toThrow(/già rate/);
    const compared = evaluateEconomy(source, { ...input, debts: [{ ...payoff, replaceLinked: true }] });
    expect(compared.original.expectedExpense).toBe(6000);
    expect(compared.prudent.expectedExpense).toBe(10100);
  });
});
