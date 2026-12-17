import type { BreakLegacyRecord } from "@the-plan/contracts/world-break-catalog";
import { createHash } from "node:crypto";
import { MissionError } from "../../mission/db.js";
import { legacyCatalog } from "./data/legacy-catalog.js";

export const maxLegacyBytes = 768 * 1024;
const maxLegacyRecords = 3000;
const unsafeNames = new Set(["__proto__", "constructor", "prototype"]);
const knownWeeks = new Set(legacyCatalog.modules.flatMap((module) => module.weeks.map(({ id }) => id)));
const knownActivities = new Set(legacyCatalog.modules.flatMap((module) => module.weeks.flatMap((week) => week.tasks.map(({ id }) => id))));
const knownChecks = new Set([
  ...knownActivities,
  ...legacyCatalog.resources.map(({ id }) => id),
  ...legacyCatalog.albums.map(({ id }) => id),
  ...legacyCatalog.assignments.map(({ id }) => id),
]);
const required = (name: string): never => { throw new MissionError(400, `Campo legacy non valido: ${name}.`); };
type Dict = Record<string, unknown>;

function dictionary(input: unknown, label: string): Dict {
  if (!input || typeof input !== "object" || Array.isArray(input)) return required(label);
  if (Object.keys(input).some((key) => unsafeNames.has(key))) return required(label);
  return input as Dict;
}

function allowedFields(input: Dict, allowed: readonly string[], label: string) {
  if (Object.keys(input).some((key) => !allowed.includes(key))) required(label);
}
function list(input: unknown, label: string): unknown[] {
  if (!Array.isArray(input) || input.length > maxLegacyRecords) return required(label);
  return input;
}
function text(input: unknown, label: string, maximum: number, optional = false): string {
  if (optional && input === undefined) return "";
  if (typeof input !== "string" || input.length > maximum || [...input].some((char) => { const cp = char.codePointAt(0)!; return (cp < 32 && ![9, 10, 13].includes(cp)) || (cp >= 0xd800 && cp <= 0xdfff); }) || (!optional && !input.trim())) return required(label);
  return input;
}
function identifier(input: unknown): string {
  if (typeof input !== "string" || !/^[a-z0-9][a-z0-9_-]{0,95}$/iu.test(input) || unsafeNames.has(input)) return required("identificatore");
  return input;
}
function bool(input: unknown, label: string): boolean {
  if (typeof input !== "boolean") return required(label);
  return input;
}
function link(input: unknown, label: string) {
  const value = text(input, label, 2048, true);
  if (!value) return "";
  const url = URL.parse(value);
  if (!url || !["http:", "https:"].includes(url.protocol) || url.username || url.password || !url.hostname.includes(".")
    || /^(?:127\.|0\.|10\.|192\.168\.|169\.254\.|172\.(?:1[6-9]|2\d|3[01])\.)|(?:\.local|\.internal|\.localhost)\.?$/iu.test(url.hostname)
    || [...url.searchParams.keys()].some((key) => /(?:token|secret|signature|credential|api.?key|password)/iu.test(key))) return required(label);
  return value;
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    throw new MissionError(400, "Il documento non contiene JSON valido.");
  }
}

function readState(raw: unknown) {
  let payload: unknown = raw;
  if (typeof raw === "string") {
    if (Buffer.byteLength(raw, "utf8") > maxLegacyBytes) throw new MissionError(413, "Il backup supera il limite di 768 KiB.");
    const input = raw.trim();
    if (input.startsWith("<")) {
      // Only a named data block. Executable scripts, markup, storage and contents elsewhere are ignored.
      const pattern = /<script\s+id=(["'])embedded-state\1\s+type=(["'])application\/json\2\s*>([\s\S]*?)<\/script\s*>/giu;
      const embedded = [...input.matchAll(pattern)];
      if (embedded.length !== 1) throw new MissionError(400, "Serve un unico blocco application/json embedded-state.");
      return { source: "html" as const, state: dictionary(parseJson(embedded[0]![3]!), "embedded-state") };
    }
    payload = parseJson(input);
  }
  const envelope = dictionary(payload, "backup");
  allowedFields(envelope, ["format", "state"], "backup");
  if (envelope.format !== "the-break-v1") throw new MissionError(400, "Formato richiesto: the-break-v1.");
  return { source: "json" as const, state: dictionary(envelope.state, "state") };
}

export function parseLegacyImport(raw: unknown) {
  const { source, state } = readState(raw);
  allowedFields(state, ["checks", "notes", "extraTasks", "edits", "weeks", "resources", "journal"], "state");
  const warnings: string[] = [];
  const records = new Map<string, BreakLegacyRecord>();
  const customWeeks = new Set<string>();
  const customActivities = new Set<string>();
  const customResources = new Set<string>();
  function add(record: BreakLegacyRecord) {
    if (records.has(record.legacyId)) {
      if (JSON.stringify(records.get(record.legacyId)) === JSON.stringify(record)) return;
      throw new MissionError(400, "Una voce legacy compare più volte con contenuti diversi.");
    }
    if (records.size >= maxLegacyRecords) throw new MissionError(413, "Il backup contiene più di 3000 voci.");
    records.set(record.legacyId, record);
  }
  function task(raw: unknown, weekId: string, position: number, extra: boolean) {
    const row = dictionary(raw, "attività");
    allowedFields(row, ["id", "text"], "attività");
    const id = identifier(row.id);
    if (knownActivities.has(id)) required("identificatore dell’attività personalizzata");
    const body = text(row.text, "attività", 5000);
    const legacyId = `task:${id}`;
    add({ legacyId, kind: "task", title: body.slice(0, 160), body, data: { entityId: id, weekId, position: String(position), extra } });
    customActivities.add(id);
  }

  for (const [position, rawWeek] of list(state.weeks === undefined ? [] : state.weeks, "weeks").entries()) {
    const row = dictionary(rawWeek, "settimana");
    allowedFields(row, ["id", "module", "title", "goal", "tasks"], "settimana");
    const id = identifier(row.id);
    if (knownWeeks.has(id)) required("identificatore della settimana personalizzata");
    customWeeks.add(id);
    add({ legacyId: `week:${id}`, kind: "week", title: text(row.title, "titolo", 160), body: text(row.goal, "obiettivo", 5000, true),
      data: { entityId: id, module: text(row.module, "modulo", 160), position: String(position) } });
    for (const [index, entry] of list(row.tasks, "tasks").entries()) task(entry, id, index, false);
  }
  for (const [weekId, entries] of Object.entries(dictionary(state.extraTasks === undefined ? {} : state.extraTasks, "extraTasks"))) {
    identifier(weekId);
    for (const [index, entry] of list(entries, "extraTasks").entries()) task(entry, weekId, index, true);
  }
  for (const rawResource of list(state.resources === undefined ? [] : state.resources, "resources")) {
    const row = dictionary(rawResource, "risorsa");
    allowedFields(row, ["id", "type", "title", "author", "desc", "url", "image"], "risorsa");
    const id = identifier(row.id);
    if (knownChecks.has(id)) required("identificatore della risorsa personalizzata");
    customResources.add(id);
    add({ legacyId: `resource:${id}`, kind: "resource", title: text(row.title, "titolo", 160), body: text(row.desc, "descrizione", 5000, true),
      data: { entityId: id, type: text(row.type, "tipo", 80), author: text(row.author, "autore", 160, true), url: link(row.url, "URL"), image: link(row.image, "URL immagine") } });
  }
  for (const [position, rawJournal] of list(state.journal === undefined ? [] : state.journal, "journal").entries()) {
    const row = dictionary(rawJournal, "diario");
    allowedFields(row, ["id", "title", "text", "category", "date"], "diario");
    const id = identifier(row.id);
    add({ legacyId: `journal:${id}`, kind: "journal", title: text(row.title, "titolo", 160), body: text(row.text, "diario", 16000, true),
      data: { entityId: id, category: text(row.category, "categoria", 100), date: text(row.date, "data", 48, true), position: String(position) } });
  }

  const checks = dictionary(state.checks === undefined ? {} : state.checks, "checks");
  const notes = dictionary(state.notes === undefined ? {} : state.notes, "notes");
  for (const key of new Set([...Object.keys(checks), ...Object.keys(notes)])) {
    const id = identifier(key);
    const data: BreakLegacyRecord["data"] = { entityId: id };
    if (Object.hasOwn(checks, key)) data.checked = bool(checks[key], "check");
    const body = Object.hasOwn(notes, key) ? text(notes[key], "appunti", 16000, true) : "";
    if (!knownChecks.has(id) && !knownWeeks.has(id) && !customWeeks.has(id) && !customActivities.has(id) && !customResources.has(id)) {
      data.unresolved = true;
    }
    add({ legacyId: `progress:${id}`, kind: "progress", title: id, body, data });
  }

  for (const [key, entry] of Object.entries(dictionary(state.edits === undefined ? {} : state.edits, "edits"))) {
    const id = identifier(key);
    const row = dictionary(entry, "modifica");
    allowedFields(row, ["title", "goal", "text", "removed"], "modifica");
    if (Object.keys(row).length === 0) continue;
    const week = knownWeeks.has(id) || customWeeks.has(id) || Object.hasOwn(row, "title") || Object.hasOwn(row, "goal");
    if (week && (Object.hasOwn(row, "text") || Object.hasOwn(row, "removed"))) required("modifica della settimana");
    if (week && (knownActivities.has(id) || customActivities.has(id))) required("modifica dell’attività");
    const data: BreakLegacyRecord["data"] = { entityId: id, targetKind: week ? "week" : "task" };
    if (Object.hasOwn(row, "title")) data.title = text(row.title, "titolo", 160, true);
    if (Object.hasOwn(row, "goal")) data.goal = text(row.goal, "obiettivo", 5000, true);
    if (Object.hasOwn(row, "text")) data.text = text(row.text, "attività", 5000, true);
    if (Object.hasOwn(row, "removed")) data.removed = bool(row.removed, "rimozione");
    if (!knownWeeks.has(id) && !customWeeks.has(id) && !knownActivities.has(id) && !customActivities.has(id)) data.unresolved = true;
    add({ legacyId: `override:${id}`, kind: "override", title: typeof data.title === "string" && data.title ? data.title : id,
      body: typeof data.text === "string" ? data.text : "", data });
  }
  const entries = [...records.values()].sort((a, b) => a.legacyId < b.legacyId ? -1 : a.legacyId > b.legacyId ? 1 : 0);
  const unknown = entries.filter((row) => row.data.unresolved === true ||
    (row.kind === "task" && !knownWeeks.has(String(row.data.weekId)) && !customWeeks.has(String(row.data.weekId)))).length;
  if (unknown) warnings.push(`${unknown} voci fanno riferimento a identificativi sconosciuti. Restano conservate nell’archivio legacy.`);
  const digest = createHash("sha256").update(JSON.stringify([source, entries])).digest("hex");
  return { source, records: entries, warnings, digest };
}
