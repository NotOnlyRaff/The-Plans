import { describe, expect, it } from "vitest";
import { localCommandRegistry, resolveLocalCommand } from "../../src/cosmic/command/localCommands";

describe("registro dei comandi locali", () => {
  it.each([
    ["APRI   PRIORITA\u0300", "open", "priorities"],
    [" apri \t calendario  ", "open", "timeline"],
    ["apri console", "open", "jarvis"],
    ["FOCUS PRIORITÀ", "focus", "priorities"],
    ["focus calendario", "focus", "timeline"],
    ["moduli", "focus", "priorities"],
    ["timeline", "focus", "timeline"],
    ["apri life horizon", "open", "horizon"],
    ["apri obiettivi", "open", "horizon"],
    ["apri indicatori", "open", "indicators"],
    ["apri stagioni", "open", "seasons"],
    ["apri revisioni", "open", "reviews"],
    ["apri scenario lab", "open", "scenarios"],
    ["apri decision lab", "open", "decision-lab"],
    ["apri economic center", "open", "economic"],
  ])("interpreta %s come %s su %s", (command, kind, projection) => {
    expect(resolveLocalCommand(command)).toMatchObject({ kind, projection });
  });

  it("Sprint 09.4 · Moduli 3D è ritirato: i suoi comandi dicono dove sono ora mondi e Strategia", () => {
    for (const command of ["apri MODULI", "apri system modules", "apri moduli 3d"]) {
      const result = resolveLocalCommand(command);
      expect(result.kind).toBe("message");
      expect(result.message).toContain("Strumenti");
    }
  });

  it.each([
    ["overview", "overview"],
    ["PANORAMICA", "overview"],
    ["torna home", "home"],
    ["chiudi", "home"],
    ["ripristina layout", "reset"],
    ["reset workspace", "reset"],
  ])("interpreta %s come %s", (command, kind) => {
    expect(resolveLocalCommand(command).kind).toBe(kind);
  });

  it("ricava l'aiuto dal registro dei comandi effettivi", () => {
    const help = resolveLocalCommand("help");
    const displayedCommands = help.message.replace(/^Comandi locali: |\.$/gu, "").split(", ");
    expect(help.kind).toBe("message");
    expect(displayedCommands).toEqual(localCommandRegistry.map(({ name }) => name));
    expect(resolveLocalCommand("aiuto")).toEqual(help);
  });

  it("suggerisce help quando il comando non è riconosciuto", () => {
    expect(resolveLocalCommand("crea task")).toMatchObject({ kind: "message", message: expect.stringContaining("help") });
    expect(resolveLocalCommand("apri priorità adesso").kind).toBe("message");
  });

  it("chiede un comando quando l'input contiene solo spazi", () => {
    expect(resolveLocalCommand(" \t ")).toEqual({ kind: "message", message: "Inserisci un comando locale." });
  });
});
