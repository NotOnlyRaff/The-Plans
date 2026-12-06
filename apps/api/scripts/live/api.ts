/**
 * Sprint 05.8 · avvia l'API esistente (src/server.ts) sull'ambiente di collaudo live. Le variabili sono impostate qui
 * prima del caricamento del server, quindi prevalgono su .env; src/environment.ts le verifica di nuovo all'avvio.
 */
import { mkdir } from "node:fs/promises";
import { connectLive, liveConfig, LiveGuardError, liveProcessEnv, verifyLiveDatabase } from "./guard.js";

try {
  const config = liveConfig();
  const pool = connectLive(config);
  try {
    if (await verifyLiveDatabase(pool, config.database) !== "live") throw new LiveGuardError("[live] Il database di collaudo è vuoto: esegui prima «pnpm live:start».");
  } finally { await pool.end(); }
  await mkdir(config.attachmentDir, { recursive: true });
  delete process.env.THE_PLAN_AI_MOCK;
  Object.assign(process.env, liveProcessEnv(config));
  await import("../../src/server.js");
} catch (error) {
  console.error(error instanceof LiveGuardError ? error.message : error);
  process.exitCode = 1;
}
