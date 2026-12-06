import type { Pool } from "pg";
import type { SeasonData, SeasonMetric, SeasonRule, SeasonRuleResult, SeasonSituation } from "../../../../packages/contracts/strategic-life.js";
import { compare } from "../decision/matrix.js";
import { list, numeric, uuid } from "../decision/validation.js";
import { choice, date, invalid, object, StrategicError, text } from "../strategic/validation.js";
import { evaluateConditions, readStandaloneConditions } from "./conditions.js";
import { clipPeriod, economicSituation, euros, timeSituation } from "./situation.js";

const operators = ["lt", "lte", "eq", "gte", "gt"] as const;
export const seasonModes = ["Focus", "Balance", "Growth", "Recovery", "Transition", "Custom"] as const;
const metricDomain: Record<SeasonMetric, SeasonRule["domain"]> = {
  "time-free-minutes": "time", "time-occupied-minutes": "time", "time-conflicts": "time", "time-rest-overlap": "time",
  "frequency-shortfalls": "frequency", "economic-minimum-eur": "economy", "economic-closing-eur": "economy",
};
export const seasonMetrics = Object.keys(metricDomain) as SeasonMetric[];

/** Structured fields are optional: a season saved with only text (06.0) stays valid and keeps its text. */
export function readSeason(value: unknown): SeasonData {
  const data = object(value);
  const from = date(data.from), to = date(data.to);
  if (to < from) invalid("La fine precede l’inizio.");
  const ids = (entry: unknown, limit: number) => [...new Set(list(entry, limit, uuid))];
  const areaIds = list(data.focusAreas, 6, (entry) => text(entry, 40, true));
  const priorityOrder = list(data.priorityOrder, 30, (entry) => {
    const row = object(entry);
    return { kind: choice(row.kind, ["area", "goal"]), id: text(row.id, 40, true), rank: numeric(row.rank, 1, 99) };
  });
  const rules = list(data.rules, 30, (entry): SeasonRule => {
    const row = object(entry);
    const role = choice(row.role, ["minimum", "limit", "qualitative"]);
    const base = { id: uuid(row.id), title: text(row.title, 160, true), role, note: text(row.note ?? "", 1000) };
    if (role === "qualitative" || row.metric == null) return { ...base, role: "qualitative", domain: "qualitative", metric: null, operator: null, value: null };
    const metric = choice(row.metric, seasonMetrics);
    return { ...base, domain: metricDomain[metric], metric, operator: choice(row.operator, operators), value: numeric(row.value) };
  });
  const resources = data.resourcesAvailable == null ? {} : object(data.resourcesAvailable);
  const optionalNumber = (entry: unknown, max: number) => entry == null || entry === "" ? null : numeric(entry, 0, max);
  return {
    from, to, mode: choice(data.mode, seasonModes),
    priorities: text(data.priorities ?? "", 4000), resources: text(data.resources ?? "", 4000), availability: text(data.availability ?? "", 4000),
    constraints: text(data.constraints ?? "", 4000), observations: text(data.observations ?? "", 4000),
    focusAreas: [...new Set(areaIds)], priorityOrder, goalIds: ids(data.goalIds, 50), indicatorIds: ids(data.indicatorIds, 50),
    resourcesAvailable: { weeklyMinutes: optionalNumber(resources.weeklyMinutes, 10080), monthlyBudgetEur: optionalNumber(resources.monthlyBudgetEur, 1e9), note: text(resources.note ?? "", 1000) },
    desiredFrequencies: list(data.desiredFrequencies, 20, (entry) => {
      const row = object(entry);
      return { id: uuid(row.id), title: text(row.title, 160, true), goalId: row.goalId ? uuid(row.goalId) : null,
        areaId: row.areaId ? text(row.areaId, 40, true) : null, times: numeric(row.times, 1, 100), per: choice(row.per, ["week", "month"]) };
    }),
    rules, reevaluation: readStandaloneConditions(data.reevaluation),
  };
}

/** Checks that referenced areas and goals exist. Archived goals stay referenceable: they are shown as an incompatibility, not hidden. */
export async function checkSeasonReferences(pool: Pool, data: SeasonData) {
  const goalIds = [...data.goalIds, ...data.priorityOrder.filter((row) => row.kind === "goal").map((row) => row.id),
    ...data.desiredFrequencies.flatMap((row) => row.goalId ? [row.goalId] : [])];
  const areaIds = [...data.focusAreas, ...data.priorityOrder.filter((row) => row.kind === "area").map((row) => row.id),
    ...data.desiredFrequencies.flatMap((row) => row.areaId ? [row.areaId] : [])];
  const [goals, areas, indicators] = await Promise.all([
    pool.query("select id from the_plan.goals where id=any($1::uuid[])", [[...new Set(goalIds)]]),
    pool.query("select id from the_plan.areas where id=any($1::text[])", [[...new Set(areaIds)]]),
    pool.query("select id from the_plan.strategic_records where kind='indicator' and id=any($1::uuid[])", [data.indicatorIds]),
  ]);
  if (goals.rowCount !== new Set(goalIds).size || areas.rowCount !== new Set(areaIds).size || indicators.rowCount !== data.indicatorIds.length) {
    throw new StrategicError(409, "Un obiettivo, un’area o un indicatore della stagione non è più disponibile.");
  }
}

/** Evaluates a season against the temporal and economic engines. Desired, planned and observed stay separate. */
export async function seasonSituation(pool: Pool, seasonId: string): Promise<SeasonSituation> {
  const { rows } = await pool.query<{ id: string; version: number; status: string; data: SeasonData }>(
    "select id,version,status,data from the_plan.strategic_records where kind='season' and id=$1", [seasonId]);
  const season = rows[0];
  if (!season) throw new StrategicError(404, "Stagione non trovata.");
  const data = readSeason(season.data);
  const period = clipPeriod(data.from, data.to);
  const unavailable: string[] = [];
  let time: Awaited<ReturnType<typeof timeSituation>> | null = null;
  let economy: Awaited<ReturnType<typeof economicSituation>> | null = null;
  const needs = (domain: string) => data.rules.some((rule) => rule.domain === domain);
  try { time = await timeSituation(pool, period.from, period.to); } catch { unavailable.push("La situazione temporale non è disponibile per questo periodo."); }
  void needs;
  {
    try { economy = await economicSituation(pool, period.from, period.to); } catch { unavailable.push("La situazione economica non è disponibile per questo periodo."); }
  }
  const frequencies = time?.snapshot.frequencies ?? [];
  const shortfalls = frequencies.filter((item) => item.completed < item.required && item.windowEnd <= period.to).length;
  const observedMetric = (metric: SeasonMetric): number | null => {
    switch (metric) {
      case "time-free-minutes": return time?.original.free ?? null;
      case "time-occupied-minutes": return time?.original.occupied ?? null;
      case "time-conflicts": return time ? time.conflicts.filter((item) => item.kind === "overlap").length : null;
      case "time-rest-overlap": return time?.original.protectedOverlap ?? null;
      case "frequency-shortfalls": return time ? shortfalls : null;
      case "economic-minimum-eur": return euros(economy?.original.minimum ?? null);
      case "economic-closing-eur": return euros(economy?.original.closing ?? null);
    }
  };
  const rules: SeasonRuleResult[] = data.rules.map((rule) => rule.metric === null || rule.operator === null || rule.value === null
    ? { rule, status: "manual", observed: null }
    : (() => { const observed = observedMetric(rule.metric); return { rule, observed, status: compare(observed, { operator: rule.operator, value: rule.value }) }; })());
  const reevaluation = (await evaluateConditions(pool, data.reevaluation)).map(({ condition, status, observed }) => ({ condition, status, observed }));

  const incompatibilities: string[] = [];
  for (const result of rules) if (result.status === "unmet") incompatibilities.push(`La regola «${result.rule.title}» non è soddisfatta (osservato ${result.observed}).`);
  const [overlap, goals] = await Promise.all([
    pool.query<{ title: string }>(`select title from the_plan.strategic_records where kind='season' and status='active' and id<>$1
      and data->>'from'<=$3 and data->>'to'>=$2 order by title limit 5`, [seasonId, data.from, data.to]),
    pool.query<{ title: string; status: string; archived: boolean }>(`select title,status::text,archived_at is not null as archived from the_plan.goals where id=any($1::uuid[])`,
      [[...data.goalIds, ...data.priorityOrder.filter((row) => row.kind === "goal").map((row) => row.id)]]),
  ]);
  for (const row of overlap.rows) incompatibilities.push(`Il periodo si sovrappone alla stagione attiva «${row.title}».`);
  for (const goal of goals.rows) if (goal.archived || goal.status === "PAUSED" || goal.status === "COMPLETED") {
    incompatibilities.push(`L’obiettivo associato «${goal.title}» è ${goal.archived ? "archiviato" : goal.status === "PAUSED" ? "sospeso" : "già raggiunto"}.`);
  }
  if (period.clipped) incompatibilities.push("La stagione supera 366 giorni: la valutazione considera solo il primo anno.");
  if (time && data.resourcesAvailable.weeklyMinutes !== null && time.original.free !== null) {
    const weeks = Math.max(1, (Date.parse(period.to) - Date.parse(period.from)) / 86400000 / 7);
    if (time.original.free < data.resourcesAvailable.weeklyMinutes * weeks * 0.5) incompatibilities.push("La disponibilità residua è inferiore a metà del tempo settimanale dichiarato per la stagione.");
  }
  return {
    seasonId, version: season.version, from: data.from, to: data.to, clipped: period.clipped, generatedAt: new Date().toISOString(),
    desired: { mode: data.mode, focusAreas: data.focusAreas, weeklyMinutes: data.resourcesAvailable.weeklyMinutes,
      monthlyBudgetEur: data.resourcesAvailable.monthlyBudgetEur, frequencies: data.desiredFrequencies },
    planned: time ? { occupiedMinutes: time.original.occupied, plannedMinutes: time.original.planned, declaredMinutes: time.original.declared,
      freeMinutes: time.original.free, overlapMinutes: time.original.overlap,
      frequencies: frequencies.map((item) => ({ title: item.title, required: item.required, planned: item.planned })).slice(0, 30) } : null,
    observed: time ? { completedScheduledMinutes: time.original.completedScheduled,
      frequencies: frequencies.map((item) => ({ title: item.title, required: item.required, completed: item.completed })).slice(0, 30) } : null,
    economy: economy ? { minimumEur: euros(economy.original.minimum), closingEur: euros(economy.original.closing), firstBelowReserve: economy.original.firstBelowReserve } : null,
    rules, reevaluation, incompatibilities, unavailable,
  };
}
