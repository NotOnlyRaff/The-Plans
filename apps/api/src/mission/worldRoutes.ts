import type { AreaId, WorldEntity } from "@the-plan/contracts";
import type { FastifyInstance, FastifyReply } from "fastify";
import type { Pool } from "pg";
import { getArea, getWorld, getWorldItem, listAreas, listWorldItems, mutateWorldItem, searchWorlds, worldHistory } from "./worldStore.js";
import { areaIds, validUuid, validateWorldBody, WorldError, worldEntities } from "./worldValidation.js";

type WorldRequest = {
  Params: { areaId: string; entity: string; id: string };
  Querystring: { q?: unknown };
};

function parseArea(id: string) {
  if (!areaIds.includes(id as AreaId)) throw new WorldError(404, "Area non trovata.");
  return id as AreaId;
}

function parseEntity(name: string) {
  if (!worldEntities.includes(name as WorldEntity)) throw new WorldError(404, "Tipo di contenuto non disponibile.");
  return name as WorldEntity;
}

function parseId(id: string) {
  if (!validUuid(id)) throw new WorldError(400, "Identificatore non valido.");
  return id.toLowerCase();
}

async function respond(reply: FastifyReply, action: () => Promise<unknown>, status = 200) {
  try {
    return reply.code(status).send(await action());
  } catch (error) {
    if (error instanceof WorldError) return reply.code(error.status).send({ message: error.message });
    const code = error && typeof error === "object" && "code" in error ? error.code : "";
    if (code === "23503" || code === "23505" || code === "23514") {
      return reply.code(409).send({ message: "I dati o i collegamenti del contenuto sono cambiati. Aggiorna la vista e riprova." });
    }
    if (typeof code === "string" && (/^(08|57)/u.test(code) || ["42P01", "ECONNREFUSED", "ETIMEDOUT"].includes(code))) {
      return reply.code(503).send({ message: "Dati delle aree non disponibili. Verifica PostgreSQL e le migrazioni locali." });
    }
    return reply.code(500).send({ message: "Errore durante l'accesso ai contenuti dell'area." });
  }
}

export function registerWorldRoutes(app: FastifyInstance, pool: Pool) {
  app.get("/areas", (_, reply) => respond(reply, () => listAreas(pool)));
  app.get<WorldRequest>("/areas/:areaId", ({ params }, reply) => respond(reply, () => getArea(pool, parseArea(params.areaId))));

  app.get<WorldRequest>("/worlds/:areaId", ({ params }, reply) => respond(reply, () => getWorld(pool, parseArea(params.areaId))));
  app.get<WorldRequest>("/worlds/:areaId/history", ({ params }, reply) => respond(reply, () => worldHistory(pool, parseArea(params.areaId))));
  app.get<WorldRequest>("/worlds/:areaId/:entity", ({ params }, reply) => respond(reply, () =>
    listWorldItems(pool, parseArea(params.areaId), parseEntity(params.entity)),
  ));
  app.get<WorldRequest>("/worlds/:areaId/:entity/:id", ({ params }, reply) => respond(reply, () =>
    getWorldItem(pool, parseArea(params.areaId), parseEntity(params.entity), parseId(params.id)),
  ));
  app.post<WorldRequest>("/worlds/:areaId/:entity", ({ params, body }, reply) => respond(reply, () => {
    const area = parseArea(params.areaId);
    const entity = parseEntity(params.entity);
    return mutateWorldItem(pool, area, entity, validateWorldBody(entity, area, body, true));
  }, 201));
  app.patch<WorldRequest>("/worlds/:areaId/:entity/:id", ({ params, body }, reply) => respond(reply, () => {
    const area = parseArea(params.areaId);
    const entity = parseEntity(params.entity);
    const id = parseId(params.id);
    return mutateWorldItem(pool, area, entity, validateWorldBody(entity, area, body, false), id);
  }));
  app.get<WorldRequest>("/world-search", ({ query }, reply) => respond(reply, async () => {
    if (typeof query.q !== "string" || query.q.length > 200 || query.q.includes("\u0000")) throw new WorldError(400, "Inserisci un termine di ricerca valido.");
    const text = query.q.trim();
    return text ? searchWorlds(pool, text) : [];
  }));
}
