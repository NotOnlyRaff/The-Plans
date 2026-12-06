/**
 * Sprint 05.8 · gestione del database di collaudo live.
 *   prepare  marcatore + migrazioni + pochi dati sintetici «[COLLAUDO]» solo la prima volta (rieseguibile)
 *   check    verifica protezioni e conteggi senza scrivere
 * Nessun reset distruttivo: per ripartire da zero si elimina il volume Compose «the-plan-live» a mano.
 */
import { mkdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { connectLive, liveConfig, LiveGuardError, liveProcessEnv, verifyLiveDatabase, writeLiveMarker } from "./guard.js";
import { seedLiveTest } from "./seed.js";

const command = process.argv[2];

async function main() {
  if (!["prepare", "check"].includes(command ?? "")) { console.error("Uso: node --import tsx scripts/live/run.ts <prepare|check>"); process.exitCode = 2; return; }
  const config = liveConfig();
  const pool = connectLive(config);
  try {
    const state = await verifyLiveDatabase(pool, config.database);
    console.log(`[live] Database ${config.database} su 127.0.0.1:${config.port} · stato: ${state === "live" ? "collaudo riconosciuto" : "vuoto"}. Vault dedicato: ${config.secretsDir}`);
    if (command === "check") return;
    await writeLiveMarker(pool);
    await migrate(drizzle(pool), { migrationsFolder: fileURLToPath(new URL("../../drizzle/", import.meta.url)) });
    console.log("[live] Migrazioni applicate.");
    await mkdir(config.attachmentDir, { recursive: true });
    delete process.env.THE_PLAN_AI_MOCK;
    Object.assign(process.env, liveProcessEnv(config));
    console.log("[live] Dati sintetici:", await seedLiveTest(pool));
  } finally { await pool.end(); }
}

try { await main(); } catch (error) {
  console.error(error instanceof LiveGuardError ? error.message : error);
  process.exitCode = 1;
}
