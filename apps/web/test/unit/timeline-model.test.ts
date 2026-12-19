import { describe, expect, it } from "vitest";
import type { CalendarRange } from "@the-plan/contracts";
import { dayLoads, ledger, loadSummary, timelineEntries, weekDays } from "../../src/temporal/timelineModel";

const today = "2026-12-31";
const at = (date: string, time: string) => new Date(`${date}T${time}:00+01:00`).toISOString();
const block = (id: string, taskId: string, over: Partial<CalendarRange["blocks"][number]> = {}): CalendarRange["blocks"][number] => ({
  id, taskId, taskTitle: "Missione " + taskId, occurrenceKey: null, areaId: null, version: 1, date: null, startsAt: null, endsAt: null,
  flexibility: "FLEXIBLE", status: "PLANNED", estimatedMinutes: null, ...over,
});
const session = (taskId: string, key: string, over: Partial<CalendarRange["occurrences"][number]> = {}): CalendarRange["occurrences"][number] => ({
  key, kind: "scheduled", originalDate: key, windowStart: null, windowEnd: null, slot: null, scheduledDate: key, scheduledTime: null, scheduledAt: null,
  status: "pending", completedAt: null, notes: null, overdue: false, version: 0, taskId, taskTitle: "Rinforzo arto inferiore", areaId: "corpo", estimatedMinutes: null, ...over,
});
const range = (over: Partial<CalendarRange>): CalendarRange => ({ blocks: [], events: [], conflicts: [], occupiedMinutes: 0, busyIntervals: [], frequencies: [], occurrences: [], deadlines: [], ...over });

describe("Sprint 09.3 · trasformazione della Timeline", () => {
  it("la settimana parte da oggi e attraversa anno e mese in ordine", () => {
    expect(weekDays(today)).toEqual(["2026-12-31", "2027-01-01", "2027-01-02", "2027-01-03", "2027-01-04", "2027-01-05", "2027-01-06"]);
  });

  it("due impegni sovrapposti valgono un'ora di orologio e la sovrapposizione resta visibile", () => {
    const entries = timelineEntries(range({
      blocks: [block("b1", "t1", { startsAt: at(today, "10:00"), endsAt: at(today, "11:00") })],
      events: [{ id: "e1", title: "Riunione", notes: "", projectId: null, taskId: null, areaId: null, version: 1, date: null, startsAt: at(today, "10:30"), endsAt: at(today, "11:30"), flexibility: "FIXED", occupancy: "BUSY" }],
    }), today);
    const [load] = dayLoads(entries, [today]);
    expect(load).toMatchObject({ occupiedMinutes: 90, overlapMinutes: 30 });
    expect(load!.entries.filter((e) => e.overlaps)).toHaveLength(2);
  });

  it("stima e blocco della stessa missione non si sommano; il resto è stimato o senza stima", () => {
    const entries = timelineEntries(range({
      blocks: [
        block("b1", "t1", { startsAt: at(today, "09:00"), endsAt: at(today, "10:00"), estimatedMinutes: 60 }),
        block("b2", "t1", { date: today, estimatedMinutes: 60 }),
        block("b3", "t2", { date: today, estimatedMinutes: 45 }),
        block("b4", "t3", { date: today }),
        block("b5", "t4", { date: today }),
      ],
      events: [{ id: "e1", title: "Ferie", notes: "", projectId: null, taskId: null, areaId: null, version: 1, date: today, allDay: true, startsAt: null, endsAt: null, flexibility: "FIXED", occupancy: "BUSY" }],
      deadlines: [{ id: "t2", title: "Missione t2", areaId: null, dueOn: today, dueAt: null, status: "TODO" }],
    }), today);
    const [load] = dayLoads(entries, [today]);
    expect(load).toMatchObject({ occupiedMinutes: 60, estimatedMinutes: 45, unestimated: 2, deadlines: 1 });
    expect(loadSummary(load!)).toBe("1 h in agenda · 45 min stimati · 2 attività senza stima");
    // scadenza e lavoro della stessa missione restano due fatti legati per ID
    const due = load!.entries.find((e) => e.kind === "deadline")!;
    expect(due.linked.work).toBe("b3");
    expect(load!.entries.find((e) => e.key === "b3")!.linked.deadline).toBe("due:t2");
  });

  it("un blocco a cavallo della mezzanotte divide i minuti e porta allo stesso record", () => {
    const entries = timelineEntries(range({ blocks: [block("night", "t1", { startsAt: at(today, "23:00"), endsAt: at("2027-01-01", "01:30") })] }), today);
    const loads = dayLoads(entries, [today, "2027-01-01"]);
    expect(loads.map((l) => l.occupiedMinutes)).toEqual([60, 90]);
    expect(new Set(loads.flatMap((l) => l.entries.map((e) => e.recordKey)))).toEqual(new Set(["night"]));
  });

  it("al cambio dell'ora legale una data senza orario resta nel suo giorno e il giorno dura 23 ore", () => {
    const day = "2027-03-28";
    const entries = timelineEntries(range({ blocks: [block("dst", "t1", { startsAt: at("2027-03-27", "22:00"), endsAt: "2027-03-28T22:30:00.000Z" }), block("d", "t2", { date: day })] }), day);
    const [load] = dayLoads(entries, [day]);
    expect(load!.occupiedMinutes).toBe(23 * 60);
    expect(load!.entries.find((e) => e.key === "d")!.date).toBe(day);
  });

  it("il consuntivo confronta solo blocchi e sedute fino a oggi, con parziali, saltate e ripianificate", () => {
    const data = range({
      occurrences: [
        session("legs", "2026-12-25", { status: "completed", sessionState: "completed", stepCount: 7, completedStepCount: 7 }),
        session("legs", "2026-12-28", { sessionState: "partial", stepCount: 7, completedStepCount: 3, overdue: true }),
        session("legs", "2026-12-29", { status: "skipped", sessionState: "skipped" }),
        session("legs", "2026-12-30", { sessionState: "missed", overdue: true }),
        session("legs", "2026-12-23", { scheduledDate: today, isRescheduled: true, sessionState: "completed", status: "completed" }),
        session("legs", "2027-01-01", { sessionState: "planned" }),
      ],
      blocks: [block("open", "t9", { date: today })],
      events: [{ id: "meet", title: "Riunione esterna", notes: "", projectId: null, taskId: null, areaId: null, version: 1, date: null, startsAt: at(today, "15:00"), endsAt: at(today, "16:00"), flexibility: "FIXED", occupancy: "BUSY" }],
    });
    const entries = timelineEntries(data, today);
    const result = ledger(entries, "2026-12-25", today, today);
    expect(result).toMatchObject({ planned: 6, done: 2, partial: 1, skipped: 1, missed: 1, open: 1 });
    expect(result.ratio).toBeCloseTo(2 / 6);
    const moved = entries.find((e) => e.occurrenceKey === "2026-12-23")!;
    expect(moved).toMatchObject({ date: today, originalDate: "2026-12-23" });
    expect(entries.find((e) => e.occurrenceKey === "2026-12-28")!.progress).toEqual({ done: 3, total: 7 });
    // il futuro non entra e non conta come mancato
    expect(entries.filter((e) => e.date > today).every((e) => e.outcome === "planned")).toBe(true);
  });

  it("due pianificazioni della stessa missione nello stesso giorno contano una volta", () => {
    const entries = timelineEntries(range({ blocks: [
      block("timed", "exam", { startsAt: at(today, "15:00"), endsAt: at(today, "16:00"), estimatedMinutes: 60 }),
      block("loose", "exam", { date: today, estimatedMinutes: 60 }),
    ] }), today);
    expect(ledger(entries, today, today, today)).toMatchObject({ planned: 1, open: 1 });
    expect(dayLoads(entries, [today])[0]).toMatchObject({ occupiedMinutes: 60, estimatedMinutes: 0 });
  });

  it("senza attività confrontabili il consuntivo non mostra 0%", () => {
    expect(ledger([], "2026-12-25", today, today).ratio).toBeNull();
  });
});
