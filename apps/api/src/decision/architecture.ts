
import type { DecisionPath, DecisionStep, DecisionTreeNode, DecisionTreeResult } from "../../../../packages/contracts/strategy/decision-lab.js";

export function criticalPath(steps: DecisionStep[], finish: string | null): DecisionPath {
  if (!steps.length) return { status: "empty", duration: null, steps: [], unresolved: [] };
  const indegrees = new Map(steps.map((step) => [step.id, step.prerequisites.length]));
  const next = new Map(steps.map((step) => [step.id, [] as DecisionStep[]]));
  for (const step of steps) for (const predecessor of step.prerequisites) next.get(predecessor)?.push(step);
  const order = steps.filter((step) => indegrees.get(step.id) === 0);
  for (const step of order) for (const successor of next.get(step.id)!) {
    const remaining = indegrees.get(successor.id)! - 1;
    indegrees.set(successor.id, remaining);
    if (!remaining) order.push(successor);
  }
  if (order.length !== steps.length) return { status: "cycle", duration: null, steps: [], unresolved: steps.filter((step) => indegrees.get(step.id)! > 0).map((step) => step.id) };
  const unknown = steps.filter((step) => step.minutes === null);
  if (unknown.length) return { status: "missing-duration", duration: null, steps: [], unresolved: unknown.map((step) => step.id) };
  const earliest = new Map<string, number>();
  for (const step of order) {
    earliest.set(step.id, Math.max(0, ...step.prerequisites.map((id) => earliest.get(id)!)) + step.minutes!);
  }
  const duration = Math.max(...earliest.values());
  const latest = new Map<string, number>();
  for (const step of [...order].reverse()) {
    latest.set(step.id, Math.min(duration, ...next.get(step.id)!.map((successor) => latest.get(successor.id)! - successor.minutes!)));
  }
  return {
    status: "ok", duration, unresolved: [],
    steps: order.map((step) => {
      const end = earliest.get(step.id)!;
      const latestFinish = latest.get(step.id)!;
      const slack = latestFinish - end;
      const endOfDay = finish ? Date.parse(finish) + 86_400_000 : null;
      const deadline = endOfDay === null ? null : new Date(Math.min(endOfDay - 1, endOfDay - (duration - latestFinish + step.minutes!) * 60_000));
      return { id: step.id, start: end - step.minutes!, finish: end, latestStart: latestFinish - step.minutes!,
        latestFinish, slack, critical: slack === 0, backcast: deadline?.toISOString().slice(0, 10) ?? null };
    }),
  };
}

export function evaluateTree(nodes: DecisionTreeNode[]): DecisionTreeResult[] {
  const children = new Map(nodes.map((node) => [node.id, [] as DecisionTreeNode[]]));
  for (const node of nodes) if (node.parentId) children.get(node.parentId)?.push(node);
  const values = new Map<string, DecisionTreeResult>();
  const visiting = new Set<string>();
  function visit(node: DecisionTreeNode): DecisionTreeResult {
    const known = values.get(node.id);
    if (known) return known;
    const unknown = { id: node.id, expected: null, unit: null };
    if (visiting.has(node.id)) return { ...unknown, reason: "Ciclo nei rami." };
    visiting.add(node.id);
    const branches = children.get(node.id)!;
    let result: DecisionTreeResult;
    if (node.kind === "decision") result = { ...unknown, reason: "Le alternative restano distinte." };
    else if (node.kind === "outcome") result = node.value !== null && node.unit && !branches.length
      ? { id: node.id, expected: node.value, unit: node.unit, reason: null }
      : { ...unknown, reason: "Risultato qualitativo o incompleto." };
    else {
      const outcomes = branches.map(visit);
      const unit = outcomes[0]?.unit;
      if (!branches.length || branches.some((branch) => branch.probabilityBps === null)
        || branches.reduce((sum, branch) => sum + branch.probabilityBps!, 0) !== 10_000) {
        result = { ...unknown, reason: "Servono probabilità esplicite con somma 100%." };
      } else if (!unit || outcomes.some((outcome) => outcome.expected === null || outcome.unit !== unit)) {
        result = { ...unknown, reason: "Servono risultati numerici in unità compatibili." };
      } else {
        const expected = outcomes.reduce((sum, outcome, index) => sum + outcome.expected! * branches[index]!.probabilityBps! / 10_000, 0);
        result = { id: node.id, expected, unit, reason: null };
      }
    }
    visiting.delete(node.id);
    values.set(node.id, result);
    return result;
  }
  return nodes.map(visit);
}
