/**
 * Sprint 03.5 · Demo Universe — gestione del database dimostrativo.
 *
 *   prepare  migrazioni + popolamento solo se la demo è vuota (rieseguibile: non crea duplicati)
 *   reset    cancella SOLO i dati demo (schema the_plan del database ThePlanDemo e .local/demo/attachments),
 *            riapplica le migrazioni e ripopola da zero
 *   check    verifica protezioni e conteggi senza scrivere nulla
 *
 * Uso consigliato: tramite infra/demo/demo.mjs (pnpm demo:start / demo:reset), che avvia prima il container demo.
 */
import { mkdir, rm } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { createApp } from "../../src/app.js";
import { connectDemo, demoConfig, DemoGuardError, demoRoot, verifyDemoDatabase, writeDemoMarker } from "./guard.js";
import { seedTemporalDemo } from "./temporal.js";
import { seedDemo } from "./seed.js";
import { seedJarvisDemo } from "./jarvis.js";

const DATASET = "sprint-03.5-v1";
const command = process.argv[2];

async function counts(pool: ReturnType<typeof connectDemo>) {
  const { rows } = await pool.query<Record<string, number>>(`select
    (select count(*)::int from the_plan.tasks where deleted_at is null) as tasks,
    (select count(*)::int from the_plan.tasks where deleted_at is not null) as trashed,
    (select count(*)::int from the_plan.recurrence_rules where active) as recurring,
    (select count(*)::int from the_plan.goals) as goals,
    (select count(*)::int from the_plan.projects) as projects,
    (select count(*)::int from the_plan.topics) as topics,
    (select count(*)::int from the_plan.resources) as resources,
    (select count(*)::int from the_plan.area_records) as records,
    (select count(*)::int from the_plan.attachments where deleted_at is null) as attachments,
    (select count(*)::int from the_plan.ai_conversations) as jarvis_conversations,
    (select count(*)::int from the_plan.personal_memories) as jarvis_memories,
    (select count(*)::int from the_plan.ai_proposals) as jarvis_proposals,
    (select count(*)::int from the_plan.ai_imports) as jarvis_imports`);
  return rows[0];
}

/** Sprint 05.7 · esempi JARVIS con l'app in ambiente demo (solo simulatore, nessuna AI reale, nessun vault). */
async function seedJarvis(pool: ReturnType<typeof connectDemo>) {
  const app = createApp({ checkDatabase: () => pool.query("select 1"), pool, environment: "demo" });
  try { console.log("[demo] JARVIS:", await seedJarvisDemo(app, pool)); } finally { await app.close(); }
}

async function main() {
  if (!["prepare", "reset", "check"].includes(command ?? "")) {
    console.error("Uso: node --import tsx scripts/demo/run.ts <prepare|reset|check>");
    process.exitCode = 2;
    return;
  }
  const config = demoConfig();
  const pool = connectDemo(config);
  try {
    const state = await verifyDemoDatabase(pool, config.database);
    console.log(`[demo] Database ${config.database} su 127.0.0.1:${config.port} · stato: ${state === "demo" ? "demo riconosciuta" : "vuoto"}.`);
    if (command === "check") {
      if (state === "demo") console.log("[demo] Contenuti:", await counts(pool).catch(() => "schema non ancora migrato"));
      return;
    }

    if (command === "reset" && state === "demo") {
      console.log("[demo] Ripristino: rimuovo i dati demo (schemi the_plan e drizzle di ThePlanDemo, allegati demo).");
      await pool.query("drop schema if exists the_plan cascade; drop schema if exists drizzle cascade;");
      await rm(config.attachmentDir, { recursive: true, force: true });
    }

    await writeDemoMarker(pool);
    await migrate(drizzle(pool), { migrationsFolder: fileURLToPath(new URL("../../drizzle/", import.meta.url)) });
    console.log("[demo] Migrazioni applicate.");

    const { rows } = await pool.query<{ total: number }>("select count(*)::int as total from the_plan.tasks");
    if ((rows[0]?.total ?? 0) > 0) {
      console.log("[demo] Contenuti esistenti preservati; verifico soltanto gli esempi temporali aggiuntivi.");
      const temporalApp=createApp({checkDatabase:()=>pool.query("select 1"),pool});
      try { console.log("[demo] Temporal Command:",await seedTemporalDemo(temporalApp,pool)); } finally { await temporalApp.close(); }
      await seedJarvis(pool);
      console.log("[demo] Contenuti:", await counts(pool));
      return;
    }

    await mkdir(config.attachmentDir, { recursive: true });
    process.env.PLAN_ATTACHMENT_DIR = config.attachmentDir;
    const app = createApp({ checkDatabase: () => pool.query("select 1"), pool });
    try {
      const summary = await seedDemo(app);
      await seedTemporalDemo(app,pool);
      await seedJarvis(pool);
      await pool.query(`insert into demo_meta.environment (key, value) values ('dataset', $1), ('seeded_at', now()::text)
        on conflict (key) do update set value = excluded.value, updated_at = now()`, [DATASET]);
      console.log("[demo] Popolamento completato tramite le API:", summary);
      console.log("[demo] Contenuti:", await counts(pool));
      console.log(`[demo] Allegati in ${config.attachmentDir} (dentro ${demoRoot}).`);
    } finally {
      await app.close();
    }
  } finally {
    await pool.end();
  }
}

try {
  await main();
} catch (error) {
  console.error(error instanceof DemoGuardError ? error.message : error);
  process.exitCode = 1;
}
