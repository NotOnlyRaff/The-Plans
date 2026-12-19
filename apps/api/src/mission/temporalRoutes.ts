import type { FastifyInstance } from "fastify";
import type { Pool } from "pg";
import { MissionError, missionFailure, missionTransaction, writeAudit } from "./db.js";
import { areaIds, choice, instantValue, intValue, objectValue, uuidValue } from "./validation.js";
import { calendarBounds, calendarRows, temporalColumns, writeTemporal } from "./temporalStore.js";
import { patchOccurrence } from "./recurrenceRoutes.js";
import { findTask } from "./taskRead.js";
import { createTaskRecord, taskInput } from "./taskWrite.js";
import { temporalInput } from "./temporalValues.js";

export function registerTemporalRoutes(app: FastifyInstance, pool: Pool) {
  app.get<{Params:{id:string};Querystring:{limit?:string;offset?:string}}>("/tasks/:id/schedules",async(req,reply)=>{
    try{
      const id=uuidValue(req.params.id),limit=intValue(Number(req.query.limit??25),"limite",1,100),offset=intValue(Number(req.query.offset??0),"offset",0,Number.MAX_SAFE_INTEGER);
      const rows=await pool.query(`select ${temporalColumns},b.occurrence_key as "occurrenceKey",t.title as "taskTitle",t.area_id as "areaId" from the_plan.schedule_blocks b join the_plan.tasks t on t.id=b.task_id
        where b.task_id=$1 and b.status<>'CANCELLED' order by coalesce(b.scheduled_date,(b.starts_at at time zone 'Europe/Rome')::date),b.starts_at,b.id limit $2 offset $3`,[id,limit+1,offset]);
      return {records:rows.rows.slice(0,limit),hasMore:rows.rows.length>limit};
    }catch(e){return missionFailure(reply,e);}
  });
  app.post("/calendar/quick-task",async(req,reply)=>{
    try {
      const body=objectValue(req.body);
      const input=taskInput(body.task);
      const result=await missionTransaction(pool,async db=>{
        const task=await createTaskRecord(db,input);
        const block=await writeTemporal(db,false,temporalInput({...objectValue(body.schedule),taskId:task.id},false));
        return {task:await findTask(db,task.id),block};
      });
      return reply.code(201).send(result);
    } catch(e) {return missionFailure(reply,e);}
  });
  // `to` è escluso: from=2026-12-31&to=2027-01-07 legge sette giorni civili in Europe/Rome.
  app.get<{ Querystring: {from?: string;to?: string;areaId?: string;taskId?: string;sessions?: string;asOf?: string} }>("/calendar",async(req,reply)=>{
    try {
      const {start,end}=calendarBounds(req.query.from,req.query.to);
      const now=req.query.asOf===undefined ? undefined : new Date(instantValue(req.query.asOf));
      const sessions=req.query.sessions==="1"||req.query.sessions==="true";
      return await missionTransaction(pool,db=>calendarRows(db,start,end,req.query.areaId?choice(req.query.areaId,areaIds,"area"):null,req.query.taskId ? uuidValue(req.query.taskId):null,{now,sessions}));
    } catch(e) { return missionFailure(reply,e); }
  });
  for (const [path,event] of [["/schedule-blocks",false],["/calendar-events",true]] as const) {
    app.post(path,async(req,reply)=>{
      try { const value=temporalInput(req.body,event); return reply.code(201).send(await missionTransaction(pool,db=>writeTemporal(db,event,value))); }
      catch(e) { return missionFailure(reply,e); }
    });
    app.patch<{Params:{id:string}}>(path+"/:id",async(req,reply)=>{
      try {
        const id=uuidValue(req.params.id);
        return await missionTransaction(pool,async db=>{
          const table=event?"calendar_events":"schedule_blocks";
          const old=(await db.query(`select *,scheduled_date::text as scheduled_date,end_date::text as end_date from the_plan.${table} where id=$1`,[id])).rows[0];
          const body=objectValue(req.body);
          const base=old ? {occurrenceKey:event?undefined:old.occurrence_key,taskId:old.task_id,projectId:event?old.project_id:undefined,title:event?old.title:undefined,notes:event?old.notes:undefined,
            areaId:event?old.area_id:undefined,date:old.scheduled_date ? String(old.scheduled_date).slice(0,10):null,endDate:old.end_date ? String(old.end_date).slice(0,10):null,
            startsAt:old.starts_at?.toISOString()??null,endsAt:old.ends_at?.toISOString()??null,allDay:old.all_day,status:old.status,flexibility:old.flexibility,...(event?{occupancy:old.occupancy}:{})} : {};
          // pg date values are strings with the default date parser.
          return writeTemporal(db,event,temporalInput({...base,...body},event),id);
        });
      } catch(e) { return missionFailure(reply,e); }
    });
    app.delete<{Params:{id:string};Querystring:{version?:string}}>(path+"/:id",async(req,reply)=>{
      try {
        const table=event?"calendar_events":"schedule_blocks";
        const id=uuidValue(req.params.id);
        const row=await missionTransaction(pool,async db=>{
          const result=await db.query(`select *,scheduled_date::text as scheduled_date,end_date::text as end_date from the_plan.${table} where id=$1 for update`,[id]);
          const old=result.rows[0];
          if (!old) return null;

          if (Number(req.query.version)!==old.version) throw new MissionError(409,"La pianificazione è cambiata.",{code:"VERSION",current:old});
          await db.query(`update the_plan.${table} set status='CANCELLED',version=version+1,updated_at=now() where id=$1`,[id]);
          if(!event&&old.occurrence_key&&old.status!=="COMPLETED")await patchOccurrence(db,old.task_id,old.occurrence_key,{scheduledDate:null,scheduledTime:null},undefined,false);
          await db.query("insert into the_plan.temporal_history(target_id,kind,action,before) values($1,$2,'CANCELLED',$3)",[id,table,old]);
          if (old.task_id) {await db.query("update the_plan.tasks set version=version+1,updated_at=now() where id=$1",[old.task_id]); await writeAudit(db,old.task_id,"SCHEDULE_CANCELLED",{before:old});}
          return {id};
        });
        return row??reply.code(404).send({message:"Elemento non trovato."});
      } catch(e) { return missionFailure(reply,e); }
    });
  }
  app.get("/temporal/timezone",async()=>({timezone:"Europe/Rome",weekStartsOn:1,locale:"it-IT",mode:choice("local",["local"],"modalità")}));
}
