import type { AreaId, WorldEntity } from "@the-plan/contracts";

export const areaIds: readonly AreaId[] = ["universita", "lavoro", "musica", "rap", "allenamento-fisico", "lavoro-mentale"];
export const worldEntities: readonly WorldEntity[] = ["goals", "projects", "topics", "resources", "records", "milestones"];

export class WorldError extends Error {
  constructor(readonly status: 400 | 404 | 409, message: string) {
    super(message);
  }
}

export function validUuid(value: unknown): value is string {
  return typeof value === "string" && /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/iu.test(value);
}

type FieldKind = "title" | "description" | "short" | "status" | "horizon" | "date" | "progress" | "duration" | "bpm" | "uuid" | "url" | "kind" | "principle" | "boolean";
type Field = readonly [column: string, type: FieldKind];
type FieldMap = Record<string, Field>;

const commonFields: FieldMap = {
  title: ["title", "title"], description: ["description", "description"], notes: ["notes", "description"],
};

const containerFields: FieldMap = {
  ...commonFields, status: ["status", "status"], targetDate: ["target_date", "date"], progress: ["progress", "progress"],
};

const parentFields: FieldMap = {
  topicId: ["topic_id", "uuid"], goalId: ["goal_id", "uuid"], projectId: ["project_id", "uuid"],
};

export const worldFields: Record<WorldEntity, FieldMap> = {
  goals: { ...containerFields, horizon: ["horizon", "horizon"] },
  projects: {
    ...containerFields, startDate: ["start_date", "date"], bpm: ["bpm", "bpm"],
    musicalKey: ["musical_key", "short"], genre: ["genre", "short"], daw: ["daw", "short"],
  },
  topics: { ...commonFields, parentId: ["parent_id", "uuid"], projectId: ["project_id", "uuid"] },
  resources: { ...commonFields, ...parentFields, url: ["url", "url"], recordId: ["record_id", "uuid"] },
  records: {
    ...commonFields, ...parentFields,
    kind: ["kind", "kind"], status: ["status", "status"], date: ["entry_date", "date"],
    durationMinutes: ["duration_minutes", "duration"], actualMinutes: ["actual_minutes", "duration"],
    progress: ["progress", "progress"], subject: ["subject", "short"], principleKey: ["principle_key", "principle"],
    text: ["body_text", "description"],
  },
  milestones: {
    ...commonFields, goalId: ["goal_id", "uuid"], projectId: ["project_id", "uuid"],
    targetDate: ["target_date", "date"], completed: ["completed", "boolean"],
  },
};

const listFields: Record<WorldEntity, readonly string[]> = {
  goals: ["areaIds"], projects: ["areaIds", "goalIds"], topics: [], resources: ["taskIds"], records: ["taskIds"], milestones: [],
};

export type WorldValues = Record<string, string | number | boolean | null>;

export interface WorldMutation {
  columns: WorldValues;
  lists: Record<string, string[]>;
  archived?: boolean;
  /** Optimistic concurrency: the updatedAt the editor was opened with. */
  expectedUpdatedAt?: string;
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseDate(value: unknown) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/u.test(value) || value.startsWith("0000")) return false;
  const date = new Date(value + "T00:00:00Z");
  return Number.isFinite(date.valueOf()) && date.toISOString().slice(0, 10) === value;
}

function isHttpUrl(value: unknown) {
  if (typeof value !== "string" || value.length > 2000) return false;
  const url = URL.parse(value);
  return url && ["https:", "http:"].includes(url.protocol) && !url.username && !url.password;
}

function isInteger(value: unknown, min: number, max: number) {
  return typeof value === "number" && Number.isInteger(value) && value >= min && value <= max;
}

const statusValues = ["PLANNED", "ACTIVE", "PAUSED", "COMPLETED"];
const horizonValues = ["SHORT", "MEDIUM", "LONG"];

function parseScalar(key: string, field: FieldKind, rawValue: unknown): WorldValues[string] {
  const value = typeof rawValue === "string" ? rawValue.trim() : rawValue;
  if (value === null && !["title", "status", "kind", "boolean"].includes(field)) return null;

  const valid = (() => {
    switch (field) {
      case "title": return typeof value === "string" && value.length > 0 && value.length <= 160;
      case "description": return typeof value === "string" && value.length <= 64_000;
      case "short": return typeof value === "string" && value.length <= 200;
      case "status": return typeof value === "string" && statusValues.includes(value);
      case "horizon": return typeof value === "string" && horizonValues.includes(value);
      case "date": return parseDate(value);
      case "progress": return isInteger(value, 0, 100);
      case "duration": return isInteger(value, 0, 525_960);
      case "bpm": return isInteger(value, 1, 999);
      case "uuid": return validUuid(value);
      case "url": return isHttpUrl(value);
      case "kind": return typeof value === "string" && value.length > 0 && value.length <= 48;
      case "principle": return value === "equilibrio";
      case "boolean": return typeof value === "boolean";
    }
  })();
  if (!valid) throw new WorldError(400, `Valore non valido per ${key}.`);
  if (typeof value === "string") {
    if (value.includes("\u0000")) throw new WorldError(400, `Valore non valido per ${key}.`);
    return field === "uuid" ? value.toLowerCase() : value;
  }
  return value as number | boolean;
}

function parseList(key: string, value: unknown): string[] {
  if (!Array.isArray(value) || value.length > 100) throw new WorldError(400, `Elenco non valido per ${key}.`);
  const normalized: string[] = [];
  for (const id of value as unknown[]) {
    if (key === "areaIds") {
      if (typeof id !== "string" || !areaIds.includes(id as AreaId)) throw new WorldError(400, "Area non valida.");
      normalized.push(id);
    } else {
      if (!validUuid(id)) throw new WorldError(400, `Identificatore non valido in ${key}.`);
      normalized.push(id.toLowerCase());
    }
  }
  return [...new Set(normalized)];
}

export function validateWorldBody(kind: WorldEntity, area: AreaId, value: unknown, create: boolean): WorldMutation {
  if (!isObject(value) || Object.keys(value).length === 0) throw new WorldError(400, "Inserisci i dati del contenuto.");
  const fieldMap = worldFields[kind];
  const result: WorldMutation = { columns: {}, lists: {} };

  for (const [key, fieldValue] of Object.entries(value)) {
    const field = Object.hasOwn(fieldMap, key) ? fieldMap[key] : undefined;
    if (field) {
      const [column, type] = field;
      result.columns[column] = parseScalar(key, type, fieldValue);
    } else if (listFields[kind].includes(key)) {
      result.lists[key] = parseList(key, fieldValue);
    } else if (key === "archived" && !create && typeof fieldValue === "boolean") {
      result.archived = fieldValue;
    } else if (key === "expectedUpdatedAt" && !create) {
      if (typeof fieldValue !== "string" || fieldValue.length > 40 || !Number.isFinite(Date.parse(fieldValue))) {
        throw new WorldError(400, "Versione del contenuto non valida.");
      }
      result.expectedUpdatedAt = fieldValue;
    } else {
      throw new WorldError(400, `Campo non disponibile per questo contenuto: ${key}.`);
    }
  }

  if (create && !result.columns.title) throw new WorldError(400, "Il titolo è obbligatorio.");
  if (create && kind === "records" && !result.columns.kind) throw new WorldError(400, "Scegli una sezione per il contenuto.");
  if (kind === "goals" || kind === "projects") {
    const linkedAreas = result.lists.areaIds;
    if (linkedAreas && !linkedAreas.includes(area)) throw new WorldError(400, "Mantieni l'area corrente tra le aree collegate.");
    if (create && !linkedAreas) result.lists.areaIds = [area];
  }
  return result;
}
