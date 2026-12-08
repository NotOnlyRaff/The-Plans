import type { FastifyInstance } from "fastify";
import type { Pool } from "pg";
import { MissionError } from "../../mission/db.js";
import { boolValue, intValue, objectValue, stringValue, uuidValue } from "../../mission/validation.js";
import { worldRoute, worldTransaction } from "../http.js";
import { briefcaseLock, convertIdea, createBriefcase, duplicateProject, getBriefcase, listBriefcase, professionalTimeline, revisions, updateBriefcase } from "./store.js";
import { parseKind, parseUpdate } from "./validation.js";

const prefix = "/world/briefcase";

export function registerBriefcaseRoutes(app: FastifyInstance, pool: Pool) {
  worldRoute(app, "GET", `${prefix}/career/timeline`, async () => professionalTimeline(pool));
  worldRoute(app, "GET", `${prefix}/records/:kind`, async (request) => {
    const { kind } = objectValue(request.params);
    const q = objectValue(request.query);
    return listBriefcase(pool, parseKind(kind), {
      q: stringValue(q.q ?? "", "ricerca", 180), state: stringValue(q.state ?? "", "stato", 80),
      archived: q.archived === "true",
      projectId: q.projectId === undefined ? undefined : uuidValue(q.projectId),
      parentId: q.parentId === undefined ? undefined : uuidValue(q.parentId),
      experienceId: q.experienceId === undefined ? undefined : uuidValue(q.experienceId),
      limit: q.limit === undefined ? 24 : intValue(Number(q.limit), "limite", 1, 100),
      offset: q.offset === undefined ? 0 : intValue(Number(q.offset), "offset", 0, 100000),
    });
  });
  worldRoute(app, "GET", `${prefix}/record/:id`, async (request) => getBriefcase(pool, uuidValue(objectValue(request.params).id)));
  worldRoute(app, "GET", `${prefix}/record/:id/history`, async (request) => revisions(pool, uuidValue(objectValue(request.params).id)));
  worldRoute(app, "POST", `${prefix}/records/:kind`, async (request, reply) => {
    const kind = parseKind(objectValue(request.params).kind);
    const result = await worldTransaction(pool, (db) => createBriefcase(db, kind, request.body), briefcaseLock);
    reply.code(201);
    return result;
  });
  worldRoute(app, "PATCH", `${prefix}/record/:id`, async (request) => {
    const id = uuidValue(objectValue(request.params).id);
    const { input, version, archived } = parseUpdate(request.body);
    return worldTransaction(pool, (db) => updateBriefcase(db, id, version, input, archived), briefcaseLock);
  });
  worldRoute(app, "POST", `${prefix}/ideas/:id/convert`, async (request, reply) => {
    const id = uuidValue(objectValue(request.params).id);
    const input = objectValue(request.body);
    if (!boolValue(input.confirmed, "conferma")) throw new MissionError(400, "Conferma la creazione del progetto.");
    const version = intValue(input.expectedVersion, "versione attesa", 1, 2147483646);
    const result = await worldTransaction(pool, (db) => convertIdea(db, id, version), briefcaseLock);
    reply.code(201);
    return result;
  });
  worldRoute(app, "POST", `${prefix}/projects/:id/duplicate`, async (request, reply) => {
    const id = uuidValue(objectValue(request.params).id);
    const title = stringValue(objectValue(request.body).title, "nome", 160, true);
    const result = await worldTransaction(pool, (db) => duplicateProject(db, id, title), briefcaseLock);
    reply.code(201);
    return result;
  });
}
