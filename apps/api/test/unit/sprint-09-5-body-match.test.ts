import { describe, expect, it } from "vitest";
import { exercises } from "../../src/worlds/body/content/index.js";
import { diffBodyViews, missionPlan, prescriptionText } from "../../src/worlds/body/draft.js";
import { exerciseMatchesQuery, foldText, matchExerciseNames, nameScore } from "../../src/worlds/body/match.js";

/** Sprint 09.5.A · confronto dei nomi degli esercizi e lettura della bozza (funzioni pure). */
const catalog = exercises.map((e) => ({ id: e.id, nameIt: e.nameIt, nameEn: e.nameEn, aliases: e.aliases, origin: "catalog" }));
const statusOf = (name: string, pool = catalog) => matchExerciseNames([name], pool)[0]!;

describe("Sprint 09.5.A · confronto dei nomi degli esercizi", () => {
  it("normalizza accenti, apostrofi e punteggiatura", () => {
    expect(foldText("Cerniera d’anca, con BASTONE!")).toBe("cerniera d anca con bastone");
    expect(nameScore("PONTE  GLUTEI", "Ponte glutei")).toBe(1);
  });

  it("trova nomi identici, in altro ordine, al plurale e in inglese", () => {
    expect(statusOf("ponte glutei")).toMatchObject({ status: "found", exercise: { id: "glute-bridge" } });
    expect(statusOf("bilanciere squat con")).toMatchObject({ status: "found", exercise: { id: "back-squat" } });
    expect(statusOf("rematore bilanciere")).toMatchObject({ status: "found", exercise: { id: "barbell-row" } });
    expect(statusOf("Glute bridge")).toMatchObject({ status: "found", exercise: { id: "glute-bridge" } });
    expect(statusOf("affondo in camminata")).toMatchObject({ status: "found", exercise: { id: "walking-lunge" } });
  });

  it("più candidati vicini sono da scegliere, con al massimo tre proposte", () => {
    const affondi = statusOf("affondi");
    expect(affondi.status).toBe("ambiguous");
    expect(affondi.candidates.map((c) => c.id)).toEqual(["walking-lunge", "reverse-lunge"]);
    expect(statusOf("leg curl").candidates.length).toBeLessThanOrEqual(3);
  });

  it("una parola chiesta che manca nel nome non è mai «trovato»", () => {
    expect(statusOf("panca piana manubri")).toMatchObject({ status: "ambiguous", candidates: [{ id: "bench-press" }] });
    expect(statusOf("hip thrust con elastico").status).toBe("ambiguous");
  });

  it("senza candidati utili l'esercizio non è nel catalogo", () => {
    expect(statusOf("salto con la corda")).toMatchObject({ status: "missing", candidates: [] });
    expect(statusOf("zzz")).toMatchObject({ status: "missing" });
  });

  it("a parità di nome l'esercizio personale precede quello del catalogo", () => {
    const pool = [...catalog, { id: "u-1", nameIt: "Ponte glutei", nameEn: "", aliases: [], origin: "personal" }];
    expect(statusOf("ponte glutei", pool).status).toBe("ambiguous");
    expect(statusOf("ponte glutei", pool).candidates[0]!.id).toBe("u-1");
  });

  it("la ricerca dell'Atlante accetta parole in qualunque ordine", () => {
    const bench = catalog.find((e) => e.id === "bench-press")!;
    expect(exerciseMatchesQuery("piana panca", bench)).toBe(true);
    expect(exerciseMatchesQuery("panc", bench)).toBe(true);
    expect(exerciseMatchesQuery("panca manubri", bench)).toBe(false);
  });
});

describe("Sprint 09.5.A · bozza leggibile e missione collegata", () => {
  it("prescrizioni brevi in italiano", () => {
    expect(prescriptionText({ sets: 4, repsMin: 6, repsMax: 8, restSeconds: 90, rpe: 8 })).toBe("4 × 6–8 · rec. 90 s · RPE 8");
    expect(prescriptionText({ sets: 3, repsMin: 10, repsMax: 10, loadKg: 40, restSeconds: 120 })).toBe("3 × 10 · 40 kg · rec. 2 min");
    expect(prescriptionText({ sets: 3, durationSeconds: 45 })).toBe("3 serie · 45 s");
    expect(prescriptionText({})).toBe("");
  });

  const structure = (sessions: { day: number; title: string; ids: string[] }[]) => ({
    title: "Scheda", structure: { phases: [{ label: "F", weeks: [{ label: "S", days: sessions.map((s) => ({ label: `G${s.day}`, weekday: s.day, sessions: [{ key: "k", title: s.title, blocks: [{ label: "", exercises: s.ids.map((exerciseId) => ({ exerciseId, prescription: {} })) }] }] })) }] }] },
  });
  const names = new Map([["a", "Squat"], ["b", "Panca"], ["c", "Stacco"]]);

  it("una sola sessione: missione padre ricorrente con gli esercizi come passi", () => {
    const plan = missionPlan(structure([{ day: 1, title: "A", ids: ["a", "b"] }, { day: 4, title: "A", ids: ["a", "b"] }]), { startsOn: "2026-12-21", endsOn: "2027-01-10" }, names);
    expect(plan.view).toMatchObject({ layout: "single", weekdays: [1, 4], schedule: "Lun, Gio dal 21 dic 2026 al 10 gen 2027" });
    expect(plan.operations.map((op) => op.op)).toEqual(["create", "create", "create", "setRecurrence"]);
  });

  it("più sessioni: una figlia ricorrente per sessione", () => {
    const plan = missionPlan(structure([{ day: 1, title: "A", ids: ["a"] }, { day: 3, title: "B", ids: ["b", "c"] }]), { startsOn: "2026-12-21", maxOccurrences: 6 }, names);
    expect(plan.view.layout).toBe("per-session");
    expect(plan.view.series).toEqual([{ title: "A", weekdays: "Lun", steps: ["Squat"] }, { title: "B", weekdays: "Mer", steps: ["Panca", "Stacco"] }]);
    expect(plan.view.schedule).toBe("Lun, Mer dal 21 dic 2026 per 6 sedute");
  });

  it("senza giorno della settimana la missione non si può collegare", () => {
    const program = structure([{ day: 1, title: "A", ids: ["a"] }]);
    (program.structure.phases[0]!.weeks[0]!.days[0] as { weekday: number | null }).weekday = null;
    expect(() => missionPlan(program, { startsOn: "2026-12-21" }, names)).toThrow(/giorno della settimana/u);
  });

  it("differenze fra revisioni: aggiunti, tolti, prescrizioni", () => {
    const view = (rows: [string, string][]) => ({ requests: [], sessions: [], plans: [], newExercises: [], programs: [{ title: "S", kind: "weekly" as const, kindLabel: "", notes: "", sessionCount: 1, exerciseCount: rows.length, mission: null,
      groups: [{ label: null, days: [{ label: "Lun", weekday: 1, weekdayLabel: "Lunedì", sessions: [{ title: "A", blocks: [{ label: "", exercises: rows.map(([name, prescription]) => ({ exerciseId: name, name, isNew: false, prescription })) }] }] }] }] }] });
    const change = diffBodyViews(view([["Squat", "3 × 8"], ["Panca", "3 × 8"]]), view([["Squat", "4 × 8"], ["Stacco", "3 × 5"]]));
    expect(change.added).toEqual(["Stacco (A)"]);
    expect(change.removed).toEqual(["Panca (A)"]);
    expect(change.summary).toBe("Aggiunto: Stacco (A) · Tolto: Panca (A) · Squat (A): 3 × 8 → 4 × 8");
  });
});
