import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { JarvisProposal } from "@the-plan/contracts/jarvis-experience";
import type { MissionOperation } from "@the-plan/contracts/proposals";
import { RequestError } from "../../src/missions/missionClient";
import { MissionDraftCard } from "../../src/jarvis/MissionDraftCard";
import { changeMark, createLabel, draftTree, formatDueOn, formatMinutes, missionWorldHref, draftWorld, shownDrafts, totalEstimate } from "../../src/jarvis/missionDraft";
import { confirmMissionDraft, draftConfirmationKey, DraftChanged } from "../../src/jarvis/proposalClient";

/** Sprint 08.4 · bozza di missioni in chat: albero, etichette, conferma idempotente dal pulsante, scheda leggibile. */
const portfolio: MissionOperation[] = [
  { op: "create", ref: "$sito", fields: { title: "Sito portfolio online", description: "Un sito con i lavori migliori, raggiungibile da un dominio.", areaId: "lavoro", priority: "HIGH" }, areaAssumed: true },
  { op: "create", ref: "$contenuti", parentRef: "$sito", fields: { title: "Definire contenuti", priority: "HIGH", estimatedMinutes: 180 }, checklist: ["Scegliere 6 lavori"] },
  { op: "create", ref: "$realizza", parentRef: "$sito", fields: { title: "Realizzare il sito", estimatedMinutes: 480 } },
  { op: "create", ref: "$pubblica", parentRef: "$sito", fields: { title: "Verificare e pubblicare", priority: "MEDIUM", estimatedMinutes: 120 }, checklist: ["Controllare il modulo contatti"] },
  { op: "addChecklist", task: "$pubblica", items: ["Collegare il dominio"] },
  { op: "addDependency", task: "$realizza", dependsOn: "$contenuti" },
  { op: "addDependency", task: "$pubblica", dependsOn: "$realizza" },
];

const hash = "b".repeat(64);
function proposal(overrides: Partial<JarvisProposal> = {}): JarvisProposal {
  return {
    id: "11111111-1111-4111-8111-111111111111", kind: "missions", status: "awaiting_confirmation", title: "Sito portfolio online", rationale: "",
    revision: 2, hash, preview: [], sources: [], conflicts: [], expiresAt: null, error: null, operations: portfolio, result: null,
    conversationId: "c1", anchorMessageId: "m1", createdAt: "2026-12-18T10:00:00.000Z", updatedAt: "2026-12-18T10:05:00.000Z", ...overrides,
  };
}

describe("albero della bozza", () => {
  it("ricostruisce padre, sotto-missioni, checklist e dipendenze senza inventare valori", () => {
    const tree = draftTree(proposal());
    expect(tree.count).toBe(4);
    expect(tree.roots).toHaveLength(1);
    const [contenuti, realizza, pubblica] = tree.roots[0]!.children;
    expect(contenuti!.checklist).toEqual(["Scegliere 6 lavori"]);
    expect(pubblica!.checklist).toEqual(["Controllare il modulo contatti", "Collegare il dominio"]);
    expect(realizza!.after).toEqual(["Definire contenuti"]);
    expect(realizza!.priority).toBeNull();
    expect(tree.roots[0]!.areaAssumed).toBe(true);
    expect(tree.edits).toEqual([]);
  });

  it("l'azione primaria dice che cosa verrà salvato", () => {
    expect(createLabel(draftTree(proposal()))).toBe("Crea missione con 3 sotto-missioni");
    expect(createLabel(draftTree(proposal({ operations: portfolio.slice(0, 2) })))).toBe("Crea missione con 1 sotto-missione");
    expect(createLabel(draftTree(proposal({ operations: portfolio.slice(0, 1) })))).toBe("Crea missione");
    expect(createLabel(draftTree(proposal({ operations: [portfolio[0]!, { op: "create", ref: "$altro", fields: { title: "Altro" } }] })))).toBe("Crea 2 missioni");
  });

  it("stima complessiva come somma delle foglie, distinta dalle missioni senza stima", () => {
    expect(totalEstimate(draftTree(proposal()).roots)).toEqual({ minutes: 780, missing: 0 });
    const partial = portfolio.map((operation) => operation.op === "create" && operation.ref === "$realizza" ? { ...operation, fields: { title: "Realizzare il sito" } } : operation);
    expect(totalEstimate(draftTree(proposal({ operations: partial })).roots)).toEqual({ minutes: 300, missing: 1 });
    expect(formatMinutes(45)).toBe("45 min");
    expect(formatMinutes(180)).toBe("3 h");
    expect(formatMinutes(90)).toBe("1 h 30 min");
    expect(formatMinutes(null)).toBeNull();
  });

  it("scadenza solo se indicata, mondo e collegamento con l'ID salvato", () => {
    expect(formatDueOn(null)).toBeNull();
    expect(formatDueOn("2026-12-20", new Date(2026, 11, 18))).toMatch(/20 dic/u);
    expect(formatDueOn("2027-01-08", new Date(2026, 11, 18))).toMatch(/2027/u);
    const world = draftWorld("lavoro");
    expect(world?.title).toBe("Lavoro");
    expect(missionWorldHref(world, "task-1")).toBe(`#/mondo/${world!.worldId}/missioni?task=task-1`);
  });

  it("segna le righe cambiate nell'ultima revisione", () => {
    const change = { fromRevision: 1, toRevision: 2, added: ["Nuova"], removed: ["Vecchia"], renamed: [{ from: "A", to: "B" }], changed: ["C"], summary: "" };
    expect(changeMark(change, "Nuova")).toBe("added");
    expect(changeMark(change, "B")).toBe("renamed");
    expect(changeMark(change, "C")).toBe("changed");
    expect(changeMark(change, "Altro")).toBeNull();
    const merge = { fromRevision: 1, toRevision: 2, added: [], removed: ["Verificare e pubblicare"], renamed: [{ from: "Realizzare il sito", to: "Realizzare il sito e verificare e pubblicare" }], changed: ["Realizzare il sito e verificare e pubblicare"], summary: "" };
    expect(changeMark(merge, "Realizzare il sito e verificare e pubblicare")).toBe("merged");
  });

  it("con il messaggio partono solo le bozze di missioni confermabili, al massimo cinque", () => {
    const items = [
      proposal({ id: "a", updatedAt: "2026-12-18T10:00:00.000Z" }),
      proposal({ id: "b", updatedAt: "2026-12-18T11:00:00.000Z" }),
      proposal({ id: "c", status: "applied" }),
      proposal({ id: "d", kind: "planning" }),
      ...Array.from({ length: 5 }, (_, index) => proposal({ id: `e${index}`, updatedAt: `2026-12-17T0${index}:00:00.000Z` })),
    ];
    const shown = shownDrafts(items);
    expect(shown).toHaveLength(5);
    expect(shown[0]).toEqual({ proposalId: "b", revision: 2, hash });
    expect(shown.map((item) => item.proposalId)).not.toContain("c");
    expect(shown.map((item) => item.proposalId)).not.toContain("d");
  });
});

describe("conferma dal pulsante", () => {
  const memory = () => { const data = new Map<string, string>(); return { getItem: (key: string) => data.get(key) ?? null, setItem: (key: string, value: string) => void data.set(key, value) }; };

  it("la chiave di conferma è stabile per bozza e revisione", () => {
    const storage = memory();
    const first = draftConfirmationKey("p-stable", 1, storage);
    expect(draftConfirmationKey("p-stable", 1, storage)).toBe(first);
    expect(draftConfirmationKey("p-stable", 2, storage)).not.toBe(first);
    expect(first).toMatch(/^[A-Za-z0-9_-]{8,100}$/u);
  });

  it("una bozza cambiata non viene applicata: si mostra la revisione corrente", async () => {
    const request = vi.fn().mockResolvedValue(proposal({ revision: 3 }));
    await expect(confirmMissionDraft(proposal(), request)).rejects.toBeInstanceOf(DraftChanged);
    expect(request).toHaveBeenCalledTimes(1);
  });

  it("già creata con la stessa revisione: stesso esito, nessuna seconda richiesta", async () => {
    const result = { operationId: "op-1", appliedAt: "2026-12-18T10:06:00.000Z", refs: { $sito: "t1" }, created: ["t1"], updated: [], dependencies: [], checklistItems: [], schedules: [], undo: "not_supported" as const };
    const request = vi.fn().mockResolvedValue(proposal({ status: "applied", result }));
    const outcome = await confirmMissionDraft(proposal(), request);
    expect(outcome.already).toBe(true);
    expect(outcome.operation.id).toBe("op-1");
    expect(request).toHaveBeenCalledTimes(1);
  });

  it("dopo una risposta persa ritenta con la stessa chiave e riconosce la creazione già avvenuta", async () => {
    const request = vi.fn()
      .mockResolvedValueOnce(proposal({ id: "p-retry" }))
      .mockRejectedValueOnce(new RequestError("Servizio non disponibile", 503, {}))
      .mockRejectedValueOnce(new RequestError("già applicata", 409, { code: "already_applied", proposal: proposal({ id: "p-retry", status: "applied" }), operation: { id: "op-2", result: null } }));
    const outcome = await confirmMissionDraft(proposal({ id: "p-retry" }), request);
    expect(outcome).toMatchObject({ already: true, operation: { id: "op-2" } });
    const keys = request.mock.calls.slice(1).map(([, init]) => JSON.parse(String((init as RequestInit).body)).confirmationKey);
    expect(new Set(keys).size).toBe(1);
  });

  it("un errore di applicazione non viene ritentato: la bozza resta da riprovare", async () => {
    const request = vi.fn().mockResolvedValueOnce(proposal({ id: "p-fail" })).mockRejectedValueOnce(new RequestError("Applicazione non riuscita", 503, { code: "apply_failed" }));
    await expect(confirmMissionDraft(proposal({ id: "p-fail" }), request)).rejects.toThrow("Applicazione non riuscita");
    expect(request).toHaveBeenCalledTimes(2);
  });
});

describe("scheda della bozza", () => {
  const render = (value: JarvisProposal, extra: Partial<Parameters<typeof MissionDraftCard>[0]> = {}) => renderToStaticMarkup(
    <MissionDraftCard proposal={value} change={null} busy={false} locked={null} notice={null} onCreate={() => undefined} onDiscard={() => undefined}
      onEdit={() => undefined} onOpenMission={() => undefined} {...extra} />);

  it("a colpo d'occhio: stato, missione padre, mondo ipotizzato, risultato atteso e azione primaria", () => {
    const html = render(proposal(), { change: { fromRevision: 1, toRevision: 2, added: [], removed: ["Scrivere i testi"], renamed: [], changed: ["Verificare e pubblicare"], summary: "Rimossa «Scrivere i testi»" } });
    expect(html).toContain("Bozza");
    expect(html).toContain("Sito portfolio online");
    expect(html).toContain("Lavoro");
    expect(html).toContain("ipotesi");
    expect(html).toContain("Un sito con i lavori migliori");
    expect(html).toContain("Crea missione con 3 sotto-missioni");
    expect(html).toContain("Rimossa «Scrivere i testi»");
    expect(html).toContain("modificata");
    expect(html).toContain("stima ");
    expect(html).not.toContain("scadenza");
  });

  it("una modifica di una revisione precedente non viene mostrata come attuale", () => {
    const html = render(proposal({ revision: 3 }), { change: { fromRevision: 1, toRevision: 2, added: [], removed: ["X"], renamed: [], changed: [], summary: "Rimossa «X»" } });
    expect(html).not.toContain("Rimossa «X»");
  });

  it("senza sotto-missioni e con titoli lunghi resta leggibile", () => {
    const long = "Riorganizzare completamente l'archivio dei progetti del laboratorio con nomi coerenti e versioni consultabili da chiunque";
    const html = render(proposal({ title: long, operations: [{ op: "create", ref: "$solo", fields: { title: long } }] }));
    expect(html).toContain("Missione unica, senza sotto-missioni.");
    expect(html).toContain("Nessun mondo");
    expect(html).toContain(">Crea missione<");
  });

  it("durante una risposta la creazione è bloccata e il motivo è scritto", () => {
    const html = render(proposal(), { locked: "JARVIS sta rispondendo." });
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>Crea missione con 3 sotto-missioni/u);
    expect(html).toContain("JARVIS sta rispondendo.");
  });

  it("dopo la creazione mostra l'esito verificato e apre la missione con l'ID salvato", () => {
    const result = { operationId: "op-1", appliedAt: "2026-12-18T10:06:00.000Z", refs: { $sito: "root-id", $contenuti: "c-id", $realizza: "r-id", $pubblica: "p-id" }, created: ["root-id", "c-id", "r-id", "p-id"], updated: [], dependencies: [], checklistItems: [], schedules: [], undo: "not_supported" as const };
    const html = render(proposal({ status: "applied", result }));
    expect(html).toContain("Creata");
    expect(html).toContain("4 missioni salvate");
    expect(html).toContain('data-task-id="root-id"');
    expect(html).toContain("Apri missione");
    expect(html).toContain("missioni?task=root-id");
    expect(html).toContain('data-task-id="p-id"');
    expect(html).not.toContain("Crea missione con");
    // salvata: il mondo non è più un'ipotesi
    expect(html).not.toContain("ipotesi");
  });

  it("Sprint 09.4 · una bozza che tocca solo missioni esistenti è una Modifica con prima → dopo", () => {
    const edit = proposal({
      title: "Aggiorna «Esame di analisi»",
      operations: [{ op: "update", id: "task-1", expectedVersion: 3, fields: { dueOn: "2027-01-20", priority: "HIGH" } }],
      preview: [{
        text: "Modifica «Esame di analisi» · Scadenza: 12 gen 2027 → 20 gen 2027 · Priorità: Media → Alta", entity: "task", targetId: "task-1", ref: null,
        changes: [
          { field: "dueOn", label: "Scadenza", before: "12 gen 2027", after: "20 gen 2027" },
          { field: "priority", label: "Priorità", before: "Media", after: "Alta" },
        ],
      }],
    });
    const tree = draftTree(edit);
    expect(tree.roots).toEqual([]);
    expect(tree.edits).toHaveLength(1);
    expect(tree.edits[0]!.target).toBe("Esame di analisi");
    const html = render(edit);
    expect(html).toContain('data-draft-kind="edit"');
    expect(html).toContain(">Modifica<");
    expect(html).toContain("«Esame di analisi»");
    expect(html).toMatch(/<del>.*12 gen 2027<\/del>.*<ins>.*20 gen 2027<\/ins>/u);
    expect(html).toContain("Applica le modifiche");
    expect(html).not.toContain("Nuove missioni");

    const result = { operationId: "op-2", appliedAt: "2026-12-18T10:06:00.000Z", refs: {}, created: [], updated: ["task-1"], dependencies: [], checklistItems: [], schedules: [], undo: "not_supported" as const };
    const done = render({ ...edit, status: "applied", result });
    expect(done).toContain("1 missione aggiornata");
    expect(done).toContain("Apri la missione");
    expect(done).toContain(">Applicata<");
    expect(done).not.toContain(">Creata<");
    expect(render({ ...edit, status: "rejected" })).toContain("non è stato modificato nulla");
    expect(done).toContain('data-task-id="task-1"');
  });

  it("Sprint 09.4 · bozza mista: sezioni Nuove missioni e Modifiche distinte", () => {
    const mixed = proposal({
      operations: [...portfolio, { op: "update", id: "task-9", expectedVersion: 1, fields: { status: "IN_PROGRESS" } }],
      preview: [{ text: "Modifica «Vecchio sito» · Stato: Da fare → In corso", entity: "task", targetId: "task-9", ref: null, changes: [{ field: "status", label: "Stato", before: "Da fare", after: "In corso" }] }],
    });
    const html = render(mixed);
    expect(html).toContain('data-draft-kind="mixed"');
    expect(html).toContain("Nuove missioni");
    expect(html).toContain("Modifiche a missioni esistenti");
    expect(html).toContain("«Vecchio sito»");
  });

  it("scartata: nessuna azione, nulla creato", () => {
    const html = render(proposal({ status: "rejected" }));
    expect(html).toContain("Scartata");
    expect(html).toContain("non è stato creato nulla");
    expect(html).not.toContain("<button");
  });
});
