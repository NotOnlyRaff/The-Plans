import type { FastifyInstance, FastifyRequest } from "fastify";
import type { Pool, PoolClient } from "pg";
import type { BriefcaseMovement, CareerAttribution, FinanceScope, ProjectAllocation } from "../../../../../packages/contracts/worlds/briefcase-finance.js";
import type { EconomicEntry } from "../../../../../packages/contracts/strategy/economic.js";
import { range } from "../../economic/dates.js";
import { entryColumns, writeEconomicWith } from "../../economic/store.js";
import { entry, integer, money } from "../../economic/validation.js";
import { MissionError } from "../../mission/db.js";
import { choice, id, invalid, object, StrategicError, text, version } from "../../strategic/validation.js";
import { worldRoute, worldTransaction } from "../http.js";
import { summarizeFinance } from "./finance-projection.js";

const prefix = "/world/briefcase/finance";
const eligibleProject = "exists (select 1 from the_plan.project_areas where project_id=e.project_id and area_id='lavoro')";
const movementSelect = `select ${entryColumns},
  (select jsonb_build_object('experienceId', m.experience_id, 'grossCents', m.gross_cents,
      'workMinutes', m.work_minutes, 'benefit', m.benefit)
    from the_plan.briefcase_career_finance m where m.entry_id=e.id) as career,
  coalesce((select jsonb_agg(jsonb_build_object('projectId', a.project_id, 'cents', a.cents) order by a.project_id)
    from the_plan.briefcase_project_allocations a where a.entry_id=e.id),'[]'::jsonb) as allocations,
  case when ${eligibleProject} then e.project_id end as "directProjectId"
  from the_plan.economic_entries e`;

const safeId = (value: unknown) => id(text(value, 36, true)).toLowerCase();
const optionalId = (value: unknown) => value == null || value === "" ? null : safeId(value);
const kinds = ["income", "expense"] as const;
const states = ["actual", "planned", "estimated", "cancelled"] as const;

async function guard<T>(action: () => Promise<T>): Promise<T> {
  try { return await action(); } catch (reason) {
    if (reason instanceof StrategicError) throw new MissionError(reason.status, reason.message);
    throw reason;
  }
}

async function findMovement(db: PoolClient | Pool, movementId: string) {
  const { rows } = await db.query<BriefcaseMovement>(`${movementSelect} where e.id=$1 and e.kind in ('income','expense')`, [movementId]);
  return rows[0];
}

async function targetIds(db: PoolClient, scope: FinanceScope, requested: string | null, company: string | null = null) {
  const sql = scope === "career"
    ? "select id from the_plan.briefcase_records where kind='experience' and ($1::uuid is null or id=$1) and ($2::text is null or details->>'company'=$2)"
    : "select project_id as id from the_plan.project_areas where area_id='lavoro' and ($1::uuid is null or project_id=$1)";
  const { rows } = await db.query<{ id: string }>(sql, scope === "career" ? [requested, company] : [requested]);
  if (requested && !rows.length) throw new MissionError(404, "Destinazione economica non disponibile.");
  return rows.map(({ id }) => id);
}

async function financeRows(db: PoolClient, scope: FinanceScope, targets: string[], from: string, to: string) {
  const attributed = scope === "career"
    ? "select entry_id from the_plan.briefcase_career_finance where experience_id=any($3::uuid[])"
    : `select entry_id from the_plan.briefcase_project_allocations where project_id=any($3::uuid[])
       union select id from the_plan.economic_entries where project_id=any($3::uuid[])`;
  const { rows } = await db.query<BriefcaseMovement>(`with attributed as (${attributed}),
    in_range as (
      select id,source_id from the_plan.economic_entries where kind in ('income','expense')
      and ((day <= $2 and (day >= $1 or cadence <> 'once' and (until is null or until >= $1)))
        or (source_id is not null and occurrence_day between $1 and $2))
      and (id in (select entry_id from attributed) or source_id in (select entry_id from attributed))
    ),
    needed as (select id from in_range union select source_id from in_range where source_id is not null)
    ${movementSelect} where e.id in (select id from needed) order by e.id limit 10001`, [from, to, targets]);
  if (rows.length > 10000) invalid("Troppi movimenti attribuiti. Restringi il periodo.");
  return rows;
}

export async function financeTotals(db: PoolClient, scope: FinanceScope, targetId: string | null, start: string, end: string) {
  return guard(async () => {
    const [from, to] = range(start, end);
    const targets = await targetIds(db, scope, targetId, null);
    const rows = targets.length ? await financeRows(db, scope, targets, from, to) : [];
    const result = summarizeFinance(rows, { scope, targetIds: targets, from, to }, 0);
    return { totals: result.totals, warnings: result.warnings, from, to, unit: "centesimi EUR" };
  });
}

async function summary(pool: Pool, request: FastifyRequest) {
  const params = object(request.params);
  const values = object(request.query);
  const scope = choice(params.scope, ["career", "project"]);
  const targetId = optionalId(values.targetId);
  const company = values.company ? text(values.company, 160, true) : null;
  const [from, to] = range(values.from, values.to);
  const category = values.category ? text(values.category, 60, true).toLocaleLowerCase("it-IT") : undefined;
  const state = values.state ? choice(values.state, states.slice(0, 3)) : undefined;
  const offset = integer(Number(values.offset ?? 0), 0, 10000);
  return worldTransaction(pool, async (db) => {
    await db.query("set transaction isolation level repeatable read read only");
    const targets = await targetIds(db, scope, targetId, company);
    const rows = targets.length ? await financeRows(db, scope, targets, from, to) : [];
    return summarizeFinance(rows, { scope, targetIds: targets, from, to, category, state }, offset);
  });
}

function parseCareer(data: Record<string, unknown>, movement: Omit<EconomicEntry, "id" | "version">): CareerAttribution {
  const experienceId = safeId(data.experienceId);
  const grossCents = data.grossCents == null ? null : money(data.grossCents, 1);
  const workMinutes = data.workMinutes == null ? null : integer(data.workMinutes, 1, 527040);
  const benefit = data.benefit == null || data.benefit === "" ? null : text(data.benefit, 500, true);
  if (grossCents !== null && (movement.kind !== "income" || movement.category !== "stipendio" || grossCents < movement.cents)) {
    invalid("Indica il lordo solo per uno stipendio e usa un valore almeno pari al netto.");
  }
  if (workMinutes !== null && movement.kind !== "income") invalid("Le ore si possono associare a un’entrata.");
  return { experienceId, grossCents, workMinutes, benefit };
}

function parseAllocations(value: unknown, movement: Omit<EconomicEntry, "id" | "version">): ProjectAllocation[] {
  if (!Array.isArray(value) || value.length < 2 || value.length > 20 || movement.kind !== "expense") {
    invalid("Ripartisci una spesa tra 2–20 progetti.");
  }
  const allocations = value.map((item) => {
    const row = object(item);
    return { projectId: safeId(row.projectId), cents: money(row.cents, 1) };
  });
  if (new Set(allocations.map(({ projectId }) => projectId)).size !== allocations.length) invalid("Indica ciascun progetto una sola volta.");
  if (allocations.reduce((sum, item) => sum + item.cents, 0) !== movement.cents) invalid("La somma delle quote deve corrispondere all’importo del movimento.");
  return allocations;
}

async function saveMovement(pool: Pool, request: FastifyRequest, mode: "create" | "assign" | "edit") {
  const scope = choice(object(request.params).scope, ["career", "project"]);
  const body = object(request.body);
  const movementId = mode === "create" ? null : safeId(object(request.params).id);
  return worldTransaction(pool, async (db) => {
    // Same lock as the canonical ledger. Attribution and entry revisions commit together.
    await db.query("select pg_advisory_xact_lock(84782706)");
    const previous = movementId ? await findMovement(db, movementId) : undefined;
    if (movementId && !previous) throw new MissionError(404, "Movimento non disponibile.");
    if ((scope === "project" && previous?.career) ||
      (scope === "career" && (previous?.projectId || previous?.allocations.length))) {
      invalid("Il movimento è già attribuito a un altro ambito.");
    }

    const delta = mode === "assign" ? {} : object(body.movement);
    const raw = { ...previous, ...delta };
    const movement = entry({
      ...raw, kind: choice(raw.kind, kinds),
      projectId: scope === "project" && body.allocations == null ? safeId(body.projectId) : null,
    });
    const career = scope === "career" ? parseCareer(body, movement) : null;
    const allocations = scope === "project" && body.allocations != null ? parseAllocations(body.allocations, movement) : [];
    if (career) await targetIds(db, "career", career.experienceId);
    for (const projectId of movement.projectId ? [movement.projectId] : allocations.map((item) => item.projectId)) {
      await targetIds(db, "project", projectId);
    }
    if (movement.sourceId && (movement.state === "actual" || movement.state === "cancelled")) {
      const source = await findMovement(db, movement.sourceId);
      if (source && ((career && (source.projectId || source.allocations.length)) || (!career && source.career))) {
        invalid("Riconcilia la previsione nello stesso ambito del movimento di origine.");
      }
    }
    const saved = await writeEconomicWith(db, { entity: "entries", value: movement },
      previous ? { id: previous.id, version: version(body.version) } : undefined);
    if (career) await db.query(`insert into the_plan.briefcase_career_finance(entry_id,experience_id,gross_cents,work_minutes,benefit)
      values ($1,$2,$3,$4,$5) on conflict (entry_id) do update set
      experience_id=excluded.experience_id,gross_cents=excluded.gross_cents,work_minutes=excluded.work_minutes,benefit=excluded.benefit`,
    [saved.id, career.experienceId, career.grossCents, career.workMinutes, career.benefit]);
    if (scope === "project") {
      await db.query("delete from the_plan.briefcase_project_allocations where entry_id=$1", [saved.id]);
      if (allocations.length) await db.query(`insert into the_plan.briefcase_project_allocations(entry_id,project_id,cents)
        select $1, project_id, cents from unnest($2::uuid[], $3::bigint[]) as item(project_id,cents)`,
      [saved.id, allocations.map((item) => item.projectId), allocations.map((item) => item.cents)]);
    }
    await db.query(`update the_plan.economic_revisions set snapshot=snapshot || jsonb_build_object('briefcase', $3::jsonb)
      where entity='entries' and record_id=$1 and version=$2`, [saved.id, saved.version, JSON.stringify({ career, allocations })]);
    return findMovement(db, saved.id);
  });
}

export function registerBriefcaseFinanceRoutes(app: FastifyInstance, pool: Pool) {
  worldRoute(app, "GET", prefix + "/:scope", (request) => guard(() => summary(pool, request)));
  worldRoute(app, "GET", prefix + "/:scope/movements/:id", (request) => guard(async () => {
    choice(object(request.params).scope, ["career", "project"]);
    const movement = await findMovement(pool, safeId(object(request.params).id));
    if (!movement) throw new MissionError(404, "Movimento non disponibile.");
    return movement;
  }));
  worldRoute(app, "POST", prefix + "/:scope/movements", (request, reply) => guard(async () => {
    reply.code(201);
    return saveMovement(pool, request, "create");
  }));
  worldRoute(app, "PATCH", prefix + "/:scope/movements/:id", (request) => guard(() => saveMovement(pool, request, "edit")));
  worldRoute(app, "PUT", prefix + "/:scope/movements/:id/attribution", (request) => guard(() => saveMovement(pool, request, "assign")));
}
