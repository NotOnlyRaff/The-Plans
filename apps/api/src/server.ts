import { sql } from "drizzle-orm";
import { createApp } from "./app.js";
import { loadLocalEnv, readApiPort, readDatabaseUrl } from "./config.js";
import { connectDatabase } from "./db/database.js";
import type { Pool } from "pg";

/**
 * Sprint 03.5 · the demo database carries demo_meta.environment = 'demo'. An API started for the demo
 * (THE_PLAN_ENV=demo) refuses any database without that marker, so it can never write to the personal one.
 */
async function detectEnvironment(pool: Pool): Promise<"demo" | "personal"> {
  const wantsDemo = process.env.THE_PLAN_ENV === "demo";
  let demo = false;
  try {
    const marker = await pool.query<{ found: boolean }>("select to_regclass('demo_meta.environment') is not null as found");
    if (marker.rows[0]?.found) {
      const { rows } = await pool.query<{ value: string }>("select value from demo_meta.environment where key = 'environment'");
      demo = rows[0]?.value === "demo";
    }
  } catch (error) {
    if (wantsDemo) throw error;
  }
  if (wantsDemo && !demo) {
    await pool.end();
    throw new Error("THE_PLAN_ENV=demo ma il database collegato non è quello dimostrativo: avvio annullato.");
  }
  return demo ? "demo" : "personal";
}

async function start() {
  loadLocalEnv();
  const port = readApiPort();
  const { db, pool } = connectDatabase(readDatabaseUrl());
  const environment = await detectEnvironment(pool);
  const app = createApp({
    checkDatabase: () => db.execute(sql`select 1`),
    pool,
    logger: true,
    environment,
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
