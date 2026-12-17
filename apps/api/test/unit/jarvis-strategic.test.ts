import { describe, expect, it } from "vitest";
import { readStrategicOptions, redactEconomy, strategicInstructions, toolsForMode } from "../../src/ai/agency/strategic.js";
import { checkSelection, dependencyGraph } from "../../src/ai/agency/strategicProposals.js";
import { proposalHash } from "../../src/ai/agency/proposals.js";

/** Sprint 06.5 · pure rules of JARVIS Strategic Intelligence (no database, no provider). */
describe("JARVIS Strategic Intelligence · regole pure", () => {
  it("una sola modalità alla volta; solo Architect vede gli strumenti di proposta", () => {
    const tools = [{ name: "strategy.overview", category: "read" }, { name: "proposals.strategy", category: "propose" }];
    expect(toolsForMode(tools, null)).toHaveLength(2);
    expect(toolsForMode(tools, { mode: "architect" })).toHaveLength(2);
    for (const mode of ["observer", "advisor", "strategic-guardian"] as const) expect(toolsForMode(tools, { mode }).map((tool) => tool.name)).toEqual(["strategy.overview"]);
    expect(() => readStrategicOptions({ mode: "oracle" })).toThrow();
    expect(() => readStrategicOptions({ mode: "advisor", perspectives: ["red-team", "x"] })).toThrow();
    expect(readStrategicOptions({ mode: "advisor", perspectives: ["red-team", "red-team"] })).toEqual({ mode: "advisor", perspectives: ["red-team"], analysisId: null });
    expect(readStrategicOptions(undefined)).toBeNull();
  });

  it("le prospettive sono sezioni di una sola risposta e vietano percentuali inventate", () => {
    const text = strategicInstructions({ mode: "advisor", perspectives: ["red-team", "mediator"] });
    expect(text).toContain("QUESTA sola risposta");
    expect(text).toContain("Red Team");
    expect(text).toContain("Non inventare percentuali");
    expect(strategicInstructions(null)).toBe("");
  });

  it("i dati economici derivati vengono rimossi a ogni livello", () => {
    expect(redactEconomy({ title: "S", economicAnalysis: { x: 1 }, metrics: { "time-free": 3 }, closingEur: 5, reserveCents: 1,
      conditions: [{ source: "economic-minimum", target: 1 }, { source: "date", target: "2040-01-01" }] }))
      .toEqual({ title: "S", metrics: { "time-free": 3 }, conditions: [{ source: "date", target: "2040-01-01" }] });
  });

  it("dipendenze fra operazioni e selezione parziale chiusa sulle dipendenze", () => {
    const ops = [
      { op: "goal.create", ref: "$a", fields: { title: "A" } },
      { op: "goal.create", ref: "$b", fields: { title: "B" } },
      { op: "relation.create", from: "$a", to: "$b", kind: "synergy" },
    ] as never;
    const dependencies = dependencyGraph(ops);
    expect(dependencies).toEqual([[], [], [0, 1]]);
    const payload = { operations: ops, dependencies, scenario: null, analysisId: null, unsupported: [] };
    expect(checkSelection(payload, undefined)).toEqual([0, 1, 2]);
    expect(checkSelection(payload, [1, 0])).toEqual([0, 1]);
    expect(() => checkSelection(payload, [2])).toThrow(/dipende/u);
    expect(() => checkSelection(payload, [])).toThrow();
    expect(() => checkSelection(payload, [7])).toThrow();
    expect(() => dependencyGraph([{ op: "relation.create", from: "$x", to: "$y", kind: "synergy" }] as never)).toThrow(/non creato/u);
  });

  it("le impronte delle proposte precedenti non cambiano con il nuovo campo strategico", () => {
    const base = { kind: "missions" as const, title: "T", rationale: "", operations: [], planning: null };
    expect(proposalHash({ ...base, strategy: null })).toBe(proposalHash(base));
    const strategy = { operations: [], dependencies: [], scenario: null, analysisId: null, unsupported: [] };
    expect(proposalHash({ ...base, kind: "strategy", strategy })).not.toBe(proposalHash({ ...base, kind: "strategy", strategy: { ...strategy, unsupported: ["x"] } }));
  });
});
