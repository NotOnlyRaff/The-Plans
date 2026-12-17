import { describe, expect, it } from "vitest";
import type { TaskSummary } from "@the-plan/contracts";
import { deadlineMode, dependencyOptions, formatMinutes, hierarchyNote, fromLocalInput, intervalMinutes, readTimeFields, scheduleMode, TimeError, toLocalInput } from "../../src/missions/missionProperties";

const empty = { dueOn: null, dueAt: null, scheduledOn: null, startsAt: null, endsAt: null };
const form = { deadlineMode: "none", dueOn: "", dueAt: "", scheduleMode: "none", scheduledOn: "", startsAt: "", endsAt: "" } as const;

describe("Sprint 03.4.2 · proprietà della missione", () => {
  it("riconosce la forma di scadenza e di pianificazione salvata", () => {
    expect(deadlineMode(empty)).toBe("none");
    expect(deadlineMode({ ...empty, dueOn: "2026-12-10" })).toBe("date");
    expect(deadlineMode({ ...empty, dueAt: "2026-12-10T17:00:00.000Z" })).toBe("time");
    expect(scheduleMode({ ...empty, scheduledOn: "2026-12-10" })).toBe("day");
    expect(scheduleMode({ ...empty, startsAt: "2026-12-10T08:00:00.000Z" })).toBe("interval");
  });

  it("converte gli orari locali in istanti e ritorno senza perdere minuti", () => {
    const instant = fromLocalInput("2026-12-10T18:30");
    expect(instant).toBe(new Date(2026, 11, 10, 18, 30).toISOString());
    expect(toLocalInput(instant)).toBe("2026-12-10T18:30");
    expect(fromLocalInput("  ")).toBeNull();
    expect(() => fromLocalInput("10/12/2026 18:30")).toThrow(TimeError);
  });

  it("tiene solo i campi della forma scelta, così l'API non riceve forme in conflitto", () => {
    const result = readTimeFields({ ...form, deadlineMode: "date", dueOn: "2026-12-10", dueAt: "2026-12-09T10:00", scheduleMode: "interval", scheduledOn: "2026-12-01", startsAt: "2026-12-05T09:00", endsAt: "2026-12-05T11:00" });
    expect(result.dueOn).toBe("2026-12-10");
    expect(result.dueAt).toBeNull();
    expect(result.scheduledOn).toBeNull();
    expect(intervalMinutes(result.startsAt, result.endsAt)).toBe(120);
    expect(readTimeFields(form)).toEqual(empty);
  });

  it("rifiuta intervalli vuoti o rovesciati e scadenze scelte ma non indicate", () => {
    expect(() => readTimeFields({ ...form, scheduleMode: "interval" })).toThrow("almeno l'inizio");
    expect(() => readTimeFields({ ...form, scheduleMode: "interval", startsAt: "2026-12-05T11:00", endsAt: "2026-12-05T11:00" })).toThrow("seguire l'inizio");
    expect(() => readTimeFields({ ...form, deadlineMode: "time" })).toThrow("Indica la scadenza");
    expect(readTimeFields({ ...form, scheduleMode: "interval", startsAt: "2026-12-05T11:00" }).endsAt).toBeNull();
  });

  it("descrive le durate in ore e minuti", () => {
    expect(formatMinutes(null)).toBe("—");
    expect(formatMinutes(45)).toBe("45 min");
    expect(formatMinutes(120)).toBe("2 h");
    expect(formatMinutes(95)).toBe("1 h 35 min");
  });

  it("segnala in anticipo i prerequisiti impossibili: sé stessa, doppioni, ciclo diretto", () => {
    const task = (id: string) => ({ id, title: id, deletedAt: null }) as unknown as TaskSummary;
    const options = dependencyOptions([task("self"), task("prima"), task("dopo"), task("libera"), { ...task("cestino"), deletedAt: "2026-12-01T00:00:00Z" }], {
      id: "self", blocking: [{ id: "prima", title: "prima", status: "TODO", deletedAt: null }], dependents: [{ id: "dopo", title: "dopo", status: "TODO", deletedAt: null }],
    });
    expect(options.map((option) => [option.task.id, Boolean(option.reason)])).toEqual([["self", true], ["prima", true], ["dopo", true], ["libera", false]]);
  });

  it("Sprint 03.4.3 · indica come non ammessi genitore e sottotask, e segnala le dipendenze già esistenti nella stessa gerarchia", () => {
    const task = (id: string, parentId: string | null = null) => ({ id, title: id, parentId, deletedAt: null }) as unknown as TaskSummary;
    const options = dependencyOptions([task("padre"), task("figlio", "self"), task("libera")], {
      id: "self", parentId: "padre", children: [], blocking: [], dependents: [],
    });
    expect(options.map((option) => option.reason)).toEqual(["contiene questa missione: stessa gerarchia", "sottotask di questa missione: stessa gerarchia", undefined]);
    expect(hierarchyNote("ancestor")).toMatch(/contiene/);
    expect(hierarchyNote("descendant")).toMatch(/sottotask/);
    expect(hierarchyNote(null)).toBeUndefined();
  });
});
