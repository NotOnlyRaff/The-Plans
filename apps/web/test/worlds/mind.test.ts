import { describe, expect, it } from "vitest";
import { worldForArea, worlds } from "../../src/worlds/registry";
import {
  buildSmoothAreaPath,
  buildSmoothWavePath,
  discreetText,
  formatMindDate,
  SANCTUARY_ZONES,
} from "../../src/worlds/mind/api";
import { BREATHING_PRESETS, computeBreathingPhase } from "../../src/worlds/mind/rooms/QuietRoom";

describe("THE MIND · Calm Lunar Sanctuary, Observatory e Quiet Room", () => {
  it("registra THE MIND sull'area lavoro-mentale con 4 pilastri essenziali e 3 zone del Sanctuary", () => {
    const mind = worldForArea("lavoro-mentale");
    expect(mind).toBeTruthy();
    expect(mind?.id).toBe("mind");
    expect(mind?.codename).toBe("THE MIND");
    expect(mind?.sections).toHaveLength(4);
    expect(mind?.sections.map((s) => s.path)).toEqual(["", "observatory", "quiet", "missioni"]);
    expect(mind?.sections.map((s) => s.label)).toEqual(["Sanctuary", "Observatory", "Quiet Room", "Missioni"]);
    expect(SANCTUARY_ZONES.map((z) => z.id)).toEqual(["quiet", "observatory", "missioni"]);
    expect(worlds.some((w) => w.id === "mind")).toBe(true);
  });

  it("oscura correttamente i contenuti sensibili in modalità discreta", () => {
    expect(discreetText("Riflessione intima", false)).toBe("Riflessione intima");
    expect(discreetText("Riflessione intima", true)).toBe("Contenuto riservato");
    expect(discreetText("Nota", true, "Sussurro nascosto")).toBe("Sussurro nascosto");
  });

  it("formatta correttamente date esatte, approssimative e sconosciute", () => {
    expect(formatMindDate(null, "unknown", "")).toBe("Data sconosciuta");
    expect(formatMindDate(null, "approximate", "Estate 2026")).toBe("≈ Estate 2026");
    expect(formatMindDate("2026-12-08T18:30:00.000Z", "exact", "")).toContain("2026");
  });

  it("genera curve Bézier morbide e aree chiuse per le Onde Lunari dell'Observatory", () => {
    expect(buildSmoothWavePath([])).toBeNull();
    expect(buildSmoothWavePath([{ x: 40, y: 80 }])).toBeNull();
    expect(buildSmoothAreaPath([{ x: 40, y: 80 }])).toBeNull();

    const pts = [
      { x: 30, y: 120 },
      { x: 160, y: 40 },
      { x: 290, y: 110 },
      { x: 420, y: 30 },
    ];
    const wave = buildSmoothWavePath(pts, 18, 148);
    expect(wave).toBeTruthy();
    expect(wave?.startsWith("M 30 120")).toBe(true);
    expect(wave?.match(/ C /g)).toHaveLength(3);

    const area = buildSmoothAreaPath(pts, 148, 18);
    expect(area).toBeTruthy();
    expect(area?.endsWith("L 420 148 L 30 148 Z")).toBe(true);
  });

  it("calcola con continuità il ciclo respiratorio della Quiet Room e offre 3 preset curati", () => {
    expect(BREATHING_PRESETS).toHaveLength(3);
    expect(BREATHING_PRESETS.map((p) => p.rhythm)).toEqual(["4 · 2 · 6", "4 · 4 · 4", "5 · 0 · 7"]);

    const start = computeBreathingPhase(0, 4, 2, 6);
    const midInhale = computeBreathingPhase(2, 4, 2, 6);
    const hold = computeBreathingPhase(4.5, 4, 2, 6);
    const midExhale = computeBreathingPhase(9, 4, 2, 6);
    const wrap = computeBreathingPhase(12, 4, 2, 6);

    expect(start.phase).toBe("inhale");
    expect(start.scale).toBe(0.86);
    expect(midInhale.phase).toBe("inhale");
    expect(midInhale.scale).toBeGreaterThan(0.86);
    expect(midInhale.scale).toBeLessThan(1.22);
    expect(hold.phase).toBe("hold");
    expect(hold.scale).toBe(1.22);
    expect(midExhale.phase).toBe("exhale");
    expect(midExhale.scale).toBeGreaterThan(0.86);
    expect(midExhale.scale).toBeLessThan(1.22);
    expect(wrap.phase).toBe("inhale");

    // Preset senza sosta (5 · 0 · 7): passa direttamente da inspirazione a espirazione
    expect(computeBreathingPhase(5.1, 5, 0, 7).phase).toBe("exhale");
  });
});
