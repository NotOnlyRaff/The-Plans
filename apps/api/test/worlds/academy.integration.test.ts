import { randomUUID } from "node:crypto";
import { mkdtempSync, readdirSync, readFileSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { deflateSync } from "node:zlib";
import type { FastifyInstance } from "fastify";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { AiConnection } from "@the-plan/contracts";
import { createApp } from "../../src/app.js";
import { invokeTool } from "../../src/ai/agency/tools.js";
import { MockProvider } from "../../src/ai/providers/mock.js";
import { createAiRuntime, type AiRuntime } from "../../src/ai/runtime.js";
import { MemoryVault } from "../../src/ai/vault.js";
import { addDays, romeToday, weekday } from "../../src/worlds/academy/common.js";

/**
 * Sprint 07 · THE ACADEMY on a disposable PostgreSQL (`audit*`). Only synthetic data: no real academic record, no real Notion
 * content, no real AI (JARVIS simulator). The acceptance paths of the spec are covered here at API level and in the browser check.
 */
const url = process.env.THE_PLAN_TEST_DATABASE_URL;
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- heterogeneous JSON responses
type Json = any;

const doc = (...texts: string[]) => ({ format: "academy-blocks/1", blocks: texts.map((text, i) => ({ id: `b${i}`, type: "paragraph", text })) });

function png(width = 2, height = 1) {
  const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = (buf: Buffer) => { let c = 0xffffffff; for (const b of buf) c = crcTable[(c ^ b) & 0xff]! ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (type: string, data: Buffer) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type), data]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([len, td, c]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(width, 0); ihdr.writeUInt32BE(height, 4); ihdr[8] = 8; ihdr[9] = 2;
  const raw = Buffer.alloc((width * 3 + 1) * height);
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk("IHDR", ihdr), chunk("IDAT", deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]);
}
const pdf = (label: string) => Buffer.from(`%PDF-1.4\n1 0 obj << /Type /Catalog >> endobj\n% ${label}\ntrailer << /Root 1 0 R >>\n%%EOF\n`);

const fixtureDir = new URL("../fixtures/academy-notion-export-synthetic/", import.meta.url);
function exportFiles() {
  const root = fileURLToPath(fixtureDir);
  const walk = (dir: string): string[] => readdirSync(dir).flatMap((name) => { const p = join(dir, name); return statSync(p).isDirectory() ? walk(p) : [p]; });
  return walk(root).filter((p) => !p.endsWith("README.md")).map((p) => ({ path: relative(root, p).replaceAll("\\", "/"), content: readFileSync(p, "utf8") }));
}

describe.skipIf(!url)("THE ACADEMY · API on disposable PostgreSQL (synthetic data, JARVIS simulator)", () => {
  let pool: pg.Pool;
  let app: FastifyInstance;
  let runtime: AiRuntime;
  let connection: AiConnection;
  const tag = randomUUID().slice(0, 8);
  const today = romeToday();
  const ids: Record<string, string> = {};

  async function req(method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE", path: string, body?: object, status = 200): Promise<Json> {
    const response = await app.inject({ method, url: `/world/academy${path}`, payload: body });
    expect(response.statusCode, `${method} ${path}: ${response.body}`).toBe(status);
    return response.body ? response.json() : null;
  }
  const upload = (data: Buffer, name: string) => app.inject({ method: "POST", url: "/world/academy/files", payload: data, headers: { "content-type": "application/octet-stream", "x-file-name": name } });
  const eventOf = async (id: string | null) => (await pool.query("select title,status,origin,area_id as \"areaId\",to_json(starts_at)#>>'{}' as \"startsAt\",scheduled_date::text as date from the_plan.calendar_events where id=$1", [id])).rows[0];

  beforeAll(async () => {
    pool = new pg.Pool({ connectionString: url });
    expect((await pool.query("select current_database() as db")).rows[0].db).toMatch(/^audit(?:_[a-z]+)?$/u);
    process.env.PLAN_ATTACHMENT_DIR = mkdtempSync(join(tmpdir(), "academy-files-"));
    runtime = createAiRuntime(pool, { vault: new MemoryVault(), mock: Object.assign(new MockProvider(), { delayMs: 0 }), callbackPort: 0 });
    await runtime.ready;
    app = createApp({ pool, checkDatabase: () => pool.query("select 1"), ai: runtime });
    const created = await app.inject({ method: "POST", url: "/ai/connections", payload: { provider: "mock", label: `Academy ${tag}` } });
    connection = created.json();
    await pool.query("delete from the_plan.ai_agent_permissions where environment='test'");
  });

  afterAll(async () => {
    await pool?.query("delete from the_plan.ai_agent_permissions where environment='test'").catch(() => undefined);
    await app?.close();
    await runtime?.close?.();
    await pool?.end();
  });

  it("registers the world and fills the frontispiece and the academic profile (paths A–B)", async () => {
    const registry = (await app.inject({ method: "GET", url: "/world-registry" })).json();
    expect(registry.worlds.map((w: Json) => w.id)).toContain("academy");
    const before = await req("GET", "/profile");
    const saved = await req("PUT", "/profile", { expectedVersion: before.version, displayName: "Studente di prova", degreeCourse: "Ingegneria (sintetico)", academicYear: "2026/2027", courseYear: 2, plannedCredits: 180, motto: "Una pagina al giorno" });
    expect(saved).toMatchObject({ displayName: "Studente di prova", courseYear: 2, plannedCredits: 180 });
    const stale = await app.inject({ method: "PUT", url: "/world/academy/profile", payload: { expectedVersion: before.version, motto: "x" } });
    expect(stale.statusCode).toBe(409);
    expect(stale.json()).toMatchObject({ code: "VERSION" });
    const period = await req("POST", "/periods", { label: `Primo semestre ${tag}`, kind: "semester", academicYear: "2026/2027", startsOn: "2026-09-21", endsOn: "2027-01-15" }, 201);
    ids.period = period.id;
  });

  it("creates dynamic chapters of every kind with only a name, with a realistic bookmark and configurable modules (paths C–E)", async () => {
    const created = await req("POST", "/subjects", { title: `Analisi Matematica ${tag}`, credits: 9, teacher: "Docente di prova", periodId: ids.period }, 201);
    ids.subject = created.id;
    const subject = await req("GET", `/subjects/${ids.subject}`);
    expect(subject.bookmark).toMatchObject({ material: "ribbon", visible: true });
    expect(subject.bookmark.label).toMatch(/^AM/u);
    expect(subject.modules.map((m: Json) => m.key)).toContain("exams");
    for (const kind of ["topic", "course", "path", "language", "collection"]) {
      const c = await req("POST", "/subjects", { title: `${kind} ${tag}`, kind }, 201);
      const d = await req("GET", `/subjects/${c.id}`);
      expect(d.kind).toBe(kind);
      if (kind === "collection") expect(d.modules.find((m: Json) => m.key === "exams")?.visible ?? false).toBe(false);
      ids[`kind_${kind}`] = c.id;
    }
    await req("POST", "/subjects", { kind: "subject" }, 400);
    const modules = subject.modules.map((m: Json) => (m.key === "sessions" ? { ...m, visible: false } : m));
    const updated = await req("PUT", `/subjects/${ids.subject}`, { expectedVersion: subject.version, modules, color: "#4B1723", symbol: "∫" });
    expect(updated.modules.find((m: Json) => m.key === "sessions").visible).toBe(false);
    // Bookmark: customise, hide, remove (the chapter stays), add again.
    const bm = updated.bookmark;
    await req("PUT", `/bookmarks/${bm.id}`, { expectedVersion: bm.version, label: "AN1", material: "leather", groupLabel: "Primo anno" });
    await req("DELETE", `/bookmarks/${bm.id}`);
    expect((await req("GET", `/subjects/${ids.subject}`)).bookmark).toBeNull();
    await req("POST", `/subjects/${ids.subject}/bookmark`, { label: "AN", material: "card" }, 201);
    const list = await req("GET", "/bookmarks");
    expect(list.items.some((b: Json) => b.subjectId === ids.subject && b.material === "card")).toBe(true);
    await req("PUT", `/bookmarks/${list.items[0].id}`, { label: "TROPPO" }, 400);
  });

  it("builds a topic hierarchy on canonical topics, prevents cycles and keeps learning states declared (paths F–G)", async () => {
    const limits = await req("POST", "/topics", { subjectId: ids.subject, title: "Limiti" }, 201);
    const sequences = await req("POST", "/topics", { subjectId: ids.subject, title: "Successioni", parentId: limits.id }, 201);
    const series = await req("POST", "/topics", { subjectId: ids.subject, title: "Serie", parentId: sequences.id }, 201);
    Object.assign(ids, { limits: limits.id, sequences: sequences.id, series: series.id });
    const canonical = (await pool.query("select area_id,parent_id from the_plan.topics where id=$1", [series.id])).rows[0];
    expect(canonical).toEqual({ area_id: "universita", parent_id: sequences.id });
    const cycle = await app.inject({ method: "POST", url: `/world/academy/topics/${limits.id}/move`, payload: { parentId: series.id } });
    expect(cycle.statusCode).toBeGreaterThanOrEqual(400);
    const t = await req("GET", `/topics/${sequences.id}`);
    expect(t.learningState).toBeNull();
    const studied = await req("PUT", `/topics/${sequences.id}`, { expectedVersion: t.version, learningState: "understood" });
    expect(studied.learningState).toBe("understood");
    expect(studied.stateUpdatedAt).toBeTruthy();
    const dup = await req("POST", `/topics/${limits.id}/duplicate`, {}, 201);
    const tree = await req("GET", `/subjects/${ids.subject}/topics`);
    expect(tree.items.filter((x: Json) => x.parentId === dup.id).length).toBe(1);
    await req("POST", `/topics/${dup.id}/archive`, { archived: true });
    expect((await req("GET", `/subjects/${ids.subject}/topics`)).items.some((x: Json) => x.id === dup.id)).toBe(false);
  });

  it("keeps the official program separate from the personal one, with versions, mapping and an explicit coverage (path H)", async () => {
    const c = await req("POST", "/curricula", { subjectId: ids.subject, title: "Programma ufficiale", academicYear: "2026/2027", sourceLabel: "Pagina del corso (sintetica)", items: "1. Numeri reali\n2. Limiti\n  2.1 Limiti di funzioni\n  2.2 Successioni\n3. Derivate" }, 201);
    let list = await req("GET", `/subjects/${ids.subject}/curricula`);
    const current = list.items.find((x: Json) => x.id === c.id);
    expect(current.items.length).toBe(5);
    const succ = current.items.find((i: Json) => i.title === "Successioni");
    await req("PUT", `/curriculum-items/${succ.id}`, { topicId: ids.sequences });
    list = await req("GET", `/subjects/${ids.subject}/curricula`);
    expect(list.items.find((x: Json) => x.id === c.id).coverage).toMatchObject({ items: 5, mapped: 1, withState: 1 });
    const generated = await req("POST", `/curricula/${c.id}/topics`, {});
    expect(generated.created).toBe(4);
    const v2 = await req("POST", "/curricula", { subjectId: ids.subject, title: "Programma ufficiale", academicYear: "2027/2028", supersedes: c.id, items: [{ title: "Numeri reali" }, { title: "Limiti", children: [{ title: "Successioni" }] }] }, 201);
    list = await req("GET", `/subjects/${ids.subject}/curricula`);
    expect(list.items.find((x: Json) => x.id === c.id).status).toBe("superseded");
    expect(list.items.find((x: Json) => x.id === v2.id).status).toBe("current");
  });

  it("saves knowledge pages with every block type, refuses stale saves and unsafe links, keeps revisions and finds them (paths I–K)", async () => {
    const image = await upload(png(), "grafico.png");
    expect(image.statusCode, image.body).toBe(201);
    expect(image.json()).toMatchObject({ mime: "image/png", width: 2, height: 1 });
    ids.image = image.json().id;
    const page = {
      format: "academy-blocks/1", blocks: [
        { id: "h", type: "heading", level: 2, text: "Definizione di limite" },
        { id: "p", type: "paragraph", text: `Sia **f** una funzione: ==il limite== vale $\\ell$ ${tag}. Vedi [[topic:${ids.limits}|Limiti]] e [MIT](https://ocw.mit.edu).` },
        { id: "m", type: "math", tex: "\\lim_{x \\to x_0} f(x) = \\ell" },
        { id: "c", type: "code", language: "python", code: "def f(x):\n    return x ** 2" },
        { id: "d", type: "callout", variant: "definition", title: "Limite", text: "Per ogni ε esiste δ…" },
        { id: "t", type: "callout", variant: "theorem", title: "Unicità", text: "Il limite, se esiste, è unico." },
        { id: "q", type: "callout", variant: "question", title: "", text: "Perché serve l’intorno bucato?" },
        { id: "l", type: "list", ordered: true, items: ["uno", "due"] },
        { id: "k", type: "checklist", items: [{ text: "rivedere", done: false }] },
        { id: "tb", type: "table", header: true, rows: [["x", "f(x)"], ["0", "0"]] },
        { id: "i", type: "image", fileId: ids.image, caption: "Grafico sintetico", alt: "parabola" },
        { id: "qq", type: "quote", text: "Citazione di prova", cite: "Anonimo" },
        { id: "hr", type: "divider" },
      ],
    };
    const created = await req("POST", "/pages", { subjectId: ids.subject, title: `Limiti di funzioni ${tag}`, document: page, topicIds: [ids.limits, ids.sequences] }, 201);
    ids.page = created.id;
    const p = await req("GET", `/pages/${ids.page}`);
    expect(p.document.blocks.length).toBe(13);
    expect(p.topicIds.sort()).toEqual([ids.limits, ids.sequences].sort());
    await req("POST", "/pages", { subjectId: ids.subject, title: "x", document: doc("[x](javascript:alert(1))") }, 400);
    await req("POST", "/pages", { subjectId: ids.subject, title: "x", document: { format: "academy-blocks/1", blocks: [{ id: "a", type: "paragraph", text: "x", onclick: "y" }] } }, 400);
    await req("POST", "/pages", { subjectId: ids.subject, title: "x", document: { format: "other/9", blocks: [] } }, 400);
    // Save requires the version being edited; a stale save is a conflict, never a silent overwrite.
    await req("PUT", `/pages/${ids.page}`, { document: doc("senza versione") }, 400);
    const saved = await req("PUT", `/pages/${ids.page}`, { expectedVersion: p.version, document: doc("Seconda stesura", `limite ${tag}`) });
    expect(saved.version).toBe(p.version + 1);
    expect(saved.revisions.length).toBe(1);
    const stale = await app.inject({ method: "PUT", url: `/world/academy/pages/${ids.page}`, payload: { expectedVersion: p.version, document: doc("vecchia") } });
    expect(stale.statusCode).toBe(409);
    const restored = await req("POST", `/pages/${ids.page}/revisions/${saved.revisions[0].id}/restore`, { expectedVersion: saved.version });
    expect(restored.document.blocks.length).toBe(13);
    const hits = await req("GET", `/search?q=${tag}`);
    expect(hits.hits.some((h: Json) => h.kind === "page" && h.id === ids.page)).toBe(true);
    const link = await req("POST", "/links", { fromKind: "topic", fromId: ids.limits, toKind: "page", toId: ids.page, note: "base" }, 201);
    expect((await req("GET", `/links?kind=page&id=${ids.page}`)).items[0].title).toBe("Limiti");
    await req("POST", "/links", { fromKind: "topic", fromId: ids.limits, toKind: "page", toId: ids.page }, 409);
    await req("DELETE", `/links/${link.id}`);
  });

  it("stores PDFs locally, links one resource to many topics without duplicates and serves it inline safely (path L)", async () => {
    const file = await upload(pdf(tag), "dispensa.pdf");
    expect(file.statusCode, file.body).toBe(201);
    const again = await upload(pdf(tag), "copia.pdf");
    expect(again.json()).toMatchObject({ id: file.json().id, deduplicated: true });
    const bad = await upload(Buffer.from("<html><script>1</script></html>"), "x.html");
    expect(bad.statusCode).toBe(415);
    const res = await req("POST", "/resources", { title: `Dispensa limiti ${tag}`, subjectId: ids.subject, kind: "handout", author: "Docente di prova", provenance: "teacher", fileId: file.json().id, topics: [{ topicId: ids.limits, pages: "1-12" }, { topicId: ids.sequences, pages: "13-20" }] }, 201);
    ids.resource = res.id;
    const r = await req("GET", `/resources/${res.id}`);
    expect(r.topics.length).toBe(2);
    expect(r.file.mime).toBe("application/pdf");
    expect((await pool.query("select area_id from the_plan.resources where id=$1", [res.id])).rows[0].area_id).toBe("universita");
    const served = await app.inject({ method: "GET", url: `/world/academy/files/${file.json().id}` });
    expect(served.headers["content-type"]).toContain("application/pdf");
    expect(served.headers["x-content-type-options"]).toBe("nosniff");
    expect(served.headers["content-security-policy"]).toBe("sandbox");
    const byTopic = await req("GET", `/resources?topicId=${ids.sequences}`);
    expect(byTopic.items.map((x: Json) => x.id)).toContain(res.id);
    await req("DELETE", `/files/${file.json().id}`, undefined, 409);
    const updated = await req("PUT", `/resources/${res.id}`, { expectedVersion: r.version, consultState: "reading", notes: "Capitolo 2 da rileggere" });
    expect(updated).toMatchObject({ consultState: "reading", notes: "Capitolo 2 da rileggere" });
  });

  it("writes the lesson timetable as canonical calendar events, with exceptions and a future change that keeps history (path M)", async () => {
    const start = addDays(today, 1);
    const wd = weekday(start);
    const s = await req("POST", "/lesson-series", { subjectId: ids.subject, weekday: wd, startsTime: "09:00", endsTime: "11:00", validFrom: start, validTo: addDays(start, 27), room: "Aula 1 (sintetica)", teacher: "Docente di prova" }, 201);
    let lessons = await req("GET", `/lessons?from=${start}&to=${addDays(start, 27)}&subjectId=${ids.subject}`);
    expect(lessons.items.length).toBe(4);
    const first = lessons.items[0];
    const ev = await eventOf(first.calendarEventId);
    expect(ev).toMatchObject({ origin: "academy", areaId: "universita", status: "PLANNED" });
    expect(ev.title).toContain("Analisi Matematica");
    expect(Date.parse(first.startsAt)).toBe(Date.parse(ev.startsAt));
    await req("PATCH", `/lessons/${first.id}`, { action: "cancel" });
    expect((await eventOf(first.calendarEventId)).status).toBe("CANCELLED");
    await req("PATCH", `/lessons/${lessons.items[1].id}`, { action: "attendance", attendance: "attended" }, 400);
    const changed = await req("POST", `/lesson-series/${s.id}/change`, { effectiveFrom: addDays(start, 14), startsTime: "14:00", endsTime: "16:00" }, 201);
    lessons = await req("GET", `/lessons?from=${start}&to=${addDays(start, 27)}&subjectId=${ids.subject}`);
    expect(lessons.items.length).toBe(4);
    expect(lessons.items.filter((l: Json) => l.seriesId === changed.id).length).toBe(2);
    expect(lessons.items[0].status).toBe("cancelled");
    const series = await req("GET", `/lesson-series?subjectId=${ids.subject}`);
    expect(series.items.find((x: Json) => x.id === changed.id).previousId).toBe(s.id);
    // The Temporal Command sees the same events (one calendar).
    const cal = (await pool.query("select count(*)::int as n from the_plan.calendar_events where origin='academy' and title like $1 and date_trunc('day', starts_at) >= $2::date", ["Lezione · Analisi%", start])).rows[0].n;
    expect(cal).toBeGreaterThanOrEqual(4);
  });

  it("plans exams with uncertain dates, prerequisites, a preparation mission and a career with explicit criteria (paths N–P)", async () => {
    const exam = await req("POST", "/exams", { subjectId: ids.subject, title: `Analisi Matematica ${tag}`, mode: "written_oral", credits: 9 }, 201);
    const other = await req("POST", "/exams", { subjectId: ids.kind_course, title: `Laboratorio ${tag}`, grading: "pass_fail", credits: 3 }, 201);
    ids.exam = exam.id;
    await req("PUT", `/exams/${other.id}/prerequisites`, { prerequisites: [{ examId: exam.id, sourceNote: "Regolamento sintetico" }] });
    await req("PUT", `/exams/${exam.id}/prerequisites`, { prerequisites: [{ examId: other.id }] }, 400);
    const unknown = await req("POST", `/exams/${exam.id}/sittings`, { certainty: "unknown" }, 201);
    await req("POST", `/exams/${exam.id}/sittings`, { certainty: "unknown", onDate: addDays(today, 40) }, 400);
    const sittingDate = addDays(today, 30);
    const provisional = await req("POST", `/exams/${exam.id}/sittings`, { onDate: sittingDate, certainty: "provisional", location: "Aula magna (sintetica)" }, 201);
    let detail = await req("GET", `/exams/${exam.id}`);
    const sit = detail.sittings.find((x: Json) => x.id === provisional.id);
    expect(detail.sittings.find((x: Json) => x.id === unknown.id).calendarEventId).toBeNull();
    const event = await eventOf(sit.calendarEventId);
    expect(event).toMatchObject({ origin: "academy", date: sittingDate });
    expect(event.title).toContain("data provvisoria");
    const plan = await req("POST", `/sittings/${provisional.id}/prep-plan`, { topicIds: [ids.limits, ids.sequences] }, 201);
    expect(plan).toMatchObject({ subtasks: 2, dueOn: addDays(sittingDate, -1) });
    const dayBefore = addDays(sittingDate, -1);
    const agenda = await req("GET", `/planner?from=${dayBefore}&to=${dayBefore}`);
    expect(agenda.missions).toContainEqual(expect.objectContaining({ id: plan.taskId, dueOn: dayBefore }));
    expect(agenda.missions).toContainEqual(expect.objectContaining({ topicId: ids.sequences, dueOn: dayBefore }));
    expect(agenda.sittings.some((item: Json) => item.id === provisional.id)).toBe(false);
    const tasks = (await pool.query("select title,area_id,topic_id,parent_id from the_plan.tasks where id=$1 or parent_id=$1 order by parent_id nulls first", [plan.taskId])).rows;
    expect(tasks[0]).toMatchObject({ area_id: "universita", parent_id: null });
    expect(tasks.slice(1).map((t: Json) => t.topic_id).sort()).toEqual([ids.limits, ids.sequences].sort());
    await req("POST", `/sittings/${provisional.id}/prep-plan`, {}, 409);
    const moved = await req("PUT", `/sittings/${provisional.id}`, { expectedVersion: sit.version + 1, onDate: addDays(sittingDate, 2), certainty: "confirmed" });
    void moved;
    expect((await eventOf(sit.calendarEventId)).date).toBe(addDays(sittingDate, 2));
    await req("POST", `/exams/${exam.id}/attempts`, { attemptedOn: today, outcome: "failed", grade: 20 }, 400);
    await req("POST", `/exams/${exam.id}/attempts`, { attemptedOn: today, outcome: "passed", grade: 28, honors: true }, 400);
    await req("POST", `/exams/${exam.id}/attempts`, { attemptedOn: today, outcome: "passed", grade: 30, honors: true, source: "official", sittingId: provisional.id }, 201);
    await req("POST", `/exams/${other.id}/attempts`, { attemptedOn: today, outcome: "passed", grade: 27 }, 400);
    await req("POST", `/exams/${other.id}/attempts`, { attemptedOn: today, outcome: "passed", source: "reported" }, 201);
    detail = await req("GET", `/exams/${exam.id}`);
    expect(detail.sittings.find((x: Json) => x.id === provisional.id).status).toBe("held");
    const career = await req("GET", "/career");
    const row = career.exams.find((e: Json) => e.examId === exam.id);
    expect(row).toMatchObject({ status: "passed", result: { grade: 30, honors: true, source: "official" } });
    expect(career.exams.find((e: Json) => e.examId === other.id).prerequisites[0]).toMatchObject({ examId: exam.id, satisfied: true });
    expect(career.totals.criteria).toMatch(/lode/i);
    expect(career.totals.creditsPassed).toBeGreaterThanOrEqual(12);
  });

  it("runs a Live Study session whose timer lives on the server and survives a reload, planned vs actual (path Q)", async () => {
    const planned = await req("POST", "/sessions", { subjectId: ids.subject, topicId: ids.limits, goal: "Esercizi sui limiti", plannedStart: `${addDays(today, 2)}T15:00:00.000Z`, plannedMinutes: 90 }, 201);
    expect(planned.status).toBe("planned");
    const ev = await eventOf(planned.calendarEventId);
    expect(ev).toMatchObject({ origin: "academy", status: "PLANNED" });
    const moved = await req("PUT", `/sessions/${planned.id}/plan`, { expectedVersion: planned.version, plannedStart: `${addDays(today, 3)}T15:00:00.000Z` });
    expect((await eventOf(moved.calendarEventId)).startsAt.slice(0, 10)).toBe(addDays(today, 3));
    const live = await req("POST", "/sessions", { subjectId: ids.subject, goal: "Ripasso veloce", start: true }, 201);
    expect(live.status).toBe("running");
    const second = await app.inject({ method: "POST", url: "/world/academy/sessions", payload: { subjectId: ids.subject, start: true } });
    expect(second.statusCode).toBe(409);
    expect(second.json().code).toBe("LIVE");
    // A reload reads the same live session from the server, with the server clock.
    const reloaded = await req("GET", "/sessions/live");
    expect(reloaded.session).toMatchObject({ id: live.id, status: "running" });
    expect(reloaded.session.serverNow).toBeTruthy();
    await pool.query("update the_plan.academy_study_sessions set running_since=running_since - interval '25 minutes', started_at=started_at - interval '25 minutes' where id=$1", [live.id]);
    let s = await req("POST", `/sessions/${live.id}/transition`, { action: "pause", expectedVersion: reloaded.session.version });
    expect(s.activeSeconds).toBeGreaterThanOrEqual(1500);
    s = await req("POST", `/sessions/${live.id}/transition`, { action: "resume", expectedVersion: s.version });
    s = await req("PUT", `/sessions/${live.id}/record`, { expectedVersion: s.version, doubts: "Il criterio del confronto" });
    s = await req("POST", `/sessions/${live.id}/transition`, { action: "complete", expectedVersion: s.version, outcome: "Fatti 6 esercizi" });
    expect(s).toMatchObject({ status: "completed", outcome: "Fatti 6 esercizi", doubts: "Il criterio del confronto" });
    await req("POST", `/sessions/${live.id}/transition`, { action: "resume", expectedVersion: s.version }, 400);
    expect((await req("GET", "/sessions/live")).session).toBeNull();
  });

  it("keeps attempts immutable when a solution changes, checks only objective answers and feeds the Error Journal (paths R–S)", async () => {
    const ex = await req("POST", "/exercises", { subjectId: ids.subject, topicId: ids.limits, title: `Limite notevole ${tag}`, kind: "math", difficulty: 2, sourceKind: "book", prompt: doc("Calcola $\\lim_{x\\to 0} \\frac{\\sin x}{x}$"), solution: doc("Vale 1."), answerKey: { type: "numeric", value: "1", tolerance: 0.001 } }, 201);
    const right = await req("POST", `/exercises/${ex.id}/attempts`, { answer: "1,0004" }, 201);
    expect(right).toMatchObject({ outcome: "correct", evaluationSource: "deterministic" });
    const wrong = await req("POST", `/exercises/${ex.id}/attempts`, { answer: "0" }, 201);
    expect(wrong.outcome).toBe("wrong");
    const e = await req("GET", `/exercises/${ex.id}`);
    const changed = await req("PUT", `/exercises/${ex.id}`, { expectedVersion: e.version, solution: doc("Vale 1 (limite notevole).") });
    expect(changed.solution.blocks[0].text).toContain("notevole");
    expect(changed.attempts.every((a: Json) => a.solutionSnapshot.blocks[0].text === "Vale 1.")).toBe(true);
    const theory = await req("POST", "/exercises", { subjectId: ids.subject, title: "Dimostrazione", kind: "theory", prompt: doc("Dimostra l’unicità del limite") }, 201);
    const open = await req("POST", `/exercises/${theory.id}/attempts`, { answer: "Per assurdo…" }, 201);
    expect(open).toMatchObject({ outcome: "unassessed", evaluationSource: "none" });
    await req("PUT", `/exercise-attempts/${open.id}`, { outcome: "partial" });
    const err = await req("POST", "/errors", { exerciseId: ex.id, attemptId: wrong.id, description: "Confuso il limite con il valore in 0", cause: "concept", concept: "Limiti notevoli" }, 201);
    const errors = await req("GET", `/errors?subjectId=${ids.subject}`);
    expect(errors.items.find((x: Json) => x.id === err.id)).toMatchObject({ status: "open", topicId: null, exerciseId: ex.id });
    await req("PUT", `/errors/${err.id}`, { status: "resolved", correction: "Usare la definizione" });
    ids.exercise = ex.id;
    ids.theory = theory.id;
  });

  it("schedules flashcards with the documented Leitner rule and records every review (path T)", async () => {
    const card = await req("POST", "/flashcards", { topicId: ids.limits, front: `Limite notevole del seno ${tag}?`, back: "1" }, 201);
    let due = await req("GET", `/review/due?subjectId=${ids.subject}`);
    expect(due.items.map((c: Json) => c.id)).toContain(card.id);
    const c0 = await req("GET", `/flashcards/${card.id}`);
    const r1 = await req("POST", `/flashcards/${card.id}/review`, { grade: "good", expectedVersion: c0.version });
    expect(r1).toMatchObject({ box: 1, dueOn: addDays(today, 1) });
    due = await req("GET", `/review/due?subjectId=${ids.subject}`);
    expect(due.items.map((c: Json) => c.id)).not.toContain(card.id);
    const c1 = await req("GET", `/flashcards/${card.id}`);
    await req("POST", `/flashcards/${card.id}/adjust`, { action: "suspend", expectedVersion: c1.version });
    const c2 = await req("POST", `/flashcards/${card.id}/adjust`, { action: "resume", expectedVersion: c1.version + 1 });
    expect(c2.reviews.map((r: Json) => r.kind)).toEqual(expect.arrayContaining(["review", "suspend", "resume"]));
    const unspaced = await req("POST", "/flashcards", { subjectId: ids.subject, front: "Fuori dal ripasso", back: "x", spaced: false }, 201);
    expect((await req("GET", `/flashcards/${unspaced.id}`)).dueOn).toBeNull();
  });

  it("runs an Exam Lab simulation with provenance, hidden solutions while running and deterministic correction only when objective (path U)", async () => {
    const mc = await req("POST", "/questions", { subjectId: ids.subject, topicId: ids.limits, examId: ids.exam, format: "multiple_choice", prompt: "Quanto vale lim sin(x)/x per x→0?", choices: { options: ["0", "1", "∞"], correct: 1 }, provenance: "real_exam", provenanceNote: "Appello sintetico", collectedOn: "2026-06-10" }, 201);
    const oral = await req("POST", "/questions", { subjectId: ids.subject, format: "oral", prompt: "Enunciare il teorema di Weierstrass", answer: "Una funzione continua su un compatto ha massimo e minimo." }, 201);
    await req("POST", "/questions", { subjectId: ids.subject, format: "open", prompt: "x", choices: { options: ["a", "b"], correct: 0 } }, 400);
    const a = await req("POST", "/assessments", { subjectId: ids.subject, examId: ids.exam, title: `Simulazione ${tag}`, durationMinutes: 60, items: [{ kind: "question", id: mc.id }, { kind: "question", id: oral.id }, { kind: "exercise", id: ids.exercise }] }, 201);
    let run = await req("POST", `/assessments/${a.id}/runs`, {}, 201);
    expect(run.items.every((i: Json) => i.solution === null)).toBe(true);
    expect(JSON.stringify(run)).not.toContain("correct\":1");
    run = { ...run, version: (await req("PUT", `/runs/${run.id}/answers`, { index: 0, answer: "1", expectedVersion: run.version })).version };
    run = { ...run, version: (await req("PUT", `/runs/${run.id}/answers`, { index: 1, answer: "Massimo e minimo", expectedVersion: run.version })).version };
    run = { ...run, version: (await req("PUT", `/runs/${run.id}/answers`, { index: 2, answer: "2", expectedVersion: run.version })).version };
    const submitted = await req("POST", `/runs/${run.id}/submit`, { expectedVersion: run.version });
    expect(submitted.answers.map((x: Json) => [x.outcome, x.evaluationSource])).toEqual([["correct", "deterministic"], ["unassessed", "none"], ["wrong", "deterministic"]]);
    expect(submitted.items[1].solution).toContain("compatto");
    const evaluated = await req("POST", `/runs/${run.id}/evaluate`, { index: 1, outcome: "partial", note: "Manca l’ipotesi", expectedVersion: submitted.version });
    expect(evaluated.answers[1]).toMatchObject({ outcome: "partial", evaluationSource: "self" });
    const reviewed = await req("POST", `/runs/${run.id}/evaluate`, { reflection: "Ripassare i teoremi", reviewed: true, expectedVersion: evaluated.version });
    expect(reviewed.status).toBe("reviewed");
    const attempts = (await pool.query("select outcome from the_plan.academy_exercise_attempts where run_id=$1", [run.id])).rows;
    expect(attempts).toEqual([{ outcome: "wrong" }]);
    const listed = await req("GET", `/assessments?subjectId=${ids.subject}`);
    expect(listed.items[0].runs[0]).toMatchObject({ total: 3, correct: 1, evaluated: 3 });
  });

  it("serves the planner and analytics without scores: recorded vs planned vs declared vs verified (paths V–W)", async () => {
    const planner = await req("GET", `/planner?from=${today}&to=${addDays(today, 32)}`);
    expect(planner.sittings.some((s: Json) => s.examId === ids.exam)).toBe(true);
    expect(planner.lessons.length).toBeGreaterThan(0);
    expect(planner.minutes.planned).toBeGreaterThanOrEqual(90);
    expect(Array.isArray(planner.conflicts)).toBe(true);
    const stats = await req("GET", `/analytics?from=${addDays(today, -7)}&to=${today}&subjectId=${ids.subject}`);
    expect(stats.sessions.completed).toBeGreaterThanOrEqual(1);
    expect(stats.notes.length).toBeGreaterThan(0);
    expect(JSON.stringify(stats)).not.toMatch(/score|punteggio|preparazione stimata/i);
    const overview = await req("GET", "/overview");
    expect(overview.book.leaves).toBeGreaterThanOrEqual(8 + overview.book.chapters * 2);
    expect(overview.subjects.some((s: Json) => s.id === ids.subject)).toBe(true);
  });

  it("imports a synthetic Notion export with a preview, without duplicates on a second import and reports what it cannot import (path X)", async () => {
    // Run-specific Notion ids, so that the shared disposable database never sees this export as already imported.
    const files = exportFiles().map((f) => ({ path: f.path.replace(/[0-9a-f]{32}/gu, (m) => tag + m.slice(8)), content: f.content.replace(/[0-9a-f]{32}/gu, (m) => tag + m.slice(8)) }));
    const preview = await req("POST", "/import/preview", { format: "notion", files, subjectTitle: `Fisica importata ${tag}` });
    const byEntity = (e: string) => preview.items.filter((i: Json) => i.entity === e).length;
    expect([byEntity("topic"), byEntity("page"), byEntity("flashcard"), byEntity("question")]).toEqual([1, 3, 2, 2]);
    expect(preview.unsupported.length).toBe(1);
    expect(preview.warnings.join(" ")).toMatch(/immagini/);
    expect(preview.items.every((i: Json) => i.action === "create")).toBe(true);
    const applied = await req("POST", `/import/${preview.runId}/apply`, { format: "notion", files, subjectTitle: `Fisica importata ${tag}` });
    expect(applied).toMatchObject({ created: 8, updated: 0, unchanged: 0 });
    await req("POST", `/import/${preview.runId}/apply`, { format: "notion", files }, 409);
    const pages = await req("GET", `/pages?subjectId=${applied.subjectId}`);
    const kin = await req("GET", `/pages/${pages.items.find((p: Json) => p.title === "Cinematica").id}`);
    const types = kin.document.blocks.map((b: Json) => b.type);
    expect(types).toEqual(expect.arrayContaining(["heading", "paragraph", "math", "quote", "checklist", "table", "code"]));
    expect(JSON.stringify(kin.document)).not.toContain("Dinamica%20");
    const questions = await req("GET", `/questions?subjectId=${applied.subjectId}`);
    expect(questions.items.map((q: Json) => q.provenance).sort()).toEqual(["real_exam", "user"]);
    // Second import of the same export: nothing duplicated; a changed page is updated with a revision.
    const changedFiles = files.map((f) => (f.path.includes("Dinamica") ? { ...f, content: f.content + "\nNuovo paragrafo sintetico.\n" } : f));
    const preview2 = await req("POST", "/import/preview", { format: "notion", files: changedFiles });
    expect(preview2.items.filter((i: Json) => i.action === "update").map((i: Json) => i.title)).toEqual(["Dinamica"]);
    const applied2 = await req("POST", `/import/${preview2.runId}/apply`, { format: "notion", files: changedFiles });
    expect(applied2).toMatchObject({ subjectId: applied.subjectId, created: 0, updated: 1 });
    expect((await req("GET", `/pages?subjectId=${applied.subjectId}`)).items.length).toBe(3);
    const cancelled = await req("POST", "/import/preview", { format: "markdown", files: [{ path: "a.md", content: "# A" }] });
    await req("POST", `/import/${cancelled.runId}/cancel`, {});
  });

  it("archives, restores and deletes a chapter only with an explicit confirmation (path Y)", async () => {
    const c = await req("POST", "/subjects", { title: `Da eliminare ${tag}` }, 201);
    await req("POST", "/topics", { subjectId: c.id, title: "Argomento" }, 201);
    await req("POST", `/subjects/${c.id}/delete`, { confirmTitle: `Da eliminare ${tag}` }, 400);
    await req("POST", `/subjects/${c.id}/archive`, { archived: true });
    expect((await req("GET", "/subjects")).items.some((s: Json) => s.id === c.id)).toBe(false);
    expect((await req("GET", "/subjects?archived=archived")).items.some((s: Json) => s.id === c.id)).toBe(true);
    await req("POST", `/subjects/${c.id}/delete`, { confirmTitle: "sbagliato" }, 400);
    const blocked = await app.inject({ method: "POST", url: `/world/academy/subjects/${c.id}/delete`, payload: { confirmTitle: `Da eliminare ${tag}` } });
    expect(blocked.statusCode).toBe(409);
    expect(blocked.json()).toMatchObject({ code: "HAS_CONTENT", counts: { topics: 1 } });
    await req("POST", `/subjects/${c.id}/delete`, { confirmTitle: `Da eliminare ${tag}`, deleteContent: true });
    await req("GET", `/subjects/${c.id}`, undefined, 404);
    const copy = await req("POST", `/subjects/${ids.subject}/duplicate`, {}, 201);
    const copied = await req("GET", `/subjects/${copy.id}`);
    expect(copied.counts.topics).toBeGreaterThan(0);
    expect(copied.counts.exams).toBe(0);
  });

  it("JARVIS (mode B) reads only with permission, hides solutions by default and writes only through confirmed proposals (path Z)", async () => {
    const context = { pool, environment: "test" as const, conversationId: null, runId: null, connectionId: connection.id, signal: new AbortController().signal };
    expect(await invokeTool({ ...context, permissions: new Set() }, "academy.book", { view: "overview" })).toMatchObject({ status: "denied" });
    const academy = new Set(["read.academy", "share.academy", "propose.academy"] as const);
    const schedule = await invokeTool({ ...context, permissions: new Set(academy) }, "academy.book", { view: "planner", from: today, to: addDays(today, 40) });
    expect(schedule.status).toBe("completed");
    expect(schedule.output?.data).not.toHaveProperty("missions");
    expect(JSON.stringify(schedule.output?.data)).not.toMatch(/"(?:prepTaskId|taskId|conflicts)"/u);
    expect(await invokeTool({ ...context, permissions: new Set(academy) }, "missions.search", { areaId: "universita", activeOnly: true })).toMatchObject({ status: "denied" });
    const book = await invokeTool({ ...context, permissions: new Set(academy) }, "academy.book", { view: "chapter", id: ids.subject });
    expect(book.status, book.message ?? "").toBe("completed");
    expect(book.categories).toContain("academy");
    const practice = await invokeTool({ ...context, permissions: new Set(academy) }, "academy.practice", { view: "exercise", id: ids.exercise });
    expect(JSON.stringify(practice.output!.data)).not.toContain("limite notevole).");
    const withSolution = await invokeTool({ ...context, permissions: new Set(academy) }, "academy.practice", { view: "exercise", id: ids.exercise, includeSolutions: true });
    expect(JSON.stringify(withSolution.output!.data)).toContain("limite notevole");
    const page = await invokeTool({ ...context, permissions: new Set(academy) }, "academy.page", { id: ids.page });
    expect(page.output!.sources[0]).toMatchObject({ kind: "world_record", id: `academy-page:${ids.page}` });
    const before = (await pool.query("select count(*)::int as n from the_plan.academy_flashcards where subject_id=$1", [ids.subject])).rows[0].n;
    const proposed = await invokeTool({ ...context, permissions: new Set(academy) }, "proposals.academy", { title: "Flashcard sui limiti", rationale: "Dagli appunti sui limiti (sintetico)", operations: [
      { op: "createFlashcards", subjectId: ids.subject, topicId: ids.limits, cards: [{ front: "Definizione di limite?", back: "Per ogni ε…" }, { front: "Limite notevole del seno?", back: "1" }] },
      { op: "createQuestion", question: { subjectId: ids.subject, prompt: "Domanda di simulazione generata", format: "open" } },
      { op: "planStudySession", session: { subjectId: ids.subject, topicId: ids.limits, goal: "Ripasso proposto", plannedDate: addDays(today, 5), plannedMinutes: 45 } },
      // The answer key exactly as the tool description tells the model to write it.
      { op: "createExercise", exercise: { subjectId: ids.subject, topicId: ids.limits, title: "Limite proposto", kind: "math", prompt: doc("Calcola il limite di sin(2x)/x per x → 0."), answerKey: { type: "numeric", value: "2", tolerance: 0.001 } } },
    ] });
    expect(proposed.status, proposed.message ?? "").toBe("completed");
    expect((await pool.query("select count(*)::int as n from the_plan.academy_flashcards where subject_id=$1", [ids.subject])).rows[0].n).toBe(before);
    const proposal = proposed.output!.proposal!;
    expect(proposal.kind).toBe("world");
    const sneaky = await invokeTool({ ...context, permissions: new Set(academy) }, "proposals.academy", { title: "x", rationale: "x", operations: [{ op: "createQuestion", question: { subjectId: ids.subject, prompt: "x", provenance: "real_exam" } }] });
    expect(sneaky.status).not.toBe("completed");
    const starting = await invokeTool({ ...context, permissions: new Set(academy) }, "proposals.academy", { title: "x", rationale: "x", operations: [{ op: "planStudySession", session: { subjectId: ids.subject, start: true, plannedDate: today } }] });
    expect(starting.status).not.toBe("completed");
    await app.inject({ method: "PUT", url: "/ai/agent/permissions", payload: { permission: "propose.academy", granted: false } });
    const denied = await app.inject({ method: "POST", url: `/ai/proposals/${proposal.id}/confirm`, payload: { revision: proposal.revision, hash: proposal.hash, confirmationKey: randomUUID() } });
    expect(denied.statusCode).toBe(403);
    await app.inject({ method: "PUT", url: "/ai/agent/permissions", payload: { permission: "propose.academy", granted: true } });
    const ok = await app.inject({ method: "POST", url: `/ai/proposals/${proposal.id}/confirm`, payload: { revision: proposal.revision, hash: proposal.hash, confirmationKey: randomUUID() } });
    expect(ok.statusCode, ok.body).toBe(200);
    const records = ok.json().operation.result.world.records as { op: string; id: string }[];
    expect(records.map((r) => r.op)).toEqual(["createFlashcards", "createFlashcards", "createQuestion", "planStudySession", "createExercise"]);
    const proposedExercise = await req("GET", `/exercises/${records[4]!.id}`);
    expect(proposedExercise).toMatchObject({ sourceKind: "generated", answerKey: { type: "numeric", value: "2", tolerance: 0.001 } });
    const q = (await pool.query("select provenance from the_plan.academy_questions where id=$1", [records[2]!.id])).rows[0];
    expect(q.provenance).toBe("generated");
    const cards = (await pool.query("select origin from the_plan.academy_flashcards where id=any($1)", [records.slice(0, 2).map((r) => r.id)])).rows;
    expect(cards.every((c: Json) => c.origin === "agent")).toBe(true);
    const session = await req("GET", `/sessions/${records[3]!.id}`);
    expect(session).toMatchObject({ origin: "agent", status: "planned", plannedDate: addDays(today, 5) });
    expect((await eventOf(session.calendarEventId)).origin).toBe("academy");
  });
});
