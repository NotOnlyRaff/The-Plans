import { describe, expect, it } from "vitest";
import { buildExercise } from "../../src/worlds/break/labs/earModel";
import { chordNotes, dbfs, frequency, levels, parseMidi, scaleNotes, stepSeconds, swingOffset, waveformPeaks } from "../../src/worlds/break/labs/music";

describe("THE BREAK · calcoli musicali", () => {
  it("risolve la notazione enarmonica e accorda A4", () => {
    expect(frequency(69)).toBe(440);
    expect(frequency(81)).toBe(880);
    expect(scaleNotes("D♭", "major").map(({ label }) => label).slice(0, 3)).toEqual(["D♭", "E♭", "F"]);
  });

  it("mantiene la durata fra coppie swing senza inversione temporale", () => {
    const grid = stepSeconds(120, 4);
    expect(grid).toBe(0.125);
    expect(swingOffset(1, grid, 32, 0)).toBeGreaterThan(swingOffset(0, grid, 32, 0));
    expect(swingOffset(1, grid, 32, 0)).toBeLessThan(grid);
  });

  it("distingue la velocity zero da una nuova nota e ignora messaggi troncati", () => {
    expect(parseMidi(new Uint8Array([0x90, 60, 100]))).toMatchObject({ kind: "noteon", note: 60, channel: 1 });
    expect(parseMidi(new Uint8Array([0x90, 60, 0]))).toMatchObject({ kind: "noteoff", note: 60 });
    expect(parseMidi(new Uint8Array([0x90, 60]))).toBeNull();
  });

  it("estrae picco, RMS e inviluppo senza perdere i transienti", () => {
    const samples = new Float32Array([0, -0.5, 1, 0]);
    expect(levels(samples)).toMatchObject({ peak: 1, clips: 1 });
    expect(dbfs(0.5)).toBeCloseTo(-6.02, 2);
    expect(waveformPeaks(samples, 2)).toHaveLength(2);
  });

  it("genera esercizi ripetibili con soluzione fra le opzioni e voicing distinti", () => {
    const exercise = buildExercise("interval", "base", 10);
    expect(exercise.options).toContain(exercise.answer);
    expect(buildExercise("interval", "base", 10)).toEqual(exercise);
    expect(chordNotes("C", "major", 4, 1)).not.toEqual(chordNotes("C", "major", 4));
  });
});
