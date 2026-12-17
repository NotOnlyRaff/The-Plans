
import { describe, expect, it } from "vitest";
import { simulateScenario } from "../../src/strategic/scenario.js";
import { vision } from "../../src/strategic/validation.js";

const time = { available: 600, fixed: 120, flexible: { low: 60, expected: 90, high: 120 }, travel: 30, rest: 120, buffer: 30 };
const money = { currency: "EUR", opening: 10000, income: 3050, expense: 8075, reserve: 5000 };
const strategy = { change: "Sospendere un progetto di prova" };
const dates = { from: "2026-03-28", to: "2026-03-30" };

describe("strategic scenario", () => {
  it.each([1, 2, 3, 4, 5, 6, 7])("compone le dimensioni indipendenti (%i)", (mask) => {
    const result = simulateScenario({ ...dates, temporal: mask & 1 ? time : null, economic: mask & 2 ? money : null, strategic: mask & 4 ? strategy : null });
    expect(result.results.timeMinutes).toEqual(mask & 1 ? { adverse: 180, central: 210, favorable: 240 } : null);
    expect(result.results.endingCents).toEqual(mask & 2 ? { adverse: 4975, central: 4975, favorable: 4975 } : null);
    expect(result.results.reserveMarginCents?.central).toBe(mask & 2 ? -25 : undefined);
    expect(result.strategic?.change).toBe(mask & 4 ? strategy.change : undefined);
  });
  it("distingue zero da sconosciuto e rifiuta intervalli invertiti", () => {
    const result = simulateScenario({ ...dates, economic: { ...money, income: 0, reserve: null } });
    expect(result.results.endingCents?.central).toBe(1925);
    expect(result.results.reserveMarginCents).toBeNull();
    expect(() => simulateScenario({ ...dates, temporal: { available: { low: 2, expected: 1, high: 3 } } })).toThrow(/intervallo/);
  });
  it("distingue le giornate di 23 e 25 ore di Europe/Rome", () => {
    expect(() => simulateScenario({ from: "2026-03-29", to: "2026-03-29", temporal: { available: 1440 } })).toThrow(/intervallo/);
    expect(simulateScenario({ from: "2026-10-25", to: "2026-10-25", temporal: { available: 1500 } }).temporal?.available?.expected).toBe(1500);
  });
  it("conserva orizzonti aperti e calcola i mesi civili a fine mese", () => {
    const input = { category: "aspiration", text: "Studio" };
    expect(vision({ ...input, time: { kind: "open" } }).time).toEqual({ kind: "open" });
    expect(vision({ ...input, time: { kind: "period", horizon: "1m", from: "2028-01-31" } }).time)
      .toEqual({ kind: "period", horizon: "1m", from: "2028-01-31", to: "2028-02-29" });
    expect(() => vision({ ...input, time: { kind: "date", date: "2028-02-30" } })).toThrow(/Data/);
  });
});
