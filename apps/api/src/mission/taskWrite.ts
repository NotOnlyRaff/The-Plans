import type { ChildrenOrderResult, MissionSessionChanges, TaskInput, TaskSummary } from "@the-plan/contracts";
import type { Pool } from "pg";
import { MissionError, missionTransaction, writeAudit, type Queryable } from "./db.js";
import { writeLegacySchedule } from "./temporalStore.js";
import { childrenOrderToken, findTask, listTasks } from "./taskRead.js";
import { areaIds, arrayValue, boolValue, choice, dateValue, instantValue, intValue, invalid, objectValue, priorities, statuses, stringValue, uuidValue, webUrl } from "./validation.js";

const columns = {
  title: "title", description: "description", notes: "notes", label: "label", areaId: "area_id",
  projectId: "project_id", goalId: "goal_id", topicId: "topic_id", parentId: "parent_id",
  status: "status", priority: "priority", importance: "importance", priorityMode: "priority_mode",
  essential: "essential", sortOrder: "sort_order", dueOn: "due_on", dueAt: "due_at",
  estimatedMinutes: "estimated_minutes",
  actualMinutes: "actual_minutes", autoCompleteChildren: "auto_complete_children",
} as const;

const nullable = <T>(value: unknown, map: (input: unknown) => T) => value === null ? null : map(value);
const duration = (value: unknown) => nullable(value, (input) => intValue(input, "durata", 0, 525600));

const taskFields = {
  title: (value: unknown) => stringValue(value, "titolo", 200, true),
  description: (value: unknown) => stringValue(value, "descrizione", 16000),
  notes: (value: unknown) => stringValue(value, "note", 48000),
  label: (value: unknown) => stringValue(value, "denominazione", 64),
  areaId: (value: unknown) => nullable(value, (item) => choice(item, areaIds, "area")),
  projectId: (value: unknown) => nullable(value, uuidValue),
  goalId: (value: unknown) => nullable(value, uuidValue),
  topicId: (value: unknown) => nullable(value, uuidValue),
  parentId: (value: unknown) => nullable(value, uuidValue),
  status: (value: unknown) => choice(value, statuses, "stato"),
  priority: (value: unknown) => choice(value, priorities, "priorità"),
  importance: (value: unknown) => nullable(value, (item) => intValue(item, "importanza", 1, 5)),
  priorityMode: (value: unknown) => choice(value, ["MANUAL", "ASSISTED"] as const, "modalità"),
  essential: (value: unknown) => nullable(value, (item) => boolValue(item, "opzionalità")),
  sortOrder: (value: unknown) => intValue(value, "ordine", -1000000, 1000000),
  dueOn: (value: unknown) => nullable(value, dateValue),
  dueAt: (value: unknown) => nullable(value, instantValue),
  scheduledOn: (value: unknown) => nullable(value, dateValue),
  startsAt: (value: unknown) => nullable(value, instantValue),
  endsAt: (value: unknown) => nullable(value, instantValue),
  estimatedMinutes: duration,
  actualMinutes: duration,
  autoCompleteChildren: (value: unknown) => boolValue(value, "completamento automatico"),
  otherAreaIds: (value: unknown) => arrayValue(value, (item) => choice(item, areaIds, "area aggiuntiva"), 6),
  tags: (value: unknown) => arrayValue(value, (item) => stringValue(item, "tag", 80, true).normalize("NFC")),
  links: (value: unknown) => arrayValue(value, webUrl),
  resourceIds: (value: unknown) => arrayValue(value, uuidValue),
  version: (value: unknown) => intValue(value, "versione", 1, 2147483647),
  overrideReason: (value: unknown) => stringValue(value, "motivazione", 500),
  origin: (value: unknown) => choice(value, ["local", "jarvis"] as const, "origine"),
  cancelFutureSessions: (value: unknown) => boolValue(value, "annullamento delle sessioni future"),
  restoreSessions: (value: unknown) => boolValue(value, "ripristino delle sessioni"),
};

export function taskInput(raw: unknown) {
  const body = objectValue(raw);
  const parsed = Object.entries(body).map(([field, value]) => {
    if (!Object.hasOwn(taskFields, field)) invalid(`Campo attività sconosciuto: ${field.slice(0, 60)}.`);
    return [field, taskFields[field as keyof typeof taskFields](value)];
  });
  return Object.fromEntries(parsed) as TaskInput;
}

export async function assertLiveTask(db: Queryable, id: string) {
  const task = await findTask(db, id);
  if (task.deletedAt) throw new MissionError(409, "Ripristina prima l'attività dal cestino.");
  return task;
}

async function validateParent(db: Queryable, parentId: string, id: string | null) {
  await assertLiveTask(db, parentId);
  const ancestors = await db.query<{ id: string; depth: number }>(`with recursive chain as (
    select id,parent_id,1 as depth from the_plan.tasks where id=$1
    union all select t.id,t.parent_id,c.depth+1 from chain c join the_plan.tasks t on t.id=c.parent_id where c.depth<=12
  ) select id,depth from chain`, [parentId]);
  if (ancestors.rows.some((row) => row.id === id)) invalid("Il genitore selezionato creerebbe un ciclo.");
  const subtree = id ? await db.query<{ depth: number }>(`with recursive tree as (
    select id,1 as depth from the_plan.tasks where id=$1
    union all select t.id,c.depth+1 from tree c join the_plan.tasks t on t.parent_id=c.id where c.depth<=12
  ) select max(depth)::int as depth from tree`, [id]) : undefined;
  const depth = ancestors.rows.at(-1)?.depth ?? 0;
  if (depth + (subtree?.rows[0]?.depth ?? 1) > 12) invalid("La gerarchia può avere al massimo 12 livelli.");
}

/**
 * Sprint 03.4.3 · a move must not put a dependency between an ancestor and a descendant. After moving `movedId`
 * under `newParentId`, every mission of the moved branch gains `newParentId` and its ancestors as ancestors.
 */
export async function assertMoveKeepsDependencies(db: Queryable, movedId: string, newParentId: string) {
  const { rows } = await db.query<{ task: string; dependency: string }>(`with recursive branch as (
      select id,0 as depth from the_plan.tasks where id=$1
      union all select t.id,b.depth+1 from the_plan.tasks t join branch b on t.parent_id=b.id where b.depth<12
    ), above as (
      select id,parent_id,0 as depth from the_plan.tasks where id=$2
      union all select t.id,t.parent_id,a.depth+1 from the_plan.tasks t join above a on t.id=a.parent_id where a.depth<12
    ) select a.title as task,b.title as dependency from the_plan.task_dependencies d
      join the_plan.tasks a on a.id=d.task_id join the_plan.tasks b on b.id=d.dependency_id
      where (d.task_id in (select id from branch) and d.dependency_id in (select id from above))
        or (d.dependency_id in (select id from branch) and d.task_id in (select id from above))
      limit 1`, [movedId, newParentId]);
  const found = rows[0];
  if (found) invalid(`Lo spostamento metterebbe nella stessa gerarchia «${found.task.slice(0, 80)}» e il suo prerequisito «${found.dependency.slice(0, 80)}». Rimuovi prima la dipendenza.`);
}

/** Sprint 03.4.3 · a dependency between an ancestor and a descendant of the same hierarchy is refused. */
export async function assertDependencyOutsideHierarchy(db: Queryable, id: string, dependency: string) {
  const { rows } = await db.query<{ relation: string | null }>(`with recursive up as (
      select parent_id as id,1 as depth from the_plan.tasks where id=$1 and parent_id is not null
      union all select t.parent_id,u.depth+1 from up u join the_plan.tasks t on t.id=u.id where t.parent_id is not null and u.depth<13
    ), down as (
      select id,1 as depth from the_plan.tasks where parent_id=$1
      union all select t.id,d.depth+1 from down d join the_plan.tasks t on t.parent_id=d.id where d.depth<13
    ) select case when exists (select 1 from up where id=$2) then 'ancestor'
      when exists (select 1 from down where id=$2) then 'descendant' end as relation`, [id, dependency]);
  const relation = rows[0]?.relation;
  if (relation === "ancestor") invalid("Un sottotask non può dipendere da una missione che lo contiene (genitore o antenato).");
  if (relation === "descendant") invalid("Una missione non può dipendere da un proprio sottotask o discendente.");
}

function validateTime(input: TaskInput, original?: TaskSummary) {
  const time = { ...original, ...input };
  if (time.dueOn && time.dueAt) invalid("Scegli una scadenza con o senza orario.");
  if (time.scheduledOn && (time.startsAt || time.endsAt)) invalid("Scegli una data pianificata o un intervallo orario.");
  if (time.endsAt && (!time.startsAt || new Date(time.endsAt) <= new Date(time.startsAt))) invalid("La fine deve seguire l'inizio.");
}

function taskChanges(input: TaskInput) {
  return Object.entries(columns).filter(([field]) => Object.hasOwn(input, field))
    .map(([field, column]) => ({ column, field: field as keyof typeof columns, value: input[field as keyof typeof columns] }));
}

async function saveLinks(db: Queryable, id: string, input: TaskInput) {
  if (input.tags) {
    await db.query("delete from the_plan.task_tags where task_id=$1", [id]);
    for (const tag of input.tags) {
      await db.query(`with g as (
        insert into the_plan.tags(name,key) values($2,$3)
        on conflict(key) do update set key=excluded.key returning id
      ) insert into the_plan.task_tags(task_id,tag_id) select $1,id from g on conflict do nothing`, [
        id, tag, tag.toLocaleLowerCase("it-IT"),
      ]);
    }
  }
  if (input.otherAreaIds) {
    await db.query("delete from the_plan.task_areas where task_id=$1", [id]);
    await db.query("insert into the_plan.task_areas(task_id,area_id) select $1,unnest($2::text[])", [id, input.otherAreaIds]);
  }
  if (input.links) {
    await db.query("delete from the_plan.task_links where task_id=$1", [id]);
    await db.query("insert into the_plan.task_links(task_id,url) select $1,unnest($2::text[])", [id, input.links]);
  }
  if (input.resourceIds) {
    await db.query("delete from the_plan.task_resources where task_id=$1", [id]);
    await db.query("insert into the_plan.task_resources(task_id,resource_id) select $1,unnest($2::uuid[])", [id, input.resourceIds]);
  }
}

/**
 * Sprint 03.4.4 (confirmed rule) · when a parent may complete itself: option on, at least one subtask COMPLETED,
 * every other live subtask COMPLETED or CANCELLED (cancelled ones are left out of the count, but a branch made only
 * of cancelled subtasks never completes), no open prerequisite, no active recurrence.
 */
const autoCompletable = `p.deleted_at is null and p.auto_complete_children and p.status not in ('COMPLETED','CANCELLED')
    and exists (select 1 from the_plan.tasks c where c.parent_id=p.id and c.deleted_at is null and c.status = 'COMPLETED')
    and not exists (select 1 from the_plan.tasks c where c.parent_id=p.id and c.deleted_at is null and c.status not in ('COMPLETED','CANCELLED'))
    and not exists (select 1 from the_plan.task_dependencies d join the_plan.tasks d_t on d.dependency_id=d_t.id
      where d.task_id=p.id and (d_t.deleted_at is not null or d_t.status <> 'COMPLETED'))
    and not exists (select 1 from the_plan.recurrence_rules r where r.task_id=p.id and r.active)`;

async function maybeCompleteParent(db: Queryable, parentId: string | null, origin: string | undefined) {
  if (!parentId) return;
  const { rows } = await db.query<{ parent_id: string | null }>(`update the_plan.tasks p set status='COMPLETED',completed_at=now(),updated_at=now(),version=version+1
    where p.id=$1 and ${autoCompletable}
    returning p.parent_id`, [parentId]);
  if (rows[0]) {
    await writeAudit(db, parentId, "COMPLETED", { via: "children" }, origin);
    await maybeCompleteParent(db, rows[0].parent_id, origin);
  }
}

export async function createTaskRecord(db: Queryable, input: TaskInput) {
  if (!input.title) invalid("Il titolo è obbligatorio.");
  validateTime(input);
  if (input.parentId) await validateParent(db, input.parentId, null);
  let effectiveInput = input;
  if (input.parentId && input.sortOrder === undefined) {
    const { rows: maxRows } = await db.query<{ nextOrder: number }>(
      "select coalesce(max(sort_order), 0)::int + 10 as \"nextOrder\" from the_plan.tasks where parent_id=$1 and deleted_at is null",
      [input.parentId],
    );
    effectiveInput = { ...input, sortOrder: maxRows[0]?.nextOrder ?? 10 };
  }
  const values = taskChanges(effectiveInput);
  const params = values.map(({ value }) => value);
  const completion = input.status === "COMPLETED" ? "now()" : "null";
  const { rows } = await db.query<{ id: string }>(`insert into the_plan.tasks
    (${values.map(({ column }) => column).join(",")},completed_at)
    values (${params.map((_, index) => "$" + (index + 1)).join(",")},${completion}) returning id`, params);
  const id = rows[0]?.id;
  if (!id) throw new Error("PostgreSQL non ha restituito la nuova attività.");
  await saveLinks(db, id, input);
  await writeLegacySchedule(db, id, input);
  await writeAudit(db, id, "CREATED", {}, input.origin);
  if (input.status === "COMPLETED") {
    await writeAudit(db, id, "COMPLETED", {}, input.origin);
    await maybeCompleteParent(db, input.parentId ?? null, input.origin);
  }
  return findTask(db, id);
}

export function createTask(pool: Pool, body: unknown) {
  return missionTransaction(pool, (db) => createTaskRecord(db, taskInput(body)));
}

export function updateTask(pool: Pool, id: string, body: unknown): Promise<TaskSummary & { autoCompletionReady?: boolean }> {
  return missionTransaction(pool, (db) => updateTaskRecord(db, id, taskInput(body)));
}

/** Sprint 05.3 · stessa modifica di updateTask dentro una transazione già aperta (Proposal Engine di JARVIS). */
export async function updateTaskRecord(db: Queryable, id: string, input: TaskInput): Promise<TaskSummary & { autoCompletionReady?: boolean; sessionChanges?: MissionSessionChanges }> {
  {
    const task = await assertLiveTask(db, id);
    if (input.version !== undefined && task.version !== input.version) throw new MissionError(409, "L'attività è cambiata. Riaprila prima di salvare.", { code: "VERSION", current: task });
    if (input.parentId && input.parentId !== task.parentId) {
      await validateParent(db, input.parentId, id);
      await assertMoveKeepsDependencies(db, id, input.parentId);
    }
    validateTime(input, task);
    const statusChanged = input.status !== undefined && input.status !== task.status;
    if (statusChanged && input.status === "COMPLETED" && !input.overrideReason) {
      const { rowCount } = await db.query(`select 1 from the_plan.task_dependencies d join the_plan.tasks t on t.id=d.dependency_id
        where d.task_id=$1 and (t.status<>'COMPLETED' or t.deleted_at is not null) limit 1`, [id]);
      if (rowCount) throw new MissionError(409, "Indica una motivazione per completare l'attività con dipendenze aperte.", { code: "OPEN_DEPENDENCIES" });
    }
    const values = taskChanges(input);
    const relations = ["otherAreaIds", "tags", "links", "resourceIds"].filter((key) => Object.hasOwn(input, key));
    if (!values.length && !relations.length && !["scheduledOn","startsAt","endsAt"].some((key)=>Object.hasOwn(input,key))) return task;
    const assignments = values.map(({ column }, index) => `${column}=$${index + 2}`);
    if (statusChanged) assignments.push("completed_at=" + (input.status === "COMPLETED" ? "now()" : "null"));
    await db.query(`update the_plan.tasks set ${[...assignments, "updated_at=now()", "version=version+1"].join(",")} where id=$1`,
      [id, ...values.map(({ value }) => value)]);
    await saveLinks(db, id, input);
    await writeLegacySchedule(db, id, input);
    await writeAudit(db, id, "UPDATED", { fields: [...values.map(({ field }) => field), ...relations] }, input.origin);
    if (statusChanged) {
      const action = input.status === "COMPLETED" ? "COMPLETED" : input.status === "CANCELLED" ? "CANCELLED" : "STATUS";
      await writeAudit(db, id, action, { before: task.status, after: input.status, reason: input.overrideReason }, input.origin);
    }
    // Sprint 05.7 · scelta del proprietario: annullare solo la missione oppure anche le sessioni future; ripristino con verifica.
    let sessionChanges: MissionSessionChanges | undefined;
    if (input.cancelFutureSessions && !(statusChanged && input.status === "CANCELLED")) invalid("Le sessioni future si annullano solo annullando la missione.");
    if (input.restoreSessions && !(statusChanged && task.status === "CANCELLED")) invalid("Le sessioni si ripristinano solo riaprendo una missione annullata.");
    if (input.cancelFutureSessions) sessionChanges = await cancelFutureSessions(db, id, input.origin);
    if (input.restoreSessions) sessionChanges = await restoreMissionSessions(db, id, input.origin);
    if (input.priority && input.priority !== task.priority) await writeAudit(db, id, "PRIORITY", { before: task.priority, after: input.priority }, input.origin);
    if (values.some(({ field }) => ["scheduledOn", "startsAt", "endsAt", "dueOn", "dueAt"].includes(field))) {
      const changed = values.filter(({ field }) => ["scheduledOn", "startsAt", "endsAt", "dueOn", "dueAt"].includes(field));
      await writeAudit(db, id, "RESCHEDULED", Object.fromEntries(changed.map(({ field, value }) => [field, { before: task[field], after: value }])), input.origin);
    }
    // Cancelling the last open subtask also closes the parent when at least one sibling is completed.
    if (statusChanged && (input.status === "COMPLETED" || input.status === "CANCELLED")) await maybeCompleteParent(db, input.parentId === undefined ? task.parentId : input.parentId, input.origin);
    // Switching the option on never completes silently: when every subtask is already completed the client asks first.
    if (input.autoCompleteChildren === true && !task.autoCompleteChildren) {
      const ready = await db.query(`select 1 from the_plan.tasks p where p.id=$1 and ${autoCompletable}`, [id]);
      if (ready.rowCount) return { ...await findTask(db, id), autoCompletionReady: true, ...(sessionChanges ? { sessionChanges } : {}) };
    }
    return sessionChanges ? { ...await findTask(db, id), sessionChanges } : findTask(db, id);
  }
}

const futureBlock = `(case when b.starts_at is not null then b.starts_at > now()
  else b.scheduled_date > (now() at time zone 'Europe/Rome')::date end)`;

/**
 * Sprint 05.7 · annulla (stato CANCELLED, mai eliminazione) le sessioni future ancora PLANNED della missione, nella stessa
 * transazione dell'annullamento. Sessioni passate, completate e occorrenze di ricorrenze restano invariate.
 * Ogni sessione riceve una voce di temporal_history con `before` completo e il motivo, che permette il ripristino.
 */
async function cancelFutureSessions(db: Queryable, taskId: string, origin = "local"): Promise<MissionSessionChanges> {
  const { rows } = await db.query<Record<string, unknown> & { id: string }>(`select b.* from the_plan.schedule_blocks b
    where b.task_id=$1 and b.status='PLANNED' and b.occurrence_key is null and ${futureBlock} order by b.id for update`, [taskId]);
  const recurring = await db.query<{ n: number }>(`select count(*)::int as n from the_plan.schedule_blocks b
    where b.task_id=$1 and b.status='PLANNED' and b.occurrence_key is not null and ${futureBlock}`, [taskId]);
  for (const block of rows) {
    await db.query("update the_plan.schedule_blocks set status='CANCELLED',version=version+1,updated_at=now() where id=$1", [block.id]);
    await db.query("insert into the_plan.temporal_history(target_id,kind,action,before,after) values($1,'schedule_blocks','CANCELLED',$2,$3)",
      [block.id, block, { reason: "mission_cancelled", taskId }]);
  }
  const changes: MissionSessionChanges = { cancelled: rows.map((row) => row.id), restored: [], skipped: [], recurringUntouched: recurring.rows[0]?.n ?? 0 };
  await writeAudit(db, taskId, "SESSIONS_CANCELLED", { sessionIds: changes.cancelled, recurringUntouched: changes.recurringUntouched }, origin);
  return changes;
}

/**
 * Sprint 05.7 · ripristina le sessioni annullate insieme alla missione (ultima voce di storico con motivo mission_cancelled),
 * solo se ancora future e senza conflitti: occorrenza o sessione legacy già occupata, sovrapposizione con sessioni o eventi.
 * Le sessioni in conflitto restano annullate e vengono indicate al proprietario.
 */
async function restoreMissionSessions(db: Queryable, taskId: string, origin = "local"): Promise<MissionSessionChanges> {
  const { rows } = await db.query<{ id: string; future: boolean; origin: string; occurrence_key: string | null; starts_at: Date | null; ends_at: Date | null }>(
    `select b.id,${futureBlock} as future,b.origin,b.occurrence_key,b.starts_at,b.ends_at from the_plan.schedule_blocks b
     where b.task_id=$1 and b.status='CANCELLED' and (select h.after->>'reason' from the_plan.temporal_history h
       where h.target_id=b.id order by h.created_at desc,h.id desc limit 1)='mission_cancelled'
     order by b.id for update`, [taskId]);
  const changes: MissionSessionChanges = { cancelled: [], restored: [], skipped: [], recurringUntouched: 0 };
  for (const block of rows) {
    if (!block.future) { changes.skipped.push({ id: block.id, reason: "past" }); continue; }
    if (block.occurrence_key && (await db.query("select 1 from the_plan.schedule_blocks where task_id=$1 and occurrence_key=$2 and status<>'CANCELLED'", [taskId, block.occurrence_key])).rowCount) {
      changes.skipped.push({ id: block.id, reason: "occurrence_taken" }); continue;
    }
    if (block.origin === "legacy" && (await db.query("select 1 from the_plan.schedule_blocks where task_id=$1 and origin='legacy' and status<>'CANCELLED'", [taskId])).rowCount) {
      changes.skipped.push({ id: block.id, reason: "legacy_taken" }); continue;
    }
    if (block.starts_at && block.ends_at) {
      const overlap = await db.query(`select 1 from the_plan.schedule_blocks where id<>$1 and status<>'CANCELLED' and starts_at < $3 and ends_at > $2
        union all select 1 from the_plan.calendar_events where status<>'CANCELLED' and occupancy<>'INFO' and starts_at < $3 and ends_at > $2 limit 1`, [block.id, block.starts_at, block.ends_at]);
      if (overlap.rowCount) { changes.skipped.push({ id: block.id, reason: "overlap" }); continue; }
    }
    await db.query("update the_plan.schedule_blocks set status='PLANNED',version=version+1,updated_at=now() where id=$1", [block.id]);
    await db.query("insert into the_plan.temporal_history(target_id,kind,action,after) values($1,'schedule_blocks','RESTORED',$2)", [block.id, { reason: "mission_restored", taskId }]);
    changes.restored.push(block.id);
  }
  await writeAudit(db, taskId, "SESSIONS_RESTORED", { restored: changes.restored, skipped: changes.skipped }, origin);
  return changes;
}

export function completeTaskBranch(pool: Pool, id: string, body: unknown) {
  const input = objectValue(body);
  const descendantIds = arrayValue(input.descendantIds, uuidValue, Number.MAX_SAFE_INTEGER);
  const version = input.version === undefined ? undefined : intValue(input.version, "versione", 1, 2147483647);
  if (descendantIds.includes(id)) invalid("La missione principale non va inclusa fra i discendenti.");
  return missionTransaction(pool, async (db) => {
    const root = await assertLiveTask(db, id);
    // Sprint 03.4.3 · the Mission Tree sends the version it showed; a newer one is a conflict, nothing is written.
    if (version !== undefined && root.version !== version) throw new MissionError(409, "L'attività è cambiata. Riaprila prima di salvare.", { code: "VERSION", current: root });
    const { rows } = await db.query<{ id: string }>(`with recursive branch as (
      select id,0 as depth from the_plan.tasks where id=$1 and deleted_at is null
      union all select t.id,b.depth+1 from the_plan.tasks t join branch b on t.parent_id=b.id
      where t.deleted_at is null and b.depth<12
    ) select id from branch`, [id]);
    const reachable = new Set(rows.map((row) => row.id));
    if (descendantIds.some((entry) => !reachable.has(entry))) invalid("Un discendente selezionato non appartiene alla missione.");
    const ids = [id, ...descendantIds];
    const recurring = await db.query(`select 1 from the_plan.recurrence_rules where task_id=any($1::uuid[]) and active limit 1`, [ids]);
    if (recurring.rowCount) throw new MissionError(409, "Questa selezione contiene una serie ricorrente. Completa le singole occorrenze dalla vista dedicata.");
    const blocked = await db.query(`select 1 from the_plan.task_dependencies d join the_plan.tasks dependency on dependency.id=d.dependency_id
      where d.task_id=any($1::uuid[]) and d.dependency_id <> all($1::uuid[])
      and (dependency.deleted_at is not null or dependency.status<>'COMPLETED') limit 1`, [ids]);
    if (blocked.rowCount) throw new MissionError(409, "Completa prima le dipendenze aperte o usa la modifica individuale con motivazione.");
    const updated = await db.query<{ id: string; parent_id: string | null }>(`update the_plan.tasks set status='COMPLETED',completed_at=now(),updated_at=now(),version=version+1
      where id=any($1::uuid[]) and deleted_at is null and status not in ('COMPLETED','CANCELLED') returning id,parent_id`, [ids]);
    for (const row of updated.rows) await writeAudit(db, row.id, "COMPLETED", { via: "selected-descendants", rootId: id });
    for (const row of updated.rows) await maybeCompleteParent(db, row.parent_id, undefined);
    return { task: await findTask(db, id), completedIds: updated.rows.map((row) => row.id) };
  });
}

export function toggleTrash(pool: Pool, id: string, deleted: boolean, scope?: "only" | "branch") {
  return missionTransaction(pool, async (db) => {
    const task = await findTask(db, id);
    if (Boolean(task.deletedAt) === deleted) return task;
    if (deleted) {
      const { rows } = await db.query<{ id: string }>(`with recursive branch as (
        select id,parent_id,0 as depth from the_plan.tasks where id=$1
        union all select t.id,t.parent_id,b.depth+1 from the_plan.tasks t join branch b on t.parent_id=b.id where b.depth<12
      ) select b.id from branch b join the_plan.tasks t on t.id=b.id where t.deleted_at is null`, [id]);
      const descendants = rows.map((row) => row.id).filter((entry) => entry !== id);
      if (descendants.length && !scope) throw new MissionError(409, `La missione ha ${descendants.length} discendenti. Scegli se staccare i figli o spostare l'intero ramo nel cestino.`);
      if (scope === "only") {
        await db.query(`update the_plan.tasks set parent_id=$2,updated_at=now(),version=version+1
          where parent_id=$1 and deleted_at is null`, [id, task.parentId]);
      }
      if (scope === "branch") {
        await db.query(`update the_plan.tasks set deleted_at=now(),updated_at=now(),version=version+1
          where id=any($1::uuid[])`, [rows.map((row) => row.id)]);
      } else {
        await db.query("update the_plan.tasks set deleted_at=now(),updated_at=now(),version=version+1 where id=$1", [id]);
      }
      await writeAudit(db, id, "TRASHED", { scope: scope ?? "only", descendants });
    } else {
      const { rows } = await db.query<{ changes: { scope?: string; descendants?: string[] } }>(`
        select changes from the_plan.activity_log where task_id=$1 and action='TRASHED'
        order by created_at desc,id desc limit 1`, [id]);
      const changes = rows[0]?.changes;
      if (scope === "branch" && changes?.scope === "branch" && changes.descendants?.length) {
        await db.query(`update the_plan.tasks set deleted_at=null,updated_at=now(),version=version+1
          where id=any($1::uuid[]) and deleted_at is not null`, [changes.descendants]);
      }
      if (scope === "branch" && changes?.scope === "only" && changes.descendants?.length) {
        // Re-attaching the children is a hierarchy move: it must not join a mission and its prerequisite.
        const { rows: returning } = await db.query<{ id: string }>(`select id from the_plan.tasks
          where id=any($1::uuid[]) and parent_id is not distinct from $2::uuid and deleted_at is null`, [changes.descendants, task.parentId]);
        for (const child of returning) await assertMoveKeepsDependencies(db, child.id, id);
        await db.query(`update the_plan.tasks set parent_id=$1,updated_at=now(),version=version+1
          where id=any($2::uuid[]) and parent_id is not distinct from $3::uuid and deleted_at is null`,
          [id, changes.descendants, task.parentId]);
      }
      await db.query("update the_plan.tasks set deleted_at=null,updated_at=now(),version=version+1 where id=$1", [id]);
      await writeAudit(db, id, "RESTORED", { scope: scope ?? "only" });
    }
    return findTask(db, id);
  });
}

/**
 * Sprint 09.1 · Riordino manuale delle sottomissioni figlie dello stesso padre.
 * - Conserva ID, collegamento al padre, stato, progresso, priorità, dipendenze e date.
 * - Se viene passato solo un sottoinsieme (es. filtro attivo o ramo caricato in parte), riordina solo le posizioni
 *   occupate da quelle sorelle senza perdere o spostare le sorelle nascoste.
 * - Verifica `expectedOrderToken` contro modifiche concorrenti tra due finestre (409 VERSION).
 */
export function reorderChildren(pool: Pool, parentId: string, body: unknown): Promise<ChildrenOrderResult> {
  const input = objectValue(body);
  const expectedOrderToken = input.expectedOrderToken === undefined || input.expectedOrderToken === null
    ? undefined
    : stringValue(input.expectedOrderToken, "token ordine", 200, true);
  const orderedIds = input.orderedIds === undefined
    ? undefined
    : arrayValue(input.orderedIds, uuidValue, 500);
  const moveRaw = input.move === undefined ? undefined : objectValue(input.move);
  if (!orderedIds && !moveRaw) invalid("Indica l'elenco ordinato oppure la mossa da eseguire.");
  if (orderedIds && moveRaw) invalid("Indica orderedIds oppure move, non entrambi.");

  let move: { taskId: string; direction?: "up" | "down"; beforeId?: string; afterId?: string; toIndex?: number } | undefined;
  if (moveRaw) {
    const taskId = uuidValue(moveRaw.taskId);
    const direction = moveRaw.direction === undefined ? undefined : choice(moveRaw.direction, ["up", "down"] as const, "direzione");
    const beforeId = moveRaw.beforeId === undefined ? undefined : uuidValue(moveRaw.beforeId);
    const afterId = moveRaw.afterId === undefined ? undefined : uuidValue(moveRaw.afterId);
    const toIndex = moveRaw.toIndex === undefined ? undefined : intValue(moveRaw.toIndex, "posizione", 0, 500);
    const modes = [direction !== undefined, beforeId !== undefined, afterId !== undefined, toIndex !== undefined].filter(Boolean).length;
    if (modes !== 1) invalid("Indica una sola modalità di spostamento (direction, beforeId, afterId o toIndex).");
    move = { taskId, direction, beforeId, afterId, toIndex };
  }
  if (orderedIds) {
    if (!orderedIds.length) invalid("L'elenco ordinato non può essere vuoto.");
    if (new Set(orderedIds).size !== orderedIds.length) invalid("L'elenco ordinato contiene sottomissioni duplicate.");
  }

  return missionTransaction(pool, async (db) => {
    await assertLiveTask(db, parentId);
    const { rows } = await db.query<{ id: string; sort_order: number }>(
      `select id, sort_order from the_plan.tasks
       where parent_id=$1 and deleted_at is null
       order by sort_order asc, created_at asc, id asc
       for update`,
      [parentId],
    );
    const currentToken = await childrenOrderToken(db, parentId);
    if (expectedOrderToken !== undefined && expectedOrderToken !== currentToken) {
      const children = await listTasks(db, { parentId, limit: 500, order: "manual" });
      throw new MissionError(409, "L'ordine delle sottomissioni è cambiato in un'altra finestra. Ricarica la lista prima di riordinare.", {
        code: "VERSION",
        currentOrderToken: currentToken,
        children,
      });
    }
    const fullIds = rows.map((row) => row.id);
    const fullSet = new Set(fullIds);
    const currentSort = new Map(rows.map((row) => [row.id, row.sort_order]));
    let nextOrder = [...fullIds];

    if (orderedIds) {
      for (const childId of orderedIds) {
        if (!fullSet.has(childId)) invalid("Una sottomissione indicata non appartiene a questa missione padre.");
      }
      // Preserva le sorelle non presenti nel sottoinsieme nelle loro posizioni relative.
      const subset = new Set(orderedIds);
      const slots: number[] = [];
      fullIds.forEach((id, idx) => { if (subset.has(id)) slots.push(idx); });
      slots.forEach((slotIdx, k) => { nextOrder[slotIdx] = orderedIds[k]!; });
    } else if (move) {
      const fromIndex = fullIds.indexOf(move.taskId);
      if (fromIndex < 0) invalid("La sottomissione da spostare non appartiene a questa missione padre.");
      if (move.direction === "up") {
        if (fromIndex > 0) {
          nextOrder = [...fullIds];
          const [item] = nextOrder.splice(fromIndex, 1);
          nextOrder.splice(fromIndex - 1, 0, item!);
        }
      } else if (move.direction === "down") {
        if (fromIndex < fullIds.length - 1) {
          nextOrder = [...fullIds];
          const [item] = nextOrder.splice(fromIndex, 1);
          nextOrder.splice(fromIndex + 1, 0, item!);
        }
      } else if (move.beforeId) {
        if (move.beforeId === move.taskId) invalid("Impossibile spostare una sottomissione prima di sé stessa.");
        if (!fullSet.has(move.beforeId)) invalid("La sottomissione di riferimento non appartiene a questa missione padre.");
        nextOrder = fullIds.filter((id) => id !== move.taskId);
        const targetIndex = nextOrder.indexOf(move.beforeId);
        nextOrder.splice(targetIndex, 0, move.taskId);
      } else if (move.afterId) {
        if (move.afterId === move.taskId) invalid("Impossibile spostare una sottomissione dopo sé stessa.");
        if (!fullSet.has(move.afterId)) invalid("La sottomissione di riferimento non appartiene a questa missione padre.");
        nextOrder = fullIds.filter((id) => id !== move.taskId);
        const targetIndex = nextOrder.indexOf(move.afterId);
        nextOrder.splice(targetIndex + 1, 0, move.taskId);
      } else if (move.toIndex !== undefined) {
        const clamped = Math.max(0, Math.min(fullIds.length - 1, move.toIndex));
        nextOrder = fullIds.filter((id) => id !== move.taskId);
        nextOrder.splice(clamped, 0, move.taskId);
      }
    }

    let changed = 0;
    for (let idx = 0; idx < nextOrder.length; idx++) {
      const childId = nextOrder[idx]!;
      const targetSort = (idx + 1) * 10;
      if (currentSort.get(childId) !== targetSort) {
        await db.query(
          "update the_plan.tasks set sort_order=$2, updated_at=now(), version=version+1 where id=$1",
          [childId, targetSort],
        );
        changed++;
      }
    }
    if (changed > 0) {
      await writeAudit(db, parentId, "CHILDREN_REORDERED", { count: nextOrder.length, changed, order: nextOrder });
    }
    const children = await listTasks(db, { parentId, limit: 500, order: "manual" });
    const nextToken = await childrenOrderToken(db, parentId);
    return { children, childrenOrderToken: nextToken };
  });
}
