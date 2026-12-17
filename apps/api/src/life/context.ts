import type { Pool } from "pg";
import type { StrategicLifeContext, StrategicLifeSection } from "../../../../packages/contracts/strategy/strategic-life.js";
import type { StrategicRecord } from "../../../../packages/contracts/strategy/strategic.js";
import { readHorizon } from "../strategic/horizon.js";
import { indicatorStatuses } from "./indicators.js";
import { listSignals } from "./signals.js";

export const lifeSections = ["vision", "goals", "relations", "indicators", "seasons", "reviews", "decisions", "risks", "conditions", "simulations"] as const satisfies readonly StrategicLifeSection[];
const limit = 50;

/**
 * Read-only, typed view of strategic life for the future JARVIS Strategic Advisor (06.5).
 * It only reads local data. It never shares anything with a provider: `sharedWithProvider` is always false and any
 * sharing needs the permission flow of the Context Engine. Economic figures are not included in any section.
 */
export async function readStrategicLife(pool: Pool, requested: readonly StrategicLifeSection[] = lifeSections): Promise<StrategicLifeContext> {
  const sections = lifeSections.filter((section) => requested.includes(section));
  const records = async <T>(kind: string) => (await pool.query<StrategicRecord<T> & { goalId: string | null }>(
    `select id,kind,title,status,data,version,updated_at as "updatedAt",goal_id as "goalId" from the_plan.strategic_records
     where kind=$1 and status<>'archived' order by updated_at desc,id limit $2`, [kind, limit + 1])).rows;
  const out: StrategicLifeContext = {
    version: 1, generatedAt: new Date().toISOString(), sections, sharedWithProvider: false, truncated: false,
    sensitivity: Object.fromEntries(lifeSections.map((section) => [section, section === "simulations" || section === "conditions" ? "economic-or-personal" : "personal"])) as StrategicLifeContext["sensitivity"],
  };
  const mark = (rows: unknown[]) => { if (rows.length > limit) out.truncated = true; return rows.slice(0, limit); };
  if (sections.includes("vision")) out.vision = mark(await records("vision")) as StrategicRecord[];
  if (sections.includes("goals") || sections.includes("relations")) {
    const horizon = await readHorizon(pool);
    if (sections.includes("goals")) out.goals = horizon.entities.filter((row) => row.kind === "goal").slice(0, 200).map((row) => ({ id: row.id, title: row.title, status: row.status, targetDate: row.targetDate, areaIds: row.areaIds }));
    if (sections.includes("relations")) {
      const { rows } = await pool.query(`select from_goal as "from",to_goal as "to",kind,note,updated_at::text as "updatedAt" from the_plan.strategic_goal_relations order by from_goal,to_goal,kind limit 501`);
      out.relations = mark(rows) as NonNullable<StrategicLifeContext["relations"]>;
    }
  }
  if (sections.includes("indicators")) { const result = await indicatorStatuses(pool, null, limit); out.indicators = result.items; out.truncated ||= result.truncated; }
  if (sections.includes("seasons")) out.seasons = mark(await records("season")).map((row) => { const r = row as StrategicRecord<never>; return { id: r.id, version: r.version, title: r.title, status: r.status, data: r.data }; });
  if (sections.includes("reviews")) {
    const open = await listSignals(pool, ["open"]);
    out.reviews = mark(await records("review")).map((row) => { const r = row as StrategicRecord<never>; return { id: r.id, version: r.version, title: r.title, status: r.status, data: r.data, open }; });
  }
  if (sections.includes("decisions")) out.decisions = mark(await records("decision")).map((row) => { const r = row as StrategicRecord<never>; return { id: r.id, version: r.version, title: r.title, status: r.status, data: r.data }; });
  if (sections.includes("risks") || sections.includes("conditions")) {
    const { rows } = await pool.query<{ id: string; title: string; data: { risks?: { title: string; status: string; impact: string; checkpoint: string | null }[]; conditions?: { title: string }[] } }>(
      "select id,title,data from the_plan.strategic_records where kind='dossier' and status='active' order by updated_at desc,id limit $1", [limit]);
    if (sections.includes("risks")) out.risks = rows.flatMap((row) => (row.data.risks ?? []).filter((risk) => risk.status !== "closed")
      .map((risk) => ({ dossierId: row.id, title: risk.title, status: risk.status, impact: risk.impact, checkpoint: risk.checkpoint })));
    if (sections.includes("conditions")) out.conditions = rows.flatMap((row) => (row.data.conditions ?? []).map((condition) => ({ source: "dossier", title: condition.title, detail: row.title })));
  }
  if (sections.includes("simulations")) out.simulations = mark(await records("scenario")).map((row) => { const r = row as StrategicRecord; return { id: r.id, version: r.version, title: r.title, status: r.status }; });
  return out;
}
