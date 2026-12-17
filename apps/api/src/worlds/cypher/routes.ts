import type { CypherDashboard, CypherRecordKind } from "@the-plan/contracts/world-cypher";
import type { FastifyInstance, FastifyRequest } from "fastify";
import type { Pool, PoolClient } from "pg";
import { worldRoute, worldTransaction } from "../http.js";
import { cypherArea, cypherLock, notFound, objectValue, P, uuidValue } from "./common.js";
import { flowCues, freestyleModes, learningPath, technique, techniques, themes } from "./content.js";
import { applyImport, previewImport } from "./importer.js";
import { createFlow, duplicateFlow, getFlow, listFlows, listSessions, getSession, planSession, plannedSessions, startSession, updateFlow, updateSession } from "./practice.js";
import { createRecord, getRecord, insertIdea, lexemeFlashcard, listRecords, recordHistory, recordKinds, updateRecord } from "./records.js";
import { addExample, listFigures, savePersonal } from "./rhetoric.js";
import { deleteTake, getTake, listTakes, maxTakeBytes, storeTake, takeStream, updateTake } from "./takes.js";
import {
  createAnnotation, createText, deleteText, duplicateText, getRevision, getText, listAnnotations, listRevisions, listTexts, restoreRevision, saveText, setArchived, updateAnnotation,
} from "./texts.js";

type Req = FastifyRequest<{ Params: Record<string, string>; Querystring: Record<string, string | undefined>; Body: unknown }>;

function kind(value: string | undefined): CypherRecordKind {
  if (!recordKinds.includes(value as CypherRecordKind)) notFound("Tipo di scheda");
  return value as CypherRecordKind;
}

/** Sprint 07 · THE CYPHER routes: reads on the pool, every write in one transaction (`worldTransaction`). */
export function registerCypherRoutes(app: FastifyInstance, pool: Pool) {
  const get = (url: string, h: (r: Req) => Promise<unknown>) => worldRoute(app, "GET", P + url, async (r) => h(r as Req));
  const write = (method: "POST" | "PUT" | "PATCH" | "DELETE", url: string, h: (db: PoolClient, r: Req) => Promise<unknown>, status = 200) =>
    worldRoute(app, method, P + url, async (r, reply) => reply.code(status).send(await worldTransaction(pool, (db) => h(db, r as Req)) ?? { ok: true }));

  get("/dashboard", async (): Promise<CypherDashboard> => {
    const [recent, counts, projects, sessions, planned, journal] = await Promise.all([
      listTexts(pool, { limit: "6" }),
      pool.query<{ ideas: string; lexemes: string; takes: string }>(`select (select count(*) from the_plan.cypher_records where kind='idea' and archived_at is null) as ideas,
        (select count(*) from the_plan.cypher_records where kind='lexeme' and archived_at is null) as lexemes,
        (select count(*) from the_plan.cypher_takes where archived_at is null) as takes`),
      pool.query<{ id: string; title: string; status: string }>(`select p.id,p.title,p.status from the_plan.projects p join the_plan.project_areas a on a.project_id=p.id
        where a.area_id=$1 and p.archived_at is null and p.status in ('ACTIVE','PLANNED') order by p.updated_at desc limit 5`, [cypherArea]),
      listSessions(pool, { limit: "5" }),
      plannedSessions(pool, 5),
      listRecords(pool, "journal", { limit: "4" }),
    ]);
    const c = counts.rows[0]!;
    return {
      recentTexts: recent.items, ideas: Number(c.ideas), lexemes: Number(c.lexemes), takes: Number(c.takes), activeProjects: projects.rows,
      recentSessions: sessions.map(({ id, kind: k, mode, startedAt, endedAt, status }) => ({ id, kind: k, mode, startedAt, endedAt, status })),
      plannedSessions: planned, journal: journal.items.map(({ id, title, updatedAt }) => ({ id, title, updatedAt })),
    };
  });
  get("/search", async (r) => {
    const q = (r.query.q ?? "").slice(0, 120);
    if (!q.trim()) return { texts: [], records: [] };
    const texts = await listTexts(pool, { q, limit: "8" });
    const records = await pool.query(`select id,kind,title from the_plan.cypher_records where archived_at is null and
      (to_tsvector('simple', title || ' ' || body || ' ' || details::text) @@ plainto_tsquery('simple', $1) or strpos(lower(title), lower($1)) > 0) order by updated_at desc limit 12`, [q]);
    return { texts: texts.items, records: records.rows, techniques: techniques.filter((t) => t.name.toLowerCase().includes(q.toLowerCase())).map(({ slug, name }) => ({ slug, name })) };
  });

  // ── THE PEN ──
  get("/texts", async (r) => listTexts(pool, r.query));
  get("/texts/:id", async (r) => getText(pool, r.params.id!));
  write("POST", "/texts", async (db, r) => createText(db, r.body ?? {}), 201);
  write("PATCH", "/texts/:id", async (db, r) => saveText(db, uuidValue(r.params.id), r.body));
  write("POST", "/texts/:id/archive", async (db, r) => setArchived(db, uuidValue(r.params.id), r.body));
  write("DELETE", "/texts/:id", async (db, r) => deleteText(db, uuidValue(r.params.id), r.body));
  write("POST", "/texts/:id/duplicate", async (db, r) => duplicateText(db, uuidValue(r.params.id)), 201);
  get("/texts/:id/revisions", async (r) => ({ items: await listRevisions(pool, uuidValue(r.params.id)) }));
  get("/texts/:id/revisions/:revision", async (r) => getRevision(pool, r.params.id!, r.params.revision!));
  write("POST", "/texts/:id/revisions/:revision/restore", async (db, r) => restoreRevision(db, uuidValue(r.params.id), r.params.revision!, r.body));
  get("/texts/:id/annotations", async (r) => ({ items: await listAnnotations(pool, r.params.id!) }));
  write("POST", "/texts/:id/annotations", async (db, r) => createAnnotation(db, uuidValue(r.params.id), r.body), 201);
  write("PATCH", "/annotations/:id", async (db, r) => updateAnnotation(db, r.params.id!, r.body));
  get("/texts/:id/flows", async (r) => ({ items: await listFlows(pool, r.params.id!) }));

  // ── Records (ideas, lexicon, collections, journal, atlas, analyses, identity, profiles, exercises, path) ──
  get("/records/:kind", async (r) => listRecords(pool, kind(r.params.kind), r.query));
  write("POST", "/records/:kind", async (db, r) => createRecord(db, kind(r.params.kind), r.body), 201);
  get("/record/:id", async (r) => getRecord(pool, r.params.id!));
  write("PATCH", "/record/:id", async (db, r) => updateRecord(db, r.params.id!, r.body));
  get("/record/:id/history", async (r) => recordHistory(pool, r.params.id!));
  write("POST", "/ideas/:id/insert", async (db, r) => insertIdea(db, r.params.id!, r.body));
  write("POST", "/lexicon/:id/flashcard", async (db, r) => lexemeFlashcard(db, r.params.id!, r.body), 201);

  // ── THE RHETORIC: living atlas (catalog + personal figures, states, notes and examples) ──
  get("/rhetoric", async () => listFigures(pool));
  write("PUT", "/rhetoric/:key/personal", async (db, r) => savePersonal(db, r.params.key!, r.body));
  write("POST", "/rhetoric/:key/examples", async (db, r) => addExample(db, r.params.key!, r.body), 201);

  // ── Technique catalog and learning path (catalog: static, served on demand) ──
  get("/techniques", async () => ({ items: techniques }));
  get("/techniques/:slug", async (r) => technique(r.params.slug!) ?? notFound("Tecnica"));
  get("/path", async () => {
    const states = await pool.query<{ id: string; technique: string; state: string; version: number; body: string }>("select id,technique,state,version,body from the_plan.cypher_records where kind='path-step'");
    return { steps: learningPath.map((step) => ({ ...step, record: states.rows.find((row) => row.technique === step.slug) ?? null })) };
  });
  write("PUT", "/path/:slug", async (db, r) => {
    const step = learningPath.find((entry) => entry.slug === r.params.slug) ?? notFound("Tappa");
    const b = objectValue(r.body);
    await db.query("select pg_advisory_xact_lock($1)", [cypherLock]);
    const existing = (await db.query<{ id: string; version: number }>("select id,version from the_plan.cypher_records where kind='path-step' and technique=$1", [step.slug])).rows[0];
    if (!existing) return createRecord(db, "path-step", { title: step.title, technique: step.slug, state: b.state, body: b.body ?? "" });
    return updateRecord(db, existing.id, { expectedVersion: b.expectedVersion ?? existing.version, state: b.state, body: b.body });
  });
  get("/freestyle/catalog", async () => ({ modes: freestyleModes, themes, flowCues }));

  // ── THE FLOW ──
  get("/flows/:id", async (r) => getFlow(pool, r.params.id!));
  write("POST", "/flows", async (db, r) => createFlow(db, r.body), 201);
  write("PATCH", "/flows/:id", async (db, r) => updateFlow(db, r.params.id!, r.body));
  write("POST", "/flows/:id/duplicate", async (db, r) => duplicateFlow(db, r.params.id!, r.body), 201);

  // ── Sessions (freestyle, writing, voice) and planning on the canonical calendar ──
  get("/sessions", async (r) => ({ items: await listSessions(pool, r.query) }));
  get("/sessions/:id", async (r) => getSession(pool, r.params.id!));
  write("POST", "/sessions", async (db, r) => startSession(db, r.body), 201);
  write("PATCH", "/sessions/:id", async (db, r) => updateSession(db, r.params.id!, r.body));
  write("POST", "/plan", async (db, r) => planSession(db, r.body), 201);
  get("/planned", async () => ({ items: await plannedSessions(pool, 10) }));

  // ── THE MIC: takes (binary upload, private local file) ──
  worldRoute(app, "POST", `${P}/takes`, async (request, reply) => reply.code(201).send(await storeTake(pool, request.body, request.headers["x-cypher-take"])), { bodyLimit: maxTakeBytes });
  get("/takes", async (r) => ({ items: await listTakes(pool, r.query) }));
  get("/takes/:id", async (r) => { const { storageKey, ...take } = await getTake(pool, r.params.id!); void storageKey; return take; });
  worldRoute(app, "GET", `${P}/takes/:id/audio`, async (request, reply) => {
    const take = await getTake(pool, (request as Req).params.id!);
    return reply.headers({ "X-Content-Type-Options": "nosniff", "Cache-Control": "private, no-store", "Content-Security-Policy": "sandbox", "Content-Disposition": "inline" })
      .type(take.mime).send(takeStream(take.storageKey));
  });
  write("PATCH", "/takes/:id", async (db, r) => updateTake(db, r.params.id!, r.body));
  worldRoute(app, "POST", `${P}/takes/:id/delete`, async (request) => deleteTake(pool, uuidValue((request as Req).params.id), request.body));

  // ── Projects: canonical projects of the `rap` area + one optional profile ──
  get("/projects/:id/overview", async (r) => {
    const id = uuidValue(r.params.id);
    const [profile, texts, takes, ideas, economy] = await Promise.all([
      listRecords(pool, "project-profile", { projectId: id, limit: "1" }),
      listTexts(pool, { projectId: id, limit: "50" }),
      pool.query(`select t.id,t.title,t.duration_ms as "durationMs",t.created_at as "createdAt" from the_plan.cypher_takes t join the_plan.cypher_texts x on x.id=t.text_id
        where x.project_id=$1 and t.archived_at is null order by t.created_at desc limit 20`, [id]),
      listRecords(pool, "idea", { projectId: id, limit: "50" }),
      pool.query<{ kind: string; state: string; cents: string; n: string }>(`select kind,state,sum(cents)::bigint as cents,count(*) as n from the_plan.economic_entries
        where project_id=$1 and kind in ('income','expense') and state in ('actual','planned') group by kind,state`, [id]),
    ]);
    return { profile: profile.items[0] ?? null, texts: texts.items, takes: takes.rows, ideas: ideas.items, economy: economy.rows.map((row) => ({ ...row, cents: Number(row.cents), n: Number(row.n) })) };
  });

  // ── Import (preview → apply, idempotent) ──
  worldRoute(app, "POST", `${P}/import/preview`, async (r) => previewImport(pool, r.body), { bodyLimit: 3 * 1024 * 1024 });
  worldRoute(app, "POST", `${P}/import/apply`, async (r, reply) => reply.code(201).send(await worldTransaction(pool, (db) => applyImport(db, r.body), cypherLock)), { bodyLimit: 3 * 1024 * 1024 });
}
