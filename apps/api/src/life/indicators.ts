import type { Pool } from "pg";
import type { IndicatorEvidence, IndicatorMode, IndicatorNature, IndicatorReading, IndicatorStatus, IndicatorThreshold } from "../../../../packages/contracts/strategy/strategic-life.js";
import { compare } from "../decision/matrix.js";
import { list, numeric, optionalText } from "../decision/validation.js";
import { goalProgress } from "../strategic/goals.js";
import { choice, date, invalid, object, text } from "../strategic/validation.js";
import { addMonths, today } from "./common.js";
import { plusDay } from "../mission/planning.js";

const operators = ["lt", "lte", "eq", "gte", "gt"] as const;
const evidences = ["actual", "planned", "estimate", "hypothesis", "missing"] as const satisfies readonly IndicatorEvidence[];

/**
 * Validates an indicator reading. Older records (mode plus the few original fields) stay valid:
 * every new field has a neutral default, so a reading saved before 06.4 keeps its meaning.
 */
export function readIndicator(value: unknown): IndicatorReading {
  const data = object(value);
  const mode = choice(data.mode, ["quantitative", "qualitative", "milestones", "frequency"] as const satisfies readonly IndicatorMode[]);
  const nature = data.nature === undefined ? "result" : choice(data.nature, ["activity", "result"] as const satisfies readonly IndicatorNature[]);
  const every = data.every == null || data.every === "" ? null : choice(data.every, ["week", "month"]);
  const common = {
    mode, nature, leading: data.leading === true, every,
    measuredAt: data.measuredAt == null || data.measuredAt === "" ? null : date(data.measuredAt),
    note: text(data.note ?? "", 2000),
  };
  if (mode === "milestones" || mode === "frequency") {
    // Derived from canonical milestones and sessions. A hand-typed evidence level would contradict the source.
    return { ...common, evidence: "actual", thresholds: [] };
  }
  const evidence = data.evidence === undefined ? "actual" : choice(data.evidence, evidences);
  if (mode === "qualitative") {
    if (evidence !== "missing" && !String(data.observation ?? "").trim()) invalid("Scrivi l’osservazione oppure indica che l’informazione manca.");
    return { ...common, evidence, observation: text(data.observation ?? "", 8000), thresholds: [] };
  }
  const missing = evidence === "missing";
  const number = (entry: unknown) => numeric(entry, -1e12, 1e12);
  const thresholds = list<IndicatorThreshold>(data.thresholds, 10, (entry) => {
    const row = object(entry);
    return { operator: choice(row.operator, operators), value: number(row.value), response: optionalText(row.response) };
  });
  const current = data.current == null || data.current === "" ? null : number(data.current);
  if (current === null && !missing) invalid("Indica il valore corrente oppure segnala che il dato manca.");
  return { ...common, evidence, unit: text(data.unit, 30, true), initial: number(data.initial), current: current ?? undefined, target: number(data.target), thresholds };
}

export function monitoringDue(measuredAt: string | null, every: "week" | "month" | null, now = today()): { nextExpected: string | null; stale: boolean | null } {
  if (!every) return { nextExpected: null, stale: null };
  if (!measuredAt) return { nextExpected: null, stale: true };
  const nextExpected = every === "week" ? plusDay(measuredAt, 7) : addMonths(measuredAt, 1);
  return { nextExpected, stale: now > nextExpected };
}

export function targetReached(initial: number | null, current: number | null, target: number | null): boolean | null {
  if (initial === null || current === null || target === null) return null;
  return target >= initial ? current >= target : current <= target;
}

interface Row {
  id: string; goalId: string; title: string; version: number; data: Record<string, unknown>;
  goalTitle: string; goalTargetDate: string | null; goalStatus: string; goalArchived: boolean;
}
export function statusOf(row: Row, derived: IndicatorStatus["derived"], now = today()): IndicatorStatus {
  const data = row.data;
  const mode = (data.mode ?? "quantitative") as IndicatorMode;
  const quantitative = mode === "quantitative";
  const num = (key: string) => typeof data[key] === "number" ? data[key] as number : null;
  const evidence = (data.evidence as IndicatorEvidence | undefined) ?? "actual";
  const current = quantitative && evidence !== "missing" ? num("current") : null;
  const initial = quantitative ? num("initial") : null, target = quantitative ? num("target") : null;
  const measuredAt = typeof data.measuredAt === "string" ? data.measuredAt : null;
  const every = data.every === "week" || data.every === "month" ? data.every : null;
  const reached = quantitative ? targetReached(initial, current, target) : derived ? derived.total > 0 && derived.completed >= derived.total : null;
  const thresholds = (Array.isArray(data.thresholds) ? data.thresholds as IndicatorThreshold[] : []).map((entry) => ({
    ...entry, status: compare(current, { operator: entry.operator, value: entry.value }) }));
  return {
    id: row.id, goalId: row.goalId, goalTitle: row.goalTitle, goalTargetDate: row.goalTargetDate, goalStatus: row.goalArchived ? "ARCHIVED" : row.goalStatus,
    title: row.title, version: row.version, mode, nature: (data.nature as IndicatorNature | undefined) ?? "result", evidence,
    leading: data.leading === true, unit: quantitative ? String(data.unit ?? "") : null, initial, current, target,
    observation: mode === "qualitative" && typeof data.observation === "string" ? data.observation : null,
    remaining: current !== null && target !== null ? target - current : null, reached,
    measuredAt, every, ...monitoringDue(measuredAt, every, now), thresholds,
    goalOverdue: Boolean(row.goalTargetDate && row.goalTargetDate < now && row.goalStatus !== "COMPLETED" && !row.goalArchived && reached !== true),
    measurements: row.version, derived,
  };
}

/** Active indicators with their current state. Frequency and milestone indicators read canonical missions and milestones. */
export async function indicatorStatuses(pool: Pool, goalId: string | null = null, limit = 200): Promise<{ items: IndicatorStatus[]; truncated: boolean }> {
  const { rows } = await pool.query<Row>(`select s.id,s.goal_id as "goalId",s.title,s.version,s.data,g.title as "goalTitle",
      g.target_date::text as "goalTargetDate",g.status::text as "goalStatus",g.archived_at is not null as "goalArchived"
    from the_plan.strategic_records s join the_plan.goals g on g.id=s.goal_id
    where s.kind='indicator' and s.status='active' and ($1::uuid is null or s.goal_id=$1) order by g.title,s.title,s.id limit $2`, [goalId, limit + 1]);
  const goals = [...new Set(rows.slice(0, limit).filter((row) => row.data.mode === "milestones" || row.data.mode === "frequency").map((row) => row.goalId))].slice(0, 25);
  const progress = new Map(await Promise.all(goals.map(async (id) => [id, await goalProgress(pool, id)] as const)));
  const items = rows.slice(0, limit).map((row) => {
    const entry = progress.get(row.goalId);
    let derived: IndicatorStatus["derived"] = null;
    if (entry && row.data.mode === "milestones") derived = { completed: entry.milestones.completed, total: entry.milestones.total };
    if (entry && row.data.mode === "frequency") derived = { completed: entry.frequencies.reduce((sum, item) => sum + Math.min(item.completed, item.required), 0), total: entry.frequencies.reduce((sum, item) => sum + item.required, 0) };
    return statusOf(row, derived);
  });
  return { items, truncated: rows.length > limit };
}
