import type { FastifyInstance, FastifyRequest } from "fastify";
import type { Pool } from "pg";
import { temporalInput } from "../../mission/temporalValues.js";
import { writeTemporal } from "../../mission/temporalStore.js";
import { dateValue, intValue, objectValue, stringValue, uuidValue } from "../../mission/validation.js";
import { worldRoute, worldTransaction } from "../http.js";
import { anatomy, coverage, ensureCatalog, exerciseDetail, listExercises, structureDetail } from "./catalog.js";
import { createExercise, setExerciseArchived, updateExercise, writeNotes } from "./exercises.js";
import { deleteFile, fileRow, fileStream, storeFile } from "./files.js";
import * as health from "./health.js";
import { applyImport, cancelImport, parseFiles, previewImport } from "./notion.js";
import { exerciseHistory, overview, trainedExercises, trainingMap } from "./performance.js";
import { compareVersions, createProgram, duplicateProgram, listPrograms, parseProgram, planSession, programDetail, setProgramStatus, updateProgram } from "./programs.js";
import * as sessions from "./sessions.js";
import { text } from "./validate.js";

type Req = FastifyRequest<{ Params: Record<string, string>; Querystring: Record<string, string | undefined>; Body: unknown }>;
const P = "/world/body";
const opt = (v: string | undefined) => (v === undefined || v === "" ? null : v);

export const bodyBinaryRoutes = [/^\/world\/body\/files\/[a-z_]+\/[A-Za-z0-9-]{1,80}$/u];

export function registerBodyRoutes(app: FastifyInstance, pool: Pool) {
  const get = (url: string, h: (r: Req) => Promise<unknown>) => worldRoute(app, "GET", P + url, async (r) => { await ensureCatalog(pool); return h(r as Req); });
  const write = (method: "POST" | "PUT" | "PATCH" | "DELETE", url: string, h: (db: import("pg").PoolClient, r: Req) => Promise<unknown>, status = 200) =>
    worldRoute(app, method, P + url, async (r, reply) => {
      await ensureCatalog(pool);
      const result = await worldTransaction(pool, (db) => h(db, r as Req));
      return reply.code(status).send(result ?? { ok: true });
    });

  // ── Anatomy & catalog ───────────────────────────────────────────────────
  get("/anatomy", async () => anatomy());
  get("/anatomy/:id", async (r) => structureDetail(pool, stringValue(r.params.id, "struttura", 80, true), true));
  get("/coverage", async () => ({ rows: await coverage(pool) }));
  get("/exercises", async (r) => ({ items: await listExercises(pool, { q: r.query.q, structure: r.query.structure, pattern: r.query.pattern, equipment: r.query.equipment, purpose: r.query.purpose, level: r.query.level, origin: r.query.origin, archived: r.query.archived === "true" }) }));
  get("/exercises/:id", async (r) => exerciseDetail(pool, stringValue(r.params.id, "esercizio", 80, true)));
  write("POST", "/exercises", async (db, r) => ({ id: await createExercise(db, r.body) }), 201);
  write("PUT", "/exercises/:id", async (db, r) => { await updateExercise(db, r.params.id!, r.body); return exerciseDetail(db, r.params.id!); });
  write("POST", "/exercises/:id/archive", async (db, r) => setExerciseArchived(db, r.params.id!, objectValue(r.body).archived !== false));
  write("PUT", "/exercises/:id/notes", async (db, r) => writeNotes(db, r.params.id!, text(objectValue(r.body).notes, "note", 20000)));

  // ── Programs (Workout Architect) ────────────────────────────────────────
  get("/programs", async (r) => ({ items: await listPrograms(pool, r.query.archived === "true", r.query.taskId ? uuidValue(r.query.taskId) : null) }));
  get("/programs/:id", async (r) => programDetail(pool, uuidValue(r.params.id), r.query.version ? Number(r.query.version) : undefined));
  get("/programs/:id/compare", async (r) => compareVersions(pool, uuidValue(r.params.id), Number(r.query.from), Number(r.query.to)));
  write("POST", "/programs", async (db, r) => ({ id: await createProgram(db, parseProgram(r.body)) }), 201);
  write("PUT", "/programs/:id", async (db, r) => { const id = uuidValue(r.params.id); await updateProgram(db, id, parseProgram(r.body)); return programDetail(db, id); });
  write("POST", "/programs/:id/status", async (db, r) => { const b = objectValue(r.body); await setProgramStatus(db, uuidValue(r.params.id), b.status, b.version); });
  write("POST", "/programs/:id/duplicate", async (db, r) => ({ id: await duplicateProgram(db, uuidValue(r.params.id)) }), 201);
  /** Plans a session from a program version and, when a time is given, links it to the Temporal Command calendar (one calendar, origin `body`). */
  write("POST", "/programs/:id/schedule", async (db, r) => {
    const id = uuidValue(r.params.id);
    const b = objectValue(r.body);
    const date = b.date == null ? null : dateValue(b.date);
    const sessionId = await planSession(db, id, b.version == null ? null : intValue(b.version, "versione", 1, 100000), stringValue(b.path, "sessione", 200, true), date ?? (typeof b.startsAt === "string" ? b.startsAt.slice(0, 10) : null));
    if (b.calendar === true) {
      const program = await programDetail(db, id);
      const input = temporalInput({ title: `${program.title}: ${(await sessions.sessionDetail(db, sessionId)).title}`.slice(0, 200), notes: "Sessione di THE BODY", areaId: "allenamento-fisico", taskId: program.taskId, date: b.startsAt ? null : date, startsAt: b.startsAt ?? null, endsAt: b.endsAt ?? null, flexibility: "FLEXIBLE" }, true);
      const event = await writeTemporal(db, true, input, undefined, "body");
      await db.query("update the_plan.body_sessions set calendar_event_id=$2 where id=$1", [sessionId, event.id]);
    }
    return { id: sessionId };
  }, 201);

  // ── Sessions (Live Workout) ─────────────────────────────────────────────
  get("/sessions", async (r) => ({ items: await sessions.listSessions(pool, opt(r.query.from), opt(r.query.to), opt(r.query.status)) }));
  get("/sessions/live", async () => ({ session: await sessions.liveSession(pool) }));
  get("/sessions/:id", async (r) => sessions.sessionDetail(pool, uuidValue(r.params.id)));
  write("POST", "/sessions", async (db, r) => ({ id: await sessions.createSession(db, r.body) }), 201);
  write("POST", "/sessions/:id/transition", async (db, r) => { const id = uuidValue(r.params.id); await sessions.transition(db, id, r.body); return sessions.sessionDetail(db, id); });
  write("POST", "/sessions/:id/exercises", async (db, r) => ({ id: await sessions.addSessionExercise(db, uuidValue(r.params.id), r.body) }), 201);
  write("POST", "/session-exercises/:id/sets", async (db, r) => ({ id: await sessions.logSet(db, uuidValue(r.params.id), r.body) }), 201);
  write("PATCH", "/session-exercises/:id", async (db, r) => sessions.setExerciseStatus(db, uuidValue(r.params.id), r.body));
  write("POST", "/session-exercises/:id/substitute", async (db, r) => sessions.substitute(db, uuidValue(r.params.id), r.body));
  write("PUT", "/sets/:id", async (db, r) => sessions.updateSet(db, uuidValue(r.params.id), r.body));
  write("DELETE", "/sets/:id", async (db, r) => sessions.deleteSet(db, uuidValue(r.params.id)));

  // ── Performance history ─────────────────────────────────────────────────
  get("/overview", async () => overview(pool));
  get("/training-map", async (r) => trainingMap(pool, Math.min(3650, Math.max(1, Number(r.query.days) || 28))));
  get("/history/exercises", async () => ({ items: await trainedExercises(pool) }));
  get("/history/exercises/:id", async (r) => exerciseHistory(pool, stringValue(r.params.id, "esercizio", 80, true)));

  // ── Injury & Recovery ───────────────────────────────────────────────────
  get("/injuries", async (r) => ({ items: await health.listInjuries(pool, r.query.archived === "true") }));
  get("/injuries/:id", async (r) => health.injuryDetail(pool, uuidValue(r.params.id)));
  write("POST", "/injuries", async (db, r) => ({ id: await health.createInjury(db, r.body) }), 201);
  write("PUT", "/injuries/:id", async (db, r) => { const id = uuidValue(r.params.id); await health.updateInjury(db, id, r.body); return health.injuryDetail(db, id); });
  write("POST", "/injuries/:id/events", async (db, r) => ({ id: await health.addInjuryEvent(db, uuidValue(r.params.id), r.body) }), 201);
  write("POST", "/injuries/:id/journeys", async (db, r) => ({ id: await health.createJourney(db, uuidValue(r.params.id), r.body) }), 201);
  write("PUT", "/journeys/:id", async (db, r) => health.updateJourney(db, uuidValue(r.params.id), r.body));
  write("POST", "/journeys/:id/phases", async (db, r) => ({ id: await health.addPhase(db, uuidValue(r.params.id), r.body) }), 201);
  write("PUT", "/phases/:id", async (db, r) => health.updatePhase(db, uuidValue(r.params.id), r.body));
  write("POST", "/journeys/:id/restrictions", async (db, r) => ({ id: await health.addRestriction(db, uuidValue(r.params.id), r.body) }), 201);
  write("POST", "/restrictions/:id/lift", async (db, r) => health.liftRestriction(db, uuidValue(r.params.id)));
  get("/measurements", async (r) => ({ items: await health.listMeasurements(pool, r.query.injuryId ? uuidValue(r.query.injuryId) : null) }));
  write("POST", "/measurements", async (db, r) => ({ id: await health.addMeasurement(db, r.body) }), 201);
  get("/journal", async (r) => ({ items: await health.listJournal(pool, r.query.injuryId ? uuidValue(r.query.injuryId) : null) }));
  write("POST", "/journal", async (db, r) => ({ id: await health.writeJournal(db, r.body) }), 201);
  write("PUT", "/journal/:id", async (db, r) => ({ id: await health.writeJournal(db, r.body, uuidValue(r.params.id)) }));

  // ── Files (local storage, never sent elsewhere) ─────────────────────────
  const maxBytes = Number(process.env.PLAN_ATTACHMENT_MAX_BYTES || 8 * 1024 * 1024);
  worldRoute(app, "POST", `${P}/files/:kind/:owner`, async (request, reply) => {
    const r = request as Req;
    const h = r.headers;
    const result = await storeFile(pool, r.params.kind, stringValue(r.params.owner, "elemento", 80, true), r.body, h["x-file-name"], { title: h["x-file-title"] ? decodeURIComponent(String(h["x-file-title"])) : undefined, author: h["x-file-author"] ? decodeURIComponent(String(h["x-file-author"])) : undefined, license: h["x-file-license"] ? decodeURIComponent(String(h["x-file-license"])) : undefined });
    return reply.code(201).send(result);
  }, { bodyLimit: maxBytes });
  worldRoute(app, "GET", `${P}/files/:id`, async (request, reply) => {
    const row = await fileRow(pool, (request as Req).params.id!);
    return reply.headers({ "X-Content-Type-Options": "nosniff", "Cache-Control": "private, max-age=3600", "Content-Disposition": "inline; filename*=UTF-8''" + encodeURIComponent(row.filename) })
      .type(row.mime).send(fileStream(row.storage_key));
  });
  write("DELETE", "/files/:id", async (db, r) => deleteFile(db, r.params.id!));

  // ── Notion export import (preview → apply) ──────────────────────────────
  const importLimit = 60 * 1024 * 1024;
  worldRoute(app, "POST", `${P}/import/notion/preview`, async (r) => { await ensureCatalog(pool); return previewImport(pool, parseFiles(r.body)); }, { bodyLimit: importLimit });
  worldRoute(app, "POST", `${P}/import/notion/:run/apply`, async (r) => { await ensureCatalog(pool); return applyImport(pool, (r as Req).params.run!, parseFiles(r.body)); }, { bodyLimit: importLimit });
  write("POST", "/import/notion/:run/cancel", async (db, r) => cancelImport(db, r.params.run!));
}
