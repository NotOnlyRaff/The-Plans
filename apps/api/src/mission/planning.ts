import {createHash} from "node:crypto";
import type {TemporalInput,TimePreference,PlanningSuggestion} from "@the-plan/contracts";
import type {Queryable} from "./db.js";
import {calendarRows} from "./temporalStore.js";
import {listTasks} from "./taskRead.js";
import {romeDate,romeOccurrenceInstant} from "./recurrence.js";
import {MissionError} from "./db.js";
export type {TimePreference};
export function plusDay(date:string,n:number){const d=new Date(date+"T12:00Z");d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10);}
export function expandPreferences(prefs:TimePreference[],from:string,to:string){
 const entries:{date:string;start:string;end:string;kind:TimePreference["kind"];title:string}[]=[];
 for(let day=from;day<to;day=plusDay(day,1)){
  const weekday=((new Date(day+"T12:00Z").getUTCDay()+6)%7)+1;
  for(const kind of ["AVAILABLE","UNAVAILABLE","REST","FIXED"] as const){
   const dated=prefs.filter(p=>p.date===day&&p.kind===kind);
   const rows=dated.length?dated:prefs.filter(p=>!p.date&&p.weekday===weekday&&p.kind===kind);
   for(const p of rows) entries.push({date:day,start:romeOccurrenceInstant(day,p.start.slice(0,5)),end:romeOccurrenceInstant(day,p.end.slice(0,5)),kind,title:p.title});
  }
 }
 return entries;
}
export function freeSlots(available:{start:string;end:string}[],occupied:{start:string;end:string}[]){
 const result:{start:number;end:number}[]=[];
 for(const a of available){
  let slots=[{start:Date.parse(a.start),end:Date.parse(a.end)}];
  for(const b of occupied) slots=slots.flatMap(s=>{
   const start=Date.parse(b.start),end=Date.parse(b.end);
   if(end<=s.start||start>=s.end)return [s];
   return [...(start>s.start?[{start:s.start,end:start}]:[]),...(end<s.end?[{start:end,end:s.end}]:[])];
  });
  result.push(...slots);
 }
 const merged:{start:number;end:number}[]=[];
 for(const slot of result.sort((a,b)=>a.start-b.start)){const last=merged.at(-1);if(last&&slot.start<=last.end)last.end=Math.max(last.end,slot.end);else merged.push({...slot});}
 return merged;
}
export function dailyLoad(busy:{start:string;end:string}[],from:string,to:string){
 const result=new Map<string,number>();
 const merged=freeSlots(busy,[]);
 for(let date=from;date<to;date=plusDay(date,1)){
  const start=Date.parse(romeOccurrenceInstant(date,"00:00")),end=Date.parse(romeOccurrenceInstant(plusDay(date,1),"00:00"));
  result.set(date,merged.reduce((n,r)=>n+Math.max(0,Math.min(end,r.end)-Math.max(start,r.start))/60000,0));
 }
 return result;
}
export function allocate(source:{start:number;end:number}[],duration:number,pause:number,lower:number,upper:number,dayLoad:Map<string,number>,cap:number|null,split:boolean){
 const slots=source.map(s=>({...s})),load=new Map(dayLoad),chunks:{start:number;end:number}[]=[];
 let remaining=duration;
 while(remaining>0){
  const options=slots.map((slot,i)=>{
   const start=Math.max(slot.start,lower),date=romeDate(new Date(start));
   const room=Math.max(0,Math.min(slot.end,upper)-start);
   const capacity=Math.min(room,cap==null?Infinity:Math.max(0,cap-(load.get(date)??0))*60000);
   return {i,start,date,capacity};
  }).filter(s=>s.capacity>0&&(split||s.capacity>=remaining)).sort((a,b)=>(load.get(a.date)??0)-(load.get(b.date)??0)||a.start-b.start);
  const choice=options[0];if(!choice)return null;
  const amount=Math.min(remaining,choice.capacity);
  chunks.push({start:choice.start,end:choice.start+amount});
  slots[choice.i]!.start=choice.start+amount+pause*60000;
  load.set(choice.date,(load.get(choice.date)??0)+amount/60000);
  remaining-=amount;
 }
 return {slots,load,chunks};
}
export async function planContext(db:Queryable,from:string,to:string,rescheduleId?:string){
 const calendar=await calendarRows(db,from,to,null);
 const prefs=(await db.query<TimePreference>('select id,date::text,weekday,kind,title,left("start"::text,5) as start,left("end"::text,5) as end,version from the_plan.time_preferences order by id')).rows;
 const routine=expandPreferences(prefs,from,to);
 const moving=rescheduleId?(await db.query("select * from the_plan.schedule_blocks where id=$1 and status='PLANNED'",[rescheduleId])).rows[0]:null;
 if(rescheduleId&&!moving)throw new MissionError(409,"La sessione non è più disponibile.");
 const allocations=(await db.query(`with grouped as (
  select task_id,bool_or(starts_at is null or ends_at is null) as unknown,
   range_agg(tstzrange(starts_at,ends_at,'[)')) filter(where starts_at is not null and ends_at is not null) as ranges
  from the_plan.schedule_blocks where status<>'CANCELLED' group by task_id)
  select task_id,unknown,coalesce((select sum(extract(epoch from upper(r)-lower(r)))/60 from unnest(g.ranges) r),0)::float8 as minutes from grouped g order by task_id`)).rows;
 const tasks=[];
 for(let offset=0;;offset+=100){const rows=await listTasks(db,{active:true,limit:100,offset,order:"importanza"});tasks.push(...rows);if(rows.length<100)break;}
 const dependencies=(await db.query("select d.task_id,d.dependency_id,t.status,t.deleted_at from the_plan.task_dependencies d join the_plan.tasks t on t.id=d.dependency_id order by d.task_id,d.dependency_id")).rows;
 const recurring=(await db.query("select task_id from the_plan.recurrence_rules where active order by task_id")).rows.map(r=>r.task_id as string);
 const snapshot=createHash("sha256").update(JSON.stringify({calendar,prefs,tasks:tasks.map(t=>[t.id,t.version]),dependencies,recurring,moving,allocations})).digest("hex");
 return {calendar,routine,tasks,dependencies,recurring,moving,allocations,snapshot};
}
type Context=Awaited<ReturnType<typeof planContext>>;
export function occupiedSlots(context:Context){
 const occupied=[...context.calendar.blocks.filter(b=>b.id!==context.moving?.id),...context.calendar.events.filter(e=>e.occupancy!=="INFO")].flatMap(b=>{
  if(b.startsAt) return [{start:String(b.startsAt),end:b.endsAt?String(b.endsAt):romeOccurrenceInstant(plusDay(romeDate(new Date(b.startsAt)),1),"00:00")}];
  if(b.allDay&&b.date) return [{start:romeOccurrenceInstant(b.date,"00:00"),end:romeOccurrenceInstant(plusDay(b.endDate??b.date,1),"00:00")}];
  return [];
 });
 occupied.push(...context.routine.filter(r=>r.kind!=="AVAILABLE"));
 for(const o of context.calendar.occurrences){
  if(o.status==="skipped"||context.calendar.blocks.some(b=>b.taskId===o.taskId&&b.occurrenceKey===o.key))continue;
  const minutes=context.tasks.find(t=>t.id===o.taskId)?.estimatedMinutes;
  if(o.scheduledAt&&minutes)occupied.push({start:o.scheduledAt,end:new Date(Date.parse(o.scheduledAt)+minutes*60000).toISOString()});
  else if(o.scheduledAt)occupied.push({start:o.scheduledAt,end:romeOccurrenceInstant(plusDay(o.scheduledDate!,1),"00:00")});
 }
 return occupied;
}
export async function propose(db:Queryable,from:string,to:string,taskId?:string,pause=15,split=false,maxDailyMinutes:number|null=null,rescheduleId?:string){
 const context=await planContext(db,from,to,rescheduleId);
 const blocked=occupiedSlots(context);
 if(context.moving?.starts_at&&context.moving?.ends_at)blocked.push({start:context.moving.starts_at.toISOString(),end:context.moving.ends_at.toISOString()});
 const slots=freeSlots(context.routine.filter(r=>r.kind==="AVAILABLE"),blocked);
 const load=dailyLoad(context.calendar.busyIntervals.filter(b=>b.id!==context.moving?.id).map(b=>({start:String(b.startsAt),end:String(b.endsAt)})).concat(context.routine.filter(r=>r.kind==="FIXED")),from,to);
 const suggestions:PlanningSuggestion[]=[];
 const excluded:{taskId:string;title:string;reason:string}[]=[];
 for(const t of context.tasks.filter(t=>context.moving?t.id===context.moving.task_id:!taskId||t.id===taskId)){
  let reason="";
  if(["WAITING","BLOCKED"].includes(t.status))reason="Missione in attesa o bloccata";
  else if(context.dependencies.some(d=>d.task_id===t.id&&(d.status!=="COMPLETED"||d.deleted_at)))reason="Prerequisiti aperti";
  else if(!t.estimatedMinutes&&!(context.moving?.starts_at&&context.moving?.ends_at))reason="Durata mancante";
  const scheduled=context.calendar.blocks.filter(b=>b.taskId===t.id);
  const target=context.calendar.occurrences.filter(o=>o.taskId===t.id&&o.kind==="weekly-target");
  if(!reason&&!context.moving&&!target.length&&context.recurring.includes(t.id))reason="Serie ricorrente: gestisci le singole occorrenze del periodo";
  const allocated=context.allocations.find(a=>a.task_id===t.id);
  if(!reason&&!context.moving&&!target.length&&allocated?.unknown)reason="Sessioni senza durata: assegna gli orari prima di proporre altre sessioni";
  if(!reason&&!context.moving&&!target.length&&Number(allocated?.minutes??0)>=t.estimatedMinutes!)reason="Missione già sufficientemente pianificata";
  if(!reason&&context.moving?.flexibility==="FIXED")reason="Impegno fisso: modificalo esplicitamente dal calendario";
  if(!reason&&context.moving?.occurrence_key&&!context.calendar.occurrences.some(o=>o.taskId===t.id&&o.key===context.moving.occurrence_key))reason="Scegli un periodo che comprenda la settimana dell’occorrenza";
  if(reason){excluded.push({taskId:t.id,title:t.title,reason});continue;}
  const candidates=context.moving?.occurrence_key?[context.calendar.occurrences.find(o=>o.taskId===t.id&&o.key===context.moving.occurrence_key)]:target.length?target.filter(o=>o.status==="pending"&&!o.scheduledDate&&!scheduled.some(b=>b.occurrenceKey===o.key)):[undefined];
  for(const occurrence of candidates){
   const remaining=context.moving?.starts_at&&context.moving?.ends_at?+new Date(context.moving.ends_at)-+new Date(context.moving.starts_at):
    Math.max(0,t.estimatedMinutes!-(target.length||context.moving?0:Number(allocated?.minutes??0)))*60000;
   const lower=Math.max(Math.ceil(Date.now()/60000)*60000,occurrence?.kind==="weekly-target"?Date.parse(romeOccurrenceInstant(occurrence.windowStart!,"00:00")):0);
   let upper=occurrence?.kind==="weekly-target"?Date.parse(romeOccurrenceInstant(plusDay(occurrence.windowEnd!,1),"00:00")):Infinity;
   // An overdue task stays editable manually; the planner does not invent a future deadline.
   if(t.dueOn)upper=Math.min(upper,Date.parse(romeOccurrenceInstant(plusDay(t.dueOn,1),"00:00")));
   if(t.dueAt)upper=Math.min(upper,Date.parse(String(t.dueAt)));
   const choice=allocate(slots,remaining,pause,lower,upper,load,maxDailyMinutes,split&&!occurrence&&!context.moving);
   if(!choice){
    excluded.push({taskId:t.id,title:t.title,reason:slots.length?"Nessun intervallo compatibile con durata, scadenza, frequenza e carico":"Disponibilità assente"});continue;
   }
   for(let i=0;i<slots.length;i++)slots[i]!.start=choice.slots[i]!.start;
   load.clear();for(const [date,value] of choice.load)load.set(date,value);
   for(const chunk of choice.chunks)suggestions.push({taskId:t.id,title:t.title,startsAt:new Date(chunk.start).toISOString(),endsAt:new Date(chunk.end).toISOString(),...(occurrence?{occurrenceKey:occurrence.key}:{}),...(context.moving?{blockId:context.moving.id,version:context.moving.version}:{}),
    reason:`Importanza ${t.importance??"non indicata"} · priorità ${t.priority} · ${occurrence?"frequenza settimanale residua":"durata e disponibilità compatibili"}${t.dueOn||t.dueAt?" · entro la scadenza":""}`});
  }
 }
 return {from,to,pause,maxDailyMinutes,rescheduleId,snapshot:context.snapshot,suggestions,excluded};
}
export async function validateProposal(db:Queryable,body:{from:string;to:string;snapshot:string;items:TemporalInput[];maxDailyMinutes?:number|null;rescheduleId?:string}){
 const context=await planContext(db,body.from,body.to,body.rescheduleId);
 if(context.snapshot!==body.snapshot)throw new MissionError(409,"La proposta è obsoleta. Rigenera con i dati aggiornati.",{code:"VERSION"});
 const occupied=occupiedSlots(context);
 const slots=freeSlots(context.routine.filter(r=>r.kind==="AVAILABLE"),occupied);
 for(const item of body.items){
  const task=context.tasks.find(t=>t.id===item.taskId);
  if(!task||!["TODO","IN_PROGRESS"].includes(task.status)||context.dependencies.some(d=>d.task_id===task.id&&(d.status!=="COMPLETED"||d.deleted_at)))throw new MissionError(409,"Missione non più pianificabile.");
  if(!item.startsAt||!item.endsAt)throw new MissionError(400,"La proposta richiede un intervallo.");
  const start=Date.parse(item.startsAt),end=Date.parse(item.endsAt);
  if(start<Date.now())throw new MissionError(409,"L’orario della proposta è trascorso. Rigenera la proposta.");
  if(context.moving&&(context.moving.task_id!==item.taskId||context.moving.flexibility==="FIXED"||(context.moving.occurrence_key??null)!==(item.occurrenceKey??null)))throw new MissionError(409,"La sessione non può essere ripianificata automaticamente.");
  if(task.dueOn&&end>Date.parse(romeOccurrenceInstant(plusDay(task.dueOn,1),"00:00")) || task.dueAt&&end>Date.parse(String(task.dueAt)))throw new MissionError(409,"La proposta supera la scadenza.");
  if(item.occurrenceKey){
   const o=context.calendar.occurrences.find(o=>o.taskId===task.id&&o.key===item.occurrenceKey);
   if(!o||o.status!=="pending"||(!context.moving&&(o.scheduledDate||context.calendar.blocks.some(b=>b.taskId===task.id&&b.occurrenceKey===o.key))))throw new MissionError(409,"Occorrenza già organizzata o completata.");
   if(o.windowStart&&(start<Date.parse(romeOccurrenceInstant(o.windowStart,"00:00"))||end>Date.parse(romeOccurrenceInstant(plusDay(o.windowEnd!,1),"00:00"))))throw new MissionError(409,"Sessione fuori dalla settimana della frequenza.");
  }else if(!context.moving&&context.recurring.includes(task.id))throw new MissionError(409,"La serie richiede una specifica occorrenza.");

  if(!slots.some(s=>s.start<=start&&s.end>=end))throw new MissionError(409,"La proposta non rispetta la disponibilità.");
  if(occupied.some(o=>Date.parse(o.start)<end&&Date.parse(o.end)>start))throw new MissionError(409,"Sovrapposizione nella proposta.");
  occupied.push({start:item.startsAt,end:item.endsAt});
  if(body.maxDailyMinutes!=null){
   const work=context.calendar.busyIntervals.filter(b=>b.id!==context.moving?.id).map(b=>({start:String(b.startsAt),end:String(b.endsAt)})).concat(context.routine.filter(r=>r.kind==="FIXED"));
   work.push(...body.items.slice(0,body.items.indexOf(item)+1).map(i=>({start:i.startsAt!,end:i.endsAt!})));
   if([...dailyLoad(work,body.from,body.to).values()].some(minutes=>minutes>body.maxDailyMinutes!))throw new MissionError(409,"La proposta supera il limite giornaliero richiesto.");
  }
 }
}
