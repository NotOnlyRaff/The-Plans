import { createHash } from "node:crypto";
import type { CypherImportPreview, CypherSection } from "@the-plan/contracts/world-cypher";
import type { PoolClient } from "pg";
import { parseCsv } from "../csv.js";
import { invalid, objectValue, type Queryable } from "./common.js";
import { createRecord } from "./records.js";
import { createText } from "./texts.js";

/**
 * Sprint 07 · THE CYPHER import (TXT, Markdown, CSV, JSON, Notion Markdown/CSV exports). Preview never writes; apply writes
 * only items whose fingerprint is not already stored (unique `source + external_id`), so repeating an import is idempotent.
 * Imported text is data: it is never executed, rendered as HTML or sent to a provider. Real personal material is imported
 * only on the owner's personal database with a separate authorisation; tests use synthetic files.
 */
type Format = CypherImportPreview["format"];
interface Item { externalId: string; kind: "text" | "idea" | "lexeme"; title: string; payload: Record<string, unknown>; lines: number; warnings: string[] }

// eslint-disable-next-line no-control-regex -- i caratteri di controllo vanno rimossi dai file importati
const clean = (value: string) => value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/gu, "").replace(/<[^>]*>/gu, "").trim();
const fingerprint = (kind: string, title: string, content: string) => createHash("sha256").update(`${kind}\n${title.toLowerCase()}\n${content}`).digest("hex").slice(0, 40);

function sectionsFrom(body: string): CypherSection[] {
  const sections: CypherSection[] = [];
  let current: CypherSection | null = null;
  for (const raw of body.split(/\r?\n/u)) {
    const line = clean(raw).slice(0, 500);
    const heading = /^#{2,6}\s+(.+)$/u.exec(line) ?? /^\[(.+)\]$/u.exec(line);
    if (heading) { current = { id: `s${sections.length + 1}`, kind: /ritornello|chorus|hook/iu.test(heading[1]!) ? "ritornello" : "strofa", label: heading[1]!.slice(0, 80), lines: [], note: "" }; sections.push(current); continue; }
    if (!line) { if (current && current.lines.length) current = null; continue; }
    if (!current) { current = { id: `s${sections.length + 1}`, kind: "strofa", label: "", lines: [], note: "" }; sections.push(current); }
    if (current.lines.length < 400) current.lines.push(line.replace(/^[-*>]\s+/u, ""));
  }
  return sections.slice(0, 200);
}

function textItem(title: string, body: string, warnings: string[] = []): Item {
  const sections = sectionsFrom(body);
  const lines = sections.reduce((n, s) => n + s.lines.length, 0);
  const name = clean(title).slice(0, 160) || "Testo importato";
  return { externalId: fingerprint("text", name, JSON.stringify(sections)), kind: "text", title: name, payload: { title: name, sections }, lines, warnings: lines ? warnings : [...warnings, "Testo vuoto."] };
}

function parse(format: Format, content: string): Item[] {
  if (format === "txt" || format === "markdown") {
    const chunks = content.split(/^\s*---\s*$/mu);
    return chunks.map((chunk) => {
      const title = /^#\s+(.+)$/mu.exec(chunk)?.[1] ?? chunk.split(/\r?\n/u).find((l) => l.trim())?.slice(0, 80) ?? "";
      const body = chunk.replace(/^#\s+.+$/mu, "");
      return textItem(title, body);
    }).filter((item) => item.lines > 0);
  }
  if (format === "csv") {
    return parseCsv(content).slice(0, 2000).map((row) => {
      const kind = /lessico|parola|lexeme/iu.test(row.tipo ?? row.type ?? "") ? "lexeme" : "idea";
      const title = clean(row.titolo ?? row.title ?? row.parola ?? row.word ?? "").slice(0, 200);
      const body = clean(row.testo ?? row.body ?? row.text ?? "").slice(0, 20000);
      const meaning = clean(row.significato ?? row.meaning ?? "").slice(0, 8000);
      const warnings = title ? [] : ["Titolo mancante: la riga verrà ignorata."];
      const payload = kind === "lexeme" ? { title, body, details: { meaning, definitionKind: "personale" } } : { title, body, details: { type: "frammento" } };
      return { externalId: fingerprint(kind, title, body + meaning), kind, title, payload, lines: 1, warnings };
    });
  }
  let data: Record<string, unknown>;
  try { data = objectValue(JSON.parse(content)); } catch { return invalid("JSON non valido."); }
  const items: Item[] = [];
  for (const raw of Array.isArray(data.texts) ? data.texts.slice(0, 500) : []) {
    const t = objectValue(raw);
    const body = typeof t.body === "string" ? t.body : Array.isArray(t.lines) ? t.lines.filter((l) => typeof l === "string").join("\n") : "";
    items.push(textItem(typeof t.title === "string" ? t.title : "", body));
  }
  for (const raw of Array.isArray(data.ideas) ? data.ideas.slice(0, 2000) : []) {
    const t = objectValue(raw);
    const title = clean(String(t.title ?? "")).slice(0, 200);
    const body = clean(String(t.body ?? "")).slice(0, 20000);
    items.push({ externalId: fingerprint("idea", title, body), kind: "idea", title, payload: { title, body, details: { type: "frammento" } }, lines: 1, warnings: title ? [] : ["Titolo mancante."] });
  }
  for (const raw of Array.isArray(data.lexicon) ? data.lexicon.slice(0, 5000) : []) {
    const t = objectValue(raw);
    const title = clean(String(t.word ?? t.title ?? "")).slice(0, 200);
    const meaning = clean(String(t.meaning ?? "")).slice(0, 8000);
    items.push({ externalId: fingerprint("lexeme", title, meaning), kind: "lexeme", title, payload: { title, details: { meaning, definitionKind: "personale" } }, lines: 1, warnings: title ? [] : ["Parola mancante."] });
  }
  return items;
}

function input(raw: unknown) {
  const body = objectValue(raw);
  const format = (["txt", "markdown", "csv", "json"] as const).find((f) => f === body.format) ?? invalid("Formato non supportato (txt, markdown, csv, json).");
  if (typeof body.content !== "string" || body.content.length > 2_000_000) invalid("Contenuto mancante o troppo grande (massimo 2 MB).");
  return { format, content: body.content, source: `import:${format}` };
}

async function existing(db: Queryable, source: string, ids: string[]) {
  const rows = await db.query<{ external_id: string }>(`select external_id from the_plan.cypher_texts where source=$1 and external_id = any($2)
    union select external_id from the_plan.cypher_records where source=$1 and external_id = any($2)`, [source, ids]);
  return new Set(rows.rows.map((r) => r.external_id));
}

export async function previewImport(db: Queryable, raw: unknown): Promise<CypherImportPreview> {
  const { format, content, source } = input(raw);
  const items = parse(format, content);
  const known = await existing(db, source, items.map((i) => i.externalId));
  return {
    format,
    items: items.map((i) => ({ externalId: i.externalId, kind: i.kind, title: i.title, lines: i.lines, duplicate: known.has(i.externalId), warnings: i.warnings })),
    warnings: items.length ? [] : ["Nessun elemento riconosciuto."],
  };
}

export async function applyImport(db: PoolClient, raw: unknown) {
  const { format, content, source } = input(raw);
  const selected = Array.isArray(objectValue(raw).select) ? new Set((objectValue(raw).select as unknown[]).filter((v): v is string => typeof v === "string")) : null;
  const items = parse(format, content).filter((i) => i.title && (!selected || selected.has(i.externalId)));
  const known = await existing(db, source, items.map((i) => i.externalId));
  const created: { kind: string; id: string }[] = [];
  for (const item of items) {
    if (known.has(item.externalId)) continue;
    known.add(item.externalId);
    const provenance = { source, externalId: item.externalId };
    if (item.kind === "text") created.push({ kind: "text", id: (await createText(db, item.payload, "import", provenance)).id });
    else created.push({ kind: item.kind, id: (await createRecord(db, item.kind === "idea" ? "idea" : "lexeme", item.payload, "import", provenance)).id });
  }
  return { created, skipped: items.length - created.length };
}
