import { fileURLToPath } from "node:url";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { loadLocalEnv, readDatabaseUrl } from "../src/config.js";
import { connectDatabase } from "../src/db/database.js";

async function applyMigrations() {
  loadLocalEnv();
  const { db, pool } = connectDatabase(readDatabaseUrl());
  const migrationsFolder = fileURLToPath(new URL("../drizzle/", import.meta.url));

  try {
    await migrate(db, { migrationsFolder });
    console.log("Migrazioni PostgreSQL verificate e applicate.");
  } catch (error) {
    console.error("Migrazione PostgreSQL non riuscita. Verifica istanza, credenziali e permessi dello schema.");
    if (error instanceof Error && error.cause instanceof Error && "code" in error.cause) {
      console.error(`Codice errore: ${String(error.cause.code)}`);
    }
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}

try {
  await applyMigrations();
} catch (error) {
  console.error(error instanceof Error ? error.message : "Migrazione PostgreSQL non riuscita.");
  process.exitCode = 1;
}
