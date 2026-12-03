import { sql } from "drizzle-orm";
import { createApp } from "./app.js";
import { loadLocalEnv, readApiPort, readDatabaseUrl } from "./config.js";
import { connectDatabase } from "./db/database.js";

async function start() {
  loadLocalEnv();
  const port = readApiPort();
  const { db, pool } = connectDatabase(readDatabaseUrl());
  const app = createApp({
    checkDatabase: () => db.execute(sql`select 1`),
    logger: true,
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
