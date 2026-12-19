import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { FocusMission, FocusOverview, FocusReason } from "@the-plan/contracts";
import { FocusCard, FocusReadout } from "../../src/cosmic/FocusReadout";
import { readPanelView } from "../../src/cosmic/command/missionsPanelView";
import { focusSentence, reasonLabel, scopeLabel } from "../../src/missions/focusLabels";

const today = "2026-12-19";
const reason = (kind: FocusReason["kind"], date: string | null = today, extra: Partial<FocusReason> = {}): FocusReason => ({ kind, date, time: null, ...extra });
function mission(extra: Partial<FocusMission> = {}, lead: Partial<FocusMission["lead"]> = {}): FocusMission {
  return {
    id: "padre", title: "Consegnare il portfolio", status: "TODO", priority: "MEDIUM", version: 1, areaIds: ["lavoro"], isSeries: false, band: "today",
    lead: { taskId: "figlia", title: "Inviare la bozza", isStep: true, status: "TODO", priority: "CRITICAL", inProgress: false, reason: reason("due-today"), progress: null, path: [], ...lead },
    nextStep: { taskId: "figlia", title: "Inviare la bozza" }, progress: { done: 1, total: 4, of: "steps" }, openSteps: 3, stepCount: 4, contextOnly: false, matches: [], ...extra,
  };
}
const overview = (top: FocusMission[], counts = { main: 9, openSteps: 15, mainToday: 7 }): FocusOverview => ({ today, timezone: "Europe/Rome", counts, top, worlds: {} });
const readout = (props: Partial<Parameters<typeof FocusReadout>[0]>) => renderToStaticMarkup(createElement(FocusReadout, {
  view: "today", focus: { loading: false, data: overview([mission()]) }, commitments: [], calendarError: false, compact: false, todayEmpty: false, ...props,
})).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");

describe("Sprint 09.2 · la lettura di oggi", () => {
  it("ogni ragione ha parole proprie e l'arretrato non diventa mai una scadenza", () => {
    expect(reasonLabel(reason("overdue", "2026-12-14"), today)).toBe("Scaduta il 14 dic");
    expect(reasonLabel(reason("planned-past", "2026-12-14"), today)).toBe("Pianificata il 14 dic, non svolta");
    expect(reasonLabel(reason("due-today", today, { time: "18:00" }), today)).toBe("Scade oggi alle 18:00");
    expect(reasonLabel(reason("rescheduled-today", today, { originalDate: "2026-12-17" }), today)).toBe("Ripianificata per oggi, era il 17 dic");
    expect(reasonLabel(reason("due-later", "2027-09-01"), today)).toContain("2027");
    expect(reasonLabel(reason("undated", null), today)).toBe("Senza data");
  });

  it("una figlia critica in scadenza porta su il padre e dice perché", () => {
    expect(focusSentence(mission(), today)).toBe("Scade oggi: Inviare la bozza");
    const text = readout({});
    expect(text).toContain("Consegnare il portfolio");
    expect(text).toContain("Scade oggi: Inviare la bozza");
    expect(text).toContain("Critica · THE BRIEFCASE");
    expect(text).toContain("Altre 6 da seguire oggi");
  });

  it("la ragione del padre non viene attribuita al prossimo passo", () => {
    expect(focusSentence(mission({}, { isStep: false, taskId: "padre", reason: reason("session-today") }), today)).toBe("Seduta di oggi · prossimo passo: Inviare la bozza");
  });

  it("gli impegni di oggi restano accanto alla missione", () => {
    expect(readout({ commitments: [{ key: "e", title: "Cena", at: null }, { key: "f", title: "Treno", at: null }] })).toContain("Cena e un altro impegno");
    expect(readout({ calendarError: true })).toContain("Calendario non disponibile");
  });

  it("attive: i due numeri hanno un nome", () => {
    expect(readout({ view: "active" })).toContain("9 principali · 15 passi aperti");
  });

  it("caricamento, errore e vuoto reale sono distinti", () => {
    expect(readout({ focus: { loading: true } })).toContain("Caricamento…");
    expect(readout({ focus: { loading: false, error: "x" } })).toContain("Missioni non disponibili");
    expect(readout({ view: "active", focus: { loading: false, data: overview([], { main: 0, openSteps: 0, mainToday: 0 }) } })).toContain("Nessuna missione attiva");
  });

  it("su telefono la sfera tiene titolo e ragione, la scheda il passo", () => {
    const sphere = readout({ compact: true });
    expect(sphere).toContain("Scade oggi");
    expect(sphere).not.toContain("Inviare la bozza");
    const card = renderToStaticMarkup(createElement(FocusCard, { view: "today", focus: { loading: false, data: overview([mission()]) }, commitments: [], calendarError: false }));
    expect(card).toContain("Passo da fare");
    expect(card).toContain("#/?proiezione=figlia");
  });

  it("la vista salvata del pannello ignora valori estranei", () => {
    expect(readPanelView({ areaId: "toString", query: 3, limit: 5, open: ["a", 2], scroll: -4 })).toEqual({ areaId: null, query: "", limit: 20, open: ["a"], scroll: 0 });
    expect(readPanelView({ areaId: "none", query: "squat", limit: 40, open: [], scroll: 320 })).toEqual({ areaId: "none", query: "squat", limit: 40, open: [], scroll: 320 });
    expect(scopeLabel("none")).toBe("senza mondo");
  });
});
