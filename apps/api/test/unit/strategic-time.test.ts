
import { describe, expect, it } from "vitest";
import type { TimeEntry, TimeSnapshot } from "../../../../packages/contracts/strategy/strategic-time.js";
import { evaluateTime, readTimeHypotheses } from "../../src/strategic/timeAnalysis.js";

function fixture(from: string, to: string, entries: TimeEntry[] = []): TimeSnapshot {
  return { version: 1, fingerprint: "test", capturedAt: "2034-01-01T00:00Z", from, to, entries, frequencies: [], season: null,
    selection: { calendar: true, preferences: true, recurrences: false, seasonId: null } };
}
describe("Temporal Intelligence", () => {
  it("consolida sovrapposizioni e la distribuzione senza sommarle due volte", () => {
    const snapshot = fixture("2034-06-01", "2034-06-01", ["lavoro", "musica"].map((area) => ({
      id: area, title: area, start: "2034-06-01T08:00:00.000Z", end: "2034-06-01T10:00:00.000Z", date: null,
      effect: "busy", fixed: false, completed: false, source: "calendar", category: area, area,
    })));
    const input = readTimeHypotheses({ mode: "macro", grouping: "day", selection: snapshot.selection, changes: [],
      allocations: [{ category: "Studio", minutes: 180, from: snapshot.from, to: snapshot.to }], constraints: [] }, snapshot.from, snapshot.to);
    const result = evaluateTime(snapshot, input);
    expect(result.original).toMatchObject({ occupied: 120, overlap: 120, free: null, nonAllocated: 1320, byArea: { lavoro: 60, musica: 60 } });
    expect(result.simulated).toMatchObject({ occupied: 120, hypotheticalMinutes: 180, byCategory: { lavoro: 60, musica: 60, Studio: 180 } });
  });

  it("calcola cambiamenti efficaci e mesi parziali senza assumere disponibilità", () => {
    const snapshot = fixture("2034-03-25", "2034-04-03");
    const study = readTimeHypotheses({ mode: "dynamic", grouping: "month", selection: snapshot.selection,
      changes: [
        { kind: "routine", title: "Marzo", category: "Studio", effect: "busy", from: "2034-03-25", to: "2034-03-31", start: "10:00", end: "11:00", weekdays: [1, 2, 3, 4, 5, 6, 7] },
        { kind: "routine", title: "Aprile", category: "Studio", effect: "busy", from: "2034-04-01", to: "2034-04-03", start: "10:00", end: "12:00", weekdays: [1, 2, 3, 4, 5, 6, 7] },
      ], allocations: [], constraints: [{ kind: "max-category", threshold: 400, category: "Studio", required: false }] },
    snapshot.from, snapshot.to);
    const result = evaluateTime(snapshot, study);
    expect(result.periods.map((item) => [item.from, item.to, item.simulated.occupied, item.simulated.capacity]))
      .toEqual([["2034-03-25", "2034-03-31", 420, 10020], ["2034-04-01", "2034-04-03", 360, 4320]]);
    expect(result.violations).toMatchObject([{ observed: 420, constraint: { required: false } }]);
    expect(result.simulated.free).toBeNull();
  });

  it("sospende solo sessioni flessibili nell’intervallo efficace", () => {
    const taskId = "00000000-0000-4000-8000-000000000001";
    const template: TimeEntry = { id: "", title: "Sessione", start: null, end: null, date: "2034-06-02", effect: "busy",
      fixed: false, completed: false, source: "session", area: null, category: "Studio", taskId };
    const snapshot = fixture("2034-06-01", "2034-06-03", [
      { ...template, id: "flessibile" }, { ...template, id: "fissa", fixed: true }, { ...template, id: "completata", completed: true },
      { ...template, id: "fuori", date: "2034-06-03" },
    ]);
    const input = readTimeHypotheses({ mode: "dynamic", grouping: "day", selection: snapshot.selection,
      changes: [{ kind: "suspend", taskId, from: "2034-06-02", to: "2034-06-02" }], allocations: [], constraints: [] }, snapshot.from, snapshot.to);
    expect(evaluateTime(snapshot, input).entries.map((item) => item.id)).toEqual(["fissa", "completata", "fuori"]);
  });
});
