import { describe, expect, it } from "vitest";
import type { MindCheckin } from "@the-plan/contracts/world-mind";
import { cleanTags, detectCrisisLanguage, optionalScore, validateRoomKind } from "../../src/worlds/mind/common.js";
import { summarizeCheckins } from "../../src/worlds/mind/observatory.js";

function fakeCheckin(partial: Partial<MindCheckin>): MindCheckin {
  return {
    id: partial.id ?? "00000000-0000-4000-8000-000000000001",
    recordedAt: partial.recordedAt ?? "2026-12-08T10:00:00.000Z",
    emotions: partial.emotions ?? [],
    energy: partial.energy ?? null,
    stress: partial.stress ?? null,
    sleepQuality: partial.sleepQuality ?? null,
    focus: partial.focus ?? null,
    rest: partial.rest ?? null,
    mentalLoad: partial.mentalLoad ?? null,
    motivation: partial.motivation ?? null,
    contextNote: partial.contextNote ?? "",
    entryId: partial.entryId ?? null,
    shareWithJarvis: false,
    version: 1,
    createdAt: "2026-12-08T10:00:00.000Z",
    updatedAt: "2026-12-08T10:00:00.000Z",
  };
}

describe("THE MIND · logica pura (Observatory, sicurezza e validazione)", () => {
  it("aggrega solo i campi realmente compilati senza inventare dati mancanti né punteggi complessivi", () => {
    const summary = summarizeCheckins([
      fakeCheckin({ emotions: ["Calma", "Chiarezza"], energy: 4, sleepQuality: 4, mentalLoad: 2 }),
      fakeCheckin({ emotions: ["calma", "Stanchezza"], energy: 2, mentalLoad: 5, rest: 1 }),
      fakeCheckin({ emotions: ["Tensione"], mentalLoad: 4, rest: 2 }),
    ], 30);

    expect(summary.totalCheckins).toBe(3);
    const energy = summary.metrics.find((m) => m.key === "energy")!;
    expect(energy.count).toBe(2);
    expect(energy.average).toBe(3);
    expect(energy.min).toBe(2);
    expect(energy.max).toBe(4);

    const motivation = summary.metrics.find((m) => m.key === "motivation")!;
    expect(motivation.count).toBe(0);
    expect(motivation.average).toBeNull();

    expect(summary.emotionDistribution[0]).toEqual({ emotion: "Calma", count: 2 });
    expect(summary.recurrences.some((r) => r.includes("Calma"))).toBe(true);
    expect(summary.recurrences.some((r) => r.includes("co-occorrenza descrittiva, non causale"))).toBe(true);
  });

  it("riconosce espressioni esplicite di grave pericolo senza falsi positivi sulle riflessioni comuni", () => {
    expect(detectCrisisLanguage("Oggi sono stanco e vorrei riposare un po'")).toBe(false);
    expect(detectCrisisLanguage("Ho dubbi sul mio futuro lavorativo")).toBe(false);
    expect(detectCrisisLanguage("Non voglio più vivere così, vorrei farla finita")).toBe(true);
    expect(detectCrisisLanguage("Sometimes I think about self-harm")).toBe(true);
  });

  it("valida correttamente stanza/tipo, punteggi 1..5 e deduplicazione dei tag", () => {
    expect(validateRoomKind("memory", "dream")).toBe("dream");
    expect(() => validateRoomKind("memory", "quote")).toThrow();
    expect(optionalScore(null, "Energia")).toBeNull();
    expect(optionalScore(4, "Energia")).toBe(4);
    expect(() => optionalScore(6, "Energia")).toThrow();
    expect(cleanTags(["  Chiarezza ", "chiarezza", "Silenzio", ""])).toEqual(["Chiarezza", "Silenzio"]);
  });
});
