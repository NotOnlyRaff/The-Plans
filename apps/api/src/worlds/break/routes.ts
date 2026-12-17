import type { FastifyInstance } from "fastify";
import type { Pool } from "pg";
import { boolValue, intValue, invalid, objectValue, stringValue, uuidValue } from "../../mission/validation.js";
import { worldRoute, worldTransaction } from "../http.js";
import { bootstrapBookCollections, breakHistory, breakOverview, getBreak, insertBreak, listBreak, reorderBookCollections, updateBreak } from "./store.js";
import { breakLock, parseBreakKind } from "./validation.js";

export function registerBreakRoutes(app: FastifyInstance, pool: Pool) {
  const prefix = "/world/break";
  worldRoute(app, "GET", `${prefix}/overview`, async () => breakOverview(pool));
  worldRoute(app, "GET", `${prefix}/records/:kind`, async (request) => {
    const kind = parseBreakKind(objectValue(request.params).kind);
    const query = objectValue(request.query);
    return listBreak(pool, kind, {
      archived: query.archived === "true",
      q: stringValue(query.q ?? "", "ricerca", 180),
      projectId: query.projectId === undefined ? undefined : uuidValue(query.projectId),
      parentKey: stringValue(query.parentKey ?? "", "sezione", 100),
      limit: query.limit === undefined ? 24 : intValue(Number(query.limit), "limite", 1, 100),
      offset: query.offset === undefined ? 0 : intValue(Number(query.offset), "offset", 0, 100000),
    });
  });
  worldRoute(app, "GET", `${prefix}/record/:id`, async (request) => getBreak(pool, uuidValue(objectValue(request.params).id)));
  worldRoute(app, "GET", `${prefix}/record/:id/history`, async (request) => breakHistory(pool, uuidValue(objectValue(request.params).id)));
  worldRoute(app, "POST", `${prefix}/records/:kind`, async (request, reply) => {
    const kind = parseBreakKind(objectValue(request.params).kind);
    const row = await worldTransaction(pool, (db) => insertBreak(db, kind, request.body), breakLock);
    reply.code(201);
    return row;
  });
  worldRoute(app, "PATCH", `${prefix}/record/:id`, async (request) => {
    const id = uuidValue(objectValue(request.params).id);
    const body = objectValue(request.body);
    const version = intValue(body.expectedVersion, "versione attesa", 1, 2147483646);
    const archived = body.archived === undefined ? undefined : boolValue(body.archived, "archiviazione");
    return worldTransaction(pool, (db) => updateBreak(db, id, version, body, archived), breakLock);
  });
  worldRoute(app, "POST", `${prefix}/collections/bootstrap`, async () =>
    worldTransaction(pool, (db) => bootstrapBookCollections(db), breakLock));
  worldRoute(app, "POST", `${prefix}/collections/reorder`, async (request) => {
    const body = objectValue(request.body);
    if (!Array.isArray(body.ids) || body.ids.length === 0 || body.ids.length > 100) invalid("Elenco raccolte non valido.");
    const ids = body.ids.map((id) => uuidValue(id));
    return worldTransaction(pool, (db) => reorderBookCollections(db, ids), breakLock);
  });
}
