import type { FastifyInstance } from "fastify";
import type { Pool } from "pg";
import type { AiEnvironment } from "../../ai/runtime.js";
import { isAuditDatabaseName, readDatabaseFacts } from "../../environment.js";
import { worldRoute, worldTransaction } from "../http.js";
import { runReflectiveCompanion } from "./agent.js";
import { mindLock, P } from "./common.js";
import { createEntry, deleteEntry, getEntryDetail, getOverview, listEntries, listExternalTargets, updateEntry } from "./entries.js";
import { deleteMindFile, getMindFile, mindFileStream, storeMindFile, unlinkMindFiles } from "./files.js";
import { createCheckin, deleteCheckin, getObservatoryReport, updateCheckin } from "./observatory.js";
import { addGroupItem, createGroup, createLink, deleteGroup, deleteLink, getUniverse, removeGroupItem, updateGroup } from "./universe.js";
import { exportMindData, getVaultSettings, revokeAllSharing, updateVaultSettings, verifyUiLockPin } from "./vault.js";

async function resolveEnvironment(pool: Pool): Promise<AiEnvironment> {
  const declared = process.env.THE_PLAN_ENV;
  if (declared === "demo" || declared === "test" || declared === "live" || declared === "personal") return declared;
  const facts = await readDatabaseFacts(pool);
  if (facts.demoMarker) return "demo";
  if (facts.liveMarker) return "live";
  if (isAuditDatabaseName(facts.database)) return "test";
  return "personal";
}

export function registerMindRoutes(app: FastifyInstance, pool: Pool) {
  // Overview & Mind Palace
  worldRoute(app, "GET", `${P}/overview`, () => getOverview(pool));
  worldRoute(app, "GET", `${P}/external-targets`, () => listExternalTargets(pool));

  // Inner Journal Engine (shared across rooms)
  worldRoute(app, "GET", `${P}/entries`, (req) => listEntries(pool, req.query as Record<string, string | undefined>));
  worldRoute(app, "POST", `${P}/entries`, async (req, reply) => {
    const entry = await worldTransaction(pool, (db) => createEntry(db, req.body), mindLock);
    return reply.code(201).send(entry);
  });
  worldRoute(app, "GET", `${P}/entries/:id`, (req) => getEntryDetail(pool, (req.params as { id: string }).id));
  worldRoute(app, "PATCH", `${P}/entries/:id`, (req) =>
    worldTransaction(pool, (db) => updateEntry(db, (req.params as { id: string }).id, req.body), mindLock),
  );
  worldRoute(app, "DELETE", `${P}/entries/:id`, async (req) => {
    const res = await worldTransaction(pool, (db) => deleteEntry(db, (req.params as { id: string }).id, req.body), mindLock);
    await unlinkMindFiles(res.storageKeys);
    return { deleted: true };
  });

  // Canonical Attachments (PLAN_ATTACHMENT_DIR/mind)
  worldRoute(app, "POST", `${P}/entries/:id/files`, async (req, reply) => {
    const { id } = req.params as { id: string };
    const file = await storeMindFile(pool, id, req.body, req.headers["x-file-name"]);
    return reply.code(201).send(file);
  });
  worldRoute(app, "GET", `${P}/entries/:id/files/:fileId`, async (req, reply) => {
    const { id, fileId } = req.params as { id: string; fileId: string };
    const file = await getMindFile(pool, id, fileId);
    const encoded = encodeURIComponent(file.filename).replace(/['()*]/gu, (c) => "%" + c.charCodeAt(0).toString(16));
    return reply.headers({
      "X-Content-Type-Options": "nosniff",
      "Content-Disposition": `attachment; filename*=UTF-8''${encoded}`,
    }).type(file.mime).send(mindFileStream(file.storageKey));
  });
  worldRoute(app, "DELETE", `${P}/entries/:id/files/:fileId`, (req) => {
    const { id, fileId } = req.params as { id: string; fileId: string };
    return deleteMindFile(pool, id, fileId);
  });

  // Thought Universe: Links & Groups (Constellations, Nebulae, Orbits)
  worldRoute(app, "GET", `${P}/universe`, (req) => {
    const query = req.query as Record<string, string | undefined>;
    return getUniverse(pool, query.archived === "true");
  });
  worldRoute(app, "POST", `${P}/links`, async (req, reply) => {
    const link = await worldTransaction(pool, (db) => createLink(db, req.body), mindLock);
    return reply.code(201).send(link);
  });
  worldRoute(app, "DELETE", `${P}/links/:id`, (req) =>
    worldTransaction(pool, (db) => deleteLink(db, (req.params as { id: string }).id), mindLock),
  );
  worldRoute(app, "POST", `${P}/groups`, async (req, reply) => {
    const group = await worldTransaction(pool, (db) => createGroup(db, req.body), mindLock);
    return reply.code(201).send(group);
  });
  worldRoute(app, "PATCH", `${P}/groups/:id`, (req) =>
    worldTransaction(pool, (db) => updateGroup(db, (req.params as { id: string }).id, req.body), mindLock),
  );
  worldRoute(app, "DELETE", `${P}/groups/:id`, (req) =>
    worldTransaction(pool, (db) => deleteGroup(db, (req.params as { id: string }).id), mindLock),
  );
  worldRoute(app, "POST", `${P}/groups/:id/items`, (req) => {
    const { id } = req.params as { id: string };
    const body = (req.body ?? {}) as { entryId?: string };
    return worldTransaction(pool, (db) => addGroupItem(db, id, String(body.entryId ?? "")), mindLock);
  });
  worldRoute(app, "DELETE", `${P}/groups/:id/items/:entryId`, (req) => {
    const { id, entryId } = req.params as { id: string; entryId: string };
    return worldTransaction(pool, (db) => removeGroupItem(db, id, entryId), mindLock);
  });

  // Mental Observatory Engine
  worldRoute(app, "GET", `${P}/observatory`, (req) => {
    const query = req.query as Record<string, string | undefined>;
    return getObservatoryReport(pool, query.days);
  });
  worldRoute(app, "POST", `${P}/checkins`, async (req, reply) => {
    const checkin = await worldTransaction(pool, (db) => createCheckin(db, req.body), mindLock);
    return reply.code(201).send(checkin);
  });
  worldRoute(app, "PATCH", `${P}/checkins/:id`, (req) =>
    worldTransaction(pool, (db) => updateCheckin(db, (req.params as { id: string }).id, req.body), mindLock),
  );
  worldRoute(app, "DELETE", `${P}/checkins/:id`, (req) =>
    worldTransaction(pool, (db) => deleteCheckin(db, (req.params as { id: string }).id), mindLock),
  );

  // Inner Vault & Privacy
  worldRoute(app, "GET", `${P}/vault`, () => getVaultSettings(pool));
  worldRoute(app, "PATCH", `${P}/vault`, (req) =>
    worldTransaction(pool, (db) => updateVaultSettings(db, req.body), mindLock),
  );
  worldRoute(app, "POST", `${P}/vault/unlock`, (req) => verifyUiLockPin(pool, req.body));
  worldRoute(app, "POST", `${P}/vault/revoke-all`, async (req) => {
    const env = await resolveEnvironment(pool);
    const body = (req.body ?? {}) as { revokeJarvisPermissions?: boolean };
    return worldTransaction(pool, (db) => revokeAllSharing(db, env, body.revokeJarvisPermissions !== false), mindLock);
  });
  worldRoute(app, "GET", `${P}/export`, async (req, reply) => {
    const query = req.query as Record<string, string | undefined>;
    const format = query.format === "markdown" ? "markdown" : "json";
    const includeArchived = query.includeArchived === "true";
    const result = await exportMindData(pool, { format, includeArchived });
    return reply.headers({
      "X-Content-Type-Options": "nosniff",
      "Content-Disposition": `attachment; filename="${result.filename}"`,
    }).type(result.mime).send(result.content);
  });

  // JARVIS Reflective Companion
  worldRoute(app, "POST", `${P}/companion`, async (req) => {
    const env = await resolveEnvironment(pool);
    return runReflectiveCompanion(pool, env, req.body);
  });
}
