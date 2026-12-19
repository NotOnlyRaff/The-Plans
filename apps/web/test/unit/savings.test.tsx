import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { FocusMission } from "@the-plan/contracts";
import type { JarvisProposal } from "@the-plan/contracts/jarvis-experience";
import type { SavingsContribution, SavingsDraftView as Draft, SavingsSummary } from "@the-plan/contracts/savings";
import { SavingsDraftView } from "../../src/jarvis/SavingsDraftView";
import { recordLinks, worldTitle } from "../../src/jarvis/worldProposal";
import { savingsLabel } from "../../src/missions/focusLabels";
import { balanceLabel, correctionLabels, euro, paceLabel, parseAmount, savedLabel } from "../../src/savings/format";
import { retiredRoute } from "../../src/worlds/briefcase/routes";

const plain = (text: string) => text.replaceAll("\u00a0", " ");

describe("Sprint 09.5.B · parole e importi delle missioni di risparmio", () => {
  it("legge gli importi come si scrivono in italiano", () => {
    expect(["100", "49,90", "1.000", "1.234,50", "1000.5", "12 €"].map(parseAmount)).toEqual([10_000, 4_990, 100_000, 123_450, 100_050, 1_200]);
    for (const wrong of ["", "0", "-5", "cento", "1,234", "1.00.0"]) expect(() => parseAmount(wrong), wrong).toThrow();
  });

  it("mostra le migliaia e i decimali solo quando servono", () => {
    expect([100_000, 123_450, 5_000].map((cents) => plain(euro(cents)))).toEqual(["1.000 €", "1.234,50 €", "50 €"]);
    expect(plain(savedLabel({ savedCents: 105_000, targetCents: 100_000 }))).toBe("1.050 / 1.000 €");
  });

  it("dice quanto manca, quanto avanza e il ritmo necessario", () => {
    const summary = (value: Partial<SavingsSummary>) => ({ remainingCents: 85_000, overCents: 0, reached: false, ...value }) as SavingsSummary;
    expect(plain(balanceLabel(summary({})))).toBe("Mancano 850 €");
    expect(plain(balanceLabel(summary({ remainingCents: 0, overCents: 5_000, reached: true })))).toBe("50 € oltre l’obiettivo");
    expect(plain(paceLabel({ days: 60, weekCents: 10_000, monthCents: 43_000 } as never))).toBe("Per arrivarci servono 100 € a settimana, circa 430 € al mese");
    expect(paceLabel({ days: 1, weekCents: 1, monthCents: 1 } as never)).toBe("Per arrivarci manca un giorno");
  });

  it("racconta le correzioni con il valore precedente", () => {
    const item = { corrections: [{ at: "2026-12-19T10:00:00Z", fromCents: 10_000, toCents: 12_000, fromDay: "2026-12-14", toDay: "2026-12-14", fromNote: "", toNote: "" }] } as unknown as SavingsContribution;
    expect(correctionLabels(item).map(plain)).toEqual(["Corretto il 19 dic 2026: da 100 € a 120 €"]);
  });

  it("nel focus la cifra è della principale o del passo che spiega il posto", () => {
    const savings = { savedCents: 15_000, targetCents: 100_000, percent: 15, reached: false };
    expect(plain(savingsLabel({ savings, lead: {} } as unknown as FocusMission)!)).toBe("150 / 1.000 €");
    expect(plain(savingsLabel({ lead: { savings } } as unknown as FocusMission)!)).toBe("150 / 1.000 €");
    expect(savingsLabel({ lead: {} } as unknown as FocusMission)).toBeNull();
  });

  it("la bozza di JARVIS mostra missione, importo, data e saldo prima e dopo", () => {
    const draft = { items: [{ op: "deposit", title: "Portatile", cents: 10_000, day: "2026-12-19", note: "", beforeCents: 15_000, afterCents: 25_000, targetCents: 100_000, percent: 25 }] } as unknown as Draft;
    const html = plain(renderToStaticMarkup(<SavingsDraftView draft={draft} />));
    for (const text of ["Versamento", "100 €", "Portatile", "19 dic 2026", "da 150 € a 250 € di 1.000 € · 25%"]) expect(html).toContain(text);
  });

  it("dopo la conferma si apre la missione, e «Risparmi» non è un settimo mondo", () => {
    const id = "00000000-0000-4000-8000-000000000001";
    const proposal = { status: "applied", world: { worldId: "savings" }, result: { world: { worldId: "savings", records: [{ op: "deposit", id: "x" }, { op: "mission", id }] } } } as unknown as JarvisProposal;
    expect(worldTitle("savings")).toBe("Risparmi");
    expect(recordLinks(proposal)).toEqual([{ id, label: "Apri la missione", href: expect.stringContaining(id) }]);
  });

  it("la vista Risparmi ha un indirizzo stabile dentro Carriera & Finanze", () => {
    expect(retiredRoute("career/savings")).toBeNull();
    expect(retiredRoute("career/savings/altro")).toBe("career");
  });
});
