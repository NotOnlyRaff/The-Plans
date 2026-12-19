import type { Pool } from "pg";
import type { BodyAnatomy, BodyCoverageRow, BodyExercise, BodyExerciseSummary, BodyStructure, BodyStructureDetail, BodyStructureSummary } from "@the-plan/contracts/world-body";
import { MissionError, type Queryable } from "../../mission/db.js";
import { worldTransaction } from "../http.js";
import { exerciseMatchesQuery, type MatchableExercise } from "./match.js";
import { ancestors, catalogVersion, descendants, exercises, movements, sources, structures, type ExerciseEntry } from "./content/index.js";

/** Advisory lock key of THE BODY structural writes (catalog sync). */
export const bodyLockKey = 707_001;

const synced = new WeakMap<Pool, Promise<void>>();

/** Idempotent: writes the code catalog into PostgreSQL only when `catalogVersion` changed. Personal rows are never touched. */
export function ensureCatalog(pool: Pool): Promise<void> {
  let job = synced.get(pool);
  if (!job) {
    job = syncCatalog(pool).catch((error) => { synced.delete(pool); throw error; });
    synced.set(pool, job);
  }
  return job;
}

export async function syncCatalog(pool: Pool, force = false) {
  await worldTransaction(pool, async (db) => {
    const state = await db.query<{ version: string }>("select version from the_plan.body_catalog_state where key='catalog'");
    if (!force && state.rows[0]?.version === catalogVersion) return;
    // Parents first: insert without parent, then set parents (self-referencing FK).
    for (const s of structures) {
      const { id, kind, nameIt, nameEn, ...rest } = s;
      const data = { ...rest, parentId: undefined };
      await db.query(`insert into the_plan.body_structures(id,kind,parent_id,name_it,name_en,data) values($1,$2,null,$3,$4,$5)
        on conflict(id) do update set kind=excluded.kind,name_it=excluded.name_it,name_en=excluded.name_en,data=excluded.data`, [id, kind, nameIt, nameEn, data]);
    }
    for (const s of structures) await db.query("update the_plan.body_structures set parent_id=$2 where id=$1", [s.id, s.parentId]);
    for (const m of movements) {
      await db.query(`insert into the_plan.body_movements(id,name_it,joint_id,data) values($1,$2,$3,$4)
        on conflict(id) do update set name_it=excluded.name_it,joint_id=excluded.joint_id,data=excluded.data`, [m.id, m.nameIt, m.jointId, m]);
    }
    for (const e of exercises) await upsertCatalogExercise(db, e);
    await db.query(`insert into the_plan.body_catalog_state(key,version,synced_at) values('catalog',$1,now())
      on conflict(key) do update set version=excluded.version,synced_at=now()`, [catalogVersion]);
    await db.query("insert into the_plan.body_history(entity,entity_id,action,actor,after) values('catalog','catalog','SYNCED','catalog',$1)", [{ version: catalogVersion, structures: structures.length, exercises: exercises.length }]);
  }, bodyLockKey);
}

async function upsertCatalogExercise(db: Queryable, e: ExerciseEntry) {
  const { id, nameIt, nameEn, pattern, level, laterality, ...data } = e;
  await db.query(`insert into the_plan.body_exercises(id,origin,name_it,name_en,pattern,level,laterality,data) values($1,'catalog',$2,$3,$4,$5,$6,$7)
    on conflict(id) do update set name_it=excluded.name_it,name_en=excluded.name_en,pattern=excluded.pattern,level=excluded.level,laterality=excluded.laterality,data=excluded.data,updated_at=now()
    where the_plan.body_exercises.origin='catalog'`, [id, nameIt, nameEn, pattern, level, laterality, data]);
  await writeExerciseMuscles(db, id, e.primary, e.secondary, e.stabilizers);
}

export async function writeExerciseMuscles(db: Queryable, id: string, primary: string[], secondary: string[], stabilizers: string[]) {
  await db.query("delete from the_plan.body_exercise_muscles where exercise_id=$1", [id]);
  const rows = [...primary.map((s) => [s, "primary"]), ...secondary.map((s) => [s, "secondary"]), ...stabilizers.map((s) => [s, "stabilizer"])];
  for (const [structureId, role] of rows) {
    await db.query("insert into the_plan.body_exercise_muscles(exercise_id,structure_id,role) values($1,$2,$3) on conflict do nothing", [id, structureId, role]);
  }
}

const byId = new Map(structures.map((s) => [s.id, s]));
const summary = (id: string): BodyStructureSummary => {
  const s = byId.get(id);
  if (!s) throw new MissionError(404, "Struttura anatomica non trovata.");
  return { id: s.id, kind: s.kind, parentId: s.parentId, nameIt: s.nameIt, nameEn: s.nameEn, meshes: s.meshes ?? [] };
};

export function anatomy(): BodyAnatomy {
  return { catalogVersion, structures: structures.map((s) => summary(s.id)), movements, sources };
}

export function isStructure(id: string) { return byId.has(id); }
export function structureName(id: string) { return byId.get(id)?.nameIt ?? id; }

export async function structureDetail(db: Queryable, id: string, includeHealth: boolean): Promise<BodyStructureDetail> {
  const base = summary(id);
  const s = byId.get(id)!;
  const structure: BodyStructure = { ...s, ...base };
  const family = descendants(id);
  const linked = await db.query<{ id: string; name_it: string; role: "primary" | "secondary" | "stabilizer"; structure_id: string }>(
    `select e.id,e.name_it,m.role,m.structure_id from the_plan.body_exercise_muscles m join the_plan.body_exercises e on e.id=m.exercise_id
     where m.structure_id = any($1) and e.archived_at is null order by case m.role when 'primary' then 0 when 'secondary' then 1 else 2 end, e.name_it`, [family]);
  const seen = new Set<string>();
  const list: BodyStructureDetail["exercises"] = [];
  for (const row of linked.rows) {
    if (seen.has(row.id)) continue;
    seen.add(row.id);
    list.push({ id: row.id, nameIt: row.name_it, role: row.role, via: row.structure_id });
  }
  const injuries = includeHealth
    ? (await db.query<{ id: string; title: string; status: string }>(`select distinct i.id,i.title,i.status from the_plan.body_injury_structures s join the_plan.body_injuries i on i.id=s.injury_id
        where s.structure_id = any($1) and i.archived_at is null order by i.title`, [[...family, ...ancestors(id)]])).rows
    : [];
  return {
    structure,
    ancestors: ancestors(id).map(summary),
    children: structures.filter((c) => c.parentId === id).map((c) => summary(c.id)),
    exercises: list,
    injuries,
  };
}

interface ExerciseRow { id: string; origin: BodyExerciseSummary["origin"]; name_it: string; name_en: string; pattern: string; level: BodyExerciseSummary["level"]; laterality: BodyExerciseSummary["laterality"]; data: Record<string, unknown>; version: number; archived_at: string | null; media: number }

const list = (value: unknown) => (Array.isArray(value) ? value.filter((v): v is string => typeof v === "string") : []);

function toSummary(row: ExerciseRow): BodyExerciseSummary {
  return {
    id: row.id, origin: row.origin, nameIt: row.name_it, nameEn: row.name_en, pattern: row.pattern, level: row.level, laterality: row.laterality,
    equipment: list(row.data.equipment), purposes: list(row.data.purposes), primary: list(row.data.primary), hasMedia: row.media > 0, archived: row.archived_at !== null,
  };
}

const exerciseSelect = `select e.*, (select count(*)::int from the_plan.body_files f where f.owner_kind='exercise' and f.owner_id=e.id and f.deleted_at is null) as media from the_plan.body_exercises e`;

/** Sprint 09.5.A · esercizi confrontabili per nome (catalogo e personali, archiviati esclusi). */
export async function matchableExercises(db: Queryable): Promise<MatchableExercise[]> {
  const { rows } = await db.query<{ id: string; name_it: string; name_en: string; origin: string; aliases: unknown }>(
    "select id,name_it,name_en,origin,data->'aliases' as aliases from the_plan.body_exercises where archived_at is null order by name_it");
  return rows.map((row) => ({ id: row.id, nameIt: row.name_it, nameEn: row.name_en, aliases: list(row.aliases), origin: row.origin }));
}

export interface ExerciseFilter { q?: string; structure?: string; pattern?: string; equipment?: string; purpose?: string; level?: string; origin?: string; archived?: boolean }

export async function listExercises(db: Queryable, filter: ExerciseFilter): Promise<BodyExerciseSummary[]> {
  const rows = (await db.query<ExerciseRow>(`${exerciseSelect} order by e.name_it`)).rows;
  const family = filter.structure ? new Set(descendants(filter.structure)) : null;
  const q = filter.q?.toLocaleLowerCase("it").trim();
  return rows.filter((row) => {
    if (!filter.archived && row.archived_at) return false;
    if (filter.pattern && row.pattern !== filter.pattern) return false;
    if (filter.level && row.level !== filter.level) return false;
    if (filter.origin && row.origin !== filter.origin) return false;
    if (filter.equipment && !list(row.data.equipment).includes(filter.equipment)) return false;
    if (filter.purpose && !list(row.data.purposes).includes(filter.purpose)) return false;
    if (family && ![...list(row.data.primary), ...list(row.data.secondary)].some((s) => family.has(s))) return false;
    // Sprint 09.5.A · parole in qualunque ordine, senza accenti, singolare o plurale («panca manubri», «affondo»).
    if (q && !exerciseMatchesQuery(q, { id: row.id, nameIt: row.name_it, nameEn: row.name_en, aliases: list(row.data.aliases), origin: row.origin })) return false;
    return true;
  }).map(toSummary);
}

export async function exerciseDetail(db: Queryable, id: string): Promise<BodyExercise> {
  const row = (await db.query<ExerciseRow>(`${exerciseSelect} where e.id=$1`, [id])).rows[0];
  if (!row) throw new MissionError(404, "Esercizio non trovato.");
  const media = (await db.query(`select id,title,mime,author,license,source_url as "sourceUrl",origin from the_plan.body_files
    where owner_kind='exercise' and owner_id=$1 and deleted_at is null order by created_at`, [id])).rows.map((m) => ({ ...m, url: `/world/body/files/${m.id}` }));
  const d = row.data;
  const personalNotes = (await db.query<{ notes: string }>("select notes from the_plan.body_exercise_notes where exercise_id=$1", [id])).rows[0]?.notes;
  const primary = list(d.primary);
  const others = (await db.query<ExerciseRow>(`${exerciseSelect} where e.id<>$1 and e.pattern=$2 and e.archived_at is null`, [id, row.pattern])).rows;
  const primaryFamilies = new Set(primary.flatMap((p) => [p, ...ancestors(p).slice(0, 1)]));
  const alternatives = others.map((o) => ({ id: o.id, nameIt: o.name_it, shared: list(o.data.primary).filter((p) => primaryFamilies.has(p) || ancestors(p).slice(0, 1).some((a) => primaryFamilies.has(a))) }))
    .filter((o) => o.shared.length > 0).sort((a, b) => b.shared.length - a.shared.length || a.nameIt.localeCompare(b.nameIt, "it")).slice(0, 8);
  const variantIds = [...list(d.regressions), ...list(d.progressions)];
  const variantNames: Record<string, string> = Object.fromEntries((await db.query<{ id: string; name_it: string }>("select id,name_it from the_plan.body_exercises where id = any($1::text[])", [variantIds])).rows.map((v) => [v.id, v.name_it]));
  return {
    ...toSummary(row), aliases: list(d.aliases), secondary: list(d.secondary), stabilizers: list(d.stabilizers), movements: list(d.movements),
    summary: String(d.summary ?? ""), setup: String(d.setup ?? ""), execution: list(d.execution), cues: list(d.cues), errors: list(d.errors),
    regressions: list(d.regressions), progressions: list(d.progressions), ...(typeof d.note === "string" ? { note: d.note } : {}),
    ...(personalNotes ? { personalNotes } : {}),
    media, version: row.version, alternatives, variantNames,
  };
}

/** Distinct exercises per structure of the taxonomy (an exercise on a muscle also counts for its group and region). Zero primary = explicit gap. */
export async function coverage(db: Queryable): Promise<BodyCoverageRow[]> {
  const rows = (await db.query<{ exercise_id: string; structure_id: string; role: "primary" | "secondary" | "stabilizer" }>(`select m.exercise_id,m.structure_id,m.role
    from the_plan.body_exercise_muscles m join the_plan.body_exercises e on e.id=m.exercise_id where e.archived_at is null`)).rows;
  const sets = new Map<string, Set<string>>();
  for (const r of rows) for (const id of [r.structure_id, ...ancestors(r.structure_id)]) {
    const key = `${id}|${r.role}`;
    if (!sets.has(key)) sets.set(key, new Set());
    sets.get(key)!.add(r.exercise_id);
  }
  const n = (id: string, role: string) => sets.get(`${id}|${role}`)?.size ?? 0;
  return structures.filter((s) => ["region", "group", "muscle", "head", "portion"].includes(s.kind))
    .map((s) => ({ structureId: s.id, nameIt: s.nameIt, kind: s.kind, primary: n(s.id, "primary"), secondary: n(s.id, "secondary"), stabilizer: n(s.id, "stabilizer") }));
}
