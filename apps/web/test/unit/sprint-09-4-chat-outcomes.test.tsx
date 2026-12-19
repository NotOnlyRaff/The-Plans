import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { JarvisProposal } from "@the-plan/contracts/jarvis-experience";
import { claimsChange } from "../../src/jarvis/replyOutcome";
import { leftOut, recordLinks, worldTitle } from "../../src/jarvis/worldProposal";
import { WorldProposalCard } from "../../src/jarvis/WorldProposalCard";

/** Sprint 09.4 · E3/E4 · proposte dei mondi nella chat ed esito onesto delle risposte. */
describe("esito delle risposte", () => {
  it("riconosce una modifica dichiarata in prima persona", () => {
    expect(claimsChange("Ho aggiornato la missione e spostato la scadenza a venerdì.")).toBe(true);
    expect(claimsChange("Fatto: ho già creato la scheda di THE BODY.")).toBe(true);
    expect(claimsChange("L'ho spostata a domani.")).toBe(true);
    expect(claimsChange("Abbiamo pianificato tre sessioni.")).toBe(true);
    expect(claimsChange("Ho la scadenza segnata?")).toBe(false);
  });

  it("non scatta su negazioni, proposte, domande o codice", () => {
    expect(claimsChange("Non ho modificato nulla: serve la tua conferma.")).toBe(false);
    expect(claimsChange("Ho preparato una bozza: confermala per salvarla.")).toBe(false);
    expect(claimsChange("Vuoi che sposti la scadenza a venerdì?")).toBe(false);
    expect(claimsChange("Ecco un esempio:\n```\nho aggiornato\n```")).toBe(false);
    expect(claimsChange("Ho letto le missioni aperte e ho trovato due scadenze vicine.")).toBe(false);
  });
});

const base: JarvisProposal = {
  id: "22222222-2222-4222-8222-222222222222", kind: "world", status: "awaiting_confirmation", title: "Sessione simulata: Forza", rationale: "Sessione breve.",
  revision: 1, hash: "c".repeat(64), sources: [], conflicts: [], expiresAt: null, error: null,
  preview: [{ text: "Nuova sessione libera «Forza»: Panca piana, Squat con bilanciere, Rematore con bilanciere", entity: "world", targetId: null, ref: null }],
  world: { worldId: "body", operations: [{ op: "createSession", session: {} }], unsupported: ["Esercizio non trovato nel catalogo: «Hip thrust con elastico»"] },
};

describe("proposta di un mondo", () => {
  const render = (proposal: JarvisProposal, extra: Partial<Parameters<typeof WorldProposalCard>[0]> = {}) => renderToStaticMarkup(
    <WorldProposalCard proposal={proposal} busy={false} locked={null} notice={null} onConfirm={() => undefined} onReject={() => undefined} {...extra} />);

  it("nomi degli esercizi, non trovati separati e conferma esplicita", () => {
    expect(worldTitle("body")).toBe("THE BODY");
    expect(leftOut(base)).toEqual({ notFound: ["Hip thrust con elastico"], other: [] });
    const html = render(base);
    expect(html).toContain("Panca piana, Squat con bilanciere, Rematore con bilanciere");
    expect(html).toContain("Non trovati nel catalogo");
    expect(html).toContain("Hip thrust con elastico");
    expect(html).toContain("Salva in THE BODY");
    expect(html).toContain("Nulla è salvato finché non premi il pulsante.");
  });

  it("durante una risposta la conferma è bloccata e il motivo è scritto", () => {
    const html = render(base, { locked: "JARVIS sta rispondendo." });
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>Salva in THE BODY/u);
    expect(html).toContain("JARVIS sta rispondendo.");
  });

  it("dopo la conferma collega i record creati davvero, con il percorso di THE BODY", () => {
    const result = { operationId: "op", appliedAt: "2026-12-19T10:00:00.000Z", refs: {}, created: ["s-1"], updated: [], dependencies: [], checklistItems: [], schedules: [],
      world: { worldId: "body", records: [{ op: "createSession", id: "s-1" }] }, undo: "not_supported" as const };
    const applied = { ...base, status: "applied" as const, result };
    expect(recordLinks(applied)).toEqual([{ id: "s-1", label: "Apri la sessione", href: "#/mondo/body/allenamento/s-1" }]);
    expect(recordLinks({ ...applied, result: { ...result, world: { worldId: "body", records: [{ op: "createProgram", id: "p-1" }] } } })[0]!.href).toBe("#/mondo/body/schede/p-1");
    const html = render(applied);
    expect(html).toContain("Salvata in THE BODY: 1 elemento creato");
    expect(html).toContain('href="#/mondo/body/allenamento/s-1"');
    expect(html).not.toContain("Salva in THE BODY<");
  });

  it("una proposta senza esito non inventa collegamenti", () => {
    expect(recordLinks(base)).toEqual([]);
    expect(render({ ...base, status: "rejected" })).toContain("non è stato salvato nulla");
  });
});
