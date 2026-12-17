import type { Pool } from "pg";
import type { ConditionStatus, DecisionCondition } from "../../../../packages/contracts/strategy/decision-lab.js";
import { choice, date, invalid, object, text } from "../strategic/validation.js";
import { compare } from "../decision/matrix.js";
import { observedCondition } from "../decision/dossier.js";
import { list, numeric, optionalText, uuid } from "../decision/validation.js";

/** Conditions that do not need a scenario: season and journal re-evaluation reuse the Decision Lab operators and observations. */
export const standaloneSources = ["date", "indicator", "goal-status", "milestone-completed"] as const;
const operators = ["lt", "lte", "eq", "gte", "gt"] as const;

export function readStandaloneConditions(value: unknown, limit = 20): DecisionCondition[] {
  return list(value, limit, (entry) => {
    const row = object(entry);
    const source = choice(row.source, standaloneSources);
    const operator = choice(row.operator, operators);
    if ((source === "goal-status" || source === "milestone-completed") && operator !== "eq") invalid("Questa condizione supporta soltanto l’uguaglianza.");
    if (source !== "date" && source !== "indicator" && row.sourceId == null) invalid("Seleziona l’elemento da osservare.");
    const target = source === "date" ? date(row.target)
      : source === "goal-status" ? choice(row.target, ["PLANNED", "ACTIVE", "PAUSED", "COMPLETED", "ARCHIVED"])
      : source === "milestone-completed" ? row.target === true || row.target === false ? row.target : invalid("Valore logico non valido.")
      : numeric(row.target);
    return { id: uuid(row.id), title: text(row.title, 160, true), source, operator, target, alternativeId: null,
      sourceId: row.sourceId == null ? null : uuid(row.sourceId), riskId: null, response: optionalText(row.response) };
  });
}

export interface ConditionResult { condition: DecisionCondition; status: ConditionStatus; observed: number | string | boolean | null }

/** Evaluates conditions against the current canonical data in a read-only transaction. A missing source stays "unknown". */
export async function evaluateConditions(pool: Pool, conditions: DecisionCondition[]): Promise<ConditionResult[]> {
  if (!conditions.length) return [];
  const client = await pool.connect();
  try {
    await client.query("begin isolation level repeatable read read only");
    const results: ConditionResult[] = [];
    for (const condition of conditions) {
      const observed = await observedCondition(client, condition);
      results.push({ condition, observed, status: compare(observed, { operator: condition.operator, value: condition.target }) });
    }
    await client.query("commit");
    return results;
  } catch (error) {
    await client.query("rollback").catch(() => undefined);
    throw error;
  } finally { client.release(); }
}
