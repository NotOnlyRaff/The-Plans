import { describe, expect, it } from "vitest";
import { glance, savingsPace, savingsPercent, summarize, type SavingsRow } from "../../src/savings/math.js";

const row: SavingsRow = { id: "p", title: "Portatile", version: 3, taskId: "t", openingCents: 0, cents: 15_000, targetCents: 100_000, due: null, missionDue: null };

describe("Sprint 09.5.B · calcoli del risparmio", () => {
  it("percentuale intera per difetto: 100 soltanto a cifra raggiunta", () => {
    expect(savingsPercent(15_000, 100_000)).toBe(15);
    expect(savingsPercent(99_999, 100_000)).toBe(99);
    expect(savingsPercent(105_000, 100_000)).toBe(105);
    expect(savingsPercent(1, null)).toBeNull();
    expect(savingsPercent(1, 0)).toBeNull();
  });

  it("ritmo per settimana e per mese, arrotondato per eccesso e mai oltre ciò che manca", () => {
    expect(savingsPace(85_000, "2027-02-27", "2026-12-19")).toEqual({ days: 70, weekCents: 8_500, monthCents: 36_960 });
    expect(savingsPace(10_000, "2026-12-22", "2026-12-19")).toEqual({ days: 3, weekCents: 10_000, monthCents: 10_000 });
    // Il cambio dell'ora non sposta i giorni.
    expect(savingsPace(700, "2027-04-01", "2027-03-25")).toMatchObject({ days: 7, weekCents: 700 });
  });

  it("nessun ritmo senza scadenza, con scadenza passata o di oggi, o a cifra raggiunta", () => {
    for (const due of [null, "2026-12-19", "2026-12-01"]) expect(savingsPace(85_000, due, "2026-12-19")).toBeNull();
    expect(savingsPace(0, "2027-02-27", "2026-12-19")).toBeNull();
    expect(savingsPace(null, "2027-02-27", "2026-12-19")).toBeNull();
  });

  it("riepilogo: scadenza del risparmio prima di quella della missione, superamento separato dal mancante", () => {
    expect(summarize({ ...row, missionDue: "2027-02-27" }, "2026-12-19")).toMatchObject({ due: "2027-02-27", dueFromMission: true, remainingCents: 85_000, overCents: 0, reached: false });
    expect(summarize({ ...row, due: "2027-01-01", missionDue: "2027-02-27" }, "2026-12-19")).toMatchObject({ due: "2027-01-01", dueFromMission: false });
    expect(summarize({ ...row, cents: 105_000 }, "2026-12-19")).toMatchObject({ remainingCents: 0, overCents: 5_000, percent: 105, reached: true });
  });

  it("posizione senza registro o senza cifra obiettivo", () => {
    expect(summarize({ ...row, openingCents: null, cents: 42_500, targetCents: null }, "2026-12-19")).toMatchObject({ openingCents: 42_500, savedCents: 42_500, targetCents: null, remainingCents: null, percent: null, reached: false });
    expect(summarize({ ...row, openingCents: null, cents: null }, "2026-12-19")).toMatchObject({ savedCents: 0, percent: 0 });
    expect(glance(100_000, 100_000)).toEqual({ savedCents: 100_000, targetCents: 100_000, percent: 100, reached: true });
  });
});
