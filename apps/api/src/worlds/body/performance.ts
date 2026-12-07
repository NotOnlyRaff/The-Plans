import type { BodyExerciseHistory, BodyHistoryPoint, BodyOverview } from "@the-plan/contracts/world-body";
import { MissionError, type Queryable } from "../../mission/db.js";
import { ancestors, structures } from "./content/index.js";
import { liveSession } from "./sessions.js";

/** Epley estimate, only for real sets with load and 1–10 reps; labelled as an estimate in the UI. */
export const epley = (load: number, reps: number) => (reps >= 1 && reps <= 10 && load > 0 ? Math.round(load * (1 + reps / 30) * 10) / 10 : null);

const regionOf = (id: string) => [id, ...ancestors(id)].find((s) => structures.find((x) => x.id === s)?.kind === "region") ?? null;

export async function overview(db: Queryable): Promise<BodyOverview> {
  const counts = (await db.query<{ status: string; n: number }>("select status,count(*)::int as n from the_plan.body_sessions group by status")).rows;
  const n = (s: string) => counts.find((c) => c.status === s)?.n ?? 0;
  const nextSessions = (await db.query(`select s.id,s.title,s.status,s.program_id as "programId",s.program_version as "programVersion",s.planned_for::text as "plannedFor",
      s.calendar_event_id as "calendarEventId",s.started_at as "startedAt",s.ended_at as "endedAt",s.active_seconds as "activeSeconds",s.version
    from the_plan.body_sessions s where s.status='planned' and (s.planned_for is null or s.planned_for>=current_date) order by s.planned_for nulls last, s.created_at limit 5`)).rows;
  const weeks = (await db.query<{ week: string; sessions: number; sets: number }>(`select to_char(date_trunc('week', s.ended_at),'YYYY-MM-DD') as week, count(distinct s.id)::int as sessions,
      count(l.id) filter (where l.kind<>'warmup')::int as sets
    from the_plan.body_sessions s left join the_plan.body_session_exercises x on x.session_id=s.id left join the_plan.body_set_logs l on l.session_exercise_id=x.id and l.deleted_at is null
    where s.status='completed' and s.ended_at >= date_trunc('week', now()) - interval '7 weeks' group by 1 order by 1`)).rows;
  // Work sets per region (an exercise counts for the regions of its primary muscles) in the last 4 weeks.
  const sets = (await db.query<{ data: { primary?: string[] }; sets: number }>(`select e.data, count(l.id)::int as sets from the_plan.body_set_logs l
    join the_plan.body_session_exercises x on x.id=l.session_exercise_id join the_plan.body_sessions s on s.id=x.session_id join the_plan.body_exercises e on e.id=x.exercise_id
    where l.deleted_at is null and l.kind<>'warmup' and s.status in ('completed','in_progress','paused') and l.logged_at >= now() - interval '28 days' group by e.id, e.data`)).rows;
  const regions = new Map<string, number>();
  for (const row of sets) for (const region of new Set((row.data.primary ?? []).map(regionOf).filter((r): r is string => !!r))) regions.set(region, (regions.get(region) ?? 0) + row.sets);
  const restrictions = (await db.query<{ n: number }>(`select count(*)::int as n from the_plan.body_restrictions r join the_plan.body_recovery_journeys j on j.id=r.journey_id
    where r.lifted_at is null and j.status in ('active','paused') and (r.valid_to is null or r.valid_to>=current_date)`)).rows[0]!.n;
  const injuries = (await db.query<{ n: number }>("select count(*)::int as n from the_plan.body_injuries where archived_at is null and status in ('active','recovering','chronic')")).rows[0]!.n;
  return {
    sessions: { completed: n("completed"), planned: n("planned"), inProgress: await liveSession(db) },
    nextSessions, weeks,
    regionSets: [...regions].map(([regionId, s]) => ({ regionId, nameIt: structures.find((x) => x.id === regionId)!.nameIt, sets: s })).sort((a, b) => b.sets - a.sets),
    activeInjuries: injuries, activeRestrictions: restrictions,
  };
}

export async function exerciseHistory(db: Queryable, exerciseId: string): Promise<BodyExerciseHistory> {
  const ex = (await db.query<{ name_it: string }>("select name_it from the_plan.body_exercises where id=$1", [exerciseId])).rows[0];
  if (!ex) throw new MissionError(404, "Esercizio non trovato.");
  const rows = (await db.query<{ session_id: string; day: string; reps: number | null; load: string | null }>(`select s.id as session_id, to_char(coalesce(s.started_at, s.created_at),'YYYY-MM-DD') as day, l.reps, l.load_kg as load
    from the_plan.body_set_logs l join the_plan.body_session_exercises x on x.id=l.session_exercise_id join the_plan.body_sessions s on s.id=x.session_id
    where x.exercise_id=$1 and l.deleted_at is null and l.kind<>'warmup' and s.status in ('completed','in_progress','paused') order by s.started_at, l.set_number`, [exerciseId])).rows;
  const bySession = new Map<string, BodyHistoryPoint>();
  for (const r of rows) {
    const load = r.load === null ? null : Number(r.load);
    const p = bySession.get(r.session_id) ?? { date: r.day, sessionId: r.session_id, bestLoadKg: null, bestReps: null, volumeKg: null, sets: 0, estimated1rmKg: null };
    p.sets += 1;
    if (load !== null) p.bestLoadKg = Math.max(p.bestLoadKg ?? 0, load);
    if (r.reps !== null) p.bestReps = Math.max(p.bestReps ?? 0, r.reps);
    if (load !== null && r.reps !== null) {
      p.volumeKg = Math.round(((p.volumeKg ?? 0) + load * r.reps) * 10) / 10;
      const e = epley(load, r.reps);
      if (e !== null) p.estimated1rmKg = Math.max(p.estimated1rmKg ?? 0, e);
    }
    bySession.set(r.session_id, p);
  }
  const missing = (await db.query<{ sessionId: string; date: string | null; status: string }>(`select s.id as "sessionId", to_char(coalesce(s.planned_for, s.started_at::date),'YYYY-MM-DD') as date, s.status
    from the_plan.body_session_exercises x join the_plan.body_sessions s on s.id=x.session_id
    where x.exercise_id=$1 and (s.status in ('skipped','abandoned') or (s.status='completed' and not exists (select 1 from the_plan.body_set_logs l where l.session_exercise_id=x.id and l.deleted_at is null)))
    order by 2`, [exerciseId])).rows;
  return { exerciseId, nameIt: ex.name_it, points: [...bySession.values()], missing };
}

/** Exercises with at least one real logged set, for the history picker. */
export async function trainedExercises(db: Queryable) {
  return (await db.query<{ id: string; nameIt: string; sessions: number; last: string }>(`select e.id, e.name_it as "nameIt", count(distinct s.id)::int as sessions, max(to_char(s.started_at,'YYYY-MM-DD')) as last
    from the_plan.body_set_logs l join the_plan.body_session_exercises x on x.id=l.session_exercise_id join the_plan.body_sessions s on s.id=x.session_id join the_plan.body_exercises e on e.id=x.exercise_id
    where l.deleted_at is null group by e.id order by max(s.started_at) desc`)).rows;
}

/** Real work sets per trained structure (primary muscles of logged exercises) in the last `days` days: drives the Training/Performance body maps. */
export async function trainingMap(db: Queryable, days: number) {
  const rows = (await db.query<{ data: { primary?: string[] }; sets: number }>(`select e.data, count(l.id)::int as sets from the_plan.body_set_logs l
    join the_plan.body_session_exercises x on x.id=l.session_exercise_id join the_plan.body_sessions s on s.id=x.session_id join the_plan.body_exercises e on e.id=x.exercise_id
    where l.deleted_at is null and l.kind<>'warmup' and s.status in ('completed','in_progress','paused') and l.logged_at >= now() - make_interval(days => $1) group by e.id, e.data`, [days])).rows;
  const sets: Record<string, number> = {};
  for (const row of rows) for (const id of row.data.primary ?? []) sets[id] = (sets[id] ?? 0) + row.sets;
  return { days, sets };
}
