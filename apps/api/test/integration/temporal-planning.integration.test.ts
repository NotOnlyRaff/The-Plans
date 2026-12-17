import {randomUUID} from "node:crypto";
import {describe,it,expect} from "vitest";
import pg from "pg";
import {createApp} from "../../src/app.js";
import type {CalendarRange,PlanningProposal,RecurrenceOccurrence} from "@the-plan/contracts";
const url=process.env.THE_PLAN_TEST_DATABASE_URL;
describe.skipIf(!url)("Temporal Command · PostgreSQL audit",()=>{
 it("integra frequenza 3/settimana, sessioni, occorrenze, spostamenti, storico e ricaricamento",async()=>{
  const pool=new pg.Pool({connectionString:url});const app=createApp({pool,checkDatabase:()=>pool.query("select 1")});
  expect((await pool.query("select current_database() as db")).rows[0].db).toBe("audit");
  async function req(method:"GET"|"POST"|"PUT"|"PATCH"|"DELETE",path:string,body?:object,status=200){const r=await app.inject({method,url:path,payload:body});expect(r.statusCode,r.body).toBe(status);return r.statusCode===204?null:r.json();}
  try{
   const task=await req("POST","/tasks",{title:"Piano isolato "+randomUUID(),areaId:"musica",estimatedMinutes:60,dueOn:"2027-01-31"},201);
   await req("PUT","/tasks/"+task.id+"/recurrence",{kind:"weekly-target",anchorDate:"2027-01-04",timesPerWeek:3,expectedVersion:null});
   const read=async()=>await req("GET","/calendar?from=2027-01-04&to=2027-01-11&taskId="+task.id) as CalendarRange;
   const seeds=(await read()).occurrences;expect(seeds).toHaveLength(3);
   const blocks:{id:string;version:number}[]=[];
   for(let i=0;i<3;i++)blocks.push(await req("POST","/schedule-blocks",{taskId:task.id,date:["2027-01-05","2027-01-07","2027-01-09"][i],occurrenceKey:seeds[i]!.key},201));
   await req("PATCH","/schedule-blocks/"+blocks[0]!.id,{version:blocks[0]!.version,status:"COMPLETED"});
   let state=await read();
   expect(state.occurrences.filter(o=>o.status==="completed")).toHaveLength(1);
   expect((await req("GET","/tasks/"+task.id)).status).toBe("TODO");
   await req("PATCH","/schedule-blocks/"+blocks[1]!.id,{version:blocks[1]!.version,date:"2027-01-08"});
   state=await read();expect(state.blocks).toHaveLength(3);expect(state.blocks.every(b=>b.taskId===task.id)).toBe(true);
   expect(state.occurrences.find(o=>o.key===seeds[1]!.key)?.scheduledDate).toBe("2027-01-08");
   expect((await req("GET","/tasks/"+task.id)).dueOn).toBe("2027-01-31");
   expect((await req("GET","/calendar?from=2027-01-04&to=2027-01-11&areaId=lavoro")).blocks.some((b:{taskId:string})=>b.taskId===task.id)).toBe(false);
   await req("PATCH","/tasks/"+task.id,{otherAreaIds:["universita","lavoro","rap","allenamento-fisico","lavoro-mentale"]});
   for(const area of ["universita","lavoro","musica","rap","allenamento-fisico","lavoro-mentale"]){
    const shared=await req("GET","/calendar?from=2027-01-04&to=2027-01-11&areaId="+area+"&taskId="+task.id);
    expect(shared.blocks.map((b:{id:string})=>b.id).sort()).toEqual(state.blocks.map(b=>b.id).sort());
   }

   const second=state.occurrences.find(o=>o.key===seeds[1]!.key)!;
   await req("PATCH","/tasks/"+task.id+"/occurrences/"+encodeURIComponent(second.key),{scheduledDate:"2027-01-10",expectedVersion:second.version});
   expect((await read()).blocks.find(b=>b.id===blocks[1]!.id)?.date).toBe("2027-01-10");
   expect((await req("GET","/calendar?from=2027-01-04&to=2027-01-11&areaId=musica")).blocks.some((b:{taskId:string})=>b.taskId===task.id)).toBe(true);
   const rule=await req("GET","/tasks/"+task.id+"/recurrence");
   await req("PUT","/tasks/"+task.id+"/recurrence",{...rule.rule,timesPerWeek:2,expectedVersion:rule.version,resolutions:Object.fromEntries(seeds.map(o=>[o.key,"keep"]))});
   expect((await read()).occurrences.filter((o:RecurrenceOccurrence)=>o.status==="completed")).toHaveLength(1);
   expect((await pool.query("select count(*)::int as n from the_plan.temporal_history where target_id=$1",[blocks[1]!.id])).rows[0].n).toBeGreaterThan(1);
   // New application instance, same database: read persisted identities and completion.
   const reopened=createApp({pool,checkDatabase:()=>pool.query("select 1")});
   const reload=await reopened.inject({url:"/calendar?from=2027-01-04&to=2027-01-11&taskId="+task.id});
   expect(reload.json().blocks).toHaveLength(3);await reopened.close();
  }finally{await app.close();await pool.end();}
 });
 it("separa data, giornata intera e intervalli, conserva conflitti intenzionali e DST",async()=>{
  const pool=new pg.Pool({connectionString:url});const app=createApp({pool,checkDatabase:()=>pool.query("select 1")});
  async function req(method:"GET"|"POST"|"PATCH",path:string,body?:object,status=200){const r=await app.inject({method,url:path,payload:body});expect(r.statusCode,r.body).toBe(status);return r.json();}
  try{
   await expect(pool.query("insert into the_plan.calendar_events(title,starts_at) values('Intervallo incompleto','2027-03-28T12:00Z')")).rejects.toMatchObject({code:"23514"});
   const a=await req("POST","/calendar-events",{title:"Notte DST",startsAt:"2027-03-28T00:00+01:00",endsAt:"2027-03-29T00:00+02:00"},201);
   const b=await req("POST","/calendar-events",{title:"Intersezione",startsAt:"2027-03-28T12:00+02:00",endsAt:"2027-03-28T13:00+02:00"},201);
   const d=await req("POST","/calendar-events",{title:"Tutto il giorno",date:"2027-03-28",allDay:true},201);
   const result=await req("GET","/calendar?from=2027-03-28T11:00%2B02:00&to=2027-03-28T14:00%2B02:00");
   expect(result.events.map((e:{id:string})=>e.id)).toContain(d.id);
   expect(result.conflicts).toContainEqual({first:a.id,second:b.id});
   expect(result.events.find((e:{id:string})=>e.id===a.id).endsAt).toBe("2027-03-28T22:00:00.000Z");
   await req("PATCH","/calendar-events/"+b.id,{version:1,title:"Conflitto mantenuto"});
   await req("PATCH","/calendar-events/"+b.id,{version:1,title:"Obsoleto"},409);
   const t=await req("POST","/tasks",{title:"Senza orario "+randomUUID()},201);
   await req("POST","/schedule-blocks",{taskId:t.id,date:"2027-03-28"},201);
   const rows=await req("GET","/calendar?from=2027-03-28&to=2027-03-29&taskId="+t.id);
   expect(rows.conflicts).toHaveLength(0);
  }finally{await app.close();await pool.end();}
 });
 it("propone senza scrivere, rispetta riposo e dipendenze, conferma atomica e snapshot 409",async()=>{
  const pool=new pg.Pool({connectionString:url});const app=createApp({pool,checkDatabase:()=>pool.query("select 1")});
  async function req(method:"GET"|"POST"|"PATCH",path:string,body?:object,status=200){const r=await app.inject({method,url:path,payload:body});expect(r.statusCode,r.body).toBe(status);return r.json();}
  try{
   const task=await req("POST","/tasks",{title:"Smart "+randomUUID(),estimatedMinutes:45,importance:5},201);
   let date="2031-02-06";
   while((await pool.query("select 1 from the_plan.time_preferences where date=$1",[date])).rowCount){const d=new Date(date+"T12:00Z");d.setUTCDate(d.getUTCDate()+1);date=d.toISOString().slice(0,10);}
   const next=new Date(date+"T12:00Z");next.setUTCDate(next.getUTCDate()+1);
   const window={from:date,to:next.toISOString().slice(0,10),taskId:task.id,pause:15};
   expect((await req("POST","/planning/propose",window)).suggestions).toHaveLength(0);
   await req("POST","/time-preferences",{date:window.from,kind:"AVAILABLE",start:"19:00",end:"21:00",title:"Audit"},201);
   await req("POST","/time-preferences",{date:window.from,kind:"REST",start:"19:00",end:"20:00"},201);
   const proposal=await req("POST","/planning/propose",window) as PlanningProposal;
   expect(proposal.suggestions,JSON.stringify(proposal.excluded)).toHaveLength(1);expect(proposal.suggestions[0]!.startsAt).toBe(window.from+"T19:00:00.000Z");
   const before=await req("GET","/calendar?from="+window.from+"&to="+window.to+"&taskId="+task.id);
   expect(before.blocks).toHaveLength(0);
   const items=proposal.suggestions.map(s=>({taskId:s.taskId,startsAt:s.startsAt,endsAt:s.endsAt}));
   await req("PATCH","/tasks/"+task.id,{notes:"Concorrenza"});
   await req("POST","/planning/apply",{...window,snapshot:proposal.snapshot,items},409);
   const fresh=await req("POST","/planning/propose",window) as PlanningProposal;
   await req("POST","/planning/apply",{...window,snapshot:fresh.snapshot,items:[...items,...items]},409);
   expect((await req("GET","/calendar?from="+window.from+"&to="+window.to+"&taskId="+task.id)).blocks).toHaveLength(0);
   await req("POST","/planning/apply",{...window,snapshot:fresh.snapshot,items});
   expect((await req("GET","/calendar?from="+window.from+"&to="+window.to+"&taskId="+task.id)).blocks).toHaveLength(1);
   await req("POST","/planning/apply",{...window,snapshot:fresh.snapshot,items},409);
   const quick=await req("POST","/calendar/quick-task",{task:{title:"Rapida "+randomUUID(),areaId:"musica"},schedule:{date:window.from}},201);
   const canonical=await req("GET","/tasks/"+quick.task.id);
   expect(quick.task.version).toBe(canonical.version);expect(quick.task.plannedSessionCount).toBe(1);
   expect((await req("GET","/calendar?from="+window.from+"&to="+window.to+"&taskId="+quick.task.id)).blocks[0].taskId).toBe(quick.task.id);
   const prefix="Rollback "+randomUUID();
   await req("POST","/calendar/quick-task",{task:{title:prefix},schedule:{date:"non valida"}},400);
   expect((await req("GET","/tasks?q="+encodeURIComponent(prefix))).length).toBe(0);
  }finally{await app.close();await pool.end();}
 });
 it("ripianifica lo stesso blocco, preserva gli altri e pianifica soltanto la durata residua",async()=>{
  const pool=new pg.Pool({connectionString:url});const app=createApp({pool,checkDatabase:()=>pool.query("select 1")});
  async function req(method:"GET"|"POST"|"PATCH",path:string,body?:object,status=200){const r=await app.inject({method,url:path,payload:body});expect(r.statusCode,r.body).toBe(status);return r.json();}
  try{
   expect((await pool.query("select current_database() as db")).rows[0].db).toBe("audit");
   let from="2033-02-01";
   while((await pool.query("select 1 from the_plan.time_preferences where date=$1",[from])).rowCount){const d=new Date(from+"T12:00Z");d.setUTCDate(d.getUTCDate()+1);from=d.toISOString().slice(0,10);}
   const d=new Date(from+"T12:00Z");d.setUTCDate(d.getUTCDate()+1);const to=d.toISOString().slice(0,10);
   await req("POST","/time-preferences",{date:from,kind:"AVAILABLE",start:"18:00",end:"22:00"},201);
   const task=await req("POST","/tasks",{title:"Alternative "+randomUUID(),estimatedMinutes:90},201);
   const first=await req("POST","/schedule-blocks",{taskId:task.id,startsAt:from+"T18:00+01:00",endsAt:from+"T18:30+01:00"},201);
   const p=await req("POST","/planning/propose",{from,to,taskId:task.id});
   expect(p.suggestions).toHaveLength(1);
   expect((Date.parse(p.suggestions[0].endsAt)-Date.parse(p.suggestions[0].startsAt))/60000).toBe(60);
   const alternative=await req("POST","/planning/propose",{from,to,rescheduleId:first.id});
   expect(alternative.suggestions).toHaveLength(1);
   expect(alternative.suggestions[0].blockId).toBe(first.id);
   const chosen=alternative.suggestions.map((r:{taskId:string;startsAt:string;endsAt:string;blockId:string;version:number})=>({taskId:r.taskId,startsAt:r.startsAt,endsAt:r.endsAt,blockId:r.blockId,version:r.version}));
   await req("POST","/planning/apply",{from,to,rescheduleId:first.id,snapshot:alternative.snapshot,items:chosen});
   const read=await req("GET","/calendar?from="+from+"&to="+to+"&taskId="+task.id);
   expect(read.blocks).toHaveLength(1);expect(read.blocks[0].id).toBe(first.id);
   expect(read.blocks[0].version).toBe(2);
   await req("POST","/planning/apply",{from,to,rescheduleId:first.id,snapshot:alternative.snapshot,items:chosen},409);
   await req("PATCH","/schedule-blocks/"+first.id,{version:2,flexibility:"FIXED"});
   const fixed=await req("POST","/planning/propose",{from,to,rescheduleId:first.id});
   expect(fixed.suggestions).toHaveLength(0);expect(fixed.excluded[0].reason).toContain("fisso");
   await req("PATCH","/tasks/"+task.id,{estimatedMinutes:null});
   await req("PATCH","/schedule-blocks/"+first.id,{version:3,flexibility:"FLEXIBLE"});
   const knownDuration=await req("POST","/planning/propose",{from,to,rescheduleId:first.id});
   expect(knownDuration.suggestions).toHaveLength(1);
   expect((Date.parse(knownDuration.suggestions[0].endsAt)-Date.parse(knownDuration.suggestions[0].startsAt))/60000).toBe(30);

  }finally{await app.close();await pool.end();}
 });
 it("rende raggiungibili tutte le sessioni oltre i vecchi limiti e conserva 409 e integrità",async()=>{
  const pool=new pg.Pool({connectionString:url});const app=createApp({pool,checkDatabase:()=>pool.query("select 1")});
  try{
   expect((await pool.query("select current_database() as db")).rows[0].db).toBe("audit");
   const t=(await app.inject({method:"POST",url:"/tasks",payload:{title:"Range completo "+randomUUID()}})).json();
   await pool.query("insert into the_plan.schedule_blocks(task_id,scheduled_date) select $1,'2034-01-01'::date from generate_series(1,2101)",[t.id]);
   const rows=(await app.inject({url:"/calendar?from=2034-01-01&to=2034-01-02&taskId="+t.id})).json();
   expect(rows.blocks).toHaveLength(2101);expect(rows.conflicts).toHaveLength(0);
   const pages=[];
   for(let offset=0;;offset+=100){const p=(await app.inject({url:"/tasks/"+t.id+"/schedules?limit=100&offset="+offset})).json();pages.push(...p.records);if(!p.hasMore)break;}
   expect(new Set(pages.map(r=>r.id)).size).toBe(2101);
  }finally{await app.close();await pool.end();}
 });

});
