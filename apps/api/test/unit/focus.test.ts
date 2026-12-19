import { describe, expect, it } from "vitest";
import { createFocus, type FocusInput, type FocusTask } from "../../src/mission/focus.js";

const today = "2026-12-19";
let order = 0;
function task(id: string, input: Partial<FocusTask> = {}): FocusTask {
  order += 1;
  return {
    id, parentId: null, title: id, status: "TODO", priority: "MEDIUM", sortOrder: 0, version: 1,
    createdAt: `2026-11-01T00:00:00.${String(order).padStart(6, "0")}`, dueDate: null, dueTime: null, areaIds: [], ...input,
  };
}
const read = (tasks: FocusTask[], extra: Partial<FocusInput> = {}) => createFocus({ today, tasks, ...extra }).read;
const ids = (result: ReturnType<ReturnType<typeof read>>) => result.missions.map((mission) => mission.id);
const session = (taskId: string, steps: [string, boolean][] = [], input = {}) => ({
  taskId, key: today, originalDate: today, date: today, time: null, rescheduled: false, version: 3,
  steps: steps.map(([id, completed]) => ({ id, title: id, completed })), ...input,
});

describe("Sprint 09.2 · missioni in primo piano", () => {
  it("una figlia critica di oggi fa emergere una volta il padre neutro, senza cambiarne i valori", () => {
    const { missions, counts } = read([
      task("media", { status: "IN_PROGRESS", dueDate: today }),
      task("padre"), task("figlia", { parentId: "padre", priority: "CRITICAL", dueDate: today }),
    ])();
    expect(missions.map((mission) => mission.id)).toEqual(["padre", "media"]);
    expect(missions[0]).toMatchObject({ priority: "MEDIUM", band: "today", lead: { taskId: "figlia", isStep: true, priority: "CRITICAL", reason: { kind: "due-today", date: today } } });
    expect(counts).toEqual({ main: 2, openSteps: 1, mainToday: 2 });
  });

  it("data, motivo e criticità vengono dallo stesso candidato", () => {
    const tasks = [
      task("padre"),
      task("media-oggi", { parentId: "padre", dueDate: today }),
      task("critica-fra-un-mese", { parentId: "padre", priority: "CRITICAL", dueDate: "2027-01-18" }),
      task("alta-oggi", { priority: "HIGH", dueDate: today }),
    ];
    const { missions } = read(tasks)();
    expect(missions.map((mission) => mission.id)).toEqual(["alta-oggi", "padre"]);
    expect(missions[1]!.lead).toMatchObject({ taskId: "media-oggi", priority: "MEDIUM", reason: { kind: "due-today" } });
  });

  it("dentro la fascia: criticità, poi In corso, poi data più vecchia; le altre restano raggiungibili dopo", () => {
    expect(ids(read([
      task("futura-critica", { priority: "CRITICAL", dueDate: "2026-12-20" }),
      task("senza-data", { priority: "CRITICAL" }),
      task("alta-oggi", { priority: "HIGH", dueDate: today }),
      task("alta-scaduta", { priority: "HIGH", dueDate: "2026-12-14" }),
      task("alta-in-corso", { priority: "HIGH", dueDate: today, status: "IN_PROGRESS" }),
      task("bassa-oggi", { priority: "LOW", dueDate: today, status: "IN_PROGRESS" }),
    ])())).toEqual(["alta-in-corso", "alta-scaduta", "alta-oggi", "bassa-oggi", "futura-critica", "senza-data"]);
  });

  it("lo spareggio è totale e non dipende dall'ordine di lettura", () => {
    const same = ["c", "a", "b"].map((id) => task(id, { createdAt: "2026-11-01T00:00:00.000000", dueDate: today }));
    expect(ids(read(same)())).toEqual(["a", "b", "c"]);
    expect(ids(read([...same].reverse())())).toEqual(["a", "b", "c"]);
  });

  it("fra sorelle equivalenti vale l'ordine manuale del 09.1", () => {
    const { missions } = read([
      task("padre"),
      task("seconda", { parentId: "padre", sortOrder: 20, dueDate: today }),
      task("prima", { parentId: "padre", sortOrder: 10, dueDate: today }),
    ])();
    expect(missions[0]!.lead.taskId).toBe("prima");
  });

  it("la serie di oggi è una sola principale e mostra il progresso della seduta, non delle figlie", () => {
    const tasks = [task("serie"), ...["p1", "p2", "p3"].map((id, index) => task(id, { parentId: "serie", sortOrder: index }))];
    const { missions, counts } = read(tasks, { seriesIds: ["serie"], sessionsToday: [session("serie", [["p1", true], ["p2", false], ["p3", false]])] })();
    expect(counts).toEqual({ main: 1, openSteps: 2, mainToday: 1 });
    expect(missions[0]).toMatchObject({
      lead: { isStep: false, inProgress: true, reason: { kind: "session-today", occurrenceKey: today } },
      progress: { done: 1, total: 3, of: "session" }, nextStep: { taskId: "p2" },
    });
  });

  it("una seduta conclusa toglie la serie dalla fascia; i passi modello non contano come aperti", () => {
    const tasks = [task("serie"), task("p1", { parentId: "serie" })];
    const { missions, counts } = read(tasks, { seriesIds: ["serie"], nextSessions: [{ ...session("serie"), key: "2026-12-21", date: "2026-12-21" }] })();
    expect(counts).toEqual({ main: 1, openSteps: 0, mainToday: 0 });
    expect(missions[0]).toMatchObject({ band: "other", progress: null, lead: { reason: { kind: "session-later", date: "2026-12-21" } } });
  });

  it("la seduta ripianificata conserva l'identità originaria", () => {
    const { missions } = read([task("serie")], { seriesIds: ["serie"], sessionsToday: [session("serie", [], { key: "2026-12-17", originalDate: "2026-12-17", rescheduled: true })] })();
    expect(missions[0]!.lead.reason).toMatchObject({ kind: "rescheduled-today", date: today, occurrenceKey: "2026-12-17", originalDate: "2026-12-17" });
  });

  it("conta padre una volta e solo i passi aperti, anche annidati", () => {
    const tasks = [
      task("padre"),
      ...Array.from({ length: 7 }, (_, index) => task(`fatto-${index}`, { parentId: "padre", status: "COMPLETED" })),
      task("a", { parentId: "padre" }), task("b", { parentId: "padre" }), task("b1", { parentId: "b" }),
      task("annullato", { parentId: "padre", status: "CANCELLED" }),
      task("autonoma"),
    ];
    const { missions, counts } = read(tasks)();
    expect(counts).toEqual({ main: 2, openSteps: 3, mainToday: 0 });
    expect(missions[0]!.progress).toEqual({ done: 7, total: 9, of: "steps" });
  });

  it("multi-mondo: presente in ogni mondo, una sola volta nel totale", () => {
    const run = read([task("live", { areaIds: ["musica", "rap"] }), task("passo", { parentId: "live", areaIds: ["musica"] })]);
    expect(run().counts).toEqual({ main: 1, openSteps: 1, mainToday: 0 });
    for (const areaId of ["musica", "rap"]) expect(run({ areaId }).counts).toEqual({ main: 1, openSteps: 1, mainToday: 0 });
    expect(run({ areaId: "lavoro" }).counts.main).toBe(0);
    expect(run({ areaId: "none" }).counts.main).toBe(0);
  });

  it("filtro mondo: la figlia trovata mantiene il padre di un altro mondo come contesto e non eredita motivi fuori ambito", () => {
    const run = read([
      task("padre", { areaIds: ["lavoro"] }),
      task("critica", { parentId: "padre", areaIds: ["lavoro"], priority: "CRITICAL", dueDate: today }),
      task("gruppo", { parentId: "padre", areaIds: ["lavoro"] }),
      task("studio", { parentId: "gruppo", areaIds: ["universita"] }),
    ]);
    const { missions, counts } = run({ areaId: "universita" });
    expect(counts).toEqual({ main: 1, openSteps: 1, mainToday: 0 });
    expect(missions[0]).toMatchObject({ id: "padre", contextOnly: true, lead: { taskId: "studio", path: [{ id: "gruppo" }] } });
  });

  it("ricerca: trova la figlia senza accenti, restituisce il ramo e limita i conteggi alla corrispondenza", () => {
    const run = read([task("Padre"), task("Città", { parentId: "Padre" }), task("altro", { parentId: "Padre" }), task("fuori")]);
    const { missions, counts } = run({ q: "citta" });
    expect(counts).toEqual({ main: 1, openSteps: 1, mainToday: 0 });
    expect(missions[0]).toMatchObject({ id: "Padre", matches: [{ taskId: "Città" }], lead: { taskId: "Città" } });
    expect(run({ q: "padre" }).counts.openSteps).toBe(2);
    expect(run({ q: "nulla" }).counts).toEqual({ main: 0, openSteps: 0, mainToday: 0 });
  });

  it("un passo aperto sotto un padre già completato resta raggiungibile sotto quel padre", () => {
    const { missions, counts } = read([task("chiuso", { status: "COMPLETED" }), task("aperto", { parentId: "chiuso" }), task("finito", { status: "COMPLETED" })])();
    expect(counts).toEqual({ main: 1, openSteps: 1, mainToday: 0 });
    expect(missions[0]).toMatchObject({ id: "chiuso", lead: { taskId: "aperto" } });
  });

  const plan = (taskId: string, date: string) => ({ taskId, date, endDate: null, time: null });

  it("una pianificazione passata senza scadenza è un arretrato di oggi, distinto da scaduta", () => {
    const { missions, counts } = read([
      task("prevista-oggi"), task("non-svolta"), task("scaduta-stesso-giorno", { dueDate: "2026-12-14" }), task("scaduta-dopo", { dueDate: "2026-12-16" }),
      task("alta-oggi", { priority: "HIGH", dueDate: today }), task("padre"), task("passo-non-svolto", { parentId: "padre", priority: "LOW" }),
    ], { plans: [plan("prevista-oggi", today), plan("non-svolta", "2026-12-14"), plan("passo-non-svolto", "2026-12-10")] })();
    expect(missions.map((mission) => mission.id)).toEqual(["alta-oggi", "scaduta-stesso-giorno", "non-svolta", "scaduta-dopo", "prevista-oggi", "padre"]);
    expect(missions[2]).toMatchObject({ band: "today", lead: { reason: { kind: "planned-past", date: "2026-12-14" } } });
    expect(missions[5]).toMatchObject({ band: "today", lead: { taskId: "passo-non-svolto", reason: { kind: "planned-past", date: "2026-12-10" } } });
    expect(counts).toEqual({ main: 6, openSteps: 1, mainToday: 6 });
  });

  it("una scadenza o una nuova data prevalgono sulla pianificazione passata", () => {
    const { missions, counts } = read([task("con-scadenza", { dueDate: "2026-12-28" }), task("ripianificata")],
      { plans: [plan("con-scadenza", "2026-12-14"), plan("ripianificata", "2026-12-14"), plan("ripianificata", "2026-12-22")] })();
    expect(missions.map((mission) => [mission.id, mission.band, mission.lead.reason.kind])).toEqual([["ripianificata", "other", "planned-later"], ["con-scadenza", "other", "due-later"]]);
    expect(counts.mainToday).toBe(0);
  });

  it("le serie e i loro passi non diventano arretrati: lo storico torna operativo solo con Ripianifica", () => {
    const { missions, counts } = read([task("serie"), task("passo", { parentId: "serie" })],
      { seriesIds: ["serie"], plans: [plan("serie", "2026-12-14"), plan("passo", "2026-12-14")] })();
    expect(missions[0]).toMatchObject({ id: "serie", band: "other", lead: { taskId: "serie", reason: { kind: "undated" } } });
    expect(counts).toEqual({ main: 1, openSteps: 0, mainToday: 0 });
  });

  it("il ramo aperto conserva l'ordine manuale, i completati al loro posto e i livelli", () => {
    const { branch } = createFocus({ today, tasks: [
      task("padre"), task("terzo", { parentId: "padre", sortOrder: 30, dueDate: today }), task("primo", { parentId: "padre", sortOrder: 10 }),
      task("secondo", { parentId: "padre", sortOrder: 20, status: "COMPLETED" }), task("nipote", { parentId: "primo" }), task("annullato", { parentId: "padre", status: "CANCELLED" }),
    ] });
    const result = branch("padre")!;
    expect(result).toMatchObject({ of: "steps", session: null });
    expect(result.steps.map((step) => [step.id, step.depth, step.status])).toEqual([["primo", 1, "TODO"], ["nipote", 2, "TODO"], ["secondo", 1, "COMPLETED"], ["terzo", 1, "TODO"]]);
    expect(result.steps[3]!.reason.kind).toBe("due-today");
    expect(branch("primo")).toBeNull();
  });

  it("il ramo di una serie mostra la seduta di oggi; senza seduta è solo struttura", () => {
    const tasks = [task("serie"), task("a", { parentId: "serie" }), task("b", { parentId: "serie" })];
    const live = createFocus({ today, tasks, seriesIds: ["serie"], sessionsToday: [session("serie", [["b", true], ["a", false]])] }).branch("serie")!;
    expect(live).toMatchObject({ of: "session", session: { key: today, version: 3 } });
    expect(live.steps.map((step) => [step.id, step.status])).toEqual([["b", "COMPLETED"], ["a", "TODO"]]);
    expect(createFocus({ today, tasks, seriesIds: ["serie"] }).branch("serie")).toMatchObject({ of: "template", session: null, steps: [{ id: "a" }, { id: "b" }] });
  });

  it("un ciclo non perde missioni", () => {
    expect(read([task("x", { parentId: "y" }), task("y", { parentId: "x" })])().counts).toEqual({ main: 1, openSteps: 1, mainToday: 0 });
  });
});
