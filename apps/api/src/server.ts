import { sql } from "drizzle-orm";
import { createApp } from "./app.js";
import { loadLocalEnv, readApiPort, readDatabaseUrl } from "./config.js";
import { connectDatabase } from "./db/database.js";
import type { DataEnvironment } from "@the-plan/contracts";
import { environmentLabels, resolveEnvironment } from "./environment.js";

/**
 * Sprint 05.8 · l'ambiente è deciso una sola volta da src/environment.ts (dichiarazione THE_PLAN_ENV + marcatori del
 * database + cartelle di vault e allegati). Una configurazione contraddittoria ferma l'avvio prima di aprire le rotte.
 */
async function start() {
  loadLocalEnv();
  const port = readApiPort();
  const { db, pool } = connectDatabase(readDatabaseUrl());
  let environment: DataEnvironment;
  let database: string | null;
  try {
    ({ environment, database } = await resolveEnvironment(pool));
  } catch (error) {
    await pool.end();
    throw error;
  }
  console.info(`[the-plan] ${environmentLabels[environment]} · database ${database ?? "non raggiungibile"}`);
  const app = createApp({
    checkDatabase: () => db.execute(sql`select 1`),
    pool,
    logger: true,
    environment,
    databaseName: database ?? undefined,
  });

  pool.on("error", () => app.log.warn("Connessione PostgreSQL interrotta."));
  app.addHook("onClose", async () => pool.end());

  try {
    await app.listen({ host: "127.0.0.1", port });
  } catch (error) {
    await app.close();
    throw error;
  }

  function shutdown() {
    void app.close().catch(() => {
      app.log.error("Arresto dell'API non riuscito.");
      process.exitCode = 1;
    });
  }

  process.once("SIGINT", shutdown);
  process.once("SIGTERM", shutdown);
}

try {
  await start();
} catch (error) {
  console.error(error instanceof Error ? error.message : "Avvio dell'API non riuscito.");
  process.exitCode = 1;
}
