/**
 * Sprint 03.5 · Demo Universe — avvia l'API esistente (src/server.ts) sul database dimostrativo.
 * Le variabili sono impostate qui prima del caricamento del server, quindi hanno la precedenza su .env:
 * DATABASE_URL punta a ThePlanDemo, gli allegati vanno in .local/demo/attachments e THE_PLAN_ENV=demo
 * fa rifiutare all'API qualunque database senza il marcatore demo.
 */
import { connectDemo, demoConfig, DemoGuardError, verifyDemoDatabase } from "./guard.js";

try {
  const config = demoConfig();
  const pool = connectDemo(config);
  try {
    if (await verifyDemoDatabase(pool, config.database) !== "demo") {
      throw new DemoGuardError("[demo] Il database demo è vuoto: esegui prima «pnpm demo:start» o «pnpm demo:reset».");
    }
  } finally {
    await pool.end();
  }
  process.env.THE_PLAN_ENV = "demo";
  process.env.DATABASE_URL = config.databaseUrl;
  process.env.API_PORT = String(config.apiPort);
  // Sprint 05.7 · la protezione centralizzata ammette solo l'origine dell'interfaccia di questo ambiente (porta demo).
  process.env.WEB_PORT = String(config.webPort);
  process.env.PLAN_ATTACHMENT_DIR = config.attachmentDir;
  await import("../../src/server.js");
} catch (error) {
  console.error(error instanceof DemoGuardError ? error.message : error);
  process.exitCode = 1;
}
