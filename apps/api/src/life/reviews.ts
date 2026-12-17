import type { Pool } from "pg";
import type { DecisionDossier } from "../../../../packages/contracts/strategy/decision-lab.js";
import type { ReviewCadence, ReviewData, ReviewDiff, ReviewPlanData, ReviewSnapshot, ReviewWorkspace, SeasonData } from "../../../../packages/contracts/strategy/strategic-life.js";
import { evaluateDossier } from "../decision/dossier.js";
import { list, uuid } from "../decision/validation.js";
import { plusDay } from "../mission/planning.js";
import { choice, date, invalid, object, StrategicError, text } from "../strategic/validation.js";
import { today } from "./common.js";
import { evaluateConditions } from "./conditions.js";
import { indicatorStatuses } from "./indicators.js";
import { seasonSituation } from "./seasons.js";
import { clipPeriod, economicSituation, euros, timeSituation } from "./situation.js";
import { listSignals } from "./signals.js";

export const cadences = ["Settimanale", "Mensile", "Trimestrale", "Semestrale", "Annuale", "Personalizzata", "Straordinaria"] as const satisfies readonly ReviewCadence[];

export function readReviewPlan(value: unknown): ReviewPlanData {
  const data = object(value);
  const cadence = choice(data.cadence, ["Settimanale", "Mensile", "Trimestrale", "Semestrale", "Annuale", "Personalizzata"] as const);
  const custom = cadence === "Personalizzata";
  const interval = data.intervalDays == null || data.intervalDays === "" ? null : Number(data.intervalDays);
  if (custom && (interval === null || !Number.isInteger(interval) || interval < 1 || interval > 730)) invalid("Indica ogni quanti giorni (da 1 a 730).");
  if (typeof data.periodic !== "boolean" || typeof data.adaptive !== "boolean") invalid("Indica se la revisione periodica e quella adattiva sono attive.");
  return { cadence, intervalDays: custom ? interval : null, anchor: date(data.anchor), periodic: data.periodic, adaptive: data.adaptive, note: text(data.note ?? "", 1000) };
}

export interface PreparedReview { data: ReviewData; capture: boolean }

/** Validates a review. Completing it freezes the workspace as it was: later changes in the plan never rewrite it. */
export async function readReview(pool: Pool, value: unknown, existing: ReviewData | null): Promise<PreparedReview> {
  const raw = object(value);
  if (existing?.snapshot) throw new StrategicError(409, "Una revisione conclusa non si modifica: la sua fotografia resta quella del momento. Avvia una nuova revisione.");
  const legacy = raw.phase === undefined;
  const phase = legacy ? "completed" : choice(raw.phase, ["draft", "completed"]);
  const period = raw.period == null ? null : (() => {
    const row = object(raw.period);
    const from = date(row.from), to = date(row.to);
    if (to < from) invalid("La fine del periodo precede l’inizio.");
    return { from, to };
  })();
  const planId = raw.planId == null || raw.planId === "" ? null : uuid(raw.planId);
  if (planId) {
    const found = await pool.query("select 1 from the_plan.strategic_records where id=$1 and kind='review-plan'", [planId]);
    if (!found.rowCount) throw new StrategicError(409, "Il piano di revisione non è più disponibile.");
  }
  let checkpoints = list(raw.checkpoints, 10, (entry) => {
    const row = object(entry);
    return { id: uuid(row.id), date: date(row.date), title: text(row.title ?? "Prossimo checkpoint", 160) || "Prossimo checkpoint" };
  });
  if (!checkpoints.length && raw.next) checkpoints = [{ id: "next", date: date(raw.next), title: "Prossimo checkpoint" }];
  const next = checkpoints.length ? checkpoints.map((entry) => entry.date).sort()[0]! : null;
  const data: ReviewData = {
    cadence: choice(raw.cadence, cadences), origin: raw.origin === undefined ? "manual" : choice(raw.origin, ["manual", "periodic", "adaptive"]),
    phase, date: date(raw.date), period, planId,
    observations: text(raw.observations ?? "", 8000), reflections: text(raw.reflections ?? "", 8000), observedResults: text(raw.observedResults ?? "", 8000),
    desiredChanges: text(raw.desiredChanges ?? "", 8000), nextActions: text(raw.nextActions ?? "", 4000),
    checkpoints, next, signalKeys: list(raw.signalKeys, 50, (entry) => text(entry, 300, true)), snapshot: null, diff: null,
  };
  return { data, capture: phase === "completed" && !legacy };
}

type Entry = ReviewSnapshot["goals"][number];
const label = (value: number | string | null) => value;
/** Differences between two frozen workspaces. Pure: both sides are what was recorded, not what the plan says now. */
export function diffSnapshots(previous: ReviewSnapshot | null, current: ReviewSnapshot, ref: ReviewDiff["previous"]): ReviewDiff {
  if (!previous) return { previous: ref, goals: { added: [], removed: [], changed: [] }, indicators: [], newDecisions: [], newSignals: [], clearedSignals: [], economyClosingEur: null, freeMinutes: null };
  const before = new Map(previous.goals.map((goal) => [goal.id, goal] as const)), after = new Map(current.goals.map((goal) => [goal.id, goal] as const));
  const changed: ReviewDiff["goals"]["changed"] = [];
  for (const [id, goal] of after) {
    const old = before.get(id);
    if (old && (old.status !== goal.status || old.targetDate !== goal.targetDate)) changed.push({ title: goal.title,
      from: `${old.status} · ${old.targetDate ?? "senza data"}`, to: `${goal.status} · ${goal.targetDate ?? "senza data"}` });
  }
  const oldIndicators = new Map(previous.indicators.map((row) => [row.id, row] as const));
  const indicators = current.indicators.flatMap((row) => {
    const old = oldIndicators.get(row.id);
    const was = old ? old.current ?? old.observation : null, now = row.current ?? row.observation;
    return old && was !== now ? [{ title: row.title, from: label(was), to: label(now) }] : [];
  });
  const oldDecisions = new Set(previous.decisions.map((row) => row.id + ":" + row.version));
  const oldSignals = new Set(previous.signals.map((row) => row.key)), nowSignals = new Set(current.signals.map((row) => row.key));
  const closing = (snapshot: ReviewSnapshot) => "unavailable" in snapshot.economy ? null : snapshot.economy.closingEur;
  const free = (snapshot: ReviewSnapshot) => "unavailable" in snapshot.time ? null : snapshot.time.free;
  return {
    previous: ref,
    goals: { added: [...after.values()].filter((goal: Entry) => !before.has(goal.id)).map((goal) => goal.title),
      removed: [...before.values()].filter((goal: Entry) => !after.has(goal.id)).map((goal) => goal.title), changed },
    indicators, newDecisions: current.decisions.filter((row) => !oldDecisions.has(row.id + ":" + row.version)).map((row) => row.title),
    newSignals: current.signals.filter((row) => !oldSignals.has(row.key)).map((row) => row.title),
    clearedSignals: previous.signals.filter((row) => !nowSignals.has(row.key)).map((row) => row.title),
    economyClosingEur: closing(previous) !== closing(current) ? { from: closing(previous), to: closing(current) } : null,
    freeMinutes: free(previous) !== free(current) ? { from: free(previous), to: free(current) } : null,
  };
}

async function previousReview(pool: Pool, before: string) {
  const { rows } = await pool.query<{ id: string; version: number; date: string; snapshot: ReviewSnapshot | null }>(`
    select id,version,data->>'date' as date,data->'snapshot' as snapshot from the_plan.strategic_records
    where kind='review' and status='active' and data->>'phase'='completed' and data->'snapshot' is not null and data->>'date'<=$1
    order by data->>'date' desc,updated_at desc limit 1`, [before]);
  return rows[0] ?? null;
}

/** Everything a review needs, read from the canonical engines. Nothing is written. */
export async function captureWorkspace(pool: Pool, requested: { from: string; to: string } | null = null, now = today()): Promise<ReviewWorkspace> {
  const previous = await previousReview(pool, now);
  const asked = requested ?? { from: previous ? previous.date : plusDay(now, -30), to: now };
  const period = clipPeriod(asked.from, asked.to);
  const [goals, indicators, dossierRows, decisionRows, scenarioRows, seasonRows] = await Promise.all([
    pool.query<ReviewSnapshot["goals"][number]>(`select g.id,g.title,g.status::text as status,g.target_date::text as "targetDate",
      coalesce((select array_agg(area_id order by area_id) from the_plan.goal_areas where goal_id=g.id),'{}') as "areaIds"
      from the_plan.goals g where g.archived_at is null order by g.target_date nulls last,g.title,g.id limit 101`),
    indicatorStatuses(pool),
    pool.query<{ id: string; version: number; title: string; data: DecisionDossier }>(`select id,version,title,data from the_plan.strategic_records
      where kind='dossier' and status='active' order by updated_at desc,id limit 15`),
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    pool.query<{ id: string; version: number; title: string; data: Record<string, any> }>(`select id,version,title,data from the_plan.strategic_records
      where kind='decision' and status='active' and (data->>'date' between $1 and $2 or (data->>'expectedAt'<=$2 and coalesce(data->>'outcomeStatus','pending')='pending'))
      order by data->>'date' desc limit 20`, [period.from, now > period.to ? now : period.to]),
    pool.query<{ id: string; version: number; title: string }>(`select id,version,title from the_plan.strategic_records where kind='scenario' and status='active' order by updated_at desc,id limit 10`),
    pool.query<{ id: string }>(`select id from the_plan.strategic_records where kind='season' and status='active' and data->>'from'<=$1 and data->>'to'>=$1
      order by data->>'from' desc limit 1`, [now]),
  ]);
  const triggered: ReviewSnapshot["triggered"] = [];
  const risks: ReviewSnapshot["risks"] = [];
  const dossiers: ReviewSnapshot["dossiers"] = [];
  for (const dossier of dossierRows.rows) {
    let conditions: { title: string; status: "met" | "unmet" | "unknown" }[] = [];
    if (dossier.data.conditions?.length) {
      try {
        const evaluated = await evaluateDossier(pool, dossier.data);
        conditions = evaluated.result.conditions.map((entry) => ({ title: dossier.data.conditions.find((item) => item.id === entry.id)?.title ?? "Condizione", status: entry.status }));
        for (const entry of conditions) if (entry.status === "met") triggered.push({ source: "dossier", title: entry.title, detail: dossier.title });
      } catch { conditions = dossier.data.conditions.map((entry) => ({ title: entry.title, status: "unknown" as const })); }
    }
    dossiers.push({ id: dossier.id, version: dossier.version, title: dossier.title, conditions });
    for (const risk of dossier.data.risks ?? []) if (risk.status !== "closed") risks.push({ dossierId: dossier.id, title: risk.title, status: risk.status, impact: risk.impact, checkpoint: risk.checkpoint });
  }
  for (const decision of decisionRows.rows) if (decision.data.reevaluation?.length) {
    for (const result of await evaluateConditions(pool, decision.data.reevaluation)) if (result.status === "met") triggered.push({ source: "decisione", title: result.condition.title, detail: decision.title });
  }
  let season: ReviewSnapshot["season"] = null;
  if (seasonRows.rows[0]) {
    const record = await pool.query<{ id: string; version: number; title: string; data: SeasonData }>("select id,version,title,data from the_plan.strategic_records where id=$1", [seasonRows.rows[0].id]);
    const info = record.rows[0]!;
    const situation = await seasonSituation(pool, info.id);
    season = { id: info.id, version: info.version, title: info.title, mode: info.data.mode, from: info.data.from, to: info.data.to,
      rules: situation.rules.map((row) => ({ title: row.rule.title, status: row.status })) };
    for (const entry of situation.reevaluation) if (entry.status === "met") triggered.push({ source: "stagione", title: entry.condition.title, detail: info.title });
  }
  let time: ReviewSnapshot["time"], economy: ReviewSnapshot["economy"];
  try {
    const analysis = await timeSituation(pool, period.from, period.to);
    time = { from: period.from, to: period.to, occupied: analysis.original.occupied, free: analysis.original.free, declared: analysis.original.declared,
      overlap: analysis.original.overlap, completedScheduled: analysis.original.completedScheduled };
  } catch { time = { unavailable: "La situazione temporale non è disponibile." }; }
  try {
    const analysis = await economicSituation(pool, period.from, period.to);
    economy = { from: period.from, to: period.to, minimumEur: euros(analysis.original.minimum), closingEur: euros(analysis.original.closing), firstBelowReserve: analysis.original.firstBelowReserve };
  } catch { economy = { unavailable: "La situazione economica non è disponibile." }; }
  const open = await listSignals(pool, ["open"]);
  const snapshot: ReviewSnapshot = {
    version: 1, capturedAt: new Date().toISOString(), period: { from: period.from, to: period.to },
    goals: goals.rows.slice(0, 100), goalsTruncated: goals.rows.length > 100, time, economy,
    indicators: indicators.items.map((row) => ({ id: row.id, goalId: row.goalId, title: row.title, mode: row.mode, nature: row.nature, evidence: row.evidence,
      current: row.current, target: row.target, unit: row.unit, observation: row.observation, measuredAt: row.measuredAt, reached: row.reached })),
    season, decisions: decisionRows.rows.map((row) => ({ id: row.id, version: row.version, title: row.title, date: String(row.data.date ?? ""), decision: String(row.data.decision ?? "") })),
    dossiers, scenarios: scenarioRows.rows, risks, triggered, signals: open.map((row) => ({ key: row.key, title: row.title, reason: row.reason })),
  };
  const ref = previous ? { id: previous.id, version: previous.version, date: previous.date } : null;
  return { ...snapshot, previous: previous ? { ...ref!, snapshot: previous.snapshot } : null, diff: diffSnapshots(previous?.snapshot ?? null, snapshot, ref), signalEvaluation: null };
}

/** The exact record versions a completed review looked at, pinned so the review always points to what it saw. */
export function reviewLinks(snapshot: ReviewSnapshot) {
  return [...snapshot.dossiers.map((row) => ({ id: row.id, version: row.version, role: "dossier" })),
    ...snapshot.decisions.map((row) => ({ id: row.id, version: row.version, role: "decision" })),
    ...snapshot.scenarios.map((row) => ({ id: row.id, version: row.version, role: "scenario" })),
    ...(snapshot.season ? [{ id: snapshot.season.id, version: snapshot.season.version, role: "season" }] : [])];
}
