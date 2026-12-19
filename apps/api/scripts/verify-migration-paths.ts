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

// Sprint 06.5 + 07 · upgrade from 0018, 0019, and 0022 (Personal Worlds): synthetic strategic data,
// an existing mission proposal and existing permissions must survive unchanged (same hash, same grants).
for (const [label, lastIdx] of [["H · aggiornamento da 0018", 18], ["I · aggiornamento da 0019", 19], ["J · aggiornamento da 0022", 22], ["K · aggiornamento da 0025", 25], ["L · aggiornamento da 0026", 26], ["M · aggiornamento da 0027", 27], ["N · aggiornamento da 0028", 28], ["O · aggiornamento da 0029", 29]] as const) {
  const name = `audit_mig_${lastIdx}`;
  await withDb(name, async (pool) => {
    await migrateTo(pool, folderUpTo(lastIdx));
    const goal = (await pool.query("insert into the_plan.goals(title,status) values ('Obiettivo sintetico','ACTIVE') returning id")).rows[0].id as string;
    const record = (await pool.query(`insert into the_plan.strategic_records(kind,title,data) values ('scenario','Scenario sintetico','{"from":"2040-01-01","to":"2040-01-10"}'::jsonb) returning id`)).rows[0].id as string;
    await pool.query("insert into the_plan.strategic_revisions(record_id,version,snapshot) values ($1,1,'{}'::jsonb)", [record]);
    const proposal = (await pool.query(`insert into the_plan.ai_proposals(environment,owner,origin,kind,status,title,rationale,hash,operations,preview,sources,conflicts)
      values ('test','local-owner','agent','missions','awaiting_confirmation','Proposta sintetica','',repeat('a',64),'[{"op":"create","ref":"$a","fields":{"title":"x"}}]'::jsonb,'[]','[]','[]') returning id`)).rows[0].id as string;
    await pool.query("insert into the_plan.ai_agent_permissions(environment,permission,connection_scope,granted) values ('test','read.missions','*',false)");
    // 0030 · an annotation written before comments of a page existed keeps its verse, its quotation and its words
    const noted = lastIdx < 29 ? null : (await pool.query(`with t as (insert into the_plan.cypher_texts(title) values ('Testo sintetico') returning id)
      insert into the_plan.cypher_annotations(text_id,line_id,kind,body,quote) select id,'s1:0','nota','Nota sintetica','Verso sintetico' from t returning id`)).rows[0].id as string;
    await migrateTo(pool, full);
    const problems: string[] = [];
    if (noted && !(await pool.query("select 1 from the_plan.cypher_annotations where id=$1 and line_id='s1:0' and body='Nota sintetica' and quote='Verso sintetico' and anchor='line' and last_line is null", [noted])).rowCount) problems.push("annotazione modificata");
    if (!(await pool.query("select 1 from the_plan.goals where id=$1 and title='Obiettivo sintetico'", [goal])).rowCount) problems.push("obiettivo perso");
    if (!(await pool.query("select 1 from the_plan.strategic_records where id=$1 and version=1", [record])).rowCount) problems.push("scenario perso");
    const kept = (await pool.query("select hash,strategy,kind from the_plan.ai_proposals where id=$1", [proposal])).rows[0];
    if (!kept || kept.hash !== "a".repeat(64) || kept.strategy !== null || kept.kind !== "missions") problems.push("proposta modificata");
    if (!(await pool.query("select 1 from the_plan.ai_agent_permissions where permission='read.missions' and granted=false")).rowCount) problems.push("permesso perso");
    // the new kinds and categories are accepted after the upgrade
    await pool.query(`insert into the_plan.strategic_records(kind,title,data) values ('analysis','Analisi sintetica','{}'::jsonb)`);
    await pool.query("insert into the_plan.ai_agent_permissions(environment,permission,connection_scope,granted) values ('test','propose.strategy','*',false),('test','share.economy','*',false)");
    const same = (await signature(pool)) === reference;
    results[label] = `${same ? "schema identico all'installazione completa" : "SCHEMA DIVERSO"}; dati: ${problems.length ? problems.join(", ") : "conservati (obiettivo, scenario, proposta e impronta, permessi); nuovi tipi accettati"}`;
  });
  if (!keep) { const root = new pg.Pool({ connectionString: admin }); await root.query(`drop database if exists ${name}`); await root.end(); }
}

// Sprint 09.5.B · aggiornamento da 0032: i risparmi inseriti a mano conservano valore e versione, senza registro né missione,
// e dopo l'aggiornamento il registro rifiuta un saldo che non corrisponde ai versamenti.
await withDb("audit_mig_32", async (pool) => {
  await migrateTo(pool, folderUpTo(32));
  await pool.query(`insert into the_plan.economic_positions(title,kind,cents,target_cents,date_precision,version) values ('Risparmio sintetico','savings',42500,100000,'exact',3),('Risparmio senza saldo','savings',null,null,'exact',1)`);
  await pool.query("insert into the_plan.ai_agent_permissions(environment,permission,connection_scope,granted) values ('test','read.economy','*',true)");
  await migrateTo(pool, full);
  const problems: string[] = [];
  const kept = (await pool.query("select title,cents::int,version,opening_cents,task_id from the_plan.economic_positions order by title")).rows;
  if (JSON.stringify(kept) !== JSON.stringify([
    { title: "Risparmio senza saldo", cents: null, version: 1, opening_cents: null, task_id: null },
    { title: "Risparmio sintetico", cents: 42500, version: 3, opening_cents: null, task_id: null },
  ])) problems.push("risparmio preesistente modificato");
  if (!(await pool.query("select 1 from the_plan.ai_agent_permissions where permission='read.economy' and granted")).rowCount) problems.push("permesso perso");
  await pool.query("insert into the_plan.ai_agent_permissions(environment,permission,connection_scope,granted) values ('test','propose.economy','*',false)");
  const refused = await pool.query("update the_plan.economic_positions set opening_cents=100 where title='Risparmio sintetico'").then(() => false, (error: { code?: string }) => error.code === "23514");
  if (!refused) problems.push("saldo incoerente accettato");
  const same = (await signature(pool)) === reference;
  results["P · aggiornamento da 0032"] = `${same ? "schema identico all'installazione completa" : "SCHEMA DIVERSO"}; dati: ${problems.length ? problems.join(", ") : "conservati (risparmi manuali, permessi); registro protetto"}`;
});
if (!keep) { const root = new pg.Pool({ connectionString: admin }); await root.query("drop database if exists audit_mig_32"); await root.end(); }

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
