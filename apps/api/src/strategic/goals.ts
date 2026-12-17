import type { FastifyInstance, FastifyReply } from "fastify";
import type { Pool, PoolClient } from "pg";
import type { GoalRelationKind } from "../../../../packages/contracts/strategy/strategic.js";
import type { RelationIssue } from "../../../../packages/contracts/strategy/strategic-life.js";
import { missionTransaction } from "../mission/db.js";
import { calendarRows } from "../mission/temporalStore.js";
import { romeDate } from "../mission/recurrence.js";
import { plusDay } from "../mission/planning.js";
import { recordEvent } from "../life/common.js";
import { choice, date, id, invalid, object, StrategicError, text } from "./validation.js";

type Respond = (reply: FastifyReply, action: () => Promise<unknown>, code?: number) => Promise<unknown>;

export const relationKinds = ["dependency", "synergy", "conflict", "shared-resource", "consequence"] as const satisfies readonly GoalRelationKind[];
/** A dependency or a consequence has a direction. The other relations are symmetric and stored in canonical order. */
const directed = new Set<GoalRelationKind>(["dependency", "consequence"]);
const pairKey = (from: string, to: string, kind: string) => `${from}:${to}:${kind}`;

export async function goalProgress(pool: Pool, goalId: string) {
  const today = romeDate(new Date());
  const weekday = new Date(today + "T12:00:00Z").getUTCDay();
  const start = plusDay(today, -((weekday + 6) % 7));
  const end = plusDay(start, 7);
  const [milestones, tasks] = await Promise.all([
    pool.query<{ total: number; completed: number }>(`select count(*)::int as total,count(*) filter(where completed)::int as completed
      from the_plan.milestones m where archived_at is null and (goal_id=$1 or exists
        (select 1 from the_plan.project_goals p join the_plan.projects o on o.id=p.project_id
         where p.goal_id=$1 and p.project_id=m.project_id and o.archived_at is null))`, [goalId]),
    pool.query<{ id: string }>(`select id from the_plan.tasks t where deleted_at is null and (goal_id=$1 or exists
      (select 1 from the_plan.project_goals p where p.goal_id=$1 and p.project_id=t.project_id))
      order by id limit 51`, [goalId]),
  ]);
  const calendar = await Promise.all(tasks.rows.slice(0, 50).map((task) => calendarRows(pool, start, end, null, task.id)));
  return { milestones: milestones.rows[0]!, start, end, frequencies: calendar.flatMap((data) => data.frequencies), partial: tasks.rows.length > 50 };
}

interface GoalState { title: string; targetDate: string | null; horizon: string | null; status: string; archived: boolean; areaIds: string[] }
async function goalState(db: Pick<PoolClient, "query">, goalId: string): Promise<GoalState | null> {
  const { rows } = await db.query<GoalState>(`select g.title,g.target_date::text as "targetDate",g.horizon::text as horizon,g.status::text as status,g.archived_at is not null as archived,
    coalesce((select array_agg(area_id order by area_id) from the_plan.goal_areas where goal_id=g.id),'{}') as "areaIds"
    from the_plan.goals g where g.id=$1`, [goalId]);
  return rows[0] ?? null;
}

/** Names the most meaningful change. Changing course is never recorded as a failure. */
export function goalAction(before: GoalState | null, after: GoalState, direction: boolean): string {
  if (!before) return "created";
  if (direction) return "direction-changed";
  if (before.archived !== after.archived) return after.archived ? "archived" : "restored";
  if (before.status !== after.status) {
    if (after.status === "PAUSED") return "suspended";
    if (after.status === "COMPLETED") return "completed";
    if (before.status === "PAUSED" || before.status === "COMPLETED") return "reactivated";
  }
  if (before.targetDate !== after.targetDate || before.horizon !== after.horizon) return "rescheduled";
  return "updated";
}

async function edge(db: Pick<PoolClient, "query">, from: string, to: string, kind: string) {
  const { rows } = await db.query<{ note: string; updatedAt: string; createdAt: string }>(
    `select note,updated_at::text as "updatedAt",created_at::text as "createdAt" from the_plan.strategic_goal_relations where from_goal=$1 and to_goal=$2 and kind=$3 for update`, [from, to, kind]);
  return rows[0] ?? null;
}
async function wouldCycle(db: Pick<PoolClient, "query">, from: string, to: string, ignore?: { from: string; to: string }) {
  const result = await db.query(`with recursive downstream(id) as (
    select $1::uuid union select r.to_goal from the_plan.strategic_goal_relations r
    join downstream d on r.from_goal=d.id where r.kind='dependency' and ($3::uuid is null or not (r.from_goal=$3::uuid and r.to_goal=$4::uuid))
  ) select 1 from downstream where id=$2`, [to, from, ignore?.from ?? null, ignore?.to ?? null]);
  return Boolean(result.rowCount);
}

function relationInput(raw: Record<string, unknown>) {
  const kind = choice(raw.kind, relationKinds);
  let from = id(text(raw.from, 36, true)).toLowerCase(), to = id(text(raw.to, 36, true)).toLowerCase();
  if (from === to) invalid("Seleziona due obiettivi distinti.");
  if (!directed.has(kind) && from > to) [from, to] = [to, from];
  return { kind, from, to };
}

export async function relationIssues(pool: Pool): Promise<RelationIssue[]> {
  const { rows } = await pool.query<{ from: string; to: string; kind: GoalRelationKind; fromTitle: string; toTitle: string;
    fromArchived: boolean; toArchived: boolean; fromStatus: string; toStatus: string; fromDate: string | null; toDate: string | null }>(`
    select r.from_goal as "from",r.to_goal as "to",r.kind,a.title as "fromTitle",b.title as "toTitle",
      a.archived_at is not null as "fromArchived",b.archived_at is not null as "toArchived",
      a.status::text as "fromStatus",b.status::text as "toStatus",a.target_date::text as "fromDate",b.target_date::text as "toDate"
    from the_plan.strategic_goal_relations r join the_plan.goals a on a.id=r.from_goal join the_plan.goals b on b.id=r.to_goal
    order by r.from_goal,r.to_goal,r.kind limit 5001`);
  const issues: RelationIssue[] = [];
  const kinds = new Map<string, Set<string>>();
  for (const row of rows) {
    const base = { from: row.from, to: row.to, kind: row.kind };
    const pair = [row.from, row.to].sort().join(":");
    kinds.set(pair, (kinds.get(pair) ?? new Set()).add(row.kind));
    if (row.fromArchived || row.toArchived) issues.push({ ...base, code: "archived-reference",
      message: `«${row.fromArchived ? row.fromTitle : row.toTitle}» è archiviato: la relazione è un riferimento obsoleto.` });
    else if (row.kind === "dependency") {
      if (row.fromStatus === "PAUSED" && row.toStatus !== "PAUSED" && row.toStatus !== "COMPLETED") issues.push({ ...base, code: "inactive-prerequisite",
        message: `«${row.fromTitle}» è sospeso ma «${row.toTitle}» dipende da esso.` });
      if (row.fromDate && row.toDate && row.fromDate > row.toDate && row.fromStatus !== "COMPLETED") issues.push({ ...base, code: "delayed-prerequisite",
        message: `«${row.fromTitle}» è previsto dopo «${row.toTitle}», che lo richiede.` });
    }
  }
  for (const row of rows) if (row.kind === "dependency" || row.kind === "conflict") {
    const set = kinds.get([row.from, row.to].sort().join(":"))!;
    const clash = row.kind === "conflict" ? (set.has("synergy") ? "una sinergia" : set.has("dependency") ? "una dipendenza" : null) : set.has("conflict") && !set.has("synergy") ? "un conflitto" : null;
    if (clash && (row.kind === "conflict" || row.kind === "dependency")) issues.push({ code: "conflicting-pair", from: row.from, to: row.to, kind: row.kind,
      message: `«${row.fromTitle}» e «${row.toTitle}» hanno insieme ${row.kind === "conflict" ? "un conflitto e " + clash : "una dipendenza e " + clash}. Verifica se è voluto.` });
  }
  // A dependency cycle is rejected on write. Checking again catches data written before this rule or by other tools.
  const { rows: cycles } = await pool.query<{ id: string }>(`with recursive walk(start,node,path,cycle) as (
      select from_goal,to_goal,array[from_goal,to_goal],from_goal=to_goal from the_plan.strategic_goal_relations where kind='dependency'
      union all select w.start,r.to_goal,w.path||r.to_goal,r.to_goal=w.start from walk w join the_plan.strategic_goal_relations r on r.from_goal=w.node and r.kind='dependency'
      where not w.cycle and not r.to_goal=any(w.path[2:]) and cardinality(w.path)<30
    ) select distinct start::text as id from walk where cycle limit 50`);
  for (const row of cycles) issues.push({ code: "dependency-cycle", from: row.id, to: row.id, kind: "dependency", message: "Le dipendenze formano un ciclo che passa da questo obiettivo." });
  return issues;
}

export async function writeGoal(db: Pick<PoolClient, "query">, goalId: string | null, input: unknown) {
    const body = object(input);
    const title = text(body.title, 160, true);
    const targetDate = body.targetDate === null ? null : date(body.targetDate);
    const status = choice(body.status, ["PLANNED", "ACTIVE", "PAUSED", "COMPLETED"]);
    // Indicative period (no precise date). Undefined keeps the stored value, so older clients never erase it.
    const horizon = body.horizon === undefined ? undefined : body.horizon === null || body.horizon === "" ? null : choice(body.horizon, ["SHORT", "MEDIUM", "LONG"]);
    if (!Array.isArray(body.areaIds) || body.areaIds.length > 6) invalid("Seleziona al massimo sei aree.");
    const areaIds = [...new Set(body.areaIds.map((area) => text(area, 40, true)))];
    const revision = goalId ? text(body.revision, 80, true) : null;
    const reason = body.reason === undefined ? "" : text(body.reason, 1000);
    const direction = body.direction === true;
    {
      const known = await db.query("select id from the_plan.areas where id=any($1::text[])", [areaIds]);
      if (known.rowCount !== areaIds.length) invalid("Area non disponibile.");
      const before = goalId ? await goalState(db, goalId) : null;
      const result = goalId
        ? await db.query<{ id: string }>(`update the_plan.goals set title=$1,target_date=$2,status=$3,
            horizon=case when $6::boolean then $7::the_plan.goal_horizon else horizon end,updated_at=clock_timestamp()
          where id=$4 and updated_at::text=$5 and archived_at is null returning id`, [title, targetDate, status, goalId, revision, horizon !== undefined, horizon ?? null])
        : await db.query<{ id: string }>("insert into the_plan.goals(title,target_date,status,horizon) values($1,$2,$3,$4) returning id", [title, targetDate, status, horizon ?? null]);
      const row = result.rows[0];
      if (!row) throw new StrategicError(409, "L’obiettivo è cambiato. Aggiorna l’orizzonte prima di salvare.");
      await db.query("delete from the_plan.goal_areas where goal_id=$1 and not(area_id=any($2::text[]))", [row.id, areaIds]);
      await db.query(`insert into the_plan.goal_areas(goal_id,area_id) select $1,unnest($2::text[]) on conflict do nothing`, [row.id, areaIds]);
      const after = (await goalState(db, row.id))!;
      const changed = !before || JSON.stringify(before) !== JSON.stringify(after);
      if (changed || reason) await recordEvent(db, "goal", row.id, goalAction(before, after, direction), { before, after, reason, direction });
      return row;
    }
}

/** Creates a relation between two live goals (no cycle for dependencies). Shared by the route and the strategic proposals. */
export async function createRelation(db: Pick<PoolClient, "query">, body: unknown) {
  const raw = object(body);
  const { kind, from, to } = relationInput(raw);
  const note = raw.note === undefined ? "" : text(raw.note, 1000);
  const goals = await db.query("select id from the_plan.goals where id=any($1::uuid[]) and archived_at is null for update", [[from, to]]);
  if (goals.rowCount !== 2) throw new StrategicError(409, "Un obiettivo non è disponibile.");
  if (kind === "dependency" && await wouldCycle(db, from, to)) throw new StrategicError(409, "Questa dipendenza creerebbe un ciclo.");
  const inserted = await db.query("insert into the_plan.strategic_goal_relations(from_goal,to_goal,kind,note) values($1,$2,$3,$4) on conflict do nothing returning 1", [from, to, kind, note]);
  if (inserted.rowCount) await recordEvent(db, "relation", pairKey(from, to, kind), "created", { from, to, kind, note });
  return { from, to, kind, note, created: Boolean(inserted.rowCount) };
}

export function registerStrategicGoals(app: FastifyInstance, pool: Pool, respond: Respond) {
  app.get<{ Params: { id: string } }>("/strategic/goals/:id/progress", ({ params }, reply) => respond(reply, () => goalProgress(pool, id(params.id))));

  const save = (goalId: string | null, input: unknown) => missionTransaction(pool, (db) => writeGoal(db, goalId, input));
  app.post("/strategic/goals", ({ body }, reply) => respond(reply, () => save(null, body), 201));
  app.patch<{ Params: { id: string } }>("/strategic/goals/:id", ({ body, params }, reply) => respond(reply, () => save(id(params.id), body)));

  async function archive(goalId: string, input: unknown, restore: boolean) {
    const body = object(input);
    const revision = text(body.revision, 80, true);
    const reason = body.reason === undefined ? "" : text(body.reason, 1000);
    const direction = body.direction === true;
    return missionTransaction(pool, async (db) => {
      const before = await goalState(db, goalId);
      if (!before) throw new StrategicError(404, "Obiettivo non trovato.");
      const result = await db.query<{ id: string }>(`update the_plan.goals set archived_at=${restore ? "null" : "now()"},updated_at=clock_timestamp()
        where id=$1 and updated_at::text=$2 and (archived_at is not null)=$3 returning id`, [goalId, revision, restore]);
      if (!result.rows[0]) throw new StrategicError(409, "L’obiettivo è cambiato. Aggiorna l’orizzonte prima di continuare.");
      const after = (await goalState(db, goalId))!;
      const links = await db.query<{ relations: number; indicators: number }>(`select
        (select count(*)::int from the_plan.strategic_goal_relations where from_goal=$1 or to_goal=$1) as relations,
        (select count(*)::int from the_plan.strategic_records where kind='indicator' and goal_id=$1 and status='active') as indicators`, [goalId]);
      await recordEvent(db, "goal", goalId, goalAction(before, after, direction), { before, after, reason, direction, affected: links.rows[0] });
      const { rows } = await db.query<{ revision: string }>("select updated_at::text as revision from the_plan.goals where id=$1", [goalId]);
      return { id: goalId, revision: rows[0]!.revision, affected: links.rows[0] };
    });
  }
  app.post<{ Params: { id: string } }>("/strategic/goals/:id/archive", ({ body, params }, reply) => respond(reply, () => archive(id(params.id), body, false)));
  app.post<{ Params: { id: string } }>("/strategic/goals/:id/restore", ({ body, params }, reply) => respond(reply, () => archive(id(params.id), body, true)));
  app.get<{ Params: { id: string }; Querystring: { before?: string } }>("/strategic/goals/:id/history", ({ params, query }, reply) => respond(reply, async () => {
    const before = query.before ? new Date(query.before) : null;
    if (before && !Number.isFinite(+before)) invalid("Data di paginazione non valida.");
    const { rows } = await pool.query(`select id,subject_kind as "subjectKind",subject_id as "subjectId",action,detail,created_at as "createdAt"
      from the_plan.strategic_events where (subject_kind='goal' and subject_id=$1 or subject_kind='relation' and (detail->>'from'=$1 or detail->>'to'=$1))
      and ($2::timestamptz is null or created_at<$2) order by created_at desc,id limit 50`, [id(params.id).toLowerCase(), before?.toISOString() ?? null]);
    return rows;
  }));

  // Sprint 06.4 · vision items that orient this goal (references stored in the vision record, never copied into the goal).
  app.get<{ Params: { id: string } }>("/strategic/goals/:id/vision", ({ params }, reply) => respond(reply, async () => {
    const { rows } = await pool.query(`select id,kind,title,status,data,version,updated_at as "updatedAt" from the_plan.strategic_records
      where kind='vision' and status<>'archived' and data->'goalIds' ? $1 order by updated_at desc,id limit 50`, [id(params.id).toLowerCase()]);
    return { items: rows };
  }));
  app.get<{ Querystring: { goalId?: string } }>("/strategic/relations", ({ query }, reply) => respond(reply, async () => {
    const goal = query.goalId ? id(query.goalId).toLowerCase() : null;
    const { rows } = await pool.query(`select r.from_goal as "from",r.to_goal as "to",r.kind,r.note,r.updated_at::text as "updatedAt",
        a.title as "fromTitle",b.title as "toTitle",(a.archived_at is not null or b.archived_at is not null) as obsolete
      from the_plan.strategic_goal_relations r join the_plan.goals a on a.id=r.from_goal join the_plan.goals b on b.id=r.to_goal
      where ($1::uuid is null or r.from_goal=$1 or r.to_goal=$1) order by r.from_goal,r.to_goal,r.kind limit 501`, [goal]);
    return { items: rows.slice(0, 500), hasMore: rows.length > 500 };
  }));
  app.get("/strategic/relations/check", (_, reply) => respond(reply, async () => ({ issues: await relationIssues(pool) })));

  app.post("/strategic/relations", ({ body }, reply) => respond(reply, () => missionTransaction(pool, (db) => createRelation(db, body)), 201));

  app.patch("/strategic/relations", ({ body }, reply) => respond(reply, async () => {
    const raw = object(body);
    const current = relationInput(raw);
    const expected = text(raw.expectedUpdatedAt, 80, true);
    const next = relationInput({ from: raw.reverse === true ? current.to : current.from, to: raw.reverse === true ? current.from : current.to,
      kind: raw.newKind ?? current.kind });
    return missionTransaction(pool, async (db) => {
      const goals = await db.query("select id from the_plan.goals where id=any($1::uuid[]) and archived_at is null for update", [[next.from, next.to]]);
      if (goals.rowCount !== 2) throw new StrategicError(409, "Un obiettivo non è disponibile o è archiviato.");
      const row = await edge(db, current.from, current.to, current.kind);
      if (!row || row.updatedAt !== expected) throw new StrategicError(409, "La relazione è cambiata. Aggiorna la vista.");
      const note = raw.note === undefined ? row.note : text(raw.note, 1000);
      const sameKey = pairKey(current.from, current.to, current.kind) === pairKey(next.from, next.to, next.kind);
      if (sameKey && note === row.note) invalid("Nessuna modifica da salvare.");
      if (!sameKey && await edge(db, next.from, next.to, next.kind)) throw new StrategicError(409, "Esiste già una relazione di questo tipo fra i due obiettivi.");
      if (next.kind === "dependency" && await wouldCycle(db, next.from, next.to, { from: current.from, to: current.to })) throw new StrategicError(409, "Questa dipendenza creerebbe un ciclo.");
      await db.query("delete from the_plan.strategic_goal_relations where from_goal=$1 and to_goal=$2 and kind=$3", [current.from, current.to, current.kind]);
      const created = await db.query<{ updatedAt: string }>(`insert into the_plan.strategic_goal_relations(from_goal,to_goal,kind,note,created_at)
        values($1,$2,$3,$4,$5) returning updated_at::text as "updatedAt"`, [next.from, next.to, next.kind, note, row.createdAt]);
      await recordEvent(db, "relation", pairKey(next.from, next.to, next.kind), "updated", {
        from: next.from, to: next.to, kind: next.kind, note, before: { from: current.from, to: current.to, kind: current.kind, note: row.note } });
      return { ...next, note, updatedAt: created.rows[0]!.updatedAt };
    });
  }));

  app.delete<{ Querystring: { from?: string; to?: string; kind?: string; expectedUpdatedAt?: string } }>("/strategic/relations", ({ query }, reply) => respond(reply, async () => {
    const { kind, from, to } = relationInput({ from: query.from, to: query.to, kind: query.kind });
    const expected = text(query.expectedUpdatedAt, 80, true);
    return missionTransaction(pool, async (db) => {
      const row = await edge(db, from, to, kind);
      if (!row || row.updatedAt !== expected) throw new StrategicError(409, "La relazione è cambiata. Aggiorna la vista.");
      await db.query("delete from the_plan.strategic_goal_relations where from_goal=$1 and to_goal=$2 and kind=$3", [from, to, kind]);
      await recordEvent(db, "relation", pairKey(from, to, kind), "removed", { from, to, kind, note: row.note });
      return { from, to, kind, removed: true };
    });
  }));
}
