import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import type { ReviewSnapshot } from "../../../../packages/contracts/strategy/strategic-life.js";
import { addMonths, evidenceHash, nextDue } from "../../src/life/common.js";
import { monitoringDue, readIndicator, statusOf, targetReached } from "../../src/life/indicators.js";
import { diffSnapshots, readReviewPlan } from "../../src/life/reviews.js";
import { readSeason } from "../../src/life/seasons.js";
import { goalAction } from "../../src/strategic/goals.js";

const snapshot = (overrides: Partial<ReviewSnapshot> = {}): ReviewSnapshot => ({
  version: 1, capturedAt: "2026-12-01T00:00:00Z", period: { from: "2026-11-01", to: "2026-12-01" }, goals: [], goalsTruncated: false,
  time: { unavailable: "x" }, economy: { unavailable: "x" }, indicators: [], season: null, decisions: [], dossiers: [], scenarios: [], risks: [], triggered: [], signals: [], ...overrides,
});

describe("Strategic Life Management · funzioni pure", () => {
  it("calcola le scadenze periodiche senza scivolare a fine mese", () => {
    expect(addMonths("2026-01-31", 1)).toBe("2026-02-28");
    expect(nextDue("Mensile", "2026-01-31", null)).toBe("2026-02-28");
    expect(nextDue("Settimanale", "2026-12-06", null)).toBe("2026-12-13");
    expect(nextDue("Trimestrale", "2026-11-30", null)).toBe("2027-02-28");
    expect(nextDue("Annuale", "2028-02-29", null)).toBe("2029-02-28");
    expect(nextDue("Personalizzata", "2026-12-06", 10)).toBe("2026-12-16");
    expect(nextDue("Personalizzata", "2026-12-06", null)).toBeNull();
    expect(nextDue("Straordinaria", "2026-12-06", null)).toBeNull();
  });

  it("distingue l’evidenza dell’impronta indipendentemente dall’ordine delle chiavi", () => {
    expect(evidenceHash({ a: 1, b: { c: 2, d: 3 } })).toBe(evidenceHash({ b: { d: 3, c: 2 }, a: 1 }));
    expect(evidenceHash({ a: 1 })).not.toBe(evidenceHash({ a: 2 }));
  });

  it("valida gli indicatori: dato mancante esplicito, nessun punteggio, retrocompatibilità", () => {
    expect(readIndicator({ mode: "quantitative", initial: 0, current: 1, target: 2, unit: "x" })).toMatchObject({ nature: "result", evidence: "actual", thresholds: [], leading: false });
    expect(() => readIndicator({ mode: "quantitative", initial: 0, target: 2, unit: "x" })).toThrow();
    expect(readIndicator({ mode: "quantitative", initial: 0, target: 2, unit: "x", evidence: "missing" }).current).toBeUndefined();
    expect(() => readIndicator({ mode: "qualitative", observation: "  " })).toThrow();
    expect(readIndicator({ mode: "qualitative", observation: "", evidence: "missing" }).evidence).toBe("missing");
    expect(readIndicator({ mode: "milestones", evidence: "hypothesis" }).evidence).toBe("actual");
    expect(() => readIndicator({ mode: "quantitative", initial: 0, current: 1, target: 2, unit: "x", every: "day" })).toThrow();
    expect(() => readIndicator({ mode: "quantitative", initial: 0, current: 1, target: 2, unit: "x", thresholds: [{ operator: "bad", value: 1 }] })).toThrow();
  });

  it("calcola costanza e traguardo in entrambe le direzioni, senza dedurre ciò che manca", () => {
    expect(targetReached(0, 10, 10)).toBe(true);
    expect(targetReached(80, 76, 75)).toBe(false);
    expect(targetReached(80, 75, 75)).toBe(true);
    expect(targetReached(0, null, 5)).toBeNull();
    expect(monitoringDue("2026-12-01", "week", "2026-12-08")).toEqual({ nextExpected: "2026-12-08", stale: false });
    expect(monitoringDue("2026-12-01", "week", "2026-12-09").stale).toBe(true);
    expect(monitoringDue(null, "month", "2026-12-09")).toEqual({ nextExpected: null, stale: true });
    expect(monitoringDue(null, null)).toEqual({ nextExpected: null, stale: null });
    const status = statusOf({ id: "i", goalId: "g", title: "t", version: 3, data: { mode: "quantitative", initial: 0, current: 2, target: 4, unit: "x", thresholds: [{ operator: "lt", value: 3, response: "" }] },
      goalTitle: "G", goalTargetDate: "2026-01-01", goalStatus: "ACTIVE", goalArchived: false }, null, "2026-12-06");
    expect(status).toMatchObject({ remaining: 2, reached: false, goalOverdue: true, measurements: 3 });
    expect(status.thresholds[0]!.status).toBe("met");
    const missing = statusOf({ id: "i", goalId: "g", title: "t", version: 1, data: { mode: "quantitative", initial: 0, target: 4, unit: "x", evidence: "missing" },
      goalTitle: "G", goalTargetDate: null, goalStatus: "ACTIVE", goalArchived: false }, null, "2026-12-06");
    expect(missing).toMatchObject({ current: null, remaining: null, reached: null });
  });

  it("nomina i cambi di rotta senza trattarli come fallimenti", () => {
    const base = { title: "A", targetDate: null, horizon: null, status: "ACTIVE", archived: false, areaIds: [] };
    expect(goalAction(null, base, false)).toBe("created");
    expect(goalAction(base, { ...base, status: "PAUSED" }, false)).toBe("suspended");
    expect(goalAction({ ...base, status: "PAUSED" }, base, false)).toBe("reactivated");
    expect(goalAction(base, { ...base, status: "COMPLETED" }, false)).toBe("completed");
    expect(goalAction(base, { ...base, targetDate: "2027-01-01" }, false)).toBe("rescheduled");
    expect(goalAction(base, { ...base, horizon: "LONG" }, false)).toBe("rescheduled");
    expect(goalAction(base, { ...base, archived: true }, false)).toBe("archived");
    expect(goalAction({ ...base, archived: true }, base, false)).toBe("restored");
    expect(goalAction(base, { ...base, title: "B" }, true)).toBe("direction-changed");
  });

  it("legge stagioni testuali e strutturate, rifiuta metriche ed estremi incoerenti", () => {
    const base = { mode: "Focus", from: "2026-12-01", to: "2027-01-31", priorities: "Musica" };
    const legacy = readSeason(base);
    expect(legacy).toMatchObject({ priorities: "Musica", focusAreas: [], rules: [], reevaluation: [], resourcesAvailable: { weeklyMinutes: null } });
    expect(() => readSeason({ ...base, to: "2026-11-01" })).toThrow();
    expect(() => readSeason({ ...base, mode: "Altro" })).toThrow();
    const rule = { id: randomUUID(), title: "Libero", role: "minimum", metric: "time-free-minutes", operator: "gte", value: 60 };
    expect(readSeason({ ...base, rules: [rule] }).rules[0]).toMatchObject({ domain: "time", metric: "time-free-minutes" });
    expect(readSeason({ ...base, rules: [{ ...rule, role: "qualitative", metric: null }] }).rules[0]).toMatchObject({ domain: "qualitative", operator: null, value: null });
    expect(() => readSeason({ ...base, rules: [{ ...rule, metric: "invented" }] })).toThrow();
    expect(() => readSeason({ ...base, rules: [{ ...rule, value: "molto" }] })).toThrow();
    expect(() => readSeason({ ...base, reevaluation: [{ id: randomUUID(), title: "x", source: "economic-minimum", operator: "lt", target: 1 }] })).toThrow();
  });

  it("valida i piani di revisione", () => {
    const plan = { cadence: "Mensile", anchor: "2026-12-01", periodic: true, adaptive: false };
    expect(readReviewPlan(plan)).toMatchObject({ cadence: "Mensile", intervalDays: null });
    expect(() => readReviewPlan({ ...plan, cadence: "Personalizzata" })).toThrow();
    expect(readReviewPlan({ ...plan, cadence: "Personalizzata", intervalDays: 45 }).intervalDays).toBe(45);
    expect(() => readReviewPlan({ ...plan, cadence: "Straordinaria" })).toThrow();
    expect(() => readReviewPlan({ ...plan, periodic: "sì" })).toThrow();
  });

  it("confronta due fotografie archiviate senza leggere lo stato attuale", () => {
    const goal = (id: string, title: string, status: string, targetDate: string | null = null) => ({ id, title, status, targetDate, areaIds: [] });
    const before = snapshot({ goals: [goal("1", "A", "ACTIVE"), goal("2", "B", "PLANNED")], signals: [{ key: "k1", title: "Vecchia", reason: "" }],
      indicators: [{ id: "i", goalId: "1", title: "Brani", mode: "quantitative", nature: "result", evidence: "actual", current: 1, target: 5, unit: "x", observation: null, measuredAt: null, reached: false }],
      time: { from: "a", to: "b", occupied: 10, free: 100, declared: 200, overlap: 0, completedScheduled: 0 } });
    const after = snapshot({ goals: [goal("1", "A", "PAUSED"), goal("3", "C", "ACTIVE")], decisions: [{ id: "d", version: 1, title: "Decisione", date: "2026-12-02", decision: "x" }],
      signals: [{ key: "k2", title: "Nuova", reason: "" }],
      indicators: [{ id: "i", goalId: "1", title: "Brani", mode: "quantitative", nature: "result", evidence: "actual", current: 3, target: 5, unit: "x", observation: null, measuredAt: null, reached: false }],
      time: { from: "a", to: "b", occupied: 10, free: 80, declared: 200, overlap: 0, completedScheduled: 0 } });
    const ref = { id: "r", version: 2, date: "2026-12-01" };
    expect(diffSnapshots(before, after, ref)).toMatchObject({
      previous: ref, goals: { added: ["C"], removed: ["B"], changed: [{ title: "A" }] }, indicators: [{ title: "Brani", from: 1, to: 3 }],
      newDecisions: ["Decisione"], newSignals: ["Nuova"], clearedSignals: ["Vecchia"], freeMinutes: { from: 100, to: 80 }, economyClosingEur: null });
    expect(diffSnapshots(null, after, null).goals).toEqual({ added: [], removed: [], changed: [] });
  });
});
