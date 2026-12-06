
import type { FastifyInstance, FastifyReply } from "fastify";
import type { Pool } from "pg";
import { missionTransaction } from "../mission/db.js";
import { calendarRows } from "../mission/temporalStore.js";
import { romeDate } from "../mission/recurrence.js";
import { plusDay } from "../mission/planning.js";
import { choice, date, id, invalid, object, StrategicError, text } from "./validation.js";

type Respond = (reply: FastifyReply, action: () => Promise<unknown>, code?: number) => Promise<unknown>;

export function registerStrategicGoals(app: FastifyInstance, pool: Pool, respond: Respond) {
  app.get<{ Params: { id: string } }>("/strategic/goals/:id/progress", ({ params }, reply) => respond(reply, async () => {
    const goalId = id(params.id);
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
    return { milestones: milestones.rows[0], start, end, frequencies: calendar.flatMap((data) => data.frequencies), partial: tasks.rows.length > 50 };
  }));
  async function save(goalId: string | null, input: unknown) {
    const body = object(input);
    const title = text(body.title, 160, true);
    const targetDate = body.targetDate === null ? null : date(body.targetDate);
    const status = choice(body.status, ["PLANNED", "ACTIVE", "PAUSED", "COMPLETED"]);
    if (!Array.isArray(body.areaIds) || body.areaIds.length > 6) invalid("Seleziona al massimo sei aree.");
    const areaIds = [...new Set(body.areaIds.map((area) => text(area, 40, true)))];
    const revision = goalId ? text(body.revision, 80, true) : null;
    return missionTransaction(pool, async (db) => {
      const known = await db.query("select id from the_plan.areas where id=any($1::text[])", [areaIds]);
      if (known.rowCount !== areaIds.length) invalid("Area non disponibile.");
      const result = goalId
        ? await db.query<{ id: string }>(`update the_plan.goals set title=$1,target_date=$2,status=$3,updated_at=clock_timestamp()
          where id=$4 and updated_at::text=$5 and archived_at is null returning id`, [title, targetDate, status, goalId, revision])
        : await db.query<{ id: string }>("insert into the_plan.goals(title,target_date,status) values($1,$2,$3) returning id", [title, targetDate, status]);
      const row = result.rows[0];
      if (!row) throw new StrategicError(409, "L’obiettivo è cambiato. Aggiorna l’orizzonte prima di salvare.");
      await db.query("delete from the_plan.goal_areas where goal_id=$1 and not(area_id=any($2::text[]))", [row.id, areaIds]);
      await db.query(`insert into the_plan.goal_areas(goal_id,area_id) select $1,unnest($2::text[]) on conflict do nothing`, [row.id, areaIds]);
      return row;
    });
  }
  app.post("/strategic/goals", ({ body }, reply) => respond(reply, () => save(null, body), 201));
  app.patch<{ Params: { id: string } }>("/strategic/goals/:id", ({ body, params }, reply) => respond(reply, () => save(id(params.id), body)));
  app.post("/strategic/relations", ({ body }, reply) => respond(reply, async () => {
    const raw = object(body);
    const kind = choice(raw.kind, ["dependency", "synergy", "conflict"]);
    let from = id(text(raw.from, 36, true)).toLowerCase(), to = id(text(raw.to, 36, true)).toLowerCase();
    if (from === to) invalid("Seleziona due obiettivi distinti.");
    if (kind !== "dependency" && from > to) [from, to] = [to, from];
    return missionTransaction(pool, async (db) => {
      const goals = await db.query("select id from the_plan.goals where id=any($1::uuid[]) and archived_at is null for update", [[from, to]]);
      if (goals.rowCount !== 2) throw new StrategicError(409, "Un obiettivo non è disponibile.");
      if (kind === "dependency") {
        const cycle = await db.query(`with recursive downstream(id) as (
          select $1::uuid union select r.to_goal from the_plan.strategic_goal_relations r
          join downstream d on r.from_goal=d.id where r.kind='dependency'
        ) select 1 from downstream where id=$2`, [to, from]);
        if (cycle.rowCount) throw new StrategicError(409, "Questa dipendenza creerebbe un ciclo.");
      }
      await db.query("insert into the_plan.strategic_goal_relations values($1,$2,$3) on conflict do nothing", [from, to, kind]);
      return { from, to, kind };
    });
  }, 201));
}
