import type { BreakInput, BreakItem, BreakKind, BreakHistory } from "@the-plan/contracts/world-break";
import type { WorldPage } from "@the-plan/contracts/world-registry";
import { MissionError, type Queryable } from "../../mission/db.js";
import { getWorldItem } from "../../mission/worldStore.js";
import { WorldError } from "../../mission/worldValidation.js";
import { legacyCatalog } from "./data/legacy-catalog.js";
import { breakArea, parseBreakInput } from "./validation.js";

const table = "the_plan.break_items";
const fields = `id, kind, title, body, entry_date::text AS date, state, data, project_id AS "projectId", goal_id AS "goalId",
  task_id AS "taskId", resource_id AS "resourceId", version, archived_at AS "archivedAt", created_at AS "createdAt", updated_at AS "updatedAt"`;
const modules = new Set(legacyCatalog.modules.map((row) => row.id));
const originalWeeks = new Map(legacyCatalog.modules.flatMap((row) => row.weeks.map((week) => [week.id, row.id] as const)));
const weeks = new Set(originalWeeks.keys());
const originalActivities = new Map(legacyCatalog.modules.flatMap((row) => row.weeks.flatMap((week) => week.tasks.map((task) => [task.id, week.id] as const))));

export async function listBreak(db: Queryable, kind: BreakKind, filters: {
  q?: string; projectId?: string; parentKey?: string; archived?: boolean; limit?: number; offset?: number;
} = {}): Promise<WorldPage<BreakItem>> {
  const values: unknown[] = [kind, filters.archived ?? false];
  const where = ["kind=$1", "(archived_at IS NOT NULL)=$2"];
  if (filters.projectId) where.push(`project_id=$${values.push(filters.projectId)}`);
  if (filters.parentKey) where.push(`data->>'parentKey'=$${values.push(filters.parentKey)}`);
  if (filters.q) {
    const n = values.push(filters.q);
    where.push(`(to_tsvector('simple',title || ' ' || body || ' ' || data::text) @@ plainto_tsquery('simple',$${n}) OR strpos(lower(title),lower($${n})) > 0)`);
  }
  const query = where.join(" AND ");
  const limit = filters.limit ?? 24;
  const offset = filters.offset ?? 0;
  const { rows } = await db.query<BreakItem & { total: string }>(
    `SELECT ${fields}, count(*) OVER() AS total FROM ${table} WHERE ${query}
    ORDER BY CASE WHEN data->>'position' ~ '^[0-9]{1,6}$' THEN (data->>'position')::int END NULLS LAST, updated_at DESC, id LIMIT $${values.length + 1} OFFSET $${values.length + 2}`,
    [...values, limit, offset],
  );
  const total = rows[0] ? Number(rows[0].total) : offset
    ? Number((await db.query<{ total: string }>(`SELECT count(*) AS total FROM ${table} WHERE ${query}`, values)).rows[0]!.total)
    : 0;
  return { items: rows.map(({ total, ...item }) => { void total; return item; }), total, limit, offset };
}

export async function getBreak(db: Queryable, id: string, lock = false) {
  const { rows: [item] } = await db.query<BreakItem>(`SELECT ${fields} FROM ${table} WHERE id=$1${lock ? " FOR UPDATE" : ""}`, [id]);
  if (!item) throw new MissionError(404, "Scheda musicale non trovata.");
  return item;
}

export async function breakHistory(db: Queryable, id: string) {
  await getBreak(db, id);
  return (await db.query<BreakHistory>(`SELECT version,snapshot,saved_at AS "savedAt" FROM the_plan.break_revisions WHERE item_id=$1 ORDER BY version DESC LIMIT 50`, [id])).rows;
}

async function validateLinks(db: Queryable, kind: BreakKind, item: Required<BreakInput>, id?: string) {
  try {
    if (item.projectId) await getWorldItem(db, breakArea, "projects", item.projectId);
    if (item.goalId) await getWorldItem(db, breakArea, "goals", item.goalId);
    if (item.resourceId) await getWorldItem(db, breakArea, "resources", item.resourceId);
  } catch (reason) {
    if (reason instanceof WorldError) throw new MissionError(reason.status, reason.message);
    throw reason;
  }
  if (item.taskId) {
    const { rowCount } = await db.query(`SELECT 1 FROM the_plan.tasks t WHERE t.id=$1 AND t.deleted_at IS NULL
      AND (t.area_id='musica' OR EXISTS (SELECT 1 FROM the_plan.task_areas a WHERE a.task_id=t.id AND a.area_id='musica'))`, [item.taskId]);
    if (!rowCount) throw new MissionError(400, "Collega una missione dell’area Musica.");
  }
  const audioId = item.data.audioId ?? item.data.assetId;
  if (audioId && !(await db.query("SELECT 1 FROM the_plan.break_audio_files WHERE id=$1", [audioId])).rowCount) {
    throw new MissionError(400, "Il file audio indicato non è disponibile.");
  }
  const coverId = item.data.coverId;
  if (coverId && !(await db.query("SELECT 1 FROM the_plan.break_cover_files WHERE id=$1", [coverId])).rowCount) {
    throw new MissionError(400, "L'immagine di copertina indicata non è disponibile.");
  }
  if (kind !== "week" && kind !== "activity") return;
  const parent = String(item.data.parentKey);
  const known = kind === "week" ? modules : weeks;
  const originalParent = kind === "activity" && item.data.catalogId ? originalActivities.get(String(item.data.catalogId)) : undefined;
  if (kind === "activity" && item.data.catalogId && parent !== originalParent) {
    const { rowCount } = await db.query(
      `SELECT 1 FROM ${table} WHERE kind='legacy' AND archived_at IS NULL
       AND data->>'legacyKind'='task' AND data->>'entityId'=$1 AND data->>'weekId'=$2`,
      [item.data.catalogId, parent],
    );
    if (!rowCount) throw new MissionError(400, "Il riferimento al catalogo originale non è valido.");
  }
  if (kind === "week" && item.data.catalogId && originalWeeks.get(String(item.data.catalogId)) !== parent) {
    throw new MissionError(400, "La settimana originale non appartiene a questo modulo.");
  }
  if (known.has(parent)) return;
  if (kind === "activity" || parent.startsWith("custom-")) {
    const { rowCount } = await db.query(
      `SELECT 1 FROM ${table} WHERE kind='legacy' AND archived_at IS NULL AND data->>'legacyKind'='week' AND data->>'entityId'=$1`,
      [kind === "activity" ? parent : parent.slice("custom-".length)],
    );
    if (rowCount) return;
  }
  if (parent === id || !/^[a-f0-9-]{36}$/u.test(parent)) throw new MissionError(400, "Sezione del percorso non disponibile.");
  const linked = await getBreak(db, parent);
  if (linked.kind !== (kind === "week" ? "module" : "week")) throw new MissionError(400, "Sezione del percorso non valida.");
}

const values = (row: Required<BreakInput>) => [row.title, row.body, row.date, row.state, JSON.stringify(row.data), row.projectId, row.goalId, row.taskId, row.resourceId];

export async function insertBreak(db: Queryable, kind: BreakKind, raw: unknown) {
  const input = parseBreakInput(kind, raw);
  await validateLinks(db, kind, input);
  if (kind === "week" && input.data.catalogId && (await db.query(
    `SELECT 1 FROM ${table} WHERE kind='week' AND data->>'catalogId'=$1`, [input.data.catalogId],
  )).rowCount) throw new MissionError(409, "La settimana originale ha già una versione personalizzata.");
  return (await db.query<BreakItem>(
    `INSERT INTO ${table} (title,body,entry_date,state,data,project_id,goal_id,task_id,resource_id,kind)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING ${fields}`, [...values(input), kind],
  )).rows[0]!;
}

export async function updateBreak(db: Queryable, id: string, version: number, patch: unknown, archived?: boolean) {
  const current = await getBreak(db, id, true);
  if (current.version !== version) throw new MissionError(409, "La scheda è stata modificata. La bozza è ancora aperta.", { current });
  const input = parseBreakInput(current.kind, { ...current, ...(patch as Partial<BreakInput>) });
  if ((current.kind === "activity" || current.kind === "week") && current.data.catalogId !== input.data.catalogId) throw new MissionError(400, "Il riferimento originale non può cambiare.");
  await validateLinks(db, current.kind, input, id);
  await db.query("INSERT INTO the_plan.break_revisions (item_id,version,snapshot) VALUES ($1,$2,$3)", [id, version, JSON.stringify(current)]);
  return (await db.query<BreakItem>(`UPDATE ${table}
    SET title=$1,body=$2,entry_date=$3,state=$4,data=$5,project_id=$6,goal_id=$7,task_id=$8,resource_id=$9,
    version=version+1, updated_at=now(),
    archived_at=CASE WHEN $10 THEN coalesce(archived_at,now()) WHEN NOT $10 THEN NULL ELSE archived_at END
    WHERE id=$11 RETURNING ${fields}`, [...values(input), archived ?? null, id])).rows[0]!;
}

export async function breakOverview(db: Queryable) {
  const [stats, items] = await Promise.all([
    db.query<{ completed: number; actualMinutes: number; practice: number }>(`SELECT
      count(*) FILTER(WHERE kind='activity' AND state='Completata')::int AS completed,
      coalesce(sum((data->>'actualMinutes')::int) FILTER(WHERE kind='practice'),0)::int AS "actualMinutes",
      count(*) FILTER(WHERE kind='practice')::int AS practice FROM ${table}
      WHERE archived_at IS NULL AND kind IN ('activity','practice')`),
    db.query<BreakItem>(`SELECT ${fields} FROM ${table} WHERE archived_at IS NULL AND kind IN ('practice','listening','production','journal','settings')
      ORDER BY updated_at DESC LIMIT 16`),
  ]);
  return { ...stats.rows[0], items: items.rows };
}

export async function bootstrapBookCollections(db: Queryable): Promise<BreakItem[]> {
  const existing = await db.query("SELECT 1 FROM the_plan.break_items WHERE kind='collection' LIMIT 1");
  if (!existing.rowCount) {
    await insertBreak(db, "collection", { title: "Rap", data: { slug: "rap", position: 0 } });
    await insertBreak(db, "collection", { title: "Piano", data: { slug: "piano", position: 1 } });
  }
  const page = await listBreak(db, "collection", { archived: false, limit: 100, offset: 0 });
  return page.items;
}

export async function reorderBookCollections(db: Queryable, ids: string[]): Promise<BreakItem[]> {
  for (let index = 0; index < ids.length; index += 1) {
    const id = ids[index]!;
    const current = await getBreak(db, id, true);
    if (current.kind !== "collection" || current.archivedAt) continue;
    await db.query(
      `UPDATE ${table} SET data = jsonb_set(data, '{position}', to_jsonb($1::int), true), version = version + 1, updated_at = now() WHERE id = $2`,
      [index, id],
    );
  }
  const page = await listBreak(db, "collection", { archived: false, limit: 100, offset: 0 });
  return page.items;
}
