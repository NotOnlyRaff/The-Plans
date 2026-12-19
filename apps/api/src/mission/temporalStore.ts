import type { TemporalInput } from "@the-plan/contracts";
import type { Queryable } from "./db.js";
import { MissionError, writeAudit } from "./db.js";
import { getRuleState, getSegments, listActiveChildSteps, listExceptions, listOccurrences, listStoredStepsForKeys, patchOccurrence } from "./recurrenceRoutes.js";
import { expandSeries, findSeriesOccurrence, occurrenceKey, romeDate, romeOccurrenceInstant, previousDay } from "./recurrence.js";
import { dateValue, instantValue } from "./validation.js";

const nextDay=(date:string)=>{const d=new Date(date+"T12:00Z");d.setUTCDate(d.getUTCDate()+1);return d.toISOString().slice(0,10);};

export const membership = `select id,area_id from the_plan.tasks where area_id is not null
 union select task_id,area_id from the_plan.task_areas
 union select t.id,p.area_id from the_plan.tasks t join the_plan.project_areas p on p.project_id=t.project_id
 union select t.id,g.area_id from the_plan.tasks t join the_plan.goal_areas g on g.goal_id=t.goal_id
 union select t.id,s.area_id from the_plan.tasks t join the_plan.topics s on s.id=t.topic_id`;

export function calendarBounds(from: unknown, to: unknown) {
  const civil = typeof from === "string" && from.length === 10 && typeof to === "string" && to.length === 10;
  const start = civil ? dateValue(from) : instantValue(from);
  const end = civil ? dateValue(to) : instantValue(to);
  if (end <= start || Date.parse(end) - Date.parse(start) > 366 * 86400000) throw new MissionError(400, "Indica un periodo crescente entro 366 giorni.");
  return { start, end };
}

export const temporalColumns = `b.id,b.task_id as "taskId",b.starts_at as "startsAt",b.ends_at as "endsAt",
 b.scheduled_date::text as date,b.end_date::text as "endDate",b.all_day as "allDay",
 b.flexibility,b.status,b.version,b.origin`;

/** Sprint 09.3 · `sessions` aggiunge a ogni seduta stato e progresso della singola data (come il Dossier); `now` fissa l'orologio. */
export interface CalendarOptions { now?: Date; sessions?: boolean }

export async function calendarRows(db: Queryable, start: string, end: string, area: string | null, taskId: string | null = null, options: CalendarOptions = {}) {
  const overlap = `((b.starts_at < $2::timestamptz and coalesce(b.ends_at,b.starts_at + interval '1 minute') > $1::timestamptz)
    or (b.scheduled_date <= (($2::timestamptz-interval '1 microsecond') at time zone 'Europe/Rome')::date
      and coalesce(b.end_date,b.scheduled_date) >= ($1::timestamptz at time zone 'Europe/Rome')::date))`;
  const zone = (value: string) => value.length === 10 ? value + "T00:00:00 Europe/Rome" : value;
  const args = [zone(start), zone(end), area, taskId];
  const fromDay=start.length===10?start:romeDate(new Date(start));
  const lastDay=end.length===10?previousDay(end):romeDate(new Date(Date.parse(end)-1));
  const untilDay=nextDay(lastDay);
  const blocks = await db.query(`with membership as (${membership}) select ${temporalColumns},
    b.occurrence_key as "occurrenceKey",t.title as "taskTitle",t.status as "taskStatus",t.area_id as "areaId",t.estimated_minutes as "estimatedMinutes"
    from the_plan.schedule_blocks b join the_plan.tasks t on t.id=b.task_id
    where ${overlap} and b.status <> 'CANCELLED' and t.deleted_at is null
    and ($3::text is null or exists(select 1 from membership m where m.id=t.id and m.area_id=$3))
    and ($4::uuid is null or t.id=$4) order by b.starts_at,b.scheduled_date,b.id`, args);
  const events = await db.query(`with membership as (${membership}) select ${temporalColumns},b.occupancy,b.title,b.notes,
    b.project_id as "projectId",b.area_id as "areaId" from the_plan.calendar_events b
    where ${overlap} and b.status <> 'CANCELLED'
    and ($3::text is null or b.area_id=$3 or exists(select 1 from membership m where m.id=b.task_id and m.area_id=$3)
      or exists(select 1 from the_plan.project_areas p where p.project_id=b.project_id and p.area_id=$3))
    and ($4::uuid is null or b.task_id=$4) order by b.starts_at,b.scheduled_date,b.id`, args);

  const rules = await db.query(`with membership as (${membership}) select distinct t.id,t.title,t.status,t.area_id,t.estimated_minutes
    from the_plan.tasks t where t.deleted_at is null
    and ($2::text is null or exists(select 1 from membership m where m.id=t.id and m.area_id=$2))
    and ($3::uuid is null or t.id=$3) and (exists(select 1 from the_plan.recurrence_rules r where r.task_id=t.id and r.active)
      or exists(select 1 from the_plan.recurrence_rule_segments r where r.task_id=t.id and r.active and r.valid_until >= $1::date and (r.valid_from is null or r.valid_from < $4::date))
      or exists(select 1 from the_plan.recurrence_exceptions x where x.task_id=t.id and
        (x.original_date between $1::date and $4::date or x.scheduled_date between $1::date and $4::date)))
    order by t.id`, [fromDay,area,taskId,untilDay]);
  const occurrences = [];
  // Sprint 06.0 · una missione annullata non genera impegni futuri; storico e sessioni già pianificate restano.
  const now=options.now??new Date();
  const today=romeDate(now);
  const cancelled=new Set(rules.rows.filter(t=>t.status==="CANCELLED").map(t=>t.id));
  for (const t of rules.rows) {
    const state = await getRuleState(db,t.id);
    const segments=await getSegments(db,t.id,state),exceptions=await listExceptions(db,t.id,fromDay,lastDay);
    const hydration=options.sessions?{liveChildren:await listActiveChildSteps(db,t.id),
      storedStepsByKey:await listStoredStepsForKeys(db,t.id,[...new Set([...expandSeries(segments,fromDay,lastDay).map(s=>s.key),...exceptions.map(e=>e.key)])])}:undefined;
    const seeds = listOccurrences(segments,exceptions,fromDay,lastDay,now,hydration).map(entry=>{const copy={...entry};delete copy.steps;return copy;});
    for (const entry of seeds) if (!(cancelled.has(t.id)&&entry.status==="pending"&&(entry.scheduledDate??entry.windowEnd!)>=today) && (entry.scheduledDate??entry.windowStart!)<untilDay) occurrences.push({...entry,taskId:t.id,taskTitle:t.title,areaId:t.area_id,estimatedMinutes:t.estimated_minutes});
  }
  const deadlines = await db.query(`with membership as (${membership}) select t.id,t.title,t.area_id as "areaId",
    t.due_on::text as "dueOn",t.due_at as "dueAt",t.status from the_plan.tasks t where t.deleted_at is null and t.status<>'CANCELLED'
    and (t.due_on >= $1::date and t.due_on < $2::date or t.due_at >= $1::date at time zone 'Europe/Rome' and t.due_at < $2::date at time zone 'Europe/Rome')
    and ($3::text is null or exists(select 1 from membership m where m.id=t.id and m.area_id=$3))
    and ($4::uuid is null or t.id=$4) order by t.due_on,t.due_at,t.id`,[fromDay,untilDay,area,taskId]);
  const occupied = [...blocks.rows,...events.rows.filter(e=>e.occupancy==="BUSY")].flatMap(r=>{
    if(r.startsAt&&r.endsAt)return [{id:r.id,startsAt:r.startsAt,endsAt:r.endsAt}];
    if(r.allDay&&r.date)return [{id:r.id,startsAt:romeOccurrenceInstant(r.date,"00:00"),endsAt:romeOccurrenceInstant(nextDay(r.endDate??r.date),"00:00")}];
    return [];
  });
  const durationRows=rules.rows.length?(await db.query("select id,estimated_minutes from the_plan.tasks where id=any($1::uuid[])",[rules.rows.map(t=>t.id)])).rows:[];
  for(const o of occurrences){
    if(o.status==="skipped"||blocks.rows.some(b=>b.taskId===o.taskId&&b.occurrenceKey===o.key))continue;
    const minutes=durationRows.find(t=>t.id===o.taskId)?.estimated_minutes;
    if(o.scheduledAt&&minutes)occupied.push({id:o.taskId+":"+o.key,startsAt:o.scheduledAt,endsAt:new Date(Date.parse(o.scheduledAt)+minutes*60000).toISOString()});
  }
  occupied.sort((a,b)=>+new Date(a.startsAt)-+new Date(b.startsAt));
  const conflicts: { first: string; second: string }[] = [];
  for (let i=0;i<occupied.length;i++) for (let j=i+1;j<occupied.length;j++) {
    if (+new Date(occupied[j]!.startsAt) >= +new Date(occupied[i]!.endsAt)) break;
    conflicts.push({ first: occupied[i]!.id, second: occupied[j]!.id });
  }
  const merged:{start:number;end:number}[]=[];
  const fromInstant=Date.parse(start.length===10?romeOccurrenceInstant(start,"00:00"):start);
  const toInstant=Date.parse(end.length===10?romeOccurrenceInstant(end,"00:00"):end);
  for(const item of occupied) {
    const interval={start:Math.max(fromInstant,+new Date(item.startsAt)),end:Math.min(toInstant,+new Date(item.endsAt))};
    const last=merged.at(-1);
    if(last&&interval.start<=last.end)last.end=Math.max(last.end,interval.end);else merged.push(interval);
  }
  const groups=new Map<string,typeof occurrences>();
  for(const o of occurrences)if(o.kind==="weekly-target"&&!(cancelled.has(o.taskId)&&o.windowEnd!>=today)){
    const key=o.taskId+o.windowStart;
    const group=groups.get(key)??[];group.push(o);groups.set(key,group);
  }
  const frequencies=[...groups.values()].map(g=>{
    const completed=g.filter(o=>o.status==="completed").length;
    const planned=g.filter(o=>o.status==="pending"&&(o.scheduledDate||blocks.rows.some(b=>b.taskId===o.taskId&&b.occurrenceKey===o.key))).length;
    return {taskId:g[0]!.taskId,title:g[0]!.taskTitle,windowStart:g[0]!.windowStart!,windowEnd:g[0]!.windowEnd!,required:g.length,completed,planned,unplanned:g.length-completed-planned};
  });
  return { blocks: blocks.rows, events: events.rows, conflicts, occurrences, deadlines:deadlines.rows,frequencies,busyIntervals:occupied,occupiedMinutes:Math.round(merged.reduce((n,r)=>n+Math.max(0,r.end-r.start),0)/60000) };
}

export async function writeTemporal(db: Queryable, event: boolean, value: TemporalInput, id?: string, origin="manual") {
  const table = event ? "calendar_events" : "schedule_blocks";
  let before;
  if (id) {
    before = (await db.query(`select * from the_plan.${table} where id=$1 for update`,[id])).rows[0];
    if (!before) throw new MissionError(404, "Pianificazione non trovata.");
    if (value.version !== before.version) throw new MissionError(409, "La pianificazione è cambiata. Le modifiche inserite sono conservate.", { code:"VERSION", current: before });
  }
  if (value.taskId) {
    const task = (await db.query("select id,deleted_at from the_plan.tasks where id=$1 for update",[value.taskId])).rows[0];
    if (!task || task.deleted_at) throw new MissionError(400,"La missione collegata non è disponibile.");
  }
  if (value.occurrenceKey) {
    const state = await getRuleState(db,value.taskId!);
    const key = occurrenceKey(value.occurrenceKey);
    const segments = await getSegments(db,value.taskId!,state);
    const prior=(await db.query("select 1 from the_plan.recurrence_exceptions where task_id=$1 and occurrence_key=$2",[value.taskId,key])).rowCount;
    if (!findSeriesOccurrence(segments,key) && !prior) throw new MissionError(400,"Occorrenza non disponibile.");
  }
  if (value.occurrenceKey && value.status!=="CANCELLED") {
    const duplicate=await db.query("select id from the_plan.schedule_blocks where task_id=$1 and occurrence_key=$2 and status<>'CANCELLED' and ($3::uuid is null or id<>$3)",[value.taskId,value.occurrenceKey,id??null]);
    if (duplicate.rowCount) throw new MissionError(409,"Questa occorrenza è già pianificata. Modifica la sessione esistente.");
    await patchOccurrence(db,value.taskId!,value.occurrenceKey,{
      scheduledDate:value.date??romeDate(new Date(value.startsAt!)),
      scheduledTime:value.startsAt ? new Intl.DateTimeFormat("it-IT",{hour:"2-digit",minute:"2-digit",timeZone:"Europe/Rome"}).format(new Date(value.startsAt)):null,
      ...(!before || value.status!==before.status ? {status:value.status==="COMPLETED"?"completed" as const:"pending" as const}:{}),
    },value.occurrenceVersion,false);
  }
  const columns: Record<string, unknown> = {
    origin:before?.origin??origin,task_id:value.taskId, ...(!event ? {occurrence_key:value.occurrenceKey??null}:{}), starts_at:value.startsAt, ends_at:value.endsAt, scheduled_date:value.date,
    end_date:value.endDate,all_day:value.allDay,flexibility:value.flexibility,status:value.status,
    ...(event ? {title:value.title,notes:value.notes,project_id:value.projectId,area_id:value.areaId,occupancy:value.occupancy??"BUSY"} : {}),
  };
  const names = Object.keys(columns);
  const args = Object.values(columns);
  const result = id
    ? await db.query(`update the_plan.${table} set ${names.map((n,i)=>n+"=$"+(i+1)).join(",")},
        version=version+1,updated_at=now() where id=$${args.length+1} returning id,version`,[...args,id])
    : await db.query(`insert into the_plan.${table}(${names.join(",")}) values(${args.map((_,i)=>"$"+(i+1)).join(",")}) returning id,version`,args);
  await db.query("insert into the_plan.temporal_history(target_id,kind,action,before,after) values($1,$2,$3,$4,$5)",[result.rows[0].id,table,id?"UPDATED":"CREATED",before??null,columns]);
  const affected = new Set([value.taskId,before?.task_id].filter(Boolean));
  for (const taskId of affected) {
    await db.query("update the_plan.tasks set version=version+1,updated_at=now() where id=$1",[taskId]);
    await writeAudit(db,taskId,event ? "EVENT_UPDATED" : "SCHEDULE_UPDATED",{id:result.rows[0].id,before,after:columns});
  }
  return result.rows[0];
}

/** Old mission clients edit only their compatibility block, leaving all other sessions intact. */
export async function writeLegacySchedule(db: Queryable, taskId: string, input: { scheduledOn?: string | null; startsAt?: string | null; endsAt?: string | null }) {
  if (!["scheduledOn","startsAt","endsAt"].some((key)=>Object.hasOwn(input,key))) return;
  const old = (await db.query("select * from the_plan.schedule_blocks where task_id=$1 and origin='legacy' and status <> 'CANCELLED' for update",[taskId])).rows[0];
  const date = input.scheduledOn === undefined ? old?.scheduled_date ?? null : input.scheduledOn;
  const startsAt = input.startsAt === undefined ? old?.starts_at ?? null : input.startsAt;
  const endsAt = input.endsAt === undefined ? old?.ends_at ?? null : input.endsAt;
  if (old) await db.query("update the_plan.schedule_blocks set status='CANCELLED',version=version+1,updated_at=now() where id=$1",[old.id]);
  if (date || startsAt) await db.query(`insert into the_plan.schedule_blocks(task_id,scheduled_date,starts_at,ends_at,origin)
    values($1,$2,$3,$4,'legacy')`,[taskId,date,startsAt,endsAt]);
}
