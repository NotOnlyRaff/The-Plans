import {describe,it,expect} from "vitest";
import pg from "pg";
import {createApp} from "../../src/app.js";
import {randomUUID} from "node:crypto";
const url=process.env.THE_PLAN_TEST_DATABASE_URL;
describe.skipIf(!url)("Temporal Foundation PostgreSQL",()=>{
  it("mantiene un task con più sessioni, date civili, versioni e storico",async()=>{
    const pool=new pg.Pool({connectionString:url});
    const app=createApp({pool,checkDatabase:()=>pool.query("select 1")});
    const request=async(method:"GET"|"POST"|"PATCH"|"DELETE",path:string,body?:object,status=200)=>{
      const r=await app.inject({method,url:path,payload:body});
      expect(r.statusCode,r.body).toBe(status);
      return r.json();
    };
    try {
      const t=await request("POST","/tasks",{title:"Temporal "+randomUUID(),scheduledOn:"2026-03-28"},201);
      const b=await request("POST","/schedule-blocks",{taskId:t.id,date:"2026-03-29"},201);
      const c=await request("POST","/schedule-blocks",{taskId:t.id,startsAt:"2026-03-29T01:00+01:00",endsAt:"2026-03-29T04:00+02:00"},201);
      const read=()=>request("GET","/calendar?from=2026-03-28&to=2026-03-31&taskId="+t.id);
      expect((await read()).blocks).toHaveLength(3);
      await request("PATCH","/schedule-blocks/"+b.id,{version:b.version,date:"2026-03-30"});
      await request("PATCH","/schedule-blocks/"+b.id,{version:b.version,date:"2026-03-29"},409);
      const after=await read();
      expect(after.blocks.find((r:{id:string})=>r.id===c.id).taskId).toBe(t.id);
      expect(after.blocks.find((r:{id:string})=>r.id===b.id).date).toBe("2026-03-30");
      expect((await request("GET","/tasks/"+t.id)).scheduledOn).toBe("2026-03-28");
      await request("PATCH","/tasks/"+t.id,{notes:"Non cancella sessioni"});
      expect((await read()).blocks).toHaveLength(3);
      await request("DELETE","/schedule-blocks/"+c.id+"?version="+c.version);
      expect((await read()).blocks).toHaveLength(2);
      const event=await request("POST","/calendar-events",{title:"Giornata intera",date:"2026-03-29",allDay:true},201);
      expect((await request("GET","/calendar?from=2026-03-29&to=2026-03-30")).events.some((r:{id:string})=>r.id===event.id)).toBe(true);
      await request("DELETE","/tasks/"+t.id);
      expect((await read()).blocks).toHaveLength(0);
      await request("POST","/tasks/"+t.id+"/restore");
      expect((await read()).blocks).toHaveLength(2);
    } finally {await app.close();await pool.end();}
  });
});
