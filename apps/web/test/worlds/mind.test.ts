import { describe, expect, it } from "vitest";
import { worldForArea, worlds } from "../../src/worlds/registry";
import { computeStarPosition, discreetPreview, discreetText, formatMindDate, MIND_PALACE_ROOMS, parseTagsInput } from "../../src/worlds/mind/api";
import { computeBreathingPhase } from "../../src/worlds/mind/rooms/QuietRoom";

describe("THE MIND · registro, privacy discreta, Thought Universe e Quiet Room", () => {
  it("registra THE MIND sull'area lavoro-mentale con Mind Palace e 8 stanze", () => {
    const mind = worldForArea("lavoro-mentale");
    expect(mind).toBeTruthy();
    expect(mind?.id).toBe("mind");
    expect(mind?.codename).toBe("THE MIND");
    expect(mind?.sections).toHaveLength(9); // Mind Palace + 8 stanze
    expect(MIND_PALACE_ROOMS).toHaveLength(8);
    expect(worlds.some((w) => w.id === "mind")).toBe(true);
  });

  it("oscura correttamente testi e anteprime in modalità discreta e con anteprime nascoste", () => {
    expect(discreetText("Riflessione intima", false)).toBe("Riflessione intima");
    expect(discreetText("Riflessione intima", true)).toBe("Contenuto riservato");
    expect(discreetPreview("Testo privato", true, false)).toContain("Modalità discreta");
    expect(discreetPreview("Testo privato", false, true)).toContain("Anteprima nascosta");
    expect(discreetPreview("Testo visibile", false, false)).toBe("Testo visibile");
  });

  it("distingue date esatte, approssimative e sconosciute nel Memory Palace", () => {
    expect(formatMindDate(null, "unknown", "")).toBe("Data sconosciuta");
    expect(formatMindDate(null, "approximate", "Estate 2022")).toBe("≈ Estate 2022");
    expect(formatMindDate("2026-12-08T18:30:00.000Z", "exact", "")).toContain("2026");
  });

  it("posiziona le stelle in modo deterministico e rispetta le coordinate salvate", () => {
    expect(computeStarPosition({ id: "a", universeX: 120, universeY: 340 }, 0, 5)).toEqual({ x: 120, y: 340 });
    const p0 = computeStarPosition({ id: "a", universeX: null, universeY: null }, 0, 4);
    const p1 = computeStarPosition({ id: "b", universeX: null, universeY: null }, 1, 4);
    expect(p0).not.toEqual(p1);
  });

  it("calcola correttamente il ciclo respiratorio della Quiet Room entro limiti sicuri", () => {
    expect(computeBreathingPhase(0, 4, 2, 6).phase).toBe("inhale");
    expect(computeBreathingPhase(4, 4, 2, 6).phase).toBe("hold");
    expect(computeBreathingPhase(6, 4, 2, 6).phase).toBe("exhale");
    expect(computeBreathingPhase(12, 4, 2, 6).phase).toBe("inhale");
    expect(parseTagsInput("#calma, chiarezza; #silenzio")).toEqual(["calma", "chiarezza", "silenzio"]);
  });
});
