import assert from "node:assert/strict";
import {mkdtemp,mkdir,readFile,writeFile,copyFile} from "node:fs/promises";
import {fileURLToPath} from "node:url";
import {resolve} from "node:path";
import {drizzle} from "drizzle-orm/node-postgres";
import {migrate} from "drizzle-orm/node-postgres/migrator";
import pg from "pg";
const url=new URL(process.env.THE_PLAN_TEST_DATABASE_URL??"");
assert.equal(url.hostname,"127.0.0.1");assert.equal(url.pathname,"/audit");
const pool=new pg.Pool({connectionString:url.href});
const migrations=fileURLToPath(new URL("../drizzle/",import.meta.url));
try{
 assert.equal((await pool.query("select current_database() as db")).rows[0].db,"audit");
 if(process.env.THE_PLAN_MIGRATION_TEST_MODE==="verify"){
  const row=await pool.query("select count(*)::int as n from the_plan.schedule_blocks where origin='legacy'");
  assert.equal(row.rows[0].n,2);
  assert.equal((await pool.query("select status from the_plan.recurrence_exceptions")).rows[0].status,"completed");
  await migrate(drizzle(pool),{migrationsFolder:migrations});
  assert.equal((await pool.query("select count(*)::int as n from the_plan.schedule_blocks")).rows[0].n,3);
  console.log("Riavvio: sessioni, eventi e storico persistiti; riesecuzione migrazioni senza duplicati.");
 }else{
  assert.equal((await pool.query("select to_regclass('the_plan.tasks') as table")).rows[0].table,null,"Richiede un audit NUOVO. Nessuno schema viene eliminato.");
  const root=fileURLToPath(new URL("../../../.local/",import.meta.url));
  await mkdir(root,{recursive:true});
  const temp=await mkdtemp(resolve(root,"temporal-upgrade-"));
  await mkdir(resolve(temp,"meta"));
  const journal=JSON.parse(await readFile(resolve(migrations,"meta/_journal.json"),"utf8"));
  journal.entries=journal.entries.filter((entry:{idx:number})=>entry.idx<=3);
  await writeFile(resolve(temp,"meta/_journal.json"),JSON.stringify(journal));
  for(const entry of journal.entries)await copyFile(resolve(migrations,entry.tag+".sql"),resolve(temp,entry.tag+".sql"));
  await migrate(drizzle(pool),{migrationsFolder:temp});
  const a=(await pool.query("insert into the_plan.tasks(title,area_id,scheduled_on,notes,importance,due_on) values('Upgrade giorno','musica','2026-12-01','Preservare',5,'2026-12-31') returning id")).rows[0].id;
  const b=(await pool.query("insert into the_plan.tasks(title,starts_at,ends_at) values('Upgrade ora','2026-12-02T18:00+01','2026-12-02T19:00+01') returning id")).rows[0].id;
  await pool.query("insert into the_plan.schedule_blocks(task_id,starts_at,ends_at) values($1,'2026-12-03T18:00+01','2026-12-03T19:00+01')",[a]);
  await pool.query("insert into the_plan.calendar_events(title,task_id,starts_at,ends_at) values('Evento precedente',$1,'2026-12-04T18:00+01','2026-12-04T19:00+01')",[b]);
  await pool.query("insert into the_plan.recurrence_rules(task_id,kind,anchor_date,times_per_week) values($1,'weekly-target','2026-11-30',3)",[a]);
  await pool.query("insert into the_plan.recurrence_exceptions(task_id,occurrence_key,kind,window_start,window_end,slot,status,completed_at) values($1,'2026-11-30~1','weekly-target','2026-11-30','2026-12-06',1,'completed','2026-12-01T18:00+01')",[a]);
  await pool.query("insert into the_plan.recurrence_rule_segments(task_id,valid_until,kind,anchor_date) values($1,'2026-11-29','daily','2026-11-01')",[a]);
  const protectedTables=["recurrence_rules","recurrence_exceptions","recurrence_rule_segments","calendar_events"];
  const before=await Promise.all(protectedTables.map(async t=>(await pool.query("select row_to_json(t) as data from the_plan."+t+" t")).rows));
  await migrate(drizzle(pool),{migrationsFolder:migrations});
  const after=await Promise.all(protectedTables.map(async t=>(await pool.query(t==="calendar_events"?"select row_to_json(r) as data from (select id,title,task_id,starts_at,ends_at,flexibility,notes,project_id,created_at,updated_at from the_plan."+t+") r":"select row_to_json(t) as data from the_plan."+t+" t")).rows));
  for(let i=0;i<3;i++)assert.deepEqual(after[i],before[i]);
  assert.deepEqual(after[3],before[3]);
  const legacy=await pool.query("select task_id,scheduled_date::text,starts_at,ends_at from the_plan.schedule_blocks where origin='legacy' order by scheduled_date nulls last");
  assert.equal(legacy.rowCount,2);assert.equal(legacy.rows[0].task_id,a);assert.equal(legacy.rows[0].scheduled_date,"2026-12-01");
  assert.equal(legacy.rows[1].task_id,b);assert.equal(legacy.rows[1].starts_at.toISOString(),"2026-12-02T17:00:00.000Z");
  const task=(await pool.query("select notes,importance,due_on::text,scheduled_on,starts_at,ends_at from the_plan.tasks where id=$1",[a])).rows[0];
  assert.deepEqual(task,{notes:"Preservare",importance:5,due_on:"2026-12-31",scheduled_on:null,starts_at:null,ends_at:null});
  await migrate(drizzle(pool),{migrationsFolder:migrations});
  assert.equal((await pool.query("select count(*)::int as n from the_plan.schedule_blocks")).rows[0].n,3);
  console.log("Upgrade 0003 → corrente: identità, proprietà, eventi, ricorrenze e storico preservati; legacy trasferito una sola volta.");
 }
}finally{await pool.end();}
