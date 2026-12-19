import type { DataEnvironment, EnvironmentResponse, HealthResponse, ReadinessResponse, ReadinessState } from "@the-plan/contracts";
import Fastify, { type FastifyServerOptions } from "fastify";
import type { Pool } from "pg";
import { registerAttachmentRoutes } from "./mission/attachmentRoutes.js";
import { registerRecurrenceRoutes } from "./mission/recurrenceRoutes.js";
import { registerTaskRoutes } from "./mission/taskRoutes.js";
import { registerFocusRoutes } from "./mission/focusRoutes.js";
import { registerPlanningRoutes } from "./mission/planningRoutes.js";
import { registerTemporalRoutes } from "./mission/temporalRoutes.js";
import { registerWorldRoutes } from "./mission/worldRoutes.js";
import { resetSignalCache } from "./life/signals.js";
import { registerStrategicRoutes } from "./strategic/routes.js";
import { registerEconomicRoutes } from "./economic/routes.js";
import { registerSavingsRoutes } from "./savings/routes.js";
import { registerAiRoutes } from "./ai/routes.js";
import type { AiRuntime, AiRuntimeOptions } from "./ai/runtime.js";
import { configuredOrigins, createLocalRequestGuard } from "./ai/agency/guard.js";
import { attachmentStorageKind, environmentLabels } from "./environment.js";
import { registerWorldModules, worldBinaryRoutes } from "./worlds/registry.js";
import { classifyDatabaseError } from "./db/errors.js";

export interface ReadinessCheckResult {
  ready: boolean;
  state: ReadinessState;
  environment?: DataEnvironment;
  database?: string | null;
  pendingMigrations?: number;
  message?: string;
}

interface AppOptions {
  checkDatabase: () => Promise<unknown>;
  /** Diagnostica approfondita opzionale per /ready (raggiungibilità, autenticazione, ambiente, migrazioni). */
  checkReadiness?: () => Promise<ReadinessCheckResult>;
  /** Sprint 05.1 · anche opzioni del logger (i test AI catturano i log per verificare l'assenza di segreti). */
  logger?: FastifyServerOptions["logger"];
  pool?: Pool;
  /** Sprint 05.8 · ambiente canonico deciso all'avvio (src/environment.ts). Assente solo nei test: rilevato dal runtime AI. */
  environment?: DataEnvironment;
  /** Nome del database collegato, mostrato da /environment (mai l'indirizzo). */
  databaseName?: string;
  /** Stato iniziale del database se avviato in modalità degradata. */
  initialDatabaseState?: ReadinessState;
  /** Sprint 05.1 · AI Gateway: runtime già pronto (test) oppure opzioni; di default provider reali in personale, solo simulatore in demo. */
  ai?: AiRuntime | AiRuntimeOptions;
  /** Sprint 05.7 · origini dell'interfaccia ammesse (predefinito: WEB_PORT su loopback e THE_PLAN_WEB_ORIGINS). */
  allowedOrigins?: Set<string>;
}

export function createApp({
  checkDatabase,
  checkReadiness,
  logger = false,
  pool,
  environment,
  databaseName,
  initialDatabaseState,
  ai,
  allowedOrigins,
}: AppOptions) {
  const app = Fastify({ logger });
  let currentDatabaseName: string | null = databaseName ?? null;
  let currentDatabaseState: ReadinessState | undefined = initialDatabaseState;

  // Sprint 05.7 · un solo punto di protezione per tutte le rotte locali (vedi ai/agency/guard.ts).
  // Sprint 06.4 · review signals are evaluated on access; any change to the data invalidates the short-lived shared result.
  app.addHook("onResponse", async (request) => { if (request.method !== "GET" && request.method !== "HEAD") resetSignalCache(); });
  app.addHook("onRequest", createLocalRequestGuard({
    allowedOrigins: allowedOrigins ?? configuredOrigins(),
    binaryRoutes: [/^\/tasks\/[0-9a-f-]{36}\/attachments$/iu, ...worldBinaryRoutes()],
  }));

  app.get<{ Reply: HealthResponse }>("/health", async () => ({ status: "ok" }));
  let runtime: AiRuntime | null = null;
  // Sprint 05.8 · una sola risposta coerente: ambiente dei dati, database, provider e vault effettivi del runtime.
  app.get<{ Reply: EnvironmentResponse }>("/environment", async () => {
    if (runtime) await runtime.ready;
    const mode: DataEnvironment = runtime?.environment ?? environment ?? "personal";
    const providers = runtime ? [...runtime.providers.keys()] : [];
    return {
      mode,
      label: environmentLabels[mode],
      database: currentDatabaseName,
      ...(currentDatabaseState ? { databaseState: currentDatabaseState } : {}),
      ai: { providers, realProviders: providers.some((id) => id !== "mock"), vault: runtime?.vault.kind ?? "disabled" },
      storage: attachmentStorageKind(),
    };
  });

  app.get<{ Reply: ReadinessResponse }>("/ready", async (_request, reply) => {
    if (checkReadiness) {
      const checkedAt = new Date().toISOString();
      try {
        const result = await checkReadiness();
        currentDatabaseState = result.state;
        if (result.database !== undefined) currentDatabaseName = result.database;
        if (result.ready) {
          return reply.send({
            status: "ready",
            state: result.state,
            environment: result.environment ?? runtime?.environment ?? environment,
            database: result.database ?? currentDatabaseName,
            checkedAt,
          });
        }
        return reply.code(503).send({
          status: "unavailable",
          state: result.state,
          environment: result.environment ?? runtime?.environment ?? environment,
          database: result.database ?? currentDatabaseName,
          ...(result.pendingMigrations !== undefined ? { pendingMigrations: result.pendingMigrations } : {}),
          ...(result.message ? { message: result.message } : {}),
          checkedAt,
        });
      } catch (error) {
        const classified = classifyDatabaseError(error);
        currentDatabaseState = classified.readinessState ?? "unreachable";
        app.log.warn({ pgCode: classified.pgCode, kind: classified.kind }, "Verifica della connessione PostgreSQL fallita.");
        return reply.code(503).send({
          status: "unavailable",
          state: currentDatabaseState,
          environment: runtime?.environment ?? environment,
          database: currentDatabaseName,
          message: classified.userMessage,
          checkedAt,
        });
      }
    }

    try {
      await checkDatabase();
      currentDatabaseState = "ready";
      return reply.send({ status: "ready" });
    } catch {
      currentDatabaseState = "unreachable";
      app.log.warn("Verifica della connessione PostgreSQL fallita.");
      return reply.code(503).send({ status: "unavailable" });
    }
  });

  if (pool) {
    registerTaskRoutes(app, pool);
    registerFocusRoutes(app, pool);
    registerTemporalRoutes(app, pool);
    registerPlanningRoutes(app, pool);
    registerRecurrenceRoutes(app, pool);
    registerWorldRoutes(app, pool);
    registerStrategicRoutes(app, pool);
    registerEconomicRoutes(app, pool);
    registerSavingsRoutes(app, pool);
    registerAttachmentRoutes(app, pool);
    // Sprint 07 · Personal Worlds: each world owns /world/<id>/* (docs/worlds/sprint-07-parallel-contract.md).
    registerWorldModules(app, pool);
    runtime = registerAiRoutes(app, pool, ai ?? { environment });
  }

  return app;
}
