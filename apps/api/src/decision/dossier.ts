
import type { Pool, PoolClient } from "pg";
import type { DecisionDossier, DecisionDossierInput, DecisionMetric, DecisionRef, DecisionScenarioSummary } from "../../../../packages/contracts/strategy/decision-lab.js";
import type { TimeAnalysis } from "../../../../packages/contracts/strategy/strategic-time.js";
import type { EconomicAnalysis } from "../../../../packages/contracts/strategy/economic.js";
import type { ImpactAnalysis } from "../../../../packages/contracts/strategy/strategic-impact.js";
import { evaluateEconomy } from "../economic/projection.js";
import { evaluateTime } from "../strategic/timeAnalysis.js";
import { StrategicError } from "../strategic/validation.js";
import { criticalPath, evaluateTree } from "./architecture.js";
import { compare, evaluateMatrix } from "./matrix.js";
import { readDossier } from "./validation.js";

export interface ScenarioSource {
  id: string; version: number; title: string; currentVersion: number;
  data: { from: string; to: string; temporal: unknown; economic: unknown; strategic: unknown;
    temporalAnalysis?: TimeAnalysis; economicAnalysis?: EconomicAnalysis; strategicAnalysis?: ImpactAnalysis;
    affectedGoals?: unknown[]; results?: { timeMinutes?: { central: number }; endingCents?: { central: number } };
    limitations?: string[] };
}
const key = (entry: DecisionRef) => entry.id + ":" + entry.version;

export function dossierReferences(data: DecisionDossierInput) {
  const sources = [...data.alternatives.flatMap((alternative) => alternative.scenario ? [alternative.scenario] : []), ...(data.journal ? [data.journal] : [])];
  return [...new Map(sources.map((source) => [key(source), source])).values()];
}

async function loadSources(client: PoolClient, data: DecisionDossierInput) {
  const references = dossierReferences(data);
  const { rows } = await client.query<ScenarioSource & { kind: string }>(`
    select r.record_id as id,r.version,r.snapshot->>'title' as title,r.snapshot->'data' as data,
      s.kind,s.version as "currentVersion"
    from jsonb_to_recordset($1::jsonb) as requested(id uuid,version integer)
    join the_plan.strategic_revisions r on r.record_id=requested.id and r.version=requested.version
    join the_plan.strategic_records s on s.id=r.record_id`, [JSON.stringify(references)]);
  const sources = new Map(rows.map((row) => [key(row), row]));
  if (data.journal && sources.get(key(data.journal))?.kind !== "decision") {
    throw new StrategicError(409, "La versione scelta del diario non è disponibile.");
  }
  for (const alternative of data.alternatives) {
    if (alternative.scenario && sources.get(key(alternative.scenario))?.kind !== "scenario") {
      throw new StrategicError(409, `La versione dello scenario per «${alternative.title}» non è disponibile.`);
    }
  }
  return sources;
}

function summarize(source: ScenarioSource, time = source.data.temporalAnalysis, economy = source.data.economicAnalysis): DecisionScenarioSummary {
  const data = source.data;
  const impact = data.strategicAnalysis;
  const asEuro = (amount: number | null | undefined) => amount == null ? null : amount / 100;
  const strategy = data.strategic as { opportunity?: string; constraint?: string } | null;
  const affected = impact && !impact.snapshot.partial && !impact.unresolved.length && !impact.cycleBlocked.length
    ? new Set([...impact.direct, ...impact.indirect].map((row) => row.entity.id)).size : null;
  return {
    id: source.id, version: source.version, title: source.title, from: data.from, to: data.to,
    time: Boolean(data.temporal || time), economy: Boolean(data.economic || economy), strategy: Boolean(data.strategic || impact),
    metrics: {
      "time-free": time ? time.simulated.free : data.results?.timeMinutes?.central ?? null,
      "time-margin": time?.simulated.free == null ? null : time.simulated.free - time.simulated.hypotheticalMinutes,
      "time-occupied": time?.simulated.occupied ?? null, "time-overlap": time?.simulated.overlap ?? null,
      "economic-minimum": asEuro(economy?.prudent.minimum),
      "economic-closing": asEuro(economy ? economy.prudent.closing : data.results?.endingCents?.central),
      "strategic-affected": affected,
    },
    reserveBreach: economy?.prudent.firstBelowReserve ?? null,
    constraints: time && !time.violations.some((entry) => entry.constraint.required && entry.observed === null)
      ? time.violations.filter((entry) => entry.constraint.required).length : null,
    warnings: [...new Set([...(data.limitations ?? []), ...(time?.warnings ?? []), ...(economy?.warnings ?? []), ...(impact?.warnings ?? [])])],
    changes: {
      occupiedMinutes: time ? time.simulated.occupied - time.original.occupied : null,
      closingEuros: economy?.prudent.closing != null && economy.original.closing != null ? (economy.prudent.closing - economy.original.closing) / 100 : null,
      displaced: time?.displaced.map((item) => `${item.title} · ${item.minutes} min`) ?? [],
      opportunities: strategy?.opportunity ? [strategy.opportunity] : [],
      constraints: [...(strategy?.constraint ? [strategy.constraint] : []),
        ...(impact?.direct.flatMap((item) => item.changes.flatMap((change) => change.kind === "resource" ? [`${item.entity.title} · ${change.value}`] : [])) ?? [])],
    },
  };
}

export async function observedCondition(client: PoolClient, condition: DecisionDossierInput["conditions"][number], source?: ScenarioSource, summary?: DecisionScenarioSummary) {
  switch (condition.source) {
    case "date": {
      const { rows } = await client.query<{ value: string }>("select (current_timestamp at time zone 'Europe/Rome')::date::text as value");
      return rows[0]!.value;
    }
    case "constraint-violations": return summary?.constraints ?? null;
    case "source-changed": return source ? source.currentVersion !== source.version : null;
    case "goal-status": {
      const { rows } = await client.query<{ value: string }>("select case when archived_at is null then status::text else 'ARCHIVED' end as value from the_plan.goals where id=$1", [condition.sourceId]);
      return rows[0]?.value ?? null;
    }
    case "milestone-completed": {
      const { rows } = await client.query<{ value: boolean }>("select completed as value from the_plan.milestones where id=$1 and archived_at is null", [condition.sourceId]);
      return rows[0]?.value ?? null;
    }
    case "indicator": {
      const { rows } = await client.query<{ value: number }>(`
        select (data->>'current')::numeric::float8 as value from the_plan.strategic_records
        where id=$1 and kind='indicator' and status='active' and data->>'mode'='quantitative'`, [condition.sourceId]);
      return rows[0]?.value ?? null;
    }
    default: return summary?.metrics[condition.source] ?? null;
  }
}

function sensitivity(data: DecisionDossierInput, sourceByAlternative: Map<string, ScenarioSource>, summaries: Map<string, DecisionScenarioSummary>) {
  const study = data.sensitivity;
  if (!study) return [];
  const { alternativeId, criterionId, axis } = study;
  const alternative = data.alternatives.find((item) => item.id === alternativeId)!;
  const source = sourceByAlternative.get(alternativeId);
  const summary = summaries.get(alternativeId);
  const baseline = evaluateMatrix(data.criteria, data.alternatives, summaries, data.scoring);
  const cell = baseline.find((row) => row.id === alternativeId)?.cells.find((item) => item.criterionId === criterionId);
  const measure: DecisionMetric | null = axis === "time-allocation" ? "time-margin" : axis === "economic-opening" ? "economic-minimum" : null;
  const observed = measure ? summary?.metrics[measure] ?? null : axis === "rating" ? cell?.value ?? null
    : baseline.find((row) => row.id === alternativeId)?.score ?? null;
  const referenceInput = axis === "weight" ? data.criteria.find((item) => item.id === criterionId)?.weight ?? null
    : axis === "rating" ? cell?.value ?? null : axis === "economic-opening" ? source?.data.economicAnalysis?.prudent.opening ?? null : 0;
  const variants = [{ variant: "Riferimento", input: referenceInput, metric: measure, observed,
    delta: observed === null ? null : 0, reserveBreach: summary?.reserveBreach ?? null, rows: baseline }];
  for (const [variant, input] of [["Estremo inferiore", study.low], ["Estremo superiore", study.high]] as const) {
    const changed = new Map(summaries);
    let criteria = data.criteria;
    let alternatives = data.alternatives;
    if (axis === "weight") criteria = criteria.map((entry) => entry.id === criterionId ? { ...entry, weight: input } : entry);
    else if (axis === "rating") alternatives = alternatives.map((entry) => entry === alternative ? {
      ...entry, ratings: [...entry.ratings.filter((rating) => rating.criterionId !== criterionId),
        { criterionId: criterionId!, value: input, evidence: "Ipotesi di sensibilità" }],
    } : entry);
    else if (source && axis === "time-allocation" && source.data.temporalAnalysis) {
      const time = source.data.temporalAnalysis;
      const next = evaluateTime(time.snapshot, { ...time.input, allocations: [...time.input.allocations,
        { category: "Sensibilità", minutes: input, from: source.data.from, to: source.data.to }] });
      changed.set(alternativeId, summarize(source, next));
    } else if (source && axis === "economic-opening" && source.data.economicAnalysis) {
      const economy = source.data.economicAnalysis;
      const next = evaluateEconomy(economy.snapshot, { ...economy.input, opening: { low: input, central: input, high: input } });
      changed.set(alternativeId, summarize(source, source.data.temporalAnalysis, next));
    }
    const rows = evaluateMatrix(criteria, alternatives, changed, data.scoring);
    const alternativeObserved = measure ? changed.get(alternativeId)?.metrics[measure] ?? null
      : axis === "rating" ? input : rows.find((row) => row.id === alternativeId)?.score ?? null;
    variants.push({ variant, metric: measure, input, observed: alternativeObserved,
      delta: alternativeObserved === null || observed === null ? null : alternativeObserved - observed,
      reserveBreach: changed.get(alternativeId)?.reserveBreach ?? null, rows });
  }
  return variants;
}

export async function evaluateDossier(pool: Pool, value: unknown): Promise<DecisionDossier> {
  const data = readDossier(value);
  const client = await pool.connect();
  try {
    await client.query("begin isolation level repeatable read read only");
    const sources = await loadSources(client, data);
    const summaries = new Map<string, DecisionScenarioSummary>();
    const sourceByAlternative = new Map<string, ScenarioSource>();
    for (const alternative of data.alternatives) if (alternative.scenario) {
      const source = sources.get(key(alternative.scenario))!;
      sourceByAlternative.set(alternative.id, source);
      summaries.set(alternative.id, summarize(source));
    }
    const entities = data.steps.flatMap((step) => step.entityId ? [step.entityId] : []);
    const { rows: tasks } = await client.query<{ id: string; minutes: number | null }>(
      "select id,estimated_minutes as minutes from the_plan.tasks where id=any($1::uuid[]) and deleted_at is null", [entities]);
    const durations = new Map(tasks.map((task) => [task.id, task.minutes]));
    const conditions = [];
    for (const condition of data.conditions) {
      const observed = await observedCondition(client, condition, sourceByAlternative.get(condition.alternativeId ?? ""), summaries.get(condition.alternativeId ?? ""));
      conditions.push({ id: condition.id, observed, status: compare(observed, { operator: condition.operator, value: condition.target }) });
    }
    await client.query("commit");
    return { ...data, engineVersion: 1, result: {
      scenarios: [...new Map([...summaries.values()].map((item) => [key(item), item])).values()],
      matrix: evaluateMatrix(data.criteria, data.alternatives, summaries, data.scoring),
      path: criticalPath(data.steps.map((step) => ({ ...step, minutes: step.minutes ?? durations.get(step.entityId ?? "") ?? null })), data.desiredFinish),
      tree: evaluateTree(data.tree), conditions, sensitivity: sensitivity(data, sourceByAlternative, summaries),
    } };
  } catch (error) {
    await client.query("rollback").catch(() => undefined);
    throw error;
  } finally { client.release(); }
}
