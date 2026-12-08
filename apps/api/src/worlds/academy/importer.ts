import type { AcademyBlock, AcademyDocument, AcademyImportPreview } from "@the-plan/contracts/world-academy";
import { createHash } from "node:crypto";
import type { Pool, PoolClient } from "pg";
import { MissionError, type Queryable } from "../../mission/db.js";
import { arrayValue, choice, objectValue, stringValue, uuidValue } from "../../mission/validation.js";
import { parseCsv } from "../csv.js";
import { worldTransaction } from "../http.js";
import { FORMAT, parseDocument, plainText } from "./blocks.js";
import { history, insertRow, text } from "./common.js";
import { createTopic } from "./knowledge.js";
import { createFlashcard } from "./review.js";
import { createQuestion } from "./examlab.js";
import { createSubject } from "./subjects.js";

/**
 * Sprint 07 · Imports (preview → apply), for Markdown folders, Notion "Markdown & CSV" exports and CSV tables.
 * Imported text is data, never instructions. Original identifiers (Notion id or path) and a content hash make a second import
 * update or skip instead of duplicating. Unsupported content (embedded images, Notion databases of unknown shape, other files) is
 * reported, never invented. Importing into the personal database requires the owner's separate authorisation: tests use fixtures.
 */
interface ImportFile { path: string; content: string }
interface Planned { externalId: string; entity: "topic" | "page" | "flashcard" | "question"; title: string; parent: string | null; hash: string; payload: Record<string, unknown>; warnings: string[] }

export function parseImport(raw: unknown) {
  const body = objectValue(raw);
  const format = choice(body.format, ["markdown", "csv", "notion"] as const, "formato");
  const files = arrayValue(body.files, (f) => { const o = objectValue(f); return { path: stringValue(o.path, "percorso", 400, true).replace(/\\/g, "/"), content: stringValue(o.content, "contenuto", 4_000_000) }; }, 500);
  if (!files.length) throw new MissionError(400, "Nessun file da importare.");
  return { format, files, subjectId: body.subjectId ? uuidValue(body.subjectId) : null, subjectTitle: body.subjectTitle ? text(body.subjectTitle, "nome del capitolo", 120, true) : null };
}

const hash = (value: unknown) => createHash("sha256").update(JSON.stringify(value)).digest("hex");
const notionId = (segment: string) => /\s([0-9a-f]{32})$/i.exec(segment.replace(/\.(md|csv)$/i, ""))?.[1]?.toLowerCase() ?? null;
const cleanName = (segment: string) => segment.replace(/\.(md|csv)$/i, "").replace(/\s[0-9a-f]{32}$/i, "").trim() || "Senza titolo";

/** Markdown → blocks (headings, lists, checklists, quotes, fenced code, $$ math, tables, paragraphs). Images become warnings. */
export function markdownToDocument(source: string): { title: string | null; document: AcademyDocument; warnings: string[] } {
  const lines = source.replace(/^\uFEFF/u, "").split(/\r?\n/);
  const blocks: AcademyBlock[] = [];
  const warnings = new Set<string>();
  let title: string | null = null;
  let n = 0;
  const id = () => `b${++n}`;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    if (!line.trim()) continue;
    const fence = /^```\s*([\w+-]*)/.exec(line);
    if (fence) {
      const body: string[] = [];
      while (++i < lines.length && !/^```/.test(lines[i]!)) body.push(lines[i]!);
      const lang = fence[1]!.toLowerCase().replace("c++", "cpp").replace(/^js$/, "javascript").replace(/^ts$/, "typescript").replace(/^py$/, "python").replace(/^(sh|shell|zsh)$/, "bash");
      const known = ["c", "cpp", "java", "python", "javascript", "typescript", "sql", "bash", "json", "haskell", "pseudocode"];
      blocks.push({ id: id(), type: "code", language: (known.includes(lang) ? lang : "plain") as never, code: body.join("\n") });
      continue;
    }
    if (/^\$\$/.test(line.trim())) {
      const body: string[] = [line.trim().replace(/^\$\$/, "")];
      if (!/\$\$\s*$/.test(body[0]!) || body[0] === "") while (++i < lines.length && !/\$\$\s*$/.test(lines[i]!)) body.push(lines[i]!);
      if (i < lines.length && lines[i] !== line) body.push(lines[i]!.replace(/\$\$\s*$/, ""));
      blocks.push({ id: id(), type: "math", tex: body.join("\n").replace(/\$\$\s*$/, "").trim() });
      continue;
    }
    const heading = /^(#{1,6})\s+(.*)$/.exec(line);
    if (heading) {
      const level = heading[1]!.length;
      if (level === 1 && title === null && !blocks.length) { title = heading[2]!.trim(); continue; }
      blocks.push({ id: id(), type: "heading", level: (Math.min(3, Math.max(1, level - 1)) as 1 | 2 | 3), text: heading[2]!.trim() });
      continue;
    }
    if (/^\s*[-*]\s+\[[ xX]\]\s+/.test(line)) {
      const items: { text: string; done: boolean }[] = [];
      for (; i < lines.length && /^\s*[-*]\s+\[[ xX]\]\s+/.test(lines[i]!); i++) items.push({ done: /\[[xX]\]/.test(lines[i]!), text: lines[i]!.replace(/^\s*[-*]\s+\[[ xX]\]\s+/, "") });
      i--; blocks.push({ id: id(), type: "checklist", items }); continue;
    }
    if (/^\s*(?:[-*+]|\d+[.)])\s+/.test(line)) {
      const ordered = /^\s*\d/.test(line);
      const items: string[] = [];
      for (; i < lines.length && /^\s*(?:[-*+]|\d+[.)])\s+/.test(lines[i]!); i++) items.push(lines[i]!.replace(/^\s*(?:[-*+]|\d+[.)])\s+/, "").trim());
      i--; blocks.push({ id: id(), type: "list", ordered, items }); continue;
    }
    if (/^>\s?/.test(line)) {
      const body: string[] = [];
      for (; i < lines.length && /^>\s?/.test(lines[i]!); i++) body.push(lines[i]!.replace(/^>\s?/, ""));
      i--; blocks.push({ id: id(), type: "quote", text: body.join("\n"), cite: "" }); continue;
    }
    if (/^\|.*\|\s*$/.test(line)) {
      const rows: string[][] = [];
      for (; i < lines.length && /^\|.*\|\s*$/.test(lines[i]!); i++) {
        if (/^\|[\s:|-]+\|\s*$/.test(lines[i]!)) continue;
        rows.push(lines[i]!.trim().replace(/^\||\|$/g, "").split("|").map((c) => c.trim()).slice(0, 12));
      }
      i--; blocks.push({ id: id(), type: "table", header: true, rows: rows.slice(0, 60) }); continue;
    }
    if (/^(-{3,}|\*{3,})$/.test(line.trim())) { blocks.push({ id: id(), type: "divider" }); continue; }
    const para: string[] = [];
    for (; i < lines.length && lines[i]!.trim() && !/^(#{1,6}\s|```|\$\$|>|\||\s*[-*+]\s|\s*\d+[.)]\s)/.test(lines[i]!); i++) para.push(lines[i]!.trim());
    if (!para.length) { para.push(line.trim()); } else i--;
    let textValue = para.join(" ");
    if (/!\[[^\]]*\]\([^)]*\)/.test(textValue)) { warnings.add("Le immagini incorporate non sono state importate: caricale nella biblioteca e inseriscile nella pagina."); textValue = textValue.replace(/!\[([^\]]*)\]\([^)]*\)/g, "[immagine: $1]"); }
    // Relative links of an export point to files that are not imported: keep the label only.
    textValue = textValue.replace(/\[([^\]]*)\]\((?!https?:|mailto:)[^)]*\)/g, "$1");
    blocks.push({ id: id(), type: "paragraph", text: textValue });
  }
  const document = parseDocument({ format: FORMAT, blocks: blocks.slice(0, 600) }, "pagina importata");
  if (blocks.length > 600) warnings.add("La pagina superava 600 blocchi: la parte finale non è stata importata.");
  return { title, document, warnings: [...warnings] };
}

function plan(format: "markdown" | "csv" | "notion", files: ImportFile[]) {
  const items: Planned[] = [];
  const unsupported: string[] = [];
  const topics = new Map<string, string>();
  const source = format === "notion" ? "notion" : format;
  const topicFor = (dirs: string[]) => {
    let parent: string | null = null;
    for (let d = 0; d < dirs.length; d++) {
      const path = dirs.slice(0, d + 1).join("/");
      // The folder of a Notion page shares the page's id: the topic gets its own namespace so the two never collide.
      const folderId = format === "notion" ? notionId(dirs[d]!) : null;
      const ext = folderId ? `topic:${folderId}` : `topic-path:${path}`;
      if (!topics.has(path)) {
        topics.set(path, ext);
        const title = cleanName(dirs[d]!);
        items.push({ externalId: ext, entity: "topic", title, parent, hash: hash({ title, parent }), payload: { title }, warnings: [] });
      }
      parent = topics.get(path)!;
    }
    return parent;
  };
  for (const f of files) {
    const segments = f.path.split("/").filter(Boolean);
    const name = segments.at(-1)!;
    const dirs = segments.slice(0, -1);
    if (format !== "csv" && dirs.length && segments.length > 1 && format === "notion") dirs.shift(); // export root folder
    if (/\.md$/i.test(name) && format !== "csv") {
      const parsed = markdownToDocument(f.content);
      const title = (parsed.title ?? cleanName(name)).slice(0, 200);
      // A Notion page with sub-pages has a sibling folder of the same name: its children become sub-topics of a topic named like the page.
      const parent = topicFor(dirs);
      const externalId = format === "notion" ? notionId(name) ?? `path:${f.path}` : `path:${f.path}`;
      items.push({ externalId, entity: "page", title, parent, hash: hash(parsed.document), payload: { title, document: parsed.document }, warnings: parsed.warnings });
    } else if (/\.csv$/i.test(name)) {
      if (/_all\.csv$/i.test(name)) continue;
      const rows = parseCsv(f.content);
      const columns = Object.keys(rows[0] ?? {}).map((c) => c.toLowerCase());
      const col = (...names: string[]) => Object.keys(rows[0] ?? {}).find((c) => names.includes(c.toLowerCase()));
      const front = col("front", "fronte", "domanda", "question");
      const back = col("back", "retro", "risposta", "answer");
      const prov = col("provenienza", "provenance", "fonte");
      const parent = topicFor(dirs);
      if (front && (col("provenienza", "provenance") || col("tipo", "formato"))) {
        rows.forEach((r, i) => items.push({ externalId: `${source}:${f.path}#${i + 1}`, entity: "question", title: r[front]!.slice(0, 160), parent, hash: hash(r), payload: { prompt: r[front], answer: back ? r[back] : "", provenance: prov ? r[prov] : "" }, warnings: [] }));
      } else if (front && back) {
        rows.forEach((r, i) => items.push({ externalId: `${source}:${f.path}#${i + 1}`, entity: "flashcard", title: r[front]!.slice(0, 160), parent, hash: hash(r), payload: { front: r[front], back: r[back] }, warnings: [] }));
      } else unsupported.push(`${f.path}: colonne non riconosciute (${columns.slice(0, 6).join(", ")}). Servono «Domanda» e «Risposta» (flashcard) o anche «Provenienza» (domande d’esame).`);
    } else unsupported.push(`${f.path}: tipo di file non importabile (sono supportati Markdown e CSV).`);
  }
  return { items, unsupported, source };
}

async function existing(db: Queryable, source: string, items: Planned[]) {
  const refs = (await db.query<{ external_id: string; entity_id: string; content_hash: string; entity: string }>("select external_id,entity_id,content_hash,entity from the_plan.academy_external_refs where source=$1 and external_id=any($2)", [source, items.map((i) => i.externalId)])).rows;
  return new Map(refs.map((r) => [r.external_id, r]));
}

const ownerTable: Record<string, [string, string]> = { topic: ["academy_topics", "topic_id"], page: ["academy_pages", "id"], flashcard: ["academy_flashcards", "id"], question: ["academy_questions", "id"] };
async function subjectOf(db: Queryable, entity: string, id: string) {
  const [table, key] = ownerTable[entity] ?? [];
  if (!table) return null;
  return (await db.query<{ subject_id: string }>(`select subject_id from the_plan.${table} where ${key}=$1`, [id])).rows[0]?.subject_id ?? null;
}

export async function previewImport(pool: Pool, raw: unknown): Promise<AcademyImportPreview> {
  const input = parseImport(raw);
  const { items, unsupported, source } = plan(input.format, input.files);
  const refs = await existing(pool, source, items);
  const preview = items.map((i) => ({ externalId: i.externalId, entity: i.entity, title: i.title, parent: i.parent, warnings: i.warnings,
    action: (!refs.has(i.externalId) ? "create" : refs.get(i.externalId)!.content_hash === i.hash ? "unchanged" : "update") as "create" | "update" | "unchanged" }));
  const warnings = [...new Set(items.flatMap((i) => i.warnings))];
  const run = await insertRow(pool, "academy_import_runs", { format: input.format, subject_id: input.subjectId, summary: { counts: preview.reduce<Record<string, number>>((m, p) => ({ ...m, [p.action]: (m[p.action] ?? 0) + 1 }), {}), unsupported: unsupported.length } });
  return { runId: run.id, format: input.format, items: preview, unsupported, warnings };
}

/** Applies a previewed import in one transaction: creates, updates (pages only, keeping a revision) or skips each item. */
export async function applyImport(pool: Pool, runId: string, raw: unknown) {
  const input = parseImport(raw);
  return worldTransaction(pool, async (db: PoolClient) => {
    const run = (await db.query("select status,format from the_plan.academy_import_runs where id=$1 for update", [uuidValue(runId)])).rows[0];
    if (!run) throw new MissionError(404, "Importazione non trovata.");
    if (run.status !== "previewed") throw new MissionError(409, "Questa importazione è già stata applicata o annullata: ripeti l’anteprima.");
    if (run.format !== input.format) throw new MissionError(400, "Il formato non corrisponde all’anteprima.");
    const { items, source } = plan(input.format, input.files);
    const refs = await existing(db, source, items);
    let subjectId = input.subjectId;
    // A repeated import without a chapter goes back to the chapter of the first import instead of creating an empty one.
    if (!subjectId) for (const ref of refs.values()) { subjectId = await subjectOf(db, ref.entity, ref.entity_id); if (subjectId) break; }
    if (!subjectId) subjectId = await createSubject(db, { title: input.subjectTitle ?? "Importazione", kind: "collection" }, "import");
    const ids = new Map<string, string>();
    const counts = { created: 0, updated: 0, unchanged: 0 };
    const remember = async (item: Planned, entityId: string) => db.query(`insert into the_plan.academy_external_refs(source,external_id,entity,entity_id,content_hash,run_id) values($1,$2,$3,$4,$5,$6)
      on conflict (source,external_id) do update set entity_id=excluded.entity_id,content_hash=excluded.content_hash,run_id=excluded.run_id,updated_at=now()`, [source, item.externalId, item.entity, entityId, item.hash, runId]);
    for (const item of items) {
      const ref = refs.get(item.externalId);
      const parentTopic = item.parent ? ids.get(item.parent) ?? null : null;
      if (ref && ref.content_hash === item.hash) { ids.set(item.externalId, ref.entity_id); counts.unchanged++; continue; }
      if (ref && item.entity === "page") {
        const before = (await db.query("select title,blocks,version from the_plan.academy_pages where id=$1", [ref.entity_id])).rows[0];
        if (before) {
          await insertRow(db, "academy_page_revisions", { page_id: ref.entity_id, page_version: before.version, title: before.title, blocks: before.blocks });
          const doc = item.payload.document as AcademyDocument;
          await db.query("update the_plan.academy_pages set title=$2,blocks=$3,plain_text=$4,version=version+1,updated_at=now() where id=$1", [ref.entity_id, item.title, JSON.stringify(doc), plainText(doc)]);
          await remember(item, ref.entity_id); ids.set(item.externalId, ref.entity_id); counts.updated++; continue;
        }
      }
      if (ref && item.entity !== "page") { ids.set(item.externalId, ref.entity_id); await remember(item, ref.entity_id); counts.unchanged++; continue; }
      let id: string;
      if (item.entity === "topic") id = await createTopic(db, { subjectId, title: item.title, parentId: parentTopic }, "import");
      else if (item.entity === "page") {
        const doc = item.payload.document as AcademyDocument;
        id = (await insertRow(db, "academy_pages", { subject_id: subjectId, title: item.title, kind: "notes", provenance: "import", source_label: source === "notion" ? "Esportazione Notion" : "Importazione Markdown", blocks: doc, plain_text: plainText(doc), origin: "import" })).id;
        if (parentTopic) await db.query("insert into the_plan.academy_page_topics(page_id,topic_id) values($1,$2)", [id, parentTopic]);
      } else if (item.entity === "flashcard") id = await createFlashcard(db, { subjectId, topicId: parentTopic, front: String(item.payload.front).slice(0, 2000), back: String(item.payload.back ?? "").slice(0, 4000), source: "Importazione" }, "import");
      else {
        const p = String(item.payload.provenance ?? "").toLowerCase();
        const provenance = /esame|exam|reale/.test(p) ? "real_exam" : /docente|teacher/.test(p) ? "teacher" : /gener/.test(p) ? "generated" : "user";
        id = await createQuestion(db, { subjectId, topicId: parentTopic, prompt: String(item.payload.prompt).slice(0, 4000), answer: String(item.payload.answer ?? "").slice(0, 20_000), provenance, provenanceNote: "Importata da CSV" }, "import");
      }
      ids.set(item.externalId, id);
      await remember(item, id);
      counts.created++;
    }
    await db.query("update the_plan.academy_import_runs set status='applied',applied_at=now(),subject_id=$2,summary=summary || $3::jsonb where id=$1", [runId, subjectId, JSON.stringify({ applied: counts })]);
    await history(db, "import", runId, "APPLIED", "import", null, counts);
    return { subjectId, ...counts };
  });
}

export async function cancelImport(db: Queryable, runId: string) {
  const r = await db.query("update the_plan.academy_import_runs set status='cancelled' where id=$1 and status='previewed'", [uuidValue(runId)]);
  if (!r.rowCount) throw new MissionError(404, "Anteprima non trovata o già chiusa.");
}
