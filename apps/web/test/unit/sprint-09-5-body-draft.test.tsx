import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { JarvisProposal } from "@the-plan/contracts/jarvis-experience";
import type { BodyDraftView } from "@the-plan/contracts/world-body";
import { recordLinks } from "../../src/jarvis/worldProposal";
import { WorldProposalCard } from "../../src/jarvis/WorldProposalCard";

/** Sprint 09.5.A · la bozza di THE BODY come una scheda: giorni, dosi, scelte aperte, missione collegata, revisioni. */
const exercise = (name: string, prescription: string, isNew = false) => ({ exerciseId: name.toLowerCase(), name, isNew, prescription });
const body: BodyDraftView = {
  requests: [
    { name: "squat con bilanciere", status: "found", exerciseId: "back-squat", exerciseName: "Squat con bilanciere", candidates: [] },
    { name: "affondi", status: "ambiguous", exerciseId: null, exerciseName: null, candidates: [{ id: "walking-lunge", nameIt: "Affondi in camminata" }, { id: "reverse-lunge", nameIt: "Affondo indietro" }] },
    { name: "salto con la corda", status: "missing", exerciseId: null, exerciseName: null, candidates: [] },
  ],
  programs: [{
    title: "Rinforzo arto inferiore", kind: "weekly", kindLabel: "Settimanale", notes: "", sessionCount: 2, exerciseCount: 2,
    groups: [{ label: null, days: [
      { label: "Lunedì", weekday: 1, weekdayLabel: "Lunedì", sessions: [{ title: "Gambe", blocks: [{ label: "Principale", exercises: [exercise("Squat con bilanciere", "4 × 6–8 · rec. 2 min"), exercise("Corda", "5 serie · 1 min", true)] }] }] },
      { label: "Mercoledì", weekday: 3, weekdayLabel: "Mercoledì", sessions: [{ title: "Gambe", blocks: [{ label: "", exercises: [exercise("Squat con bilanciere", "4 × 6–8 · rec. 2 min")] }] }] },
    ] }],
    mission: { title: "Rinforzo arto inferiore", schedule: "Lun, Mer dal 21 dic 2026 per 9 sedute", weekdays: [1, 3], startsOn: "2026-12-21", endsOn: null, maxOccurrences: 9, layout: "single", series: [{ title: "Gambe", weekdays: "Lun, Mer", steps: ["Squat con bilanciere", "Corda"] }] },
  }],
  sessions: [], plans: [], newExercises: [{ ref: "$corda", nameIt: "Corda", pattern: "jump" }],
};
const base: JarvisProposal = {
  id: "33333333-3333-4333-8333-333333333333", kind: "world", status: "awaiting_confirmation", title: "Rinforzo arto inferiore", rationale: "",
  revision: 2, hash: "d".repeat(64), sources: [], conflicts: [], expiresAt: null, error: null,
  preview: [{ text: "Nuovo programma «Rinforzo arto inferiore»", entity: "world", targetId: null, ref: null }],
  world: { worldId: "body", operations: [{ op: "createProgram" }], unsupported: ["Esercizio da scegliere: «affondi»: Affondi in camminata, Affondo indietro", "Esercizio non trovato nel catalogo: «salto con la corda»"], body },
};
const render = (proposal: JarvisProposal, extra: Partial<Parameters<typeof WorldProposalCard>[0]> = {}) => renderToStaticMarkup(
  <WorldProposalCard proposal={proposal} busy={false} locked={null} notice={null} onConfirm={() => undefined} onReject={() => undefined} {...extra} />);

describe("Sprint 09.5.A · scheda THE BODY nella chat", () => {
  it("giorni, sedute ed esercizi con la dose, invece delle righe piatte", () => {
    const html = render(base);
    expect(html).toContain("Settimanale");
    expect(html).toContain("2 sedute");
    expect(html).toMatch(/<h5 class="jv-body__day-title">Lunedì<\/h5>/u);
    expect(html).toContain("4 × 6–8 · rec. 2 min");
    expect(html).not.toContain("Nuovo programma «Rinforzo arto inferiore»");
  });

  it("scelte aperte separate: da scegliere con i candidati, non nel catalogo, nuovi esercizi personali", () => {
    const html = render(base);
    expect(html).toContain("Da scegliere");
    expect(html).toContain("«affondi»: Affondi in camminata oppure Affondo indietro");
    expect(html).toContain("Non nel catalogo");
    expect(html).toContain("salto con la corda");
    expect(html).toContain("Nuovi esercizi personali");
    expect(html).toContain("jv-body__badge");
    // Le voci di `unsupported` non si ripetono in un secondo riquadro.
    expect(html).not.toContain("Non incluso");
    expect(html).not.toContain("Non trovati nel catalogo");
  });

  it("missione collegata con il calendario e il progresso per seduta", () => {
    const html = render(base);
    expect(html).toContain("Missione collegata · «Rinforzo arto inferiore»");
    expect(html).toContain("Lun, Mer dal 21 dic 2026 per 9 sedute");
    expect(html).toContain("Ogni seduta avrà 2 passi");
  });

  it("revisione: mostra cosa è cambiato solo per la revisione corrente", () => {
    const change = { fromRevision: 1, toRevision: 2, added: [], removed: [], renamed: [], changed: [], summary: "Squat con bilanciere (Gambe): 3 × 6–8 → 4 × 6–8" };
    expect(render(base, { change })).toContain("<strong>Aggiornata</strong> · Squat con bilanciere (Gambe): 3 × 6–8 → 4 × 6–8");
    expect(render(base, { change: { ...change, toRevision: 1 } })).not.toContain("Aggiornata");
  });

  it("dopo il salvataggio: scheda, missione ed esercizio personale con i loro percorsi", () => {
    const result = { operationId: "op", appliedAt: "2026-12-19T10:00:00.000Z", refs: {}, created: [], updated: [], dependencies: [], checklistItems: [], schedules: [], undo: "not_supported" as const,
      world: { worldId: "body", records: [{ op: "createExercise", id: "u-1" }, { op: "createProgram", id: "p-1" }, { op: "linkMission", id: "t-1" }] } };
    const applied: JarvisProposal = { ...base, status: "applied", result };
    expect(recordLinks(applied).map((link) => [link.label, link.href])).toEqual([
      ["Apri la scheda", "#/mondo/body/schede/p-1"], ["Apri la missione", "#/mondo/body/missioni?task=t-1"], ["Apri l'esercizio", "#/mondo/body/esercizi/u-1"],
    ]);
  });
});
