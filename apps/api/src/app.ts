import type { HealthResponse, ReadinessResponse } from "@the-plan/contracts";
import Fastify from "fastify";

interface AppOptions {
  checkDatabase: () => Promise<unknown>;
  logger?: boolean;
}

export function createApp({ checkDatabase, logger = false }: AppOptions) {
  const app = Fastify({ logger });

  app.get<{ Reply: HealthResponse }>("/health", async () => ({ status: "ok" }));

  app.get<{ Reply: ReadinessResponse }>("/ready", async (_request, reply) => {
    try {
      await checkDatabase();
      return reply.send({ status: "ready" });
    } catch {
      app.log.warn("Verifica della connessione PostgreSQL fallita.");
      return reply.code(503).send({ status: "unavailable" });
    }
  });

  return app;
}
