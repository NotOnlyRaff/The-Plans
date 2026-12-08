import { sql } from "drizzle-orm";
import { createApp, type ReadinessCheckResult } from "./app.js";
import { findInheritedPersonalConflicts, loadLocalEnv, readApiPort, readDatabaseUrl, sanitizeDatabaseTarget } from "./config.js";
import { connectDatabase } from "./db/database.js";
import { classifyDatabaseError, sanitizeErrorMessage } from "./db/errors.js";
import { inspectMigrationState } from "./db/migrations.js";
import type { DataEnvironment, ReadinessState } from "@the-plan/contracts";
import { decideEnvironment, environmentLabels, readDatabaseFacts, resolveEnvironmentDetailed } from "./environment.js";

/**
 * Sprint 05.8 + HOTFIX INFRA-01:
 * - valida eventuali conflitti ereditati prima di connettersi;
 * - registra subito la gestione errori del pool PostgreSQL;
 * - attende con retry limitati un PostgreSQL ancora in fase di avvio;
 * - verifica compatibilità di ambiente e migrazioni sia allo start sia su /ready.
 */
async function start() {
  loadLocalEnv();
  const envConflicts = findInheritedPersonalConflicts();
  if (envConflicts.length > 0) {
    throw new Error(`Configurazione di sessione in conflitto con .env:\n- ${envConflicts.join("\n- ")}`);
  }

  const port = readApiPort();
  const connectionString = readDatabaseUrl();
  const target = sanitizeDatabaseTarget(connectionString);
  let poolLogger: { warn: (msg: string) => void } = {
    warn: (msg) => console.warn(msg),
  };

  const { db, pool } = connectDatabase(connectionString, {
    onPoolError(error) {
      poolLogger.warn(`Connessione PostgreSQL interrotta: ${sanitizeErrorMessage(error.message)}`);
    },
  });

  let environment: DataEnvironment;
  let database: string | null;
  let initialState: ReadinessState = "ready";
  let initialMessage: string | undefined;

  try {
    const resolved = await resolveEnvironmentDetailed(pool, process.env, { retries: 3, baseDelayMs: 350 });
    environment = resolved.environment;
    database = resolved.database;
    if (resolved.databaseState) initialState = resolved.databaseState;
    initialMessage = resolved.message;
  } catch (error) {
    await pool.end();
    throw error;
  }

  let verifiedMigrationState: ReadinessState | null = null;

  async function checkReadiness(): Promise<ReadinessCheckResult> {
    try {
      const facts = await readDatabaseFacts(pool);
      const detected = decideEnvironment(facts, process.env);
      if (detected !== environment) {
        return {
          ready: false,
          state: "env_mismatch",
          environment,
          database: facts.database,
          message: `Il database raggiunto (${facts.database}) appartiene a "${detected}" anziché "${environment}".`,
        };
      }
      database = facts.database;

      if (verifiedMigrationState !== "ready") {
        const mig = await inspectMigrationState(pool);
        if (mig.state === "empty" || mig.state === "pending") {
          verifiedMigrationState = "migrations_required";
          return {
            ready: false,
            state: "migrations_required",
            environment,
            database,
            pendingMigrations: mig.pendingTags.length,
            message: mig.reason ?? "Applica le migrazioni PostgreSQL prima di usare i dati.",
          };
        }
        if (mig.state === "ahead" || mig.state === "mismatch") {
          verifiedMigrationState = "schema_incompatible";
          return {
            ready: false,
            state: "schema_incompatible",
            environment,
            database,
            message: mig.reason ?? "Schema PostgreSQL non compatibile con questa versione di THE PLAN.",
          };
        }
        verifiedMigrationState = "ready";
      } else {
        await db.execute(sql`select 1`);
      }

      return { ready: true, state: "ready", environment, database };
    } catch (error) {
      verifiedMigrationState = null;
      const classified = classifyDatabaseError(error);
      return {
        ready: false,
        state: classified.readinessState ?? "unreachable",
        environment,
        database,
        message: classified.userMessage,
      };
    }
  }

  if (database) {
    const startupReady = await checkReadiness();
    initialState = startupReady.state;
    if (!startupReady.ready && environment !== "personal") {
      await pool.end();
      throw new Error(startupReady.message ?? "Database dell'ambiente isolato non pronto.");
    }
    if (!startupReady.ready) {
      console.warn(`[the-plan] Avvio in modalità degradata (${startupReady.state}): ${startupReady.message}`);
    }
  } else {
    console.warn(`[the-plan] Avvio senza PostgreSQL su ${target.host}:${target.port}/${target.database}: ${initialMessage ?? "database non raggiungibile."}`);
  }

  console.info(`[the-plan] ${environmentLabels[environment]} · database ${database ?? `${target.database} (non disponibile)`}`);

  const app = createApp({
    checkDatabase: () => db.execute(sql`select 1`),
    checkReadiness,
    pool,
    logger: true,
    environment,
    databaseName: database ?? undefined,
    initialDatabaseState: initialState,
    ai: { environment },
  });

  poolLogger = { warn: (msg) => app.log.warn(msg) };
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
  console.error(error instanceof Error ? sanitizeErrorMessage(error.message) : "Avvio dell'API non riuscito.");
  process.exitCode = 1;
}
