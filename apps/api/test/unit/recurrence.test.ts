import { describe, expect, it } from "vitest";
import {
  applyOccurrencePatch, expandRecurrence, findOccurrence, occurrenceView, parseOccurrencePatch, parseRecurrenceRule,
  recurrenceRange, romeOccurrenceInstant,
} from "../../src/mission/recurrence.js";

const anchorDate = "2026-03-03"; // Tuesday, Europe/Rome.
const rule = (values: Record<string, unknown>) => parseRecurrenceRule({ anchorDate, ...values });
const days = (values: Record<string, unknown>, from: string, to: string) => expandRecurrence(rule(values), from, to).map((occurrence) => occurrence.key);

describe("ricorrenze: serie e finestre", () => {
  it("espande una sola volta, ogni giorno e ogni N giorni", () => {
    expect(days({ kind: "once" }, "2026-03-01", "2026-03-08")).toEqual(["2026-03-03"]);
    expect(days({ kind: "daily" }, "2026-03-02", "2026-03-06"))
      .toEqual(["2026-03-03", "2026-03-04", "2026-03-05", "2026-03-06"]);
    expect(days({ kind: "daily", interval: 2 }, "2026-03-04", "2026-03-10"))
      .toEqual(["2026-03-05", "2026-03-07", "2026-03-09"]);
  });

  it("calcola giornate ISO selezionate, weekend e intervalli settimanali", () => {
    expect(days({ kind: "weekly" }, "2026-03-03", "2026-03-17")).toEqual(["2026-03-03", "2026-03-10", "2026-03-17"]);
    expect(days({ kind: "weekly", weekdays: [2, 4] }, "2026-03-03", "2026-03-15"))
      .toEqual(["2026-03-03", "2026-03-05", "2026-03-10", "2026-03-12"]);
    expect(days({ kind: "weekly", weekdays: [7, 6] }, "2026-03-03", "2026-03-15"))
      .toEqual(["2026-03-07", "2026-03-08", "2026-03-14", "2026-03-15"]);
    expect(days({ kind: "weekly", weekdays: [2, 4], interval: 2 }, "2026-03-03", "2026-03-22"))
      .toEqual(["2026-03-03", "2026-03-05", "2026-03-17", "2026-03-19"]);
  });

  it("rispetta il termine e l'ordine anche se la serie inizia a metà settimana", () => {
    expect(days({ kind: "weekly", weekdays: [1, 2, 4], maxOccurrences: 4 }, "2026-03-10", "2026-03-30")).toEqual(["2026-03-10"]);
    expect(days({ kind: "daily", endDate: "2026-03-05" }, "2026-03-02", "2026-03-12"))
      .toEqual(["2026-03-03", "2026-03-04", "2026-03-05"]);
  });

  it("usa l'ultimo giorno dei mesi più corti con un'ancora al 31", () => {
    expect(days({ kind: "monthly", anchorDate: "2026-01-31" }, "2026-01-31", "2026-04-30"))
      .toEqual(["2026-01-31", "2026-02-28", "2026-03-31", "2026-04-30"]);
    expect(days({ kind: "monthly", anchorDate: "2026-01-31", interval: 3 }, "2026-01-31", "2026-07-31"))
      .toEqual(["2026-01-31", "2026-04-30", "2026-07-31"]);
  });

  it("espone una frequenza-obiettivo senza appuntamenti e con chiavi stabili tra finestre", () => {
    const target = rule({ kind: "weekly-target", timesPerWeek: 3, endDate: "2026-03-13", maxOccurrences: 5 });
    const first = expandRecurrence(target, "2026-03-04", "2026-03-07");
    const second = expandRecurrence(target, "2026-03-06", "2026-03-13");
    expect(first.map((item) => item.key)).toEqual(["2026-03-02~1", "2026-03-02~2", "2026-03-02~3"]);
    expect(first[0]).toMatchObject({ kind: "weekly-target", originalDate: null, windowStart: "2026-03-03", windowEnd: "2026-03-08", slot: 1 });
    expect(second.slice(0, 3)).toEqual(first);
    expect(second[4]).toMatchObject({ key: "2026-03-09~2", windowEnd: "2026-03-13" });
    expect(findOccurrence(target, "2026-03-02~1")).toEqual(first[0]);
    expect(findOccurrence(target, "2026-03-09~3")).toBeUndefined();
  });

  it("valida date, regole, richieste troppo ampie e modifiche occorrenza", () => {
    expect(() => rule({ kind: "daily", anchorDate: "2026-02-29" })).toThrow(/non è una data/u);
    expect(() => rule({ kind: "weekly-target", timesPerWeek: 3, weekdays: [2] })).toThrow(/giorni fissi/u);
    expect(() => rule({ kind: "weekly", weekdays: [0] })).toThrow(/tra 1 e 7/u);
    expect(() => rule({ kind: "daily", endDate: "2026-01-01" })).toThrow(/precede/u);
    expect(() => recurrenceRange("2026-01-01", "2027-01-02")).toThrow(/366/u);
    expect(() => parseOccurrencePatch({ status: "BLOCKED" })).toThrow(/Stato/u);
    expect(() => parseOccurrencePatch({ scheduledTime: "24:00" })).toThrow(/orario/u);
    expect(parseRecurrenceRule(rule({ kind: "weekly-target", timesPerWeek: 3 }))).toEqual(rule({ kind: "weekly-target", timesPerWeek: 3 }));
  });
});

describe("ricorrenze: eccezioni locali e conversione oraria", () => {
  it("completa un'occorrenza, conserva la data al retry e lascia attive le altre", () => {
    const recurring = rule({ kind: "daily", time: "08:40" });
    const first = findOccurrence(recurring, "2026-03-03")!;
    const second = findOccurrence(recurring, "2026-03-04")!;
    const completed = applyOccurrencePatch(first, { status: "completed" }, undefined, new Date("2026-03-03T08:30:00Z"));
    expect(occurrenceView(first, completed)).toMatchObject({ status: "completed", completedAt: "2026-03-03T08:30:00.000Z", overdue: false });
    expect(applyOccurrencePatch(first, { status: "completed" }, completed, new Date("2026-03-04T08:30:00Z"))).toEqual(completed);
    expect(applyOccurrencePatch(first, { status: "pending" }, completed).completedAt).toBeNull();
    expect(occurrenceView(second).status).toBe("pending");
  });

  it("salta o riprogramma una singola data senza cambiare la serie", () => {
    const original = rule({ kind: "daily", time: "15:00" });
    const seed = findOccurrence(original, "2026-03-03")!;
    const rescheduled = applyOccurrencePatch(seed, { scheduledDate: "2026-03-07", scheduledTime: "16:30", notes: "Orario scelto" });
    expect(occurrenceView(seed, rescheduled)).toMatchObject({
      key: "2026-03-03", originalDate: "2026-03-03", scheduledDate: "2026-03-07",
      scheduledAt: "2026-03-07T15:30:00.000Z", notes: "Orario scelto",
    });
    expect(occurrenceView(seed, applyOccurrencePatch(seed, { status: "skipped" }, rescheduled))).toMatchObject({ status: "skipped", overdue: false });
    expect(occurrenceView(seed, applyOccurrencePatch(seed, { scheduledDate: null, scheduledTime: null }, rescheduled)))
      .toMatchObject({ scheduledDate: "2026-03-03", scheduledTime: null, scheduledAt: null });
    const edited = rule({ kind: "weekly", weekdays: [6] });
    expect(findOccurrence(edited, "2026-03-03")).toBeUndefined();
    expect(occurrenceView(seed, rescheduled).key).toBe("2026-03-03");
  });

  it("riconosce una scadenza mancata senza spostarla e usa la data civile corretta", () => {
    const seed = findOccurrence(rule({ kind: "daily" }), "2026-03-03")!;
    expect(occurrenceView(seed, undefined, new Date("2026-03-03T22:59:59Z")).overdue).toBe(false);
    expect(occurrenceView(seed, undefined, new Date("2026-03-03T23:00:00Z")))
      .toMatchObject({ status: "pending", overdue: true, scheduledDate: "2026-03-03" });
  });

  it("mantiene intestazione e ora Europe/Rome attraverso entrambi i cambi DST", () => {
    const recurring = rule({ kind: "daily", anchorDate: "2026-03-28", time: "09:00" });
    const actual = expandRecurrence(recurring, "2026-03-28", "2026-03-30").map((seed) => occurrenceView(seed).scheduledAt);
    expect(actual).toEqual(["2026-03-28T08:00:00.000Z", "2026-03-29T07:00:00.000Z", "2026-03-30T07:00:00.000Z"]);
    expect(romeOccurrenceInstant("2026-03-29", "02:30")).toBe("2026-03-29T01:30:00.000Z");
    expect(romeOccurrenceInstant("2026-10-25", "02:30")).toBe("2026-10-25T00:30:00.000Z");
    expect(romeOccurrenceInstant("2026-10-26", "02:30")).toBe("2026-10-26T01:30:00.000Z");
  });
});
