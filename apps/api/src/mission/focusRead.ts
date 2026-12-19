import type { FocusBranch, FocusMission, FocusOverview, FocusPage, RecurrenceRule } from "@the-plan/contracts";
import { savingsGlances } from "../savings/store.js";
import { MissionError, type Queryable } from "./db.js";
import { createFocus, type FocusPlan, type FocusSession, type FocusTask } from "./focus.js";
import { recurrenceRange, romeDate, type OccurrenceException, type RuleSegment } from "./recurrence.js";
import { listOccurrences } from "./recurrenceRoutes.js";
import { membership } from "./temporalStore.js";
import { areaIds } from "./validation.js";

/** Giorni in avanti in cui cercare la prossima seduta di una serie. */
const nextSessionDays = 62;

const ruleColumns = `task_id as "taskId", kind, anchor_date::text as "anchorDate", "interval", weekdays,
  times_per_week as "timesPerWeek", end_date::text as "endDate", max_occurrences as "maxOccurrences", left(local_time::text,5) as "time"`;

type RuleRow = RecurrenceRule & { taskId: string; from: string | null; until: string | null };
type ExceptionRow = Omit<OccurrenceException, "completedAt" | "rescheduledAt"> & { taskId: string; completedAt: Date | null; rescheduledAt: Date | null };
type StepRow = { taskId: string; occurrenceKey: string; stepTaskId: string; stepTitle: string; sortOrder: number; completed: boolean; completedAt: Date | null };

function byTask<T extends { taskId: string }>(rows: readonly T[]) {
  const groups = new Map<string, T[]>();
  for (const row of rows) {
    const group = groups.get(row.taskId);
    if (group) group.push(row);
    else groups.set(row.taskId, [row]);
  }
  return groups;
}

function addDays(date: string, days: number) {
  const day = new Date(`${date}T12:00:00Z`);
  day.setUTCDate(day.getUTCDate() + days);
  return day.toISOString().slice(0, 10);
}

/**
 * Legge tutti i rami con almeno una missione aperta, con un numero fisso di query (2, più 4 se esistono serie):
 * l'ordine si decide sull'insieme completo, prima di qualunque limite di pagina.
 */
async function loadFocus(db: Queryable, now: Date, withText: boolean) {
  const today = romeDate(now);
  const { rows } = await db.query<FocusTask & { hasRecurrence: boolean; createdDate: string }>(`with recursive membership as (${membership}),
    up as (
      select id,parent_id from the_plan.tasks where deleted_at is null and status not in ('COMPLETED','CANCELLED')
      union select p.id,p.parent_id from up join the_plan.tasks p on p.id=up.parent_id where p.deleted_at is null
    ), branch as (
      select id from up
      union select c.id from branch b join the_plan.tasks c on c.parent_id=b.id where c.deleted_at is null
    ), worlds as (select m.id,array_agg(distinct m.area_id order by m.area_id) as areas from membership m where m.area_id is not null group by m.id)
    select t.id,t.parent_id as "parentId",t.title,t.status,t.priority,t.sort_order as "sortOrder",t.version,
      to_char(t.created_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US') as "createdAt",
      (t.created_at at time zone 'Europe/Rome')::date::text as "createdDate",
      coalesce(t.due_on,(t.due_at at time zone 'Europe/Rome')::date)::text as "dueDate",
      to_char(t.due_at at time zone 'Europe/Rome','HH24:MI') as "dueTime",
      coalesce(w.areas,'{}') as "areaIds",
      exists(select 1 from the_plan.recurrence_rules r where r.task_id=t.id and r.active) as "hasRecurrence"
      ${withText ? ",concat_ws(' ',t.title,t.description,t.notes) as text" : ""}
    from the_plan.tasks t join branch b on b.id=t.id left join worlds w on w.id=t.id`);
  const plans = await db.query<FocusPlan>(`select b.task_id as "taskId",
      coalesce(b.scheduled_date,(b.starts_at at time zone 'Europe/Rome')::date)::text as date,
      coalesce(b.end_date,(b.ends_at at time zone 'Europe/Rome')::date)::text as "endDate",
      to_char(b.starts_at at time zone 'Europe/Rome','HH24:MI') as time
    from the_plan.schedule_blocks b join the_plan.tasks t on t.id=b.task_id
    where b.status='PLANNED' and b.occurrence_key is null and t.deleted_at is null and t.status not in ('COMPLETED','CANCELLED')`);

  const seriesIds = rows.filter((task) => task.hasRecurrence && task.status !== "COMPLETED" && task.status !== "CANCELLED").map((task) => task.id);
  const sessionsToday: FocusSession[] = [];
  const nextSessions: Omit<FocusSession, "steps" | "version">[] = [];
  if (seriesIds.length) {
    const until = addDays(today, nextSessionDays);
    recurrenceRange(today, until);
    const rules = byTask((await db.query<RuleRow>(`select ${ruleColumns},effective_from::text as "from",null as "until" from the_plan.recurrence_rules where active and task_id=any($1::uuid[])`, [seriesIds])).rows);
    const segments = byTask((await db.query<RuleRow>(`select ${ruleColumns},valid_from::text as "from",valid_until::text as "until" from the_plan.recurrence_rule_segments
      where active and task_id=any($1::uuid[]) and valid_until>=$2::date order by valid_until,created_at`, [seriesIds, today])).rows);
    const exceptions = byTask((await db.query<ExceptionRow>(`select task_id as "taskId",occurrence_key as key,kind,original_date::text as "originalDate",
        left(original_time::text,5) as "originalTime",window_start::text as "windowStart",window_end::text as "windowEnd",slot,
        scheduled_date::text as "scheduledDate",left(scheduled_time::text,5) as "scheduledTime",time_override_set as "timeOverrideSet",
        status,completed_at as "completedAt",notes,version,step_snapshot as "stepSnapshot",rescheduled_at as "rescheduledAt"
      from the_plan.recurrence_exceptions where task_id=any($1::uuid[]) and (original_date between $2 and $3 or scheduled_date between $2 and $3
        or (window_start<=$3 and window_end>=$2))`, [seriesIds, today, until])).rows);
    const stored = byTask((await db.query<StepRow>(`select s.task_id as "taskId",s.occurrence_key as "occurrenceKey",s.step_task_id as "stepTaskId",s.step_title as "stepTitle",
        s.sort_order as "sortOrder",s.completed,s.completed_at as "completedAt"
      from the_plan.recurrence_occurrence_steps s where s.task_id=any($1::uuid[]) and (s.occurrence_key=$2 or left(s.occurrence_key,10) between $3 and $2
        or exists(select 1 from the_plan.recurrence_exceptions e where e.task_id=s.task_id and e.occurrence_key=s.occurrence_key and e.scheduled_date=$2::date))
      order by s.sort_order,s.step_task_id`, [seriesIds, today, addDays(today, -6)])).rows);
    const childrenOf = byTask(rows.filter((task) => task.parentId && task.status !== "CANCELLED")
      .sort((a, b) => a.sortOrder - b.sortOrder || (a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : a.id < b.id ? -1 : 1))
      .map((task) => ({ taskId: task.parentId!, id: task.id, title: task.title, sortOrder: task.sortOrder, createdDate: task.createdDate })));

    for (const taskId of seriesIds) {
      const rulesOf: RuleSegment[] = [...(segments.get(taskId) ?? []), ...(rules.get(taskId) ?? [])]
        .map((row) => ({ rule: row, from: row.from, until: row.until }));
      const changes = (exceptions.get(taskId) ?? []).map((row) => ({
        ...row, completedAt: row.completedAt?.toISOString() ?? null, rescheduledAt: row.rescheduledAt?.toISOString() ?? null,
      }));
      const storedStepsByKey = new Map<string, StepRow[]>();
      for (const row of stored.get(taskId) ?? []) storedStepsByKey.set(row.occurrenceKey, [...(storedStepsByKey.get(row.occurrenceKey) ?? []), row]);
      for (const occurrence of listOccurrences(rulesOf, changes, today, today, now, { liveChildren: childrenOf.get(taskId) ?? [], storedStepsByKey })) {
        // Una seduta «N volte a settimana» senza giorno scelto non è prevista oggi.
        if (occurrence.status !== "pending" || occurrence.scheduledDate !== today) continue;
        sessionsToday.push({
          taskId, key: occurrence.key, originalDate: occurrence.originalDate, date: today, time: occurrence.scheduledTime,
          rescheduled: Boolean(occurrence.isRescheduled), version: occurrence.version, steps: (occurrence.steps ?? []).map(({ id, title, completed }) => ({ id, title, completed })),
        });
      }
      const next = listOccurrences(rulesOf, changes, addDays(today, 1), until, now).find((occurrence) => occurrence.status === "pending" && occurrence.scheduledDate && occurrence.scheduledDate > today);
      if (next) nextSessions.push({ taskId, key: next.key, originalDate: next.originalDate, date: next.scheduledDate!, time: next.scheduledTime, rescheduled: Boolean(next.isRescheduled) });
    }
  }
  return { today, ...createFocus({ today, tasks: rows, plans: plans.rows, seriesIds, sessionsToday, nextSessions }) };
}

/** Sprint 09.5.B · aggiunge la cifra raccolta dopo l'ordinamento: gli euro non cambiano mai il posto di una missione. */
async function withSavings(db: Queryable, missions: readonly FocusMission[]) {
  const glances = await savingsGlances(db, [...new Set(missions.flatMap((mission) => [mission.id, mission.lead.taskId]))]);
  for (const mission of missions) {
    const own = glances.get(mission.id), lead = glances.get(mission.lead.taskId);
    if (own) mission.savings = own;
    if (lead) mission.lead.savings = lead;
  }
}

export async function focusPage(db: Queryable, options: { now?: Date; areaId?: string | null; q?: string; limit: number; offset: number }): Promise<FocusPage> {
  const q = options.q?.trim() ?? "";
  const { today, read } = await loadFocus(db, options.now ?? new Date(), Boolean(q));
  const { counts, missions } = read({ areaId: options.areaId, q });
  const items = missions.slice(options.offset, options.offset + options.limit);
  await withSavings(db, items);
  return {
    today, timezone: "Europe/Rome", scope: { areaId: options.areaId ?? null, q }, counts,
    items, offset: options.offset,
    hasMore: missions.length > options.offset + options.limit,
  };
}

export async function focusBranch(db: Queryable, id: string, now = new Date()): Promise<FocusBranch> {
  const branch = (await loadFocus(db, now, false)).branch(id);
  if (!branch) throw new MissionError(404, "Questa missione non è più tra quelle attive.");
  return branch;
}

export async function focusOverview(db: Queryable, options: { now?: Date; top?: number } = {}): Promise<FocusOverview> {
  const { today, read } = await loadFocus(db, options.now ?? new Date(), false);
  const all = read();
  const top = all.missions.slice(0, options.top ?? 3);
  const worlds = Object.fromEntries([...areaIds, "none"].map((areaId) => {
    const { counts, missions } = read({ areaId });
    return [areaId, { counts, top: missions[0] ?? null }];
  }));
  await withSavings(db, [...top, ...Object.values(worlds).flatMap((world) => world.top ?? [])]);
  return { today, timezone: "Europe/Rome", counts: all.counts, top, worlds };
}
