import { MissionError, type Queryable } from "../../mission/db.js";
import { WorldError } from "../../mission/worldValidation.js";
import { choice, dateValue, instantValue, intValue, invalid, objectValue, stringValue, uuidValue, webUrl } from "../../mission/validation.js";

/**
 * Sprint 07 · THE ACADEMY shared helpers: validation (Italian messages), optimistic versions (409 `code: VERSION` with `current`,
 * so the web editors keep their draft), partial updates with a closed list of fields, and the world's history.
 */
export type Actor = "owner" | "agent" | "import" | "demo";
export const AREA = "universita";

export const text = (value: unknown, name: string, max: number, required = false) =>
  value === undefined || value === null ? (required ? invalid(`${name} è obbligatorio.`) : "") : stringValue(value, name, max, required);
export const optText = (value: unknown, name: string, max: number) => (value === undefined || value === null || value === "" ? null : stringValue(value, name, max));
export const optUuid = (value: unknown) => (value === undefined || value === null || value === "" ? null : uuidValue(value));
export const optDate = (value: unknown) => (value === undefined || value === null || value === "" ? null : dateValue(value));
export const optInstant = (value: unknown) => (value === undefined || value === null || value === "" ? null : instantValue(value));
export const optInt = (value: unknown, name: string, min: number, max: number) => (value === undefined || value === null || value === "" ? null : intValue(value, name, min, max));
export const optUrl = (value: unknown) => (value === undefined || value === null || value === "" ? null : webUrl(value));
export const color = (value: unknown) => {
  const c = stringValue(value, "colore", 7, true);
  if (!/^#[0-9a-fA-F]{6}$/.test(c)) invalid("Usa un colore esadecimale, es. #702633.");
  return c.toLowerCase();
};
export const bool = (value: unknown, name: string) => {
  if (typeof value !== "boolean") invalid(`Valore non valido per ${name}.`);
  return value;
};
export { choice, dateValue, instantValue, intValue, invalid, objectValue, stringValue, uuidValue };

/** Converts errors of the canonical Sprint 03 world store (topics, resources) to the world-route convention. */
/** Copy of an object without some keys (closed-schema inputs carry ids that are not columns). */
export function omit<T extends Record<string, unknown>, K extends string>(value: T, ...keys: K[]): Omit<T, K> {
  const out: Record<string, unknown> = { ...value };
  for (const key of keys) delete out[key];
  return out as Omit<T, K>;
}

export async function canonical<T>(action: () => Promise<T>): Promise<T> {
  try { return await action(); }
  catch (error) {
    if (error instanceof WorldError) throw new MissionError(error.status, error.message, error.status === 409 ? { code: "VERSION" } : {});
    throw error;
  }
}

export type Parser = (value: unknown) => unknown;
export type FieldSpec = Record<string, readonly [column: string, parse: Parser]>;

/** Partial update: only fields present in the body change; unknown fields are refused (closed schema). */
export function changes(raw: unknown, spec: FieldSpec, allowed: string[] = ["version", "expectedVersion"]) {
  const body = objectValue(raw);
  const unknown = Object.keys(body).filter((key) => !(key in spec) && !allowed.includes(key));
  if (unknown.length) invalid(`Campi non riconosciuti: ${unknown.join(", ")}.`);
  const set: Record<string, unknown> = {};
  for (const [key, [column, parse]] of Object.entries(spec)) if (key in body) set[column] = parse(body[key]);
  return set;
}

export function expected(raw: unknown): number | undefined {
  const body = objectValue(raw);
  const v = body.expectedVersion ?? body.version;
  return v === undefined ? undefined : intValue(v, "versione", 1, 2_147_483_647);
}

/** Locks a row; 404 when missing, 409 (code VERSION, current row) when the expected version is stale. */
export async function lockRow<T extends Record<string, unknown>>(db: Queryable, table: string, id: string, version: number | undefined, label: string, key = "id"): Promise<T> {
  const row = (await db.query(`select * from the_plan.${table} where ${key}=$1 for update`, [id])).rows[0] as T | undefined;
  if (!row) throw new MissionError(404, `${label} non trovato.`);
  if (version !== undefined && row.version !== version) {
    throw new MissionError(409, `${label}: è stato modificato altrove. Le tue modifiche non sono state salvate e restano nella bozza.`, { code: "VERSION", current: row });
  }
  return row;
}

/** Writes `set` and bumps the version (and updated_at when the table has it). Returns the new version. */
export async function updateRow(db: Queryable, table: string, id: string, set: Record<string, unknown>, options: { key?: string; touch?: boolean } = {}) {
  const entries = Object.entries(set);
  const assignments = entries.map(([column], index) => `${column}=$${index + 2}`);
  assignments.push("version=version+1");
  if (options.touch) assignments.push("updated_at=now()");
  const result = await db.query<{ version: number }>(`update the_plan.${table} set ${assignments.join(",")} where ${options.key ?? "id"}=$1 returning version`, [id, ...entries.map(([, v]) => (v !== null && typeof v === "object" ? JSON.stringify(v) : v))]);
  return result.rows[0]!.version;
}

export async function insertRow(db: Queryable, table: string, values: Record<string, unknown>, returning = "id") {
  const entries = Object.entries(values);
  const result = await db.query(`insert into the_plan.${table}(${entries.map(([k]) => k).join(",")}) values(${entries.map((_, i) => `$${i + 1}`).join(",")}) returning ${returning}`,
    entries.map(([, v]) => (v !== null && typeof v === "object" ? JSON.stringify(v) : v)));
  return result.rows[0] as { id: string } & Record<string, unknown>;
}

export async function history(db: Queryable, entity: string, entityId: string, action: string, actor: Actor = "owner", before: unknown = null, after: unknown = null) {
  await db.query("insert into the_plan.academy_history(entity,entity_id,action,actor,before,after) values($1,$2,$3,$4,$5,$6)",
    [entity, entityId, action, actor, before === null ? null : JSON.stringify(before), after === null ? null : JSON.stringify(after)]);
}

export async function assertExists(db: Queryable, table: string, id: string | null, label: string, extra = "") {
  if (!id) return;
  const found = await db.query(`select 1 from the_plan.${table} where id=$1 ${extra}`, [id]);
  if (!found.rowCount) throw new MissionError(400, `${label} collegato non è disponibile.`);
}

/** Topic of THE ACADEMY (canonical topic of the `universita` area with its extension); optionally of a given subject. */
export async function assertTopic(db: Queryable, topicId: string | null, subjectId?: string | null) {
  if (!topicId) return null;
  const row = (await db.query<{ subject_id: string }>(`select a.subject_id from the_plan.academy_topics a join the_plan.topics t on t.id=a.topic_id
    where a.topic_id=$1 and t.area_id='universita'`, [topicId])).rows[0];
  if (!row) throw new MissionError(400, "L’argomento collegato non appartiene a THE ACADEMY.");
  if (subjectId && row.subject_id !== subjectId) throw new MissionError(400, "L’argomento appartiene a un’altra materia.");
  return row.subject_id;
}

export async function assertSubject(db: Queryable, subjectId: string | null, allowArchived = false) {
  if (!subjectId) return;
  const row = (await db.query<{ archived_at: string | null }>("select archived_at from the_plan.academy_subjects where id=$1", [subjectId])).rows[0];
  if (!row) throw new MissionError(400, "La materia indicata non esiste.");
  if (row.archived_at && !allowArchived) throw new MissionError(400, "La materia è archiviata: ripristinala per aggiungere contenuti.");
}

/** Today in Europe/Rome as YYYY-MM-DD (civil dates of reviews and planners). */
export function romeToday(now = new Date()) {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Rome", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

export function addDays(date: string, days: number) {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** ISO weekday 1 (Monday) … 7 (Sunday) of a civil date. */
export function weekday(date: string) {
  const day = new Date(`${date}T12:00:00Z`).getUTCDay();
  return day === 0 ? 7 : day;
}
