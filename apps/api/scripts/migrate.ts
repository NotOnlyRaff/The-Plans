import { fileURLToPath } from "node:url";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { findInheritedPersonalConflicts, loadLocalEnv, readDatabaseUrl, sanitizeDatabaseTarget } from "../src/config.js";
import { connectDatabase } from "../src/db/database.js";
import { classifyDatabaseError } from "../src/db/errors.js";
import { inspectMigrationState } from "../src/db/migrations.js";
import { resolveEnvironmentDetailed } from "../src/environment.js";

async function applyMigrations() {
  loadLocalEnv();
  const conflicts = findInheritedPersonalConflicts();
  if (conflicts.length > 0) {
    console.error("[migrazioni] Bloccato: variabili di sessione in conflitto con .env:");
    for (const conflict of conflicts) console.error(` - ${conflict}`);
    process.exitCode = 1;
    return;
  }

  const connectionString = readDatabaseUrl();
  const target = sanitizeDatabaseTarget(connectionString);
  const { db, pool } = connectDatabase(connectionString, { connectionTimeoutMillis: 5_000, queryTimeoutMillis: 60_000 });
  const migrationsFolder = fileURLToPath(new URL("../drizzle/", import.meta.url));

  try {
    const resolved = await resolveEnvironmentDetailed(pool, process.env, { retries: 2, baseDelayMs: 400 });
    if (!resolved.database) {
      console.error(`[migrazioni] Impossibile raggiungere ${target.database} su ${target.host}:${target.port}: ${resolved.message ?? "PostgreSQL non disponibile."}`);
      process.exitCode = 1;
      return;
    }

    const before = await inspectMigrationState(pool, migrationsFolder);
    if (before.state === "ahead" || before.state === "mismatch") {
      console.error(`[migrazioni] Verifica fallita su ${target.database} (${resolved.environment}): ${before.reason}`);
      process.exitCode = 1;
      return;
    }

    if (before.state === "up_to_date") {
      console.log(`[migrazioni] Schema su ${target.database} (${resolved.environment}) già aggiornato (${before.expectedCount} migrazioni verificate).`);
      return;
    }

    console.log(`[migrazioni] Applico ${before.pendingTags.length} migrazioni su ${target.database} (${target.host}:${target.port}, ambiente ${resolved.environment})…`);
    await migrate(db, { migrationsFolder });

    const after = await inspectMigrationState(pool, migrationsFolder);
    if (after.state !== "up_to_date") {
      console.error(`[migrazioni] Verifica post-migrazione non superata: ${after.reason ?? after.state}`);
      process.exitCode = 1;
      return;
    }

    console.log(`[migrazioni] Migrazioni PostgreSQL verificate e applicate (${after.appliedCount}/${after.expectedCount}).`);
  } catch (error) {
    const classified = classifyDatabaseError(error);
    console.error(`[migrazioni] ${classified.userMessage}`);
    if (classified.pgCode) console.error(`Codice PostgreSQL: ${classified.pgCode}`);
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
