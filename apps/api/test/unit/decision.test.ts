
import { describe, expect, it } from "vitest";
import type { DecisionAlternative, DecisionCriterion, DecisionStep, DecisionTreeNode } from "../../../../packages/contracts/strategy/decision-lab.js";
import type { ImpactEntity, ImpactSnapshot } from "../../../../packages/contracts/strategy/strategic-impact.js";
import { criticalPath, evaluateTree } from "../../src/decision/architecture.js";
import { evaluateImpact } from "../../src/decision/impact.js";
import { compare, evaluateMatrix } from "../../src/decision/matrix.js";

const criterion = (id: string, patch: Partial<DecisionCriterion> = {}): DecisionCriterion => ({
  id, title: id, kind: "quantitative", unit: "min", direction: "higher", weight: 1, low: 0, high: 100, metric: null, required: null, ...patch,
});
const alternative = (values: Record<string, number | null>): DecisionAlternative => ({
  id: "A", title: "A", scenario: null, ratings: Object.entries(values).map(([criterionId, value]) => ({ criterionId, value, evidence: "" })),
  opportunity: "", reversal: "", reversalMinutes: null, reversalCents: null,
});
describe("Decision Matrix", () => {
  it("normalizza separatamente, limita i contributi e rispetta la direzione", () => {
    const [row] = evaluateMatrix([criterion("duration", { direction: "lower", weight: 3 }), criterion("growth", { unit: "punti", high: 4 })],
      [alternative({ duration: 25, growth: 8 })], new Map(), true);
    expect(row?.cells.map((cell) => cell.contribution)).toEqual([56.25, 25]);
    expect(row?.score).toBe(81.25);
  });
  it("preserva sconosciuti, peso zero e vincoli inderogabili", () => {
    const criteria = [criterion("assessment"), criterion("limit", { weight: 0, required: { operator: "gte", value: 10 } })];
    const evaluate = (value: number | null, assessment: number | null) => evaluateMatrix(criteria, [alternative({ limit: value, assessment })], new Map(), true)[0];
    expect(evaluate(1, 100)).toMatchObject({ eligibility: "blocked", score: null });
    expect(evaluate(null, 100)).toMatchObject({ eligibility: "unknown", score: null });
    expect(evaluate(10, null)).toMatchObject({ eligibility: "eligible", score: null });
    expect(evaluate(10, 0)).toMatchObject({ eligibility: "eligible", score: 0 });
    expect(evaluateMatrix([criterion("zero", { weight: 0 })], [alternative({ zero: 10 })], new Map(), true)[0]?.score).toBeNull();
    expect(evaluateMatrix([criterion("one")], [alternative({ one: 10 })], new Map(), false)[0]?.score).toBeNull();
  });
  it("valuta date, stati, soglie e dati sconosciuti senza coercizioni", () => {
    expect(compare("2030-01-03", { operator: "gte", value: "2030-01-01" })).toBe("met");
    expect(compare(false, { operator: "eq", value: true })).toBe("unmet");
    expect(compare(null, { operator: "lt", value: 500 })).toBe("unknown");
    expect(compare("500", { operator: "eq", value: 500 })).toBe("unknown");
  });
});

describe("Strategic Architecture", () => {
  const step = (id: string, minutes: number | null, prerequisites: string[] = []): DecisionStep =>
    ({ id, title: id, minutes, prerequisites, desiredDate: null, entityId: null });
  it("calcola cammini paralleli, tempi anticipati e posticipati, margini e avvio a ritroso", () => {
    const path = criticalPath([step("a", 60), step("b", 20), step("c", 30, ["a", "b"])], "2040-01-02");
    expect(path).toMatchObject({ status: "ok", duration: 90 });
    expect(path.steps).toEqual([
      { id: "a", start: 0, finish: 60, latestStart: 0, latestFinish: 60, slack: 0, critical: true, backcast: "2040-01-02" },
      { id: "b", start: 0, finish: 20, latestStart: 40, latestFinish: 60, slack: 40, critical: false, backcast: "2040-01-02" },
      { id: "c", start: 60, finish: 90, latestStart: 60, latestFinish: 90, slack: 0, critical: true, backcast: "2040-01-02" },
    ]);
  });
  it("ferma il calcolo quando dipendenze o durate sono insufficienti", () => {
    expect(criticalPath([step("a", 20, ["b"]), step("b", 20, ["a"])], null).status).toBe("cycle");
    expect(criticalPath([step("a", null)], null)).toMatchObject({ status: "missing-duration", duration: null, unresolved: ["a"] });
  });
  it("calcola il valore atteso solo con probabilità complete e unità compatibili", () => {
    const node = (id: string, patch: Partial<DecisionTreeNode>): DecisionTreeNode => ({
      id, title: id, parentId: null, kind: "event", probabilityBps: null, value: null, unit: "", condition: "", ...patch,
    });
    const children = [
      node("high", { parentId: "root", kind: "outcome", probabilityBps: 2500, value: 400, unit: "EUR" }),
      node("low", { parentId: "root", kind: "outcome", probabilityBps: 7500, value: 0, unit: "EUR" }),
    ];
    expect(evaluateTree([node("root", {}), ...children])[0]).toMatchObject({ expected: 100, unit: "EUR" });
    expect(evaluateTree([node("root", {}), { ...children[0]!, probabilityBps: null }, children[1]!])[0]?.expected).toBeNull();
    expect(evaluateTree([node("root", {}), { ...children[0]!, unit: "min" }, children[1]!])[0]?.expected).toBeNull();
  });
});

describe("Strategic Impact", () => {
  it("segue soltanto dipendenze, segnala riferimenti assenti e cicli e conserva la fotografia", () => {
    const node = (id: string): ImpactEntity => ({ id, kind: "goal", title: id, targetDate: null, status: "ACTIVE", priority: null, revision: "1", minutes: null });
    const snapshot: ImpactSnapshot = { version: 1, capturedAt: "", fingerprint: "", partial: false, nodes: ["a", "b", "c", "d"].map(node),
      edges: [{ from: "a", to: "b", kind: "dependency", source: "canonical", detail: "" }, { from: "b", to: "c", kind: "dependency", source: "canonical", detail: "" },
        { from: "c", to: "d", kind: "synergy", source: "canonical", detail: "" }] };
    const result = evaluateImpact(snapshot, { changes: [{ kind: "suspend", id: "a" }, { kind: "suspend", id: "missing" }], links: [] });
    expect(result.direct[0]?.entity.status).toBe("SUSPENDED");
    expect(result.indirect).toMatchObject([{ path: ["a", "b"], suspendedPrerequisite: true }, { path: ["a", "b", "c"], suspendedPrerequisite: true }]);
    expect(result.unresolved).toEqual(["missing"]);
    expect(snapshot.nodes[0]?.status).toBe("ACTIVE");
    const cyclical = evaluateImpact(snapshot, { changes: [{ kind: "relate", from: "c", to: "a", relation: "dependency", detail: "Ipotesi" }], links: [] });
    expect(cyclical.cycleBlocked).toEqual(["a", "b", "c"]);
  });
});
