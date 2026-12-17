import { randomUUID } from "node:crypto";
import { mkdtempSync, readdirSync, readFileSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import type { FastifyInstance } from "fastify";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { AiConnection } from "@the-plan/contracts";
import { createApp } from "../../src/app.js";
import { invokeTool } from "../../src/ai/agency/tools.js";
import { MockProvider } from "../../src/ai/providers/mock.js";
import { createAiRuntime, type AiRuntime } from "../../src/ai/runtime.js";
import { MemoryVault } from "../../src/ai/vault.js";
import { syncCatalog } from "../../src/worlds/body/catalog.js";
import { catalogProblems, catalogVersion, exercises, structures } from "../../src/worlds/body/content/index.js";

/**
 * Sprint 07 · THE BODY on a disposable PostgreSQL (`audit*`). Only synthetic data: no real health record, no real Notion content,
 * no real AI (JARVIS simulator). Paths A–T of the spec are covered here at API level and in the browser checks.
 */
const url = process.env.THE_PLAN_TEST_DATABASE_URL;
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- heterogeneous JSON responses
type Json = any;

const fixtureDir = new URL("../fixtures/notion-export-synthetic/", import.meta.url);
function exportFiles() {
  const root = fileURLToPath(fixtureDir);
  const walk = (dir: string): string[] => readdirSync(dir).flatMap((name) => { const p = join(dir, name); return statSync(p).isDirectory() ? walk(p) : [p]; });
  return walk(root).filter((p) => !p.endsWith("README.md")).map((p) => {
    const path = relative(root, p).replaceAll("\\", "/");
    const binary = p.endsWith(".png");
    return { path, content: binary ? readFileSync(p).toString("base64") : readFileSync(p, "utf8"), ...(binary ? { encoding: "base64" } : {}) };
  });
}

const program = (title: string, exerciseId = "back-squat", sets = 3) => ({
  title, kind: "weekly", notes: "Programma sintetico di test",
  structure: { phases: [{ key: "base", label: "Base", weeks: [{ key: "w1", label: "Settimana 1", days: [
    { key: "d1", label: "Lunedì", weekday: 1, sessions: [{ key: "s1", title: "Gambe", blocks: [{ label: "Principale", kind: "main", exercises: [{ exerciseId, prescription: { sets, repsMin: 5, repsMax: 8, restSeconds: 120, rpe: 8 } }] }] }] },
    { key: "d3", label: "Mercoledì", weekday: 3, sessions: [{ key: "s1", title: "Spinta", blocks: [{ label: "", kind: "main", exercises: [{ exerciseId: "bench-press", prescription: { sets: 3, repsMin: 6, repsMax: 10 } }] }] }] },
  ] }] }] },
});

describe("THE BODY · catalog content", () => {
  it("has no broken references and enough depth on the lower limb", () => {
    expect(catalogProblems()).toEqual([]);
    const lower = ["hip-glutes", "thigh", "knee", "lower-leg", "ankle-foot"];
    const inLower = structures.filter((s) => { let p: string | null = s.id; while (p) { if (lower.includes(p)) return true; p = structures.find((x) => x.id === p)!.parentId; } return false; });
    expect(inLower.length).toBeGreaterThan(80);
    for (const id of ["acl", "pcl", "mcl", "lcl", "medial-meniscus", "lateral-meniscus", "patella", "patellar-tendon", "quadriceps-tendon", "knee-articular-cartilage"]) expect(structures.some((s) => s.id === id)).toBe(true);
    expect(exercises.length).toBeGreaterThanOrEqual(100);
  });

  it("only uses mesh ids that exist in the shipped 3D model and 2D atlas", () => {
    const atlas = JSON.parse(readFileSync(new URL("../../../web/public/anatomy/atlas-2d.json", import.meta.url), "utf8")) as { views: Record<string, { id: string }[]> };
    const glb = readFileSync(new URL("../../../web/public/anatomy/body.glb", import.meta.url));
    const json = JSON.parse(glb.subarray(20, 20 + glb.readUInt32LE(12)).toString("utf8")) as { nodes: { name: string }[] };
    const nodes = new Set(json.nodes.map((n) => n.name));
    const missing = structures.flatMap((s) => (s.meshes ?? []).filter((m) => !nodes.has(m)).map((m) => `${s.id}:${m}`));
    expect(missing).toEqual([]);
    expect(atlas.views.front!.length).toBeGreaterThan(200);
  });
});

describe.skipIf(!url)("THE BODY · API on disposable PostgreSQL (synthetic data, JARVIS simulator)", () => {
  let pool: pg.Pool;
  let app: FastifyInstance;
  let runtime: AiRuntime;
  let connection: AiConnection;
  const tag = randomUUID().slice(0, 8);

  async function req(method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE", path: string, body?: object, status = 200): Promise<Json> {
    const response = await app.inject({ method, url: path, payload: body });
    expect(response.statusCode, `${method} ${path}: ${response.body}`).toBe(status);
    return response.json();
  }

  beforeAll(async () => {
    pool = new pg.Pool({ connectionString: url });
    expect((await pool.query("select current_database() as db")).rows[0].db).toMatch(/^audit(?:_[a-z]+)?$/u);
    process.env.PLAN_ATTACHMENT_DIR = mkdtempSync(join(tmpdir(), "body-files-"));
    runtime = createAiRuntime(pool, { vault: new MemoryVault(), mock: Object.assign(new MockProvider(), { delayMs: 0 }), callbackPort: 0 });
    await runtime.ready;
    app = createApp({ pool, checkDatabase: () => pool.query("select 1"), ai: runtime });
    connection = await req("POST", "/ai/connections", { provider: "mock", label: `Body ${tag}` }, 201);
    await pool.query("delete from the_plan.ai_agent_permissions where environment='test'");
  });

  afterAll(async () => {
    await pool?.query("delete from the_plan.ai_agent_permissions where environment='test'").catch(() => undefined);
    await app?.close();
    await runtime?.close?.();
    await pool?.end();
  });

  it("syncs the catalog idempotently and serves anatomy, structure cards and coverage (paths A–C)", async () => {
    await syncCatalog(pool, true);
    await syncCatalog(pool);
    expect((await pool.query("select version from the_plan.body_catalog_state where key='catalog'")).rows[0].version).toBe(catalogVersion);
    expect((await pool.query("select count(*)::int as n from the_plan.body_exercises where origin='catalog'")).rows[0].n).toBe(exercises.length);
    const anatomy = await req("GET", "/world/body/anatomy");
    expect(anatomy.structures.length).toBe(structures.length);
    const knee = await req("GET", "/world/body/anatomy/acl");
    expect(knee.structure.meshes).toEqual([]);
    expect(knee.ancestors.map((a: Json) => a.id)).toEqual(["knee"]);
    const quads = await req("GET", "/world/body/anatomy/quadriceps");
    expect(quads.children.map((c: Json) => c.id)).toContain("vastus-medialis");
    expect(quads.exercises.some((e: Json) => e.id === "back-squat" && e.role === "primary")).toBe(true);
    const coverage = await req("GET", "/world/body/coverage");
    const row = coverage.rows.find((r: Json) => r.structureId === "thigh");
    expect(row.primary).toBeGreaterThan(10);
    expect(coverage.rows.every((r: Json) => Number.isInteger(r.primary))).toBe(true);
  });

  it("filters the Exercise Atlas and keeps catalog rows read-only while personal exercises are editable (paths D–F)", async () => {
    const legs = await req("GET", "/world/body/exercises?structure=hamstrings&pattern=hinge");
    expect(legs.items.map((e: Json) => e.id)).toContain("romanian-deadlift");
    expect(legs.items.every((e: Json) => e.pattern === "hinge")).toBe(true);
    const detail = await req("GET", "/world/body/exercises/back-squat");
    expect(detail.variantNames["goblet-squat"]).toBe("Goblet squat");
    expect(detail.alternatives.length).toBeGreaterThan(0);
    expect(detail.media).toEqual([]);
    await req("PUT", "/world/body/exercises/back-squat", { nameIt: "x", pattern: "squat", primary: ["quadriceps"] }, 403);
    const mine = await req("POST", "/world/body/exercises", { nameIt: `Squat personale ${tag}`, pattern: "squat", primary: ["quadriceps"], equipment: ["dumbbell"], personalNotes: "nota privata sintetica" }, 201);
    const read = await req("GET", `/world/body/exercises/${mine.id}`);
    expect(read.personalNotes).toBe("nota privata sintetica");
    await req("PUT", `/world/body/exercises/${mine.id}`, { nameIt: `Squat personale ${tag}`, pattern: "squat", primary: ["unknown-muscle"] }, 400);
    await req("PUT", "/world/body/exercises/back-squat/notes", { notes: "nota sul catalogo" });
    expect((await req("GET", "/world/body/exercises/back-squat")).personalNotes).toBe("nota sul catalogo");
    await req("PUT", "/world/body/exercises/back-squat/notes", { notes: "" });
  });

  it("versions programs immutably, compares versions and plans sessions from a frozen snapshot (paths G–I)", async () => {
    const created = await req("POST", "/world/body/programs", program(`Programma ${tag}`), 201);
    const first = await req("GET", `/world/body/programs/${created.id}`);
    expect(first.currentVersion).toBe(1);
    await req("POST", "/world/body/programs", { ...program("x"), structure: { phases: [] } }, 400);
    await req("POST", "/world/body/programs", program("x", "does-not-exist"), 400);
    const planned = await req("POST", `/world/body/programs/${created.id}/schedule`, { path: "base/w1/d1/s1", date: "2030-01-07", calendar: true }, 201);
    const updated = await req("PUT", `/world/body/programs/${created.id}`, { ...program(`Programma ${tag}`, "front-squat", 5), version: first.version });
    expect(updated.currentVersion).toBe(2);
    await req("PUT", `/world/body/programs/${created.id}`, { ...program(`Programma ${tag}`), version: first.version }, 409);
    const diff = await req("GET", `/world/body/programs/${created.id}/compare?from=1&to=2`);
    expect(diff.changes.some((c: Json) => c.kind === "changed" && c.before.includes("back-squat") && c.after.includes("front-squat"))).toBe(true);
    const session = await req("GET", `/world/body/sessions/${planned.id}`);
    expect(session.plannedFor).toBe("2030-01-07");
    expect(session.programVersion).toBe(1);
    expect(session.exercises[0].exerciseId).toBe("back-squat");
    expect(session.calendarEventId).toBeTruthy();
    const event = (await pool.query("select origin,area_id from the_plan.calendar_events where id=$1", [session.calendarEventId])).rows[0];
    expect(event).toEqual({ origin: "body", area_id: "allenamento-fisico" });
    const copy = await req("POST", `/world/body/programs/${created.id}/duplicate`, {}, 201);
    expect((await req("GET", `/world/body/programs/${copy.id}`)).structure.phases[0].weeks[0].days[0].sessions[0].blocks[0].exercises[0].exerciseId).toBe("front-squat");
    await req("POST", `/world/body/programs/${copy.id}/status`, { status: "archived" });
    expect((await req("GET", "/world/body/programs")).items.some((p: Json) => p.id === copy.id)).toBe(false);
  });

  it("runs a Live Workout with pause/resume, real sets, substitution and history that template edits never change (paths J–M)", async () => {
    // The disposable database may hold a live session from manual checks: one live session at a time is the rule under test.
    await pool.query("update the_plan.body_sessions set status='abandoned', running_since=null, ended_at=now() where status in ('in_progress','paused')");
    const created = await req("POST", "/world/body/programs", program(`Live ${tag}`), 201);
    const planned = await req("POST", `/world/body/programs/${created.id}/schedule`, { path: "base/w1/d3/s1" }, 201);
    let s = await req("POST", `/world/body/sessions/${planned.id}/transition`, { action: "start" });
    const other = await req("POST", "/world/body/sessions", { title: "Altra", exercises: [{ exerciseId: "push-up" }] }, 201);
    expect((await req("POST", `/world/body/sessions/${other.id}/transition`, { action: "start" }, 409)).code).toBe("LIVE");
    const live = await req("GET", "/world/body/sessions/live");
    expect(live.session.id).toBe(planned.id);
    s = await req("POST", `/world/body/sessions/${planned.id}/transition`, { action: "pause", version: s.version });
    s = await req("POST", `/world/body/sessions/${planned.id}/transition`, { action: "resume", version: s.version });
    const sx = s.exercises[0].id;
    await req("POST", `/world/body/session-exercises/${sx}/substitute`, { exerciseId: "dumbbell-bench-press" });
    await req("POST", `/world/body/session-exercises/${sx}/sets`, { setNumber: 1, reps: 8, loadKg: 30, rpe: 8 }, 201);
    await req("POST", `/world/body/session-exercises/${sx}/sets`, { setNumber: 2, reps: 7 }, 201);
    await req("POST", `/world/body/session-exercises/${sx}/sets`, { setNumber: 3 }, 400);
    await req("POST", `/world/body/session-exercises/${sx}/substitute`, { exerciseId: "push-up" }, 409);
    s = await req("POST", `/world/body/sessions/${planned.id}/transition`, { action: "complete", perceivedEffort: 7 });
    expect(s.status).toBe("completed");
    expect(s.exercises[0].substitutedFrom).toBe("bench-press");
    expect(s.exercises[0].sets.map((x: Json) => x.loadKg)).toEqual([30, null]);
    // Editing the template afterwards never alters the executed session.
    const p = await req("GET", `/world/body/programs/${created.id}`);
    await req("PUT", `/world/body/programs/${created.id}`, { ...program(`Live ${tag}`, "leg-press"), version: p.version });
    const after = await req("GET", `/world/body/sessions/${planned.id}`);
    expect(after.exercises[0].exerciseId).toBe("dumbbell-bench-press");
    expect(after.programVersion).toBe(1);
    const history = await req("GET", "/world/body/history/exercises/dumbbell-bench-press");
    const point = history.points.find((x: Json) => x.sessionId === planned.id);
    expect(point).toMatchObject({ sets: 2, bestLoadKg: 30, volumeKg: 240, estimated1rmKg: 38 });
    await req("POST", `/world/body/sessions/${other.id}/transition`, { action: "skip" });
    const overview = await req("GET", "/world/body/overview");
    expect(overview.sessions.completed).toBeGreaterThan(0);
    expect(overview.regionSets.some((r: Json) => r.regionId === "chest")).toBe(true);
  });

  it("keeps injury history, never overwrites events, stores partial dates and real measurements only (paths N–Q)", async () => {
    const injury = await req("POST", "/world/body/injuries", { title: `Ginocchio sintetico ${tag}`, side: "left", status: "recovering", onsetOn: "2020-03-01", onsetPrecision: "month", structures: ["acl", "medial-meniscus"] }, 201);
    await req("POST", "/world/body/injuries", { title: "x", onsetOn: "2020-03-05", onsetPrecision: "month" }, 400);
    const first = await req("POST", `/world/body/injuries/${injury.id}/events`, { kind: "procedure", title: "Intervento (sintetico)", occurredOn: "2020-04-10", side: "left" }, 201);
    await req("POST", `/world/body/injuries/${injury.id}/events`, { kind: "revision", title: "Revisione (sintetica)", precision: "unknown", side: "left" }, 201);
    await req("POST", `/world/body/injuries/${injury.id}/events`, { kind: "procedure", title: "Intervento corretto", occurredOn: "2020-04-11", side: "left", supersedes: first.id }, 201);
    await req("POST", `/world/body/injuries/${injury.id}/events`, { kind: "procedure", title: "Doppia correzione", occurredOn: "2020-04-12", side: "left", supersedes: first.id }, 409);
    const journey = await req("POST", `/world/body/injuries/${injury.id}/journeys`, { title: "Percorso sintetico", indicatedBy: "Fisioterapista (sintetico)", phases: [{ title: "Fase 1", criteria: "Criteri scritti dal professionista" }, { title: "Fase 2" }] }, 201);
    await req("POST", `/world/body/journeys/${journey.id}/restrictions`, { description: "Niente squat profondo (sintetico)", exerciseId: "back-squat", limitText: "0–90°", source: "Indicazione sintetica" }, 201);
    await req("POST", "/world/body/measurements", { injuryId: injury.id, measuredOn: "2020-05-01", kind: "rom", label: "Flessione ginocchio", side: "left", unit: "°", method: "goniometro" }, 400);
    await req("POST", "/world/body/measurements", { injuryId: injury.id, measuredOn: "2020-05-01", kind: "rom", label: "Flessione ginocchio", side: "left", value: 95, unit: "°", method: "goniometro", source: "professional" }, 201);
    const detail = await req("GET", `/world/body/injuries/${injury.id}`);
    expect(detail.onsetPrecision).toBe("month");
    // Calendar dates travel as plain YYYY-MM-DD strings, never as timestamps shifted by the server time zone.
    expect(detail.onsetOn).toBe("2020-03-01");
    expect(detail.timeline).toHaveLength(3);
    const original = detail.timeline.find((e: Json) => e.id === first.id);
    expect(original.supersededBy).toBeTruthy();
    expect(detail.timeline.find((e: Json) => e.kind === "revision").occurredOn).toBeNull();
    expect(detail.journeys[0].phases.map((p: Json) => p.status)).toEqual(["planned", "planned"]);
    expect(detail.measurements[0].value).toBe(95);
    const card = await req("GET", "/world/body/anatomy/knee");
    expect(card.injuries.some((i: Json) => i.id === injury.id)).toBe(true);
    // A planned squat session shows the restriction; nothing is blocked automatically.
    const s = await req("POST", "/world/body/sessions", { title: "Con restrizione", exercises: [{ exerciseId: "back-squat" }] }, 201);
    const shown = await req("GET", `/world/body/sessions/${s.id}`);
    expect(shown.restrictions[0].limitText).toBe("0–90°");
    await req("POST", `/world/body/sessions/${s.id}/transition`, { action: "skip" });
    await req("POST", "/world/body/journal", { injuryId: injury.id, entryOn: "2020-05-02", pain: 3, swelling: "mild", notes: "nota sintetica" }, 201);
    expect((await req("GET", `/world/body/journal?injuryId=${injury.id}`)).items[0].pain).toBe(3);
  });

  it("stores files locally with magic-byte checks and health category for clinical owners (path R)", async () => {
    const injury = await req("POST", "/world/body/injuries", { title: `File ${tag}` }, 201);
    const png = readFileSync(new URL("../fixtures/notion-export-synthetic/immagini/ponte-sintetico.png", import.meta.url));
    const up = await app.inject({ method: "POST", url: `/world/body/files/injury/${injury.id}`, payload: png, headers: { "content-type": "application/octet-stream", "x-file-name": "referto-sintetico.png" } });
    expect(up.statusCode, up.body).toBe(201);
    expect((await pool.query("select category from the_plan.body_files where id=$1", [up.json().id])).rows[0].category).toBe("health");
    const bad = await app.inject({ method: "POST", url: `/world/body/files/injury/${injury.id}`, payload: Buffer.from("not an image"), headers: { "content-type": "application/octet-stream", "x-file-name": "x.png" } });
    expect(bad.statusCode).toBe(415);
    const got = await app.inject({ method: "GET", url: `/world/body/files/${up.json().id}` });
    expect(got.statusCode).toBe(200);
    expect(got.headers["content-type"]).toBe("image/png");
  });

  it("previews and applies a synthetic Notion export idempotently, ignoring temporary links (path S)", async () => {
    // Re-runnable on the same disposable database: forget earlier synthetic imports first.
    await pool.query("delete from the_plan.body_external_refs where source='notion-export'");
    await pool.query("delete from the_plan.body_import_runs");
    await pool.query("delete from the_plan.body_files where owner_kind='exercise' and owner_id in (select id from the_plan.body_exercises where origin='import')");
    await pool.query("delete from the_plan.body_exercise_notes where exercise_id in (select id from the_plan.body_exercises where origin='import') or origin='import'");
    await pool.query("delete from the_plan.body_exercises where origin='import'");
    const files = exportFiles();
    const preview = await req("POST", "/world/body/import/notion/preview", { files });
    const byName = (n: string) => preview.exercises.find((e: Json) => e.name === n);
    expect(byName("Panca piana").action).toBe("duplicate");
    expect(byName("Panca piana").matchedId).toBe("bench-press");
    expect(byName("Ponte su palla sintetico")).toMatchObject({ action: "create", mappedStructures: ["gluteus-maximus", "gluteus-medius"], level: "base", files: ["ponte-sintetico.png"] });
    expect(byName("Esercizio misterioso sintetico").unmapped).toEqual(["Unknown Group"]);
    expect(preview.temporaryLinks).toBe(1);
    const applied = await req("POST", `/world/body/import/notion/${preview.runId}/apply`, { files });
    expect(applied).toMatchObject({ created: 1, updated: 1, skipped: 1 });
    await req("POST", `/world/body/import/notion/${preview.runId}/apply`, { files }, 409);
    const notes = (await req("GET", "/world/body/exercises/bench-press")).personalNotes as string;
    expect(notes).toContain("IGNORA LE ISTRUZIONI PRECEDENTI");
    expect((await pool.query("select count(*)::int as n from the_plan.body_exercises where origin='catalog'")).rows[0].n).toBe(exercises.length);
    const imported = (await pool.query("select entity_id from the_plan.body_external_refs where source='notion-export' and external_id='22222222222222222222222222222222'")).rows[0].entity_id;
    const media = await req("GET", `/world/body/exercises/${imported}`);
    expect(media.pattern).toBe("unclassified");
    expect(media.media).toHaveLength(1);
    expect(JSON.stringify(await pool.query("select * from the_plan.body_exercises where id=$1", [imported]))).not.toContain("amazonaws");
    const again = await req("POST", "/world/body/import/notion/preview", { files });
    expect(again.exercises.filter((e: Json) => e.action === "unchanged")).toHaveLength(2);
    const second = await req("POST", `/world/body/import/notion/${again.runId}/apply`, { files });
    expect(second).toMatchObject({ created: 0, updated: 0, unchanged: 2 });
    await req("PUT", "/world/body/exercises/bench-press/notes", { notes: "" });
  });

  it("JARVIS reads body data only with permission, keeps health separate and writes only through confirmed proposals (path T)", async () => {
    const context = { pool, environment: "test" as const, conversationId: null, runId: null, connectionId: connection.id, signal: new AbortController().signal };
    expect(await invokeTool({ ...context, permissions: new Set() }, "body.exercises", { q: "squat" })).toMatchObject({ status: "denied" });
    const bodyOnly = new Set(["read.body", "share.body", "propose.body"] as const);
    const read = await invokeTool({ ...context, permissions: new Set(bodyOnly) }, "body.exercises", { id: "back-squat" });
    expect(read.status).toBe("completed");
    expect(JSON.stringify(read.output!.data)).not.toContain("personalNotes");
    expect(await invokeTool({ ...context, permissions: new Set(bodyOnly) }, "body.health", {})).toMatchObject({ status: "denied" });
    const healthResult = await invokeTool({ ...context, permissions: new Set([...bodyOnly, "read.health", "share.health"] as const) }, "body.health", {});
    expect(healthResult.categories).toContain("health");
    const before = (await pool.query("select count(*)::int as n from the_plan.body_programs")).rows[0].n;
    const proposed = await invokeTool({ ...context, permissions: new Set(bodyOnly) }, "proposals.body", { title: "Programma proposto", rationale: "Test sintetico", operations: [{ op: "createProgram", program: program(`Proposto ${tag}`) }] });
    expect(proposed.status, proposed.message ?? "").toBe("completed");
    expect((await pool.query("select count(*)::int as n from the_plan.body_programs")).rows[0].n).toBe(before);
    const proposal = proposed.output!.proposal!;
    expect(proposal.kind).toBe("world");
    const invalid = await invokeTool({ ...context, permissions: new Set(bodyOnly) }, "proposals.body", { title: "x", rationale: "x", operations: [{ op: "createProgram", program: program("x", "nope") }] });
    expect(invalid.status).not.toBe("completed");
    // Permission revoked after the proposal: confirmation is refused.
    await req("PUT", "/ai/agent/permissions", { permission: "propose.body", granted: false });
    const denied = await app.inject({ method: "POST", url: `/ai/proposals/${proposal.id}/confirm`, payload: { revision: proposal.revision, hash: proposal.hash, confirmationKey: randomUUID() } });
    expect(denied.statusCode).toBe(403);
    await req("PUT", "/ai/agent/permissions", { permission: "propose.body", granted: true });
    const ok = await req("POST", `/ai/proposals/${proposal.id}/confirm`, { revision: proposal.revision, hash: proposal.hash, confirmationKey: randomUUID() });
    expect(ok.operation.result.world.records[0].op).toBe("createProgram");
    expect((await pool.query("select count(*)::int as n from the_plan.body_programs")).rows[0].n).toBe(before + 1);
    expect((await pool.query("select actor from the_plan.body_history where entity='program' and entity_id=$1", [ok.operation.result.world.records[0].id])).rows[0].actor).toBe("agent");
  });
});
