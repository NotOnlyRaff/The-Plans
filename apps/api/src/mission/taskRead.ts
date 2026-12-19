import type { AreaTaskStats, TaskDetail, TaskSummary } from "@the-plan/contracts";
import type { Pool } from "pg";
import { MissionError, type Queryable } from "./db.js";
import { areaIds, choice, intValue, priorities, statuses, stringValue, uuidValue } from "./validation.js";

const romeToday = "(CURRENT_TIMESTAMP AT TIME ZONE 'Europe/Rome')::date";
const activeStatus = "t.status not in ('COMPLETED', 'CANCELLED')";
const isOverdue = `${activeStatus} and (coalesce(t.due_on < ${romeToday},false) or coalesce(t.due_at < CURRENT_TIMESTAMP,false))`;
const isToday = `(exists(select 1 from the_plan.schedule_blocks b where b.task_id=t.id and b.status<>'CANCELLED'
 and (b.scheduled_date=${romeToday} or ((b.starts_at at time zone 'Europe/Rome')::date<=${romeToday}
 and (coalesce(b.ends_at,b.starts_at) at time zone 'Europe/Rome')::date>=${romeToday}))) or t.due_on = ${romeToday}
  or (t.due_at at time zone 'Europe/Rome')::date = ${romeToday}
  or ((t.starts_at at time zone 'Europe/Rome')::date <= ${romeToday}
    and (coalesce(t.ends_at,t.starts_at) at time zone 'Europe/Rome')::date >= ${romeToday}))`;

const areaMembership = `select t.id, t.area_id as area_id from the_plan.tasks t where t.area_id is not null
  union select task_id, area_id from the_plan.task_areas
  union select t.id, p.area_id from the_plan.tasks t join the_plan.project_areas p on p.project_id=t.project_id
  union select t.id, g.area_id from the_plan.tasks t join the_plan.goal_areas g on g.goal_id=t.goal_id
  union select t.id, s.area_id from the_plan.tasks t join the_plan.topics s on s.id=t.topic_id`;

const taskColumns = `
  t.id, t.title, t.description, t.notes, t.label, t.area_id as "areaId",
  t.project_id as "projectId", t.goal_id as "goalId", t.topic_id as "topicId", t.parent_id as "parentId",
  t.status, t.priority, t.importance, t.priority_mode as "priorityMode", t.essential, t.sort_order as "sortOrder",
  t.due_on::text as "dueOn", t.due_at as "dueAt", (select scheduled_date::text from the_plan.schedule_blocks b where b.task_id=t.id and b.origin='legacy' and b.status<>'CANCELLED' order by b.created_at desc limit 1) as "scheduledOn",
  (select starts_at from the_plan.schedule_blocks b where b.task_id=t.id and b.origin='legacy' and b.status<>'CANCELLED' order by b.created_at desc limit 1) as "startsAt", (select ends_at from the_plan.schedule_blocks b where b.task_id=t.id and b.origin='legacy' and b.status<>'CANCELLED' order by b.created_at desc limit 1) as "endsAt", t.estimated_minutes as "estimatedMinutes",
  (select min(coalesce(b.scheduled_date,(b.starts_at at time zone 'Europe/Rome')::date))::text from the_plan.schedule_blocks b where b.task_id=t.id and b.status='PLANNED' and coalesce(b.scheduled_date,(b.starts_at at time zone 'Europe/Rome')::date)>=${romeToday}) as "nextScheduledDate",
  (select count(*)::int from the_plan.schedule_blocks b where b.task_id=t.id and b.status='PLANNED') as "plannedSessionCount",
  t.actual_minutes as "actualMinutes", t.auto_complete_children as "autoCompleteChildren", t.version,
  t.created_at as "createdAt", t.updated_at as "updatedAt", t.completed_at as "completedAt", t.deleted_at as "deletedAt",
  (${isOverdue}) as overdue,
  array(select g.name from the_plan.task_tags j join the_plan.tags g on g.id=j.tag_id where j.task_id=t.id order by g.key) as tags,
  (select count(*)::int from the_plan.tasks c where c.parent_id=t.id and c.deleted_at is null and c.status <> 'CANCELLED') as "childCount",
  (select count(*)::int from the_plan.tasks c where c.parent_id=t.id and c.deleted_at is null and c.status='COMPLETED') as "completedChildren",
  exists(select 1 from the_plan.recurrence_rules r where r.task_id=t.id and r.active) as "hasRecurrence"`;

export async function listTasks(db: Queryable, filter: Record<string, unknown> = {}) {
  const conditions = [];
  const args: unknown[] = [];
  function bind(value: unknown) { return "$" + args.push(value); }
  conditions.push(filter.trash === "true" ? "t.deleted_at is not null" : "t.deleted_at is null");
  if (filter.active === true || filter.active === "true") conditions.push(activeStatus);
  if (filter.completed === true || filter.completed === "true") conditions.push("t.status='COMPLETED'");
  if (filter.areaId === "none") {
    conditions.push("not exists (select 1 from membership m where m.id=t.id)");
  } else if (filter.areaId) {
    conditions.push(`exists (select 1 from membership m where m.id=t.id and m.area_id=${bind(choice(filter.areaId, areaIds, "area"))})`);
  }
  for (const [field, column] of Object.entries({ projectId: "project_id", goalId: "goal_id", topicId: "topic_id", parentId: "parent_id" })) {
    if (filter[field]) conditions.push(`t.${column}=${bind(uuidValue(filter[field]))}`);
  }
  if (filter.status) conditions.push(`t.status=${bind(choice(filter.status, statuses, "stato"))}`);
  if (filter.priority) conditions.push(`t.priority=${bind(choice(filter.priority, priorities, "priorità"))}`);
  if (filter.importance) conditions.push(`t.importance=${bind(intValue(Number(filter.importance), "importanza", 1, 5))}`);
  if (filter.tag) conditions.push(`exists (select 1 from the_plan.task_tags j join the_plan.tags g on g.id=j.tag_id where j.task_id=t.id and g.key=${bind(stringValue(filter.tag, "tag", 80).normalize("NFC").toLocaleLowerCase("it-IT"))})`);
  if (filter.q) {
    const term = bind(stringValue(filter.q, "ricerca", 200).toLocaleLowerCase("it-IT"));
    conditions.push(`strpos(lower(concat_ws(' ',t.title,t.description,t.notes)),${term}) > 0`);
  }
  const hasDate = "(t.due_on is not null or t.due_at is not null or exists(select 1 from the_plan.schedule_blocks b where b.task_id=t.id and b.status<>'CANCELLED'))";
  const view = filter.view ? choice(filter.view, ["today", "overdue", "inbox", "priorities", "planned", "dated", "undated", "recurring"] as const, "vista") : undefined;
  if (view === "today") conditions.push(isToday);
  if (view === "overdue") conditions.push(`(${isOverdue})`);
  if (view === "priorities") conditions.push(`${activeStatus} and t.priority in ('CRITICAL','HIGH')`);
  if (view === "planned") conditions.push("exists(select 1 from the_plan.schedule_blocks b where b.task_id=t.id and b.status<>'CANCELLED')");
  if (view === "dated") conditions.push(hasDate);
  if (view === "undated") conditions.push("not " + hasDate);
  if (view === "recurring") conditions.push("exists (select 1 from the_plan.recurrence_rules r where r.task_id=t.id and r.active)");
  if (view === "inbox") {
    conditions.push(`${activeStatus} and t.parent_id is null and t.project_id is null and t.goal_id is null
      and t.topic_id is null and not exists (select 1 from membership m where m.id=t.id) and not ${hasDate}`);
  }
  if (filter.planning === "unscheduled") conditions.push(`${activeStatus} and not exists(select 1 from the_plan.schedule_blocks b where b.task_id=t.id and b.status<>'CANCELLED') and not exists(select 1 from the_plan.recurrence_rules r where r.task_id=t.id and r.active)`);
  const order = choice(filter.order || "manual", ["manual", "data", "priorita", "importanza", "recente"] as const, "ordinamento");
  const ordering = {
    manual: "t.sort_order,t.created_at",
    data: "coalesce(t.due_on,(t.due_at at time zone 'Europe/Rome')::date,(select min(coalesce(b.scheduled_date,(b.starts_at at time zone 'Europe/Rome')::date)) from the_plan.schedule_blocks b where b.task_id=t.id and b.status<>'CANCELLED')) nulls last,t.created_at",
    priorita: "case t.priority when 'CRITICAL' then 1 when 'HIGH' then 2 when 'MEDIUM' then 3 else 4 end,t.sort_order,t.created_at",
    importanza: "t.importance desc nulls last,case t.priority when 'CRITICAL' then 1 when 'HIGH' then 2 when 'MEDIUM' then 3 else 4 end,coalesce(t.due_on,(t.due_at at time zone 'Europe/Rome')::date) nulls last,t.sort_order,t.created_at",
    recente: "t.updated_at desc",
  }[order];
  const limit = intValue(Number(filter.limit ?? 250), "limite", 1, 500);
  const offset = intValue(Number(filter.offset ?? 0), "offset", 0, Number.MAX_SAFE_INTEGER);
  const context = (filter.active === true || filter.active === "true") && filter.includeCompletedSubtasks === "true" && filter.trash !== "true";
  // Seed with the filtered active rows only. A closed root never pulls in its own closed branch.
  const predicate = conditions.join(" and ");
  const branch = context ? `, branch(id, depth) as (
    select t.id,1 from the_plan.tasks t where ${predicate}
    union all
    select c.id,b.depth+1 from branch b join the_plan.tasks c on c.parent_id=b.id
      where c.deleted_at is null and c.status='COMPLETED' and b.depth<12
  )` : "";
  const result = await db.query<TaskSummary>(`with recursive membership as (${areaMembership})${branch}
    select ${taskColumns}${context ? ', parent.title as "parentTitle"' : ''}
    from the_plan.tasks t
    ${context ? "left join the_plan.tasks parent on parent.id=t.parent_id and parent.deleted_at is null and parent.status<>'CANCELLED'" : ""}
    where ${context ? "t.id in (select id from branch)" : predicate}
    order by ${ordering},t.id limit ${bind(limit)} offset ${bind(offset)}`, args);
  return result.rows;
}

export async function findTask(db: Queryable, id: string) {
  const { rows } = await db.query<TaskSummary>(`select ${taskColumns} from the_plan.tasks t where t.id=$1`, [id]);
  if (!rows[0]) throw new MissionError(404, "Attività non trovata.");
  return rows[0];
}

/**
 * Sprint 03.4.3 · version token of the dependencies of a mission: changes whenever a prerequisite of the mission,
 * or a mission that depends on it, is added or removed. It does not change the mission's own version, so a draft
 * open in the other modules stays saveable.
 */
export async function dependenciesToken(db: Queryable, id: string) {
  const { rows } = await db.query<{ token: string }>(`select md5(coalesce(string_agg(task_id::text || '>' || dependency_id::text, ','
    order by task_id, dependency_id), '')) as token from the_plan.task_dependencies where task_id=$1 or dependency_id=$1`, [id]);
  return rows[0]!.token;
}

// Ancestors and descendants of $1, for the rule "no dependency inside the same hierarchy" (Sprint 03.4.3).
const hierarchyOf = `with recursive up as (
    select parent_id as id,1 as depth from the_plan.tasks where id=$1 and parent_id is not null
    union all select t.parent_id,u.depth+1 from up u join the_plan.tasks t on t.id=u.id where t.parent_id is not null and u.depth<13
  ), down as (
    select id,1 as depth from the_plan.tasks where parent_id=$1
    union all select t.id,d.depth+1 from down d join the_plan.tasks t on t.parent_id=d.id where d.depth<13
  )`;
const hierarchyRelation = `case when t.id in (select id from up) then 'ancestor' when t.id in (select id from down) then 'descendant' end as "hierarchy"`;

/** Sprint 09.1 · optimistic order token of direct live children of a parent mission. */
export async function childrenOrderToken(db: Queryable, parentId: string) {
  const { rows } = await db.query<{ token: string }>(
    `select md5(coalesce(string_agg(id::text || ':' || sort_order::text, ',' order by sort_order, created_at, id), '')) as token
      from the_plan.tasks where parent_id=$1 and deleted_at is null`,
    [parentId],
  );
  return rows[0]!.token;
}

export async function taskDetail(pool: Pool, id: string): Promise<TaskDetail> {
  const task = await findTask(pool, id);
  const results = await Promise.all([
    pool.query<{ area_id: string }>("select area_id from the_plan.task_areas where task_id=$1 order by area_id", [id]),
    pool.query<{ url: string }>("select url from the_plan.task_links where task_id=$1 order by url", [id]),
    pool.query<TaskDetail["resources"][number]>(`select r.id,r.title,r.url from the_plan.task_resources j
      join the_plan.resources r on r.id=j.resource_id where j.task_id=$1 and r.archived_at is null order by r.title`, [id]),
    listTasks(pool, { parentId: id, limit: 500, order: "manual" }),
    pool.query<TaskDetail["checklist"][number]>(`select id,text,sort_order as "sortOrder",completed_at as "completedAt",
      promoted_task_id as "promotedTaskId",version from the_plan.task_checklist_items where task_id=$1 order by sort_order,id`, [id]),
    pool.query<TaskDetail["blocking"][number]>(`${hierarchyOf} select t.id,t.title,t.status,t.deleted_at as "deletedAt",${hierarchyRelation}
      from the_plan.task_dependencies d join the_plan.tasks t on t.id=d.dependency_id where d.task_id=$1 order by t.title`, [id]),
    pool.query<TaskDetail["dependents"][number]>(`${hierarchyOf} select t.id,t.title,t.status,t.deleted_at as "deletedAt",${hierarchyRelation}
      from the_plan.task_dependencies d join the_plan.tasks t on t.id=d.task_id where d.dependency_id=$1 order by t.title`, [id]),
    pool.query<TaskDetail["attachments"][number]>(`select id,filename,mime,size,created_at as "createdAt",deleted_at as "deletedAt"
      from the_plan.attachments where task_id=$1 order by created_at desc`, [id]),
    pool.query<TaskDetail["history"][number]>(`select id,action,changes,origin,created_at as "createdAt"
      from the_plan.activity_log where task_id=$1 order by created_at desc,id limit 100`, [id]),
    dependenciesToken(pool, id),
    childrenOrderToken(pool, id),
  ]);
  const [areas, links, resources, children, checklist, blocking, dependents, attachments, history, token, orderToken] = results;
  return {
    ...task, otherAreaIds: areas.rows.map((row) => row.area_id), links: links.rows.map((row) => row.url),
    resources: resources.rows, children, checklist: checklist.rows, blocking: blocking.rows, dependents: dependents.rows,
    attachments: attachments.rows, history: history.rows, dependenciesToken: token, childrenOrderToken: orderToken,
  };
}

export async function areaStats(db: Queryable) {
  const { rows } = await db.query<AreaTaskStats & { areaId: string }>(`with membership as (${areaMembership})
    select a.id as "areaId", count(t.id) filter(where ${activeStatus})::int as "pendingTasks",
    count(t.id) filter(where t.status='COMPLETED')::int as "completedTasks",
    count(t.id) filter(where ${activeStatus} and t.priority in ('CRITICAL','HIGH'))::int as "highPriorityTasks",
    count(t.id) filter(where t.status='IN_PROGRESS')::int as "inProgressTasks"
    from the_plan.areas a left join membership m on m.area_id=a.id
    left join the_plan.tasks t on t.id=m.id and t.deleted_at is null group by a.id`);
  return Object.fromEntries(rows.map(({ areaId, ...stats }) => [areaId, stats]));
}

export async function globalStats(db: Queryable) {
  const { rows } = await db.query<{
    totalActive: number;
    totalCompleted: number;
    totalInProgress: number;
    totalHighPriority: number;
    totalOverdue: number;
    totalCancelled: number;
    totalUnassigned: number;
    totalUnassignedCompleted: number;
  }>(`with membership as (${areaMembership})
    select count(*) filter(where ${activeStatus})::int as "totalActive",
      count(*) filter(where t.status='COMPLETED')::int as "totalCompleted",
      count(*) filter(where t.status='IN_PROGRESS')::int as "totalInProgress",
      count(*) filter(where ${activeStatus} and t.priority in ('CRITICAL','HIGH'))::int as "totalHighPriority",
      count(*) filter(where ${isOverdue})::int as "totalOverdue",
      count(*) filter(where t.status='CANCELLED')::int as "totalCancelled",
      count(*) filter(where ${activeStatus} and not exists (select 1 from membership m where m.id=t.id))::int as "totalUnassigned",
      count(*) filter(where t.status='COMPLETED' and not exists (select 1 from membership m where m.id=t.id))::int as "totalUnassignedCompleted"
    from the_plan.tasks t where t.deleted_at is null`);
  return rows[0];
}

/** Sprint 03.4.3 · dependencies between an ancestor and a descendant, created before the rule existed. Read-only. */
export async function dependencyIssues(db: Queryable) {
  const { rows } = await db.query(`with recursive closure as (
      select id as descendant,parent_id as ancestor,1 as depth from the_plan.tasks where parent_id is not null
      union all select c.descendant,t.parent_id,c.depth+1 from closure c join the_plan.tasks t on t.id=c.ancestor
      where t.parent_id is not null and c.depth<13
    ) select d.task_id as "taskId",a.title as "taskTitle",d.dependency_id as "dependencyId",b.title as "dependencyTitle",
      case when exists (select 1 from closure c where c.descendant=d.task_id and c.ancestor=d.dependency_id)
        then 'dependsOnAncestor' else 'dependsOnDescendant' end as relation
    from the_plan.task_dependencies d join the_plan.tasks a on a.id=d.task_id join the_plan.tasks b on b.id=d.dependency_id
    where exists (select 1 from closure c where (c.descendant=d.task_id and c.ancestor=d.dependency_id)
      or (c.descendant=d.dependency_id and c.ancestor=d.task_id))
    order by a.title,b.title`);
  return rows;
}
