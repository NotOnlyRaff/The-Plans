import type { AcademyBlock, AcademyDocument } from "@the-plan/contracts/world-academy";
import { invalid, objectValue } from "../../mission/validation.js";

/**
 * Sprint 07 · THE ACADEMY block format `academy-blocks/1` (closed schema, validated on every save).
 * Text fields use a small inline syntax rendered by the web without HTML: **bold**, *italic*, ==highlight==, `code`,
 * $formula$, [label](https://…), [[page:<uuid>|label]] / [[topic:<uuid>|label]]. Nothing in a block is ever executed.
 */
export const FORMAT = "academy-blocks/1";
export const blockTypes = ["paragraph", "heading", "list", "checklist", "quote", "table", "image", "math", "code", "callout", "attachment", "divider"] as const;
export const calloutVariants = ["definition", "theorem", "proof", "example", "question", "remark", "annotation", "note", "warning"] as const;
export const codeLanguages = ["plain", "c", "cpp", "java", "python", "javascript", "typescript", "sql", "bash", "json", "haskell", "pseudocode"] as const;

const MAX_BLOCKS = 600;
const MAX_TEXT = 20_000;
const MAX_JSON = 1_000_000;

const str = (value: unknown, name: string, max = MAX_TEXT) => {
  if (value === undefined || value === null) return "";
  if (typeof value !== "string" || value.length > max || value.includes("\0")) invalid(`Testo non valido in ${name} (massimo ${max} caratteri).`);
  return value;
};
const pick = <T extends string>(value: unknown, allowed: readonly T[], fallback: T, name: string): T => {
  if (value === undefined || value === null) return fallback;
  if (typeof value !== "string" || !allowed.includes(value as T)) invalid(`Valore non valido per ${name}.`);
  return value as T;
};
const uuid = (value: unknown, name: string) => {
  if (typeof value !== "string" || !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(value)) invalid(`Riferimento non valido in ${name}.`);
  return value.toLowerCase();
};

/** Inline links must be http(s) or mailto; anything else (javascript:, data:, file:) is refused at save time. */
function checkInline(textValue: string, name: string) {
  for (const match of textValue.matchAll(/\[[^\]\n]*\]\(([^)\s]+)\)/g)) {
    const url = URL.parse(match[1]!);
    if (!url || !["http:", "https:", "mailto:"].includes(url.protocol)) invalid(`Collegamento non ammesso in ${name}: usa http, https o mailto.`);
  }
  return textValue;
}

function block(raw: unknown, index: number): AcademyBlock {
  const b = objectValue(raw);
  const name = `blocco ${index + 1}`;
  const id = typeof b.id === "string" && /^[A-Za-z0-9_-]{1,40}$/.test(b.id) ? b.id : invalid(`Identificativo mancante nel ${name}.`);
  const type = pick(b.type, blockTypes, "paragraph", `tipo del ${name}`);
  const allowed: Record<string, string[]> = {
    paragraph: ["text"], heading: ["text", "level"], list: ["items", "ordered"], checklist: ["items"], quote: ["text", "cite"],
    table: ["rows", "header"], image: ["fileId", "caption", "alt"], math: ["tex"], code: ["language", "code"],
    callout: ["variant", "title", "text"], attachment: ["resourceId", "label", "pages"], divider: [],
  };
  const extra = Object.keys(b).filter((k) => k !== "id" && k !== "type" && !allowed[type]!.includes(k));
  if (extra.length) invalid(`Campi non riconosciuti nel ${name}: ${extra.join(", ")}.`);
  switch (type) {
    case "paragraph": return { id, type, text: checkInline(str(b.text, name), name) };
    case "heading": return { id, type, text: checkInline(str(b.text, name, 300), name), level: b.level === 3 ? 3 : b.level === 1 ? 1 : 2 };
    case "quote": return { id, type, text: checkInline(str(b.text, name), name), cite: str(b.cite, name, 300) };
    case "list": {
      if (!Array.isArray(b.items) || b.items.length > 300) invalid(`Elenco non valido nel ${name}.`);
      return { id, type, ordered: b.ordered === true, items: b.items.map((item) => checkInline(str(item, name, 4000), name)) };
    }
    case "checklist": {
      if (!Array.isArray(b.items) || b.items.length > 300) invalid(`Checklist non valida nel ${name}.`);
      return { id, type, items: b.items.map((raw) => { const i = objectValue(raw); return { text: checkInline(str(i.text, name, 4000), name), done: i.done === true }; }) };
    }
    case "table": {
      if (!Array.isArray(b.rows) || b.rows.length > 60 || b.rows.some((r) => !Array.isArray(r) || r.length > 12)) invalid(`Tabella non valida nel ${name} (massimo 60 righe e 12 colonne).`);
      return { id, type, header: b.header !== false, rows: (b.rows as unknown[][]).map((r) => r.map((c) => checkInline(str(c, name, 2000), name))) };
    }
    case "image": return { id, type, fileId: uuid(b.fileId, name), caption: checkInline(str(b.caption, name, 1000), name), alt: str(b.alt, name, 500) };
    case "math": return { id, type, tex: str(b.tex, name, 8000) };
    case "code": return { id, type, language: pick(b.language, codeLanguages, "plain", `linguaggio del ${name}`), code: str(b.code, name, 40_000) };
    case "callout": return { id, type, variant: pick(b.variant, calloutVariants, "note", `variante del ${name}`), title: str(b.title, name, 200), text: checkInline(str(b.text, name), name) };
    case "attachment": return { id, type, resourceId: uuid(b.resourceId, name), label: str(b.label, name, 300), pages: str(b.pages, name, 40) };
    default: return { id, type: "divider" };
  }
}

/** Validates a whole document (unknown format versions are refused rather than guessed). */
export function parseDocument(raw: unknown, name = "documento"): AcademyDocument {
  if (raw === undefined || raw === null) return { format: FORMAT, blocks: [] };
  const doc = objectValue(raw);
  if (doc.format !== FORMAT) invalid(`Formato del ${name} non supportato.`);
  if (!Array.isArray(doc.blocks) || doc.blocks.length > MAX_BLOCKS) invalid(`Il ${name} contiene troppi blocchi (massimo ${MAX_BLOCKS}).`);
  if (JSON.stringify(doc).length > MAX_JSON) invalid(`Il ${name} è troppo grande.`);
  const blocks = doc.blocks.map(block);
  const ids = new Set<string>();
  for (const b of blocks) { if (ids.has(b.id)) invalid(`Blocco ripetuto nel ${name}.`); ids.add(b.id); }
  return { format: FORMAT, blocks };
}

/** Plain text of a single inline string: markers removed, link labels kept. */
export function inlinePlain(value: string) {
  return value
    .replace(/\[\[(?:page|topic):[0-9a-f-]{36}\|([^\]]*)\]\]/gi, "$1")
    .replace(/\[([^\]\n]*)\]\([^)\s]+\)/g, "$1")
    .replace(/\*\*([^*]+)\*\*/g, "$1").replace(/\*([^*]+)\*/g, "$1").replace(/==([^=]+)==/g, "$1").replace(/`([^`]+)`/g, "$1");
}

/** Plain text of a document, for full-text search and for JARVIS (never HTML). */
export function plainText(doc: AcademyDocument) {
  return doc.blocks.map((b) => {
    switch (b.type) {
      case "paragraph": case "heading": return inlinePlain(b.text);
      case "quote": return inlinePlain(b.text) + (b.cite ? ` — ${b.cite}` : "");
      case "list": return b.items.map(inlinePlain).join("\n");
      case "checklist": return b.items.map((i) => `${i.done ? "[x]" : "[ ]"} ${inlinePlain(i.text)}`).join("\n");
      case "table": return b.rows.map((r) => r.map(inlinePlain).join(" | ")).join("\n");
      case "image": return b.caption ? inlinePlain(b.caption) : b.alt;
      case "math": return `$$${b.tex}$$`;
      case "code": return b.code;
      case "callout": return [b.title, inlinePlain(b.text)].filter(Boolean).join(": ");
      case "attachment": return b.label;
      default: return "";
    }
  }).filter(Boolean).join("\n\n").slice(0, 400_000);
}

export function referencedFiles(doc: AcademyDocument) {
  return doc.blocks.flatMap((b) => (b.type === "image" ? [b.fileId] : []));
}
export function referencedResources(doc: AcademyDocument) {
  return doc.blocks.flatMap((b) => (b.type === "attachment" ? [b.resourceId] : []));
}

/** A document from plain text (one paragraph per blank-line separated chunk), used by quick forms and imports. */
export function documentFromText(value: string): AcademyDocument {
  const chunks = value.split(/\n{2,}/).map((c) => c.trim()).filter(Boolean).slice(0, MAX_BLOCKS);
  return { format: FORMAT, blocks: chunks.map((t, i) => ({ id: `p${i + 1}`, type: "paragraph" as const, text: t.slice(0, MAX_TEXT) })) };
}
