import type {FastifyInstance} from "fastify";
import type {Pool} from "pg";
import {MissionError,missionFailure,missionTransaction} from "./db.js";
import {calendarBounds,writeTemporal} from "./temporalStore.js";
import {temporalInput} from "./temporalValues.js";
import {choice,dateValue,intValue,objectValue,stringValue,uuidValue} from "./validation.js";
import {expandPreferences,propose,validateProposal,type TimePreference} from "./planning.js";
export function registerPlanningRoutes(app:FastifyInstance,pool:Pool){
 app.get<{Querystring:{from:string;to:string}}>("/time-preferences",async(req,reply)=>{
  try{
   const {start,end}=calendarBounds(req.query.from,req.query.to);
   const rows=(await pool.query<TimePreference>('select id,date::text,weekday,kind,title,left("start"::text,5) as start,left("end"::text,5) as end,version from the_plan.time_preferences order by weekday,date,"start",id')).rows;
   return {rules:rows,entries:expandPreferences(rows,start.slice(0,10),end.slice(0,10))};
  }catch(e){return missionFailure(reply,e);}
 });
 for (const method of ["post","patch"] as const) app[method]<{Params:{id?:string}}>(method==="post"?"/time-preferences":"/time-preferences/:id",async(req,reply)=>{
  try{
   const b=objectValue(req.body);
   const start=stringValue(b.start,"inizio",5,true),end=stringValue(b.end,"fine",5,true);
   if(!/^([01]\d|2[0-3]):[0-5]\d$/.test(start)||!/^([01]\d|2[0-3]):[0-5]\d$/.test(end)||end<=start)throw new MissionError(400,"Indica una fascia crescente.");
   const kind=choice(b.kind,["AVAILABLE","UNAVAILABLE","REST","FIXED"] as const,"fascia");
   const values=[b.date?dateValue(b.date):null,b.date?null:intValue(b.weekday,"giorno",1,7),kind,b.title==null?"":stringValue(b.title,"titolo",160),start,end];
   const row=await missionTransaction(pool,async db=>{
    const row=method==="post"?await db.query('insert into the_plan.time_preferences(date,weekday,kind,title,"start","end") values($1,$2,$3,$4,$5,$6) returning id,version',values):
     await db.query('update the_plan.time_preferences set date=$1,weekday=$2,kind=$3,title=$4,"start"=$5,"end"=$6,version=version+1 where id=$7 and version=$8 returning id,version',[...values,uuidValue(req.params.id),intValue(b.version,"versione",1,2147483647)]);
    if(!row.rowCount)throw new MissionError(409,"La fascia è cambiata. Le modifiche inserite sono conservate.");
    return row.rows[0];
   });
   return reply.code(method==="post"?201:200).send(row);
  }catch(e){return missionFailure(reply,e);}
 });
 app.delete<{Params:{id:string};Querystring:{version:string}}>("/time-preferences/:id",async(req,reply)=>{
  try{
   return await missionTransaction(pool,async db=>{
    const row=await db.query("delete from the_plan.time_preferences where id=$1 and version=$2 returning id",[uuidValue(req.params.id),Number(req.query.version)]);
    if(!row.rowCount)throw new MissionError(409,"La fascia è cambiata.");
    return row.rows[0];
   });
  }catch(e){return missionFailure(reply,e);}
 });
 app.post("/planning/propose",async(req,reply)=>{
  try{
   const b=objectValue(req.body);const {start,end}=calendarBounds(b.from,b.to);
   return await missionTransaction(pool,db=>propose(db,start.slice(0,10),end.slice(0,10),b.taskId?uuidValue(b.taskId):undefined,b.pause==null?15:intValue(b.pause,"pausa",0,120),b.split===true,b.maxDailyMinutes==null?null:intValue(b.maxDailyMinutes,"limite giornaliero",1,1440),b.rescheduleId?uuidValue(b.rescheduleId):undefined));
  }catch(e){return missionFailure(reply,e);}
 });
 app.post("/planning/apply",async(req,reply)=>{
  try{
   const b=objectValue(req.body);const {start,end}=calendarBounds(b.from,b.to);
   if(!Array.isArray(b.items)||!b.items.length)throw new MissionError(400,"Seleziona almeno una proposta.");
   const movingId=b.rescheduleId?uuidValue(b.rescheduleId):undefined;
   if(movingId&&b.items.length!==1)throw new MissionError(400,"Conferma una sola alternativa per la sessione.");
   const changes=b.items.map(raw=>{const row=objectValue(raw);const {blockId,...input}=row;
    if(blockId!==undefined&&(!movingId||uuidValue(blockId)!==movingId))throw new MissionError(400,"Sessione alternativa non valida.");
    return {id:blockId?uuidValue(blockId):undefined,value:temporalInput(input,false)};
   });
   if(movingId&&changes.some(c=>c.id!==movingId))throw new MissionError(400,"Indica la sessione da ripianificare.");
   const items=changes.map(c=>c.value);
   return await missionTransaction(pool,async db=>{
    await validateProposal(db,{from:start.slice(0,10),to:end.slice(0,10),snapshot:stringValue(b.snapshot,"proposta",64,true),rescheduleId:movingId,maxDailyMinutes:b.maxDailyMinutes==null?null:intValue(b.maxDailyMinutes,"limite giornaliero",1,1440),items});
    const result=[];
    for(const change of changes)result.push(await writeTemporal(db,false,change.value,change.id,"smart-planning"));
    return {applied:result};
   });
  }catch(e){return missionFailure(reply,e);}
 });
}
