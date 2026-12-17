import type { BreakInput, BreakKind } from "@the-plan/contracts/world-break";
import { choice, dateValue, intValue, invalid, objectValue, stringValue, uuidValue, webUrl } from "../../mission/validation.js";

export const breakArea = "musica";
export const breakLock = 703041;
export const breakKinds = [
  "module", "week", "activity", "practice", "root", "listening", "release", "analysis", "library", "collection", "technique",
  "production", "version", "journal", "glossary", "settings", "pattern", "progression", "sample", "attempt", "preset", "legacy",
] as const satisfies readonly BreakKind[];

export function parseBreakKind(value: unknown) {
  return choice(value, breakKinds, "sezione");
}

const fields: Partial<Record<BreakKind, readonly string[]>> = {
  module: ["discipline", "position"],
  week: ["parentKey", "catalogId", "position", "objective"],
  activity: ["parentKey", "catalogId", "position", "lab", "objective", "prerequisites", "exercise", "notation", "estimatedMinutes"],
  practice: ["discipline", "plannedMinutes", "actualMinutes", "result", "errors", "exercise"],
  root: ["period", "region", "genre", "type", "artist", "influences", "url"],
  listening: ["catalogId", "artist", "year", "itemType", "album", "coverUrl", "coverId", "objective", "observations", "questions", "result", "url", "audioId"],
  release: ["catalogId", "artist", "year", "itemType", "album", "coverUrl", "coverId", "genre", "credits", "url", "audioId"],
  analysis: ["artist", "producer", "year", "bpm", "key", "meter", "structure", "drums", "bass", "groove", "harmony", "melody", "sample", "mix", "voice", "provenance", "url", "audioId"],
  library: ["type", "author", "year", "url", "coverUrl", "coverId", "collectionIds", "catalogId"],
  collection: ["slug", "position", "description"],
  technique: ["category", "vendor", "referenceVersion", "parameters", "mistakes", "exercise", "lab", "url"],
  production: ["type", "meter", "mood", "instruments", "plugins", "samples", "provenance"],
  version: ["stage", "audioId", "positions", "provenance"],
  journal: ["category", "lab", "lesson"],
  glossary: ["category", "english", "example", "synonyms", "url", "lab"],
  settings: ["hidden", "nextActivityKey"],
};

const labKinds = new Set<BreakKind>(["pattern", "progression", "sample", "attempt", "preset"]);

function bounded(value: unknown, depth = 0): unknown {
  if (depth > 8) invalid("La configurazione supera la profondità consentita.");
  if (value === null || typeof value === "boolean") return value;
  if (typeof value === "number" && Number.isFinite(value) && Math.abs(value) <= 1e9) return value;
  if (typeof value === "string") return stringValue(value, "valore", 2000);
  if (Array.isArray(value) && value.length <= 256) return value.map((entry) => bounded(entry, depth + 1));
  const obj = objectValue(value);
  if (Object.keys(obj).length > 64) invalid("Troppi attributi nella configurazione.");
  return Object.fromEntries(Object.entries(obj).map(([key, child]) => {
    if (!/^[a-zA-Z0-9_-]{1,60}$/u.test(key) || ["constructor", "prototype", "__proto__"].includes(key)) invalid("Chiave di configurazione non valida.");
    return [key, bounded(child, depth + 1)];
  }));
}

function dataValue(kind: BreakKind, value: unknown) {
  const data = objectValue(value ?? {});
  if (Buffer.byteLength(JSON.stringify(data)) > 24000) invalid("Configurazione troppo grande.");
  if (labKinds.has(kind)) {
    const checked = bounded(data) as Record<string, unknown>;
    if (data.audioId != null) checked.audioId = uuidValue(data.audioId);
    if (data.assetId != null) checked.assetId = uuidValue(data.assetId);
    return checked;
  }
  return Object.fromEntries(Object.entries(data).map(([key, entry]) => {
    if (!fields[kind]?.includes(key)) invalid("Campo musicale non disponibile per questa scheda.");
    if (entry === "" || entry === null) return [key, ""];
    if (key === "collectionIds") {
      if (!Array.isArray(entry) || entry.length > 40) invalid("Elenco raccolte non valido.");
      const ids = [...new Set(entry.map((item) => {
        const id = stringValue(item, "raccolta", 100, true);
        if (!/^[a-z0-9_-]+$/iu.test(id)) invalid("Identificativo raccolta non valido.");
        return id;
      }))];
      return [key, ids];
    }
    if (key === "url" || key === "coverUrl") return [key, webUrl(entry)];
    if (key === "audioId" || key === "coverId") return [key, uuidValue(entry)];
    if (key === "itemType") return [key, choice(entry, ["album", "track"] as const, "tipo ascolto")];
    if (key.endsWith("Minutes")) return [key, intValue(Number(entry), "minuti", 0, 1440)];
    if (key === "bpm") return [key, intValue(Number(entry), "BPM", 20, 400)];
    if (key === "year") return [key, intValue(Number(entry), "anno", 1800, 2200)];
    if (key === "position") return [key, intValue(Number(entry), "ordine", 0, 100000)];
    if (["catalogId", "parentKey", "nextActivityKey", "slug"].includes(key)) {
      const identifier = stringValue(entry, key, 100);
      if (!/^[a-z0-9_-]*$/iu.test(identifier)) invalid("Riferimento musicale non valido.");
      return [key, identifier];
    }
    return [key, stringValue(entry, key, 5000)];
  }).filter(([, entry]) => entry !== ""));
}

export function parseBreakInput(kind: BreakKind, value: unknown): Required<BreakInput> {
  if (kind === "legacy") invalid("I dati originali si aggiornano dal flusso di importazione.");
  const input = objectValue(value);
  const optionalId = (id: unknown) => id == null || id === "" ? null : uuidValue(id);
  const result = {
    title: stringValue(input.title, "titolo", 200, true),
    body: stringValue(input.body ?? "", "contenuto", 24000),
    date: input.date == null || input.date === "" ? null : dateValue(input.date),
    state: stringValue(input.state ?? "", "stato", 80),
    data: dataValue(kind, input.data),
    projectId: optionalId(input.projectId),
    goalId: optionalId(input.goalId),
    taskId: optionalId(input.taskId),
    resourceId: optionalId(input.resourceId),
  };
  if ((kind === "production" || kind === "version") && !result.projectId) invalid("Collega una produzione a un progetto musicale.");
  if ((kind === "week" || kind === "activity") && !result.data.parentKey) invalid("Scegli una sezione del percorso.");
  return result;
}
