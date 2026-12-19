import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ProjectionContent } from "../../src/cosmic/command/Projections";
import {
  buildQuickMissionPayload,
  isCreatedHiddenBySearch,
  QuickMission,
} from "../../src/cosmic/command/QuickMission";

describe("Reattore · Testata Missioni semplificata e QuickMission", () => {
  it("costruisce un payload canonico senza area e rifiuta titoli vuoti o di soli spazi", () => {
    expect(buildQuickMissionPayload("")).toBeNull();
    expect(buildQuickMissionPayload("   \t\n  ")).toBeNull();
    expect(buildQuickMissionPayload("  Chiamare studio dentistico  ")).toEqual({
      title: "Chiamare studio dentistico",
      areaId: null,
    });
  });

  it("rileva quando una ricerca attiva nasconde la missione appena creata (insensibile ad accenti e maiuscole)", () => {
    expect(isCreatedHiddenBySearch("Preparare attività settimanale", "")).toBe(false);
    expect(isCreatedHiddenBySearch("Preparare attività settimanale", "attivita")).toBe(false);
    expect(isCreatedHiddenBySearch("Preparare attività settimanale", "strofa")).toBe(true);
  });

  it("QuickMission a riposo non occupa spazio e da aperto contiene solo titolo e Crea senza selettore mondo o link #/mission/new", () => {
    const closedHtml = renderToStaticMarkup(
      createElement(QuickMission, {
        id: "qm-test",
        open: false,
        onClose: () => {},
        onOpenMission: () => {},
      }),
    );
    expect(closedHtml).toBe("");

    const openHtml = renderToStaticMarkup(
      createElement(QuickMission, {
        id: "qm-test",
        open: true,
        onClose: () => {},
        onOpenMission: () => {},
      }),
    );
    expect(openHtml).toContain("Titolo della nuova missione");
    expect(openHtml).toContain("Crea");
    expect(openHtml).not.toContain("<select");
    expect(openHtml).not.toContain("#/mission/new");
    expect(openHtml).not.toContain("Senza area");
  });

  it("MissionContent espone una testata essenziale (conteggio, ricerca, + Nuova missione) senza filtri per mondo", () => {
    const html = renderToStaticMarkup(
      createElement(ProjectionContent, {
        id: "priorities",
        jarvisSlots: { chat: () => {}, connections: () => {} },
        onOpen: () => {},
        onOpenMission: () => {},
        onMissionTitle: () => {},
        onDismiss: () => {},
      }),
    );

    expect(html).toContain("Missioni attive");
    expect(html).toContain("Cerca missione");
    expect(html).toContain("Nuova missione");
    expect(html).not.toContain("Tutti i mondi");
    expect(html).not.toContain("Filtra per mondo");
    expect(html).not.toContain("<select");
    expect(html).not.toContain("#/mission/new");
  });
});
