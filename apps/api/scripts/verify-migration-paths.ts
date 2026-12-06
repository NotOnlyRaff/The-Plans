/**
 * Sprint 05.7 · verifica dei percorsi di migrazione su database PostgreSQL NUOVI E ISOLATI.
 * Uso: THE_PLAN_MIGRATION_ADMIN_URL=postgresql://postgres@127.0.0.1:<porta>/postgres node --import tsx scripts/verify-migration-paths.ts
 * Rifiuta il database del .env e le porte 5432/5433/5434 (personale e demo). Crea e rimuove soltanto database `audit_mig_*`.
 * Percorsi: installazione completa, aggiornamento da 0003, da 0008, da 0009, con dati sintetici; riesecuzione idempotente.
 */
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import pg from "pg";

const admin = process.env.THE_PLAN_MIGRATION_ADMIN_URL;
if (!admin) throw new Error("THE_PLAN_MIGRATION_ADMIN_URL mancante.");
const adminUrl = new URL(admin);
if (!["127.0.0.1", "localhost"].includes(adminUrl.hostname) || ["5432", "5433", "5434", ""].includes(adminUrl.port)) throw new Error("Solo un PostgreSQL isolato su loopback e porta dedicata.");
const source = fileURLToPath(new URL("../drizzle/", import.meta.url));
const journal = JSON.parse(readFileSync(join(source, "meta/_journal.json"), "utf8")) as { entries: { idx: number; tag: string }[] };
const keep = process.argv.includes("--keep");

function folderUpTo(lastIdx: number) {
  const dir = mkdtempSync(join(tmpdir(), "theplan-mig-"));
  cpSync(source, dir, { recursive: true });
  const partial = { ...journal, entries: journal.entries.filter((entry) => entry.idx <= lastIdx) };
  writeFileSync(join(dir, "meta/_journal.json"), JSON.stringify(partial, null, 2));
  return dir;
}

async function withDb<T>(name: string, action: (pool: pg.Pool) => Promise<T>) {
  const root = new pg.Pool({ connectionString: admin });
  await root.query(`drop database if exists ${name}`);
  await root.query(`create database ${name}`);
  await root.end();
  const url = new URL(admin!); url.pathname = `/${name}`;
  const pool = new pg.Pool({ connectionString: url.toString() });
  try { return await action(pool); } finally { await pool.end(); }
}

const migrateTo = (pool: pg.Pool, folder: string) => migrate(drizzle(pool), { migrationsFolder: folder });

/** Firma dello schema: tabelle, colonne, vincoli e indici di the_plan (per confrontare percorsi diversi). */
async function signature(pool: pg.Pool) {
  const columns = await pool.query(`select table_name,column_name,data_type,is_nullable,column_default from information_schema.columns where table_schema='the_plan' order by 1,2`);
  const constraints = await pool.query(`select conrelid::regclass::text as t,conname,pg_get_constraintdef(oid) as def from pg_constraint where connamespace='the_plan'::regnamespace order by 1,2`);
  const indexes = await pool.query(`select tablename,indexname,indexdef from pg_indexes where schemaname='the_plan' order by 1,2`);
  return JSON.stringify([columns.rows, constraints.rows, indexes.rows]);
}

async function seedBefore0004(pool: pg.Pool) {
  const task = (await pool.query("insert into the_plan.tasks(title,status) values ('Missione sintetica 0003','IN_PROGRESS') returning id")).rows[0].id;
  const child = (await pool.query("insert into the_plan.tasks(title,parent_id) values ('Figlia sintetica',$1) returning id", [task])).rows[0].id;
  await pool.query("insert into the_plan.schedule_blocks(task_id,starts_at,ends_at) values ($1, now()+interval '2 day', now()+interval '2 day 1 hour')", [task]);
  await pool.query("insert into the_plan.recurrence_rules(task_id,kind,anchor_date) values ($1,'daily',current_date)", [child]);
  return { task, child };
}

async function seedAi(pool: pg.Pool) {
  const conv = (await pool.query("insert into the_plan.ai_conversations(title) values ('Conversazione sintetica') returning id")).rows[0].id;
  await pool.query("insert into the_plan.ai_messages(conversation_id,role,content,status) values ($1,'user','Ciao',$2),($1,'assistant','Salve','completed')", [conv, "completed"]);
  return conv;
}

async function checkData(pool: pg.Pool, ids: { task?: string; child?: string; conv?: string }) {
  const problems: string[] = [];
  if (ids.task) {
    const t = await pool.query("select t.status,(select count(*)::int from the_plan.schedule_blocks b where b.task_id=t.id) as blocks from the_plan.tasks t where id=$1", [ids.task]);
    if (t.rows[0]?.status !== "IN_PROGRESS" || t.rows[0]?.blocks !== 1) problems.push("missione o sessione persa");
    const c = await pool.query("select parent_id from the_plan.tasks where id=$1", [ids.child]);
    if (c.rows[0]?.parent_id !== ids.task) problems.push("gerarchia persa");
    const r = await pool.query("select count(*)::int as n from the_plan.recurrence_rules where task_id=$1", [ids.child]);
    if (r.rows[0].n !== 1) problems.push("ricorrenza persa");
  }
  if (ids.conv) {
    const m = await pool.query("select count(*)::int as n from the_plan.ai_messages where conversation_id=$1", [ids.conv]);
    if (m.rows[0].n !== 2) problems.push("conversazione persa");
  }
  return problems;
}

const full = folderUpTo(Number.MAX_SAFE_INTEGER);
const results: Record<string, string> = {};
let reference = "";

await withDb("audit_mig_fresh", async (pool) => {
  await migrateTo(pool, full);
  reference = await signature(pool);
  const count = (await pool.query("select count(*)::int as n from drizzle.__drizzle_migrations")).rows[0].n;
  await migrateTo(pool, full);
  const again = (await pool.query("select count(*)::int as n from drizzle.__drizzle_migrations")).rows[0].n;
  const same = (await signature(pool)) === reference;
  results["A · installazione completa"] = `${count} migrazioni applicate`;
  results["F · riesecuzione"] = count === again && same ? "nessuna duplicazione, schema invariato" : "DIFFERENZE";
});

for (const [label, lastIdx, ai] of [["B · aggiornamento da 0003", 3, false], ["C · aggiornamento da 0008", 8, false], ["D · aggiornamento da 0009", 9, true], ["G · aggiornamento da 0013", 13, true]] as const) {
  const name = `audit_mig_${lastIdx}`;
  await withDb(name, async (pool) => {
    await migrateTo(pool, folderUpTo(lastIdx));
    const ids: { task?: string; child?: string; conv?: string } = await seedBefore0004(pool);
    if (ai) ids.conv = await seedAi(pool);
    await migrateTo(pool, full);
    const problems = await checkData(pool, ids);
    const same = (await signature(pool)) === reference;
    // Permessi preesistenti (0011): la 0012 conserva il significato di read.* aggiungendo share.*.
    results[label] = `${same ? "schema identico all'installazione completa" : "SCHEMA DIVERSO"}; dati: ${problems.length ? problems.join(", ") : "conservati (missione, gerarchia, sessione, ricorrenza" + (ai ? ", conversazione)" : ")")}`;
  });
  if (!keep) { const root = new pg.Pool({ connectionString: admin }); await root.query(`drop database if exists ${name}`); await root.end(); }
}

// Sprint 06.4 · aggiornamento dalla 0018 con dati strategici sintetici: relazioni, stagione testuale e indicatore preesistenti restano leggibili.
await withDb("audit_mig_18", async (pool) => {
  await migrateTo(pool, folderUpTo(18));
  const goals = (await pool.query("insert into the_plan.goals(title) values ('Obiettivo A'),('Obiettivo B') returning id")).rows.map((row) => row.id);
  await pool.query("insert into the_plan.strategic_goal_relations(from_goal,to_goal,kind) values ($1,$2,'dependency')", goals);
  await pool.query(`insert into the_plan.strategic_records(kind,title,data,goal_id) values
    ('season','Stagione testuale','{"from":"2030-01-01","to":"2030-03-01","mode":"Focus","priorities":"Solo testo","resources":"","availability":"","constraints":"Nessun vincolo formale","observations":""}',null),
    ('indicator','Indicatore 0018','{"mode":"quantitative","unit":"ore","initial":0,"current":3,"target":10}',$1)`, [goals[0]]);
  await migrateTo(pool, full);
  const relation = (await pool.query("select kind,note from the_plan.strategic_goal_relations")).rows;
  const records = (await pool.query("select kind,data->>'priorities' as p,data->>'current' as c from the_plan.strategic_records order by kind")).rows;
  const same = (await signature(pool)) === reference;
  const kept = relation.length === 1 && relation[0].kind === "dependency" && relation[0].note === "" && records.length === 2 && records[0].c === "3" && records[1].p === "Solo testo";
  results["H · aggiornamento da 0018 (strategia 06.4)"] = `${same ? "schema identico all'installazione completa" : "SCHEMA DIVERSO"}; dati: ${kept ? "conservati (relazione, stagione testuale, indicatore)" : "PERSI"}`;
});
if (!keep) { const root = new pg.Pool({ connectionString: admin }); await root.query("drop database if exists audit_mig_18"); await root.end(); }

await withDb("audit_mig_0011", async (pool) => {
  await migrateTo(pool, folderUpTo(11));
  await pool.query("insert into the_plan.ai_agent_permissions(environment,permission,connection_scope,granted) values ('personal','read.missions','*',true),('personal','read.calendar','*',false)");
  await migrateTo(pool, full);
  const rows = (await pool.query("select permission,granted from the_plan.ai_agent_permissions order by permission")).rows.map((row) => `${row.permission}=${row.granted}`);
  results["E · permessi preesistenti (0011 → 0012)"] = rows.join(", ");
});
if (!keep) { const root = new pg.Pool({ connectionString: admin }); for (const db of ["audit_mig_fresh", "audit_mig_0011"]) await root.query(`drop database if exists ${db}`); await root.end(); }
rmSync(full, { recursive: true, force: true });
console.log(JSON.stringify(results, null, 2));
