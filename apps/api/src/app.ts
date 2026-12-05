import type { EnvironmentResponse, HealthResponse, ReadinessResponse } from "@the-plan/contracts";
import Fastify from "fastify";
import type { Pool } from "pg";
import { registerAttachmentRoutes } from "./mission/attachmentRoutes.js";
import { registerRecurrenceRoutes } from "./mission/recurrenceRoutes.js";
import { registerTaskRoutes } from "./mission/taskRoutes.js";
import { registerTemporalRoutes } from "./mission/temporalRoutes.js";
import { registerWorldRoutes } from "./mission/worldRoutes.js";

interface AppOptions {
  checkDatabase: () => Promise<unknown>;
  logger?: boolean;
  pool?: Pool;
  /** Sprint 03.5 · "demo" only when the connected database carries the demo marker (checked at startup). */
  environment?: EnvironmentResponse["mode"];
}

export function createApp({ checkDatabase, logger = false, pool, environment = "personal" }: AppOptions) {
  const app = Fastify({ logger });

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
    registerRecurrenceRoutes(app, pool);
    registerWorldRoutes(app, pool);
    registerAttachmentRoutes(app, pool);
  }

  return app;
}
