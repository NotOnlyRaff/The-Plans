import { MissionError, type Queryable } from "../../mission/db.js";
import { invalid, objectValue, stringValue, uuidValue } from "../../mission/validation.js";

/** Sprint 07 · THE CYPHER: area `rap` of the Living Universe, prefix `/world/cypher`, advisory lock for structural writes. */
export const cypherArea = "rap";
export const cypherLock = 707026;
export const P = "/world/cypher";

export { invalid, objectValue, uuidValue, MissionError, type Queryable };

export function text(value: unknown, name: string, max: number, fallback = "") {
  if (value === undefined || value === null) return fallback;
  return stringValue(value, name, max);
}

export function optionalId(value: unknown) {
  if (value === undefined || value === null || value === "") return null;
  return uuidValue(value);
}

export function expectedVersion(body: Record<string, unknown>) {
  const value = body.expectedVersion;
  if (typeof value !== "number" || !Number.isInteger(value) || value < 1) invalid("Indica la versione su cui hai lavorato (expectedVersion).");
  return value;
}

export function conflict(message: string, current: unknown): never {
  throw new MissionError(409, message, { code: "VERSION", current });
}

export function notFound(what: string): never {
  throw new MissionError(404, `${what} non trovato.`);
}

export function page(query: Record<string, string | undefined>, max = 100) {
  const limit = Math.min(max, Math.max(1, Number(query.limit) || 30));
  const offset = Math.max(0, Number(query.offset) || 0);
  return { limit, offset };
}

/** Canonical project of the `rap` area (artistic projects never get a second record). */
export async function assertRapProject(db: Queryable, id: string | null) {
  if (!id) return;
  const { rowCount } = await db.query("select 1 from the_plan.project_areas where project_id=$1 and area_id=$2", [id, cypherArea]);
  if (!rowCount) invalid("Collega un progetto dell’area Rap.");
}
