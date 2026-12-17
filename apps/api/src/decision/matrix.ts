
import type { ConditionStatus, DecisionAlternative, DecisionCriterion, DecisionRow, DecisionScenarioSummary, DecisionThreshold } from "../../../../packages/contracts/strategy/decision-lab.js";

export function compare(value: number | string | boolean | null, condition: {
  operator: DecisionThreshold["operator"]; value: number | string | boolean;
}): ConditionStatus {
  const target = condition.value;
  if (value === null || typeof value !== typeof target) return "unknown";
  switch (condition.operator) {
    case "eq": return value === target ? "met" : "unmet";
    case "lt": return value < target ? "met" : "unmet";
    case "lte": return value <= target ? "met" : "unmet";
    case "gte": return value >= target ? "met" : "unmet";
    case "gt": return value > target ? "met" : "unmet";
  }
}

export function evaluateMatrix(criteria: DecisionCriterion[], alternatives: DecisionAlternative[], summaries: Map<string, DecisionScenarioSummary>, scoring: boolean): DecisionRow[] {
  const totalWeight = criteria.reduce((sum, criterion) => sum + criterion.weight, 0);
  return alternatives.map((alternative) => {
    const scenario = summaries.get(alternative.id);
    const ratings = new Map(alternative.ratings.map((entry) => [entry.criterionId, entry.value]));
    const cells = criteria.map((criterion) => {
      const manual = ratings.get(criterion.id);
      const automatic = criterion.metric ? scenario?.metrics[criterion.metric] : null;
      const value = manual ?? automatic ?? null;
      const scale = value === null ? null : Math.max(0, Math.min(1, (value - criterion.low) / (criterion.high - criterion.low)));
      const normalized = scale === null ? null : (criterion.direction === "higher" ? scale : 1 - scale) * 100;
      return {
        criterionId: criterion.id, value, normalized,
        source: manual != null ? "manual" as const : automatic != null ? "scenario" as const : "unknown" as const,
        contribution: scoring && normalized !== null && totalWeight > 0 ? normalized * (criterion.weight / totalWeight) : null,
        threshold: criterion.required ? compare(value, criterion.required) : null,
      };
    });
    const eligibility = cells.some((cell) => cell.threshold === "unmet") ? "blocked"
      : cells.some((cell) => cell.threshold === "unknown") ? "unknown" : "eligible";
    const score = scoring && eligibility === "eligible" && totalWeight > 0
      && cells.every((cell, index) => criteria[index]!.weight === 0 || cell.contribution !== null)
      ? Math.min(100, cells.reduce((sum, cell) => sum + (cell.contribution ?? 0), 0)) : null;
    return { id: alternative.id, cells, eligibility, score };
  });
}
