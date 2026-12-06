import type {FastifyInstance} from "fastify";
import type {Pool} from "pg";
import {verifyDemoDatabase} from "./guard.js";
import {romeDate,romeOccurrenceInstant} from "../../src/mission/recurrence.js";
import {plusDay} from "../../src/mission/planning.js";
/** Additive extension: each example is recorded separately, so a later run preserves user edits. */
export async function seedTemporalDemo(app:FastifyInstance,pool:Pool){
 await verifyDemoDatabase(pool,"ThePlanDemo");
 // Sprint 06.0 · la «Giornata libera» già creata diventa riposo protetto, solo se mai modificata a mano.
 await pool.query(`update the_plan.calendar_events set occupancy='REST',version=version+1,updated_at=now() where version=1 and occupancy='BUSY'
  and id::text=(select value from demo_meta.environment where key='temporal-v1:event:allday')`);
 const done=await pool.query("select value from demo_meta.environment where key='temporal-v1-complete'");
 if(done.rowCount)return {added:0};
 let added=0;
 const today=romeDate(new Date()),weekday=new Date(today+"T12:00Z").getUTCDay();
 const monday=plusDay(today,-((weekday+6)%7));
 async function once(key:string,action:()=>Promise<string>){
  const name="temporal-v1:"+key;
  const previous=await pool.query("select value from demo_meta.environment where key=$1",[name]);
  if(previous.rowCount)return previous.rows[0].value as string;
  const id=await action();
  await pool.query("insert into demo_meta.environment(key,value) values($1,$2) on conflict(key) do nothing",[name,id]);added++;return id;
 }
 async function call(method:"GET"|"POST"|"PUT"|"PATCH",url:string,payload?:object){
  const r=await app.inject({method,url,payload});if(r.statusCode>=300)throw Error(method+" "+url+": "+r.body);return r.json();
 }
 async function task(key:string,title:string,areaId:string,extra:object={}){
  return once("task:"+key,async()=>(await call("POST","/tasks",{title:"[DEMO Tempo] "+title,areaId,estimatedMinutes:45,tags:["demo-temporal-v1"],...extra})).id);
 }
 async function block(key:string,id:string,n:number,time?:string,end?:string,extra:object={}){
  return once("block:"+key,async()=>(await call("POST","/schedule-blocks",{taskId:id,...(time?{startsAt:romeOccurrenceInstant(plusDay(monday,n),time),endsAt:romeOccurrenceInstant(plusDay(monday,n),end!)}:{date:plusDay(monday,n)}),...extra})).id);
 }
 const piano=await task("piano","Esercitarsi al pianoforte","musica",{estimatedMinutes:60});
 await once("rule:piano",async()=>{await call("PUT","/tasks/"+piano+"/recurrence",{kind:"weekly-target",anchorDate:monday,timesPerWeek:3,expectedVersion:null});return piano;});
 const occurrences=(await call("GET","/tasks/"+piano+"/occurrences?from="+monday+"&to="+plusDay(monday,6))).occurrences;
 for(let i=0;i<3;i++){const o=occurrences[i];if(o)await block("piano:"+i,piano,[1,3,5][i]!,"18:00","19:00",{occurrenceKey:o.key,status:i===0?"COMPLETED":"PLANNED"});}
 const theory=await task("theory","Studiare gli accordi di settima","musica",{estimatedMinutes:45,priority:"HIGH",importance:4});
 await block("theory:1",theory,0,"19:00","19:45");await block("theory:2",theory,2);
 const university=await task("university","Ripassare un capitolo","universita",{dueOn:plusDay(monday,6)});
 await block("university:1",university,1,"10:00","10:45");await block("university:2",university,1,"15:00","15:45");
 const work=await task("work","Preparare una presentazione","lavoro",{estimatedMinutes:90});
 await block("work",work,3,"10:00","11:30",{flexibility:"FIXED"});
 const writing=await task("writing","Scrivere e provare una strofa","rap",{estimatedMinutes:30});await block("writing",writing,4,"18:00","18:30");
 await task("reading","Leggere e annotare","rap",{estimatedMinutes:30,importance:3});
 await task("production","Rivedere un arrangiamento","musica",{estimatedMinutes:60});
 await task("deadline","Consegnare la bozza","lavoro",{dueOn:plusDay(monday,4),estimatedMinutes:30});
 const reflection=await task("reflection","Revisione personale","lavoro-mentale",{estimatedMinutes:20});
 await once("rule:reflection",async()=>{await call("PUT","/tasks/"+reflection+"/recurrence",{kind:"weekly",anchorDate:monday,weekdays:[7],time:"17:00",expectedVersion:null});return reflection;});
 await task("blocked","Attendere materiale per il progetto","lavoro",{status:"BLOCKED",estimatedMinutes:60});
 const sport=await task("sport","Sessione di movimento dimostrativa","allenamento-fisico",{estimatedMinutes:45});
 await block("sport",sport,5,"11:00","11:45");
 for(const [key,title,n,start,end] of [["independent","Incontro dimostrativo",3,"10:30","11:00"],["social","Pausa condivisa",5,"15:00","16:00"]] as const){
  await once("event:"+key,async()=>(await call("POST","/calendar-events",{title:"[DEMO Tempo] "+title,startsAt:romeOccurrenceInstant(plusDay(monday,n),start),endsAt:romeOccurrenceInstant(plusDay(monday,n),end)})).id);
 }
 await once("event:allday",async()=>(await call("POST","/calendar-events",{title:"[DEMO Tempo] Giornata libera",date:plusDay(monday,6),allDay:true,occupancy:"REST"})).id);
 for(let weekday=1;weekday<=7;weekday++){
  await once("available:"+weekday,async()=>(await call("POST","/time-preferences",{weekday,kind:"AVAILABLE",title:"[DEMO] Fascia facoltativa",start:"18:00",end:"21:00"})).id);
  await once("rest:"+weekday,async()=>(await call("POST","/time-preferences",{weekday,kind:"REST",title:"[DEMO] Riposo",start:"22:00",end:"23:59"})).id);
 }
 await once("routine:work",async()=>(await call("POST","/time-preferences",{weekday:1,kind:"FIXED",title:"[DEMO] Routine di lavoro",start:"09:00",end:"12:00"})).id);
 await pool.query("insert into demo_meta.environment(key,value) values('temporal-v1-complete',$1)",[monday]);
 return {added,week:monday};
}
