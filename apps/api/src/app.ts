import type { EnvironmentResponse, HealthResponse, ReadinessResponse } from "@the-plan/contracts";
import Fastify, { type FastifyServerOptions } from "fastify";
import type { Pool } from "pg";
import { registerAttachmentRoutes } from "./mission/attachmentRoutes.js";
import { registerRecurrenceRoutes } from "./mission/recurrenceRoutes.js";
import { registerTaskRoutes } from "./mission/taskRoutes.js";
import { registerPlanningRoutes } from "./mission/planningRoutes.js";
import { registerTemporalRoutes } from "./mission/temporalRoutes.js";
import { registerWorldRoutes } from "./mission/worldRoutes.js";
import { registerStrategicRoutes } from "./strategic/routes.js";
import { registerAiRoutes } from "./ai/routes.js";
import type { AiRuntime, AiRuntimeOptions } from "./ai/runtime.js";
import { configuredOrigins, createLocalRequestGuard } from "./ai/agency/guard.js";

interface AppOptions {
  checkDatabase: () => Promise<unknown>;
  /** Sprint 05.1 · anche opzioni del logger (i test AI catturano i log per verificare l'assenza di segreti). */
  logger?: FastifyServerOptions["logger"];
  pool?: Pool;
  /** Sprint 03.5 · "demo" only when the connected database carries the demo marker (checked at startup). */
  environment?: EnvironmentResponse["mode"];
  /** Sprint 05.1 · AI Gateway: runtime già pronto (test) oppure opzioni; di default provider reali in personale, solo simulatore in demo. */
  ai?: AiRuntime | AiRuntimeOptions;
  /** Sprint 05.7 · origini dell'interfaccia ammesse (predefinito: WEB_PORT su loopback e THE_PLAN_WEB_ORIGINS). */
  allowedOrigins?: Set<string>;
}

export function createApp({ checkDatabase, logger = false, pool, environment = "personal", ai, allowedOrigins }: AppOptions) {
  const app = Fastify({ logger });
  // Sprint 05.7 · un solo punto di protezione per tutte le rotte locali (vedi ai/agency/guard.ts).
  app.addHook("onRequest", createLocalRequestGuard({
    allowedOrigins: allowedOrigins ?? configuredOrigins(),
    binaryRoutes: [/^\/tasks\/[0-9a-f-]{36}\/attachments$/iu],
  }));

  app.get<{ Reply: HealthResponse }>("/health", async () => ({ status: "ok" }));
  app.get<{ Reply: EnvironmentResponse }>("/environment", async () => ({ mode: environment }));

  app.get<{ Reply: ReadinessResponse }>("/ready", async (_request, reply) => {
    try {
      await checkDatabase();
      return reply.send({ status: "ready" });
    } catch {
      app.log.warn("Verifica della connessione PostgreSQL fallita.");
      return reply.code(503).send({ status: "unavailable" });
    }
  });

  if (pool) {
    registerTaskRoutes(app, pool);
    registerTemporalRoutes(app, pool);
    registerPlanningRoutes(app, pool);
    registerRecurrenceRoutes(app, pool);
    registerWorldRoutes(app, pool);
    registerStrategicRoutes(app, pool);
    registerAttachmentRoutes(app, pool);
    registerAiRoutes(app, pool, ai ?? { environment });
  }

  return app;
}
