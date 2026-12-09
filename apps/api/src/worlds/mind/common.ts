import type {
  MindCompanionMode,
  MindDatePrecision,
  MindEntryKind,
  MindGroupKind,
  MindLinkRelation,
  MindLinkTargetKind,
  MindRoom,
  MindSourceKind,
} from "@the-plan/contracts/world-mind";
import { MissionError, type Queryable } from "../../mission/db.js";
import { invalid, objectValue, stringValue, uuidValue } from "../../mission/validation.js";

/** Sprint 07.F · THE MIND: area `lavoro-mentale`, prefix `/world/mind`, advisory lock for structural writes. */
export const mindArea = "lavoro-mentale" as const;
export const mindLock = 707027;
export const P = "/world/mind";

export { invalid, objectValue, uuidValue, MissionError, type Queryable };

export const MIND_ROOMS: readonly MindRoom[] = ["journal", "mirror", "thought", "philosophy", "memory", "connection", "quiet"];
export const MIND_DATE_PRECISIONS: readonly MindDatePrecision[] = ["exact", "approximate", "unknown"];
export const MIND_SOURCE_KINDS: readonly MindSourceKind[] = ["original", "quote", "book", "experience", "dialogue"];
export const MIND_LINK_TARGET_KINDS: readonly MindLinkTargetKind[] = ["entry", "task", "decision", "goal"];
export const MIND_LINK_RELATIONS: readonly MindLinkRelation[] = ["relates", "echoes", "contrasts", "inspires", "grounds", "questions", "links"];
export const MIND_GROUP_KINDS: readonly MindGroupKind[] = ["constellation", "nebula", "orbit"];
export const MIND_COMPANION_MODES: readonly MindCompanionMode[] = ["listen", "reflect", "organize", "explore"];

export const ROOM_KINDS: Record<MindRoom, readonly MindEntryKind[]> = {
  journal: ["page", "reflection", "draft"],
  mirror: ["identity", "desire", "fear", "aspiration", "belief", "doubt", "conflict", "viewpoint", "change"],
  thought: ["star"],
  philosophy: ["value", "principle", "quote", "question", "belief", "contradiction", "vision", "dialogue", "idea"],
  memory: ["memory", "dream"],
  connection: ["relationship", "experience", "expectation", "boundary", "doubt", "conversation"],
  quiet: ["contemplation"],
};

export function oneOf<T extends string>(value: unknown, allowed: readonly T[], name: string, fallback?: T): T {
  if ((value === undefined || value === null || value === "") && fallback !== undefined) return fallback;
  if (typeof value !== "string" || !allowed.includes(value as T)) invalid(`Valore non valido per ${name}.`);
  return value as T;
}

export function text(value: unknown, name: string, max: number, fallback = "") {
  if (value === undefined || value === null) return fallback;
  return stringValue(value, name, max);
}

export function optionalId(value: unknown) {
  if (value === undefined || value === null || value === "") return null;
  return uuidValue(value);
}

export function optionalIsoTimestamp(value: unknown, name: string): string | null {
  if (value === undefined || value === null || value === "") return null;
  if (typeof value !== "string" || value.length > 64) invalid(`Data non valida per ${name}.`);
  const parsed = Date.parse(value);
  if (!Number.isFinite(parsed)) invalid(`Data non valida per ${name}.`);
  return new Date(parsed).toISOString();
}

export function optionalCoordinate(value: unknown, name: string): number | null {
  if (value === undefined || value === null || value === "") return null;
  if (typeof value !== "number" || !Number.isFinite(value) || Math.abs(value) > 100_000) invalid(`Coordinata non valida per ${name}.`);
  return Math.round(value * 100) / 100;
}

export function optionalScore(value: unknown, name: string): number | null {
  if (value === undefined || value === null || value === "") return null;
  if (typeof value !== "number" || !Number.isInteger(value) || value < 1 || value > 5) invalid(`${name} deve essere compreso tra 1 e 5.`);
  return value;
}

export function cleanTags(value: unknown, maxItems = 24, maxLen = 40): string[] {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) invalid("I tag devono essere un elenco di parole.");
  const out: string[] = [];
  const seen = new Set<string>();
  for (const item of value) {
    if (typeof item !== "string") invalid("Ogni tag deve essere testo.");
    const cleaned = item.trim().replace(/\s+/gu, " ").slice(0, maxLen);
    if (!cleaned) continue;
    const key = cleaned.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      out.push(cleaned);
    }
    if (out.length >= maxItems) break;
  }
  return out;
}

export function cleanDetails(value: unknown): Record<string, unknown> {
  if (value === undefined || value === null) return {};
  const obj = objectValue(value);
  const encoded = JSON.stringify(obj);
  if (encoded.length > 8000) invalid("I metadati aggiuntivi superano il limite consentito.");
  return obj;
}

export function expectedVersion(body: Record<string, unknown>) {
  const value = body.expectedVersion;
  if (typeof value !== "number" || !Number.isInteger(value) || value < 1) {
    invalid("Indica la versione su cui hai lavorato (expectedVersion).");
  }
  return value;
}

export function conflict(message: string, current: unknown): never {
  throw new MissionError(409, message, { code: "VERSION", current });
}

export function notFound(what: string): never {
  throw new MissionError(404, `${what} non trovato.`);
}

export function page(query: Record<string, string | undefined>, max = 100) {
  const limit = Math.min(max, Math.max(1, Number(query.limit) || 40));
  const offset = Math.max(0, Number(query.offset) || 0);
  return { limit, offset };
}

export function validateRoomKind(room: MindRoom, kindRaw: unknown): MindEntryKind {
  const allowed = ROOM_KINDS[room];
  if (kindRaw === undefined || kindRaw === null || kindRaw === "") return allowed[0]!;
  if (typeof kindRaw !== "string" || !allowed.includes(kindRaw as MindEntryKind)) {
    invalid(`Tipo «${String(kindRaw)}» non compatibile con la stanza ${room}.`);
  }
  return kindRaw as MindEntryKind;
}

const CRISIS_PATTERNS = [
  /\b(suicid[ioa]|togliermi la vita|farla finita|uccidermi|autolesionism[oa]|farsi del male|farmi del male|non voglio più vivere|voglio morire)\b/iu,
  /\b(kill myself|end my life|commit suicide|self[- ]?harm|want to die|hurt myself)\b/iu,
];

/** Deterministic safety check for explicit expressions of severe immediate harm or crisis. */
export function detectCrisisLanguage(input: string): boolean {
  if (!input) return false;
  return CRISIS_PATTERNS.some((pattern) => pattern.test(input));
}
