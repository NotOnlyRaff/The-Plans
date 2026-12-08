import type { BriefcaseInput, BriefcaseKind, BriefcaseRecord, BriefcaseRevision } from "@the-plan/contracts/world-briefcase";
import type { WorldPage } from "@the-plan/contracts/world-registry";
import type { PoolClient } from "pg";
import { MissionError, type Queryable } from "../../mission/db.js";
import { uuidValue } from "../../mission/validation.js";
import { getWorldItem, mutateWorldItemWith } from "../../mission/worldStore.js";
import { validateWorldBody, WorldError } from "../../mission/worldValidation.js";
import { parseRecord } from "./validation.js";

export const briefcaseLock = 703031;
export const briefcaseArea = "lavoro";
const records = "the_plan.briefcase_records";
const projection = `id, kind, title, body, entry_date::text AS date, state, details,
  project_id AS "projectId", experience_id AS "experienceId", parent_id AS "parentId", prerequisite_id AS "prerequisiteId",
  goal_id AS "goalId", task_id AS "taskId", resource_id AS "resourceId", milestone_id AS "milestoneId", economic_entry_id AS "economicEntryId",
  version, archived_at AS "archivedAt", created_at AS "createdAt", updated_at AS "updatedAt"`;

interface Filters {
  q?: string;
  state?: string;
  projectId?: string;
  experienceId?: string;
  parentId?: string;
  archived?: boolean;
  offset?: number;
  limit?: number;
}

export async function listBriefcase(db: Queryable, kind: BriefcaseKind, filters: Filters = {}): Promise<WorldPage<BriefcaseRecord>> {
  const values: unknown[] = [kind, filters.archived ?? false];
  const where = ["kind = $1", "(archived_at IS NOT NULL) = $2"];
  const exact = { project_id: filters.projectId, experience_id: filters.experienceId, parent_id: filters.parentId, state: filters.state };
  for (const [column, value] of Object.entries(exact)) {
    if (value) where.push(`${column} = $${values.push(value)}`);
  }
  if (filters.q) {
    const index = values.push(filters.q);
    where.push(`(to_tsvector('simple', title || ' ' || body || ' ' || details::text) @@ plainto_tsquery('simple', $${index})
      OR strpos(lower(title), lower($${index})) > 0)`);
  }
  const predicate = where.join(" AND ");
  const limit = filters.limit ?? 24;
  const offset = filters.offset ?? 0;
  const { rows } = await db.query<BriefcaseRecord & { total: string }>(
    `SELECT ${projection}, count(*) OVER () AS total FROM ${records} WHERE ${predicate}
     ORDER BY updated_at DESC, id LIMIT $${values.length + 1} OFFSET $${values.length + 2}`, [...values, limit, offset],
  );
  const total = rows[0] ? Number(rows[0].total) : offset
    ? Number((await db.query<{ total: string }>(`SELECT count(*) AS total FROM ${records} WHERE ${predicate}`, values)).rows[0]?.total)
    : 0;
  return { items: rows.map(({ total, ...item }) => { void total; return item; }), total, limit, offset };
}

export async function professionalTimeline(db: Queryable) {
  const { rows } = await db.query<BriefcaseRecord>(`SELECT ${projection} FROM ${records}
    WHERE kind IN ('experience', 'role', 'progress') AND archived_at IS NULL
    ORDER BY COALESCE(entry_date, created_at::date) DESC, id LIMIT 30`);
  return rows;
}

export async function getBriefcase(db: Queryable, id: string, lock = false): Promise<BriefcaseRecord> {
  const { rows: [record] } = await db.query<BriefcaseRecord>(
    `SELECT ${projection} FROM ${records} WHERE id = $1${lock ? " FOR UPDATE" : ""}`, [id],
  );
  if (!record) throw new MissionError(404, "Scheda della valigetta non trovata.");
  return record;
}

export async function revisions(db: Queryable, id: string) {
  await getBriefcase(db, id);
  const { rows } = await db.query<BriefcaseRevision>(
    `SELECT version, snapshot, saved_at AS "savedAt" FROM the_plan.briefcase_revisions
     WHERE record_id = $1 ORDER BY version DESC LIMIT 50`, [id],
  );
  return rows;
}

async function dependencies(db: Queryable, kind: BriefcaseKind, draft: Required<BriefcaseInput>, id?: string) {
  const { projectId, experienceId, parentId, prerequisiteId, goalId, taskId, resourceId, milestoneId, economicEntryId } = draft;
  if (projectId) await getWorldItem(db, briefcaseArea, "projects", projectId);
  if (goalId) await getWorldItem(db, briefcaseArea, "goals", goalId);
  if (resourceId) await getWorldItem(db, briefcaseArea, "resources", resourceId);
  if (taskId) {
    const { rowCount } = await db.query("SELECT 1 FROM the_plan.tasks WHERE id=$1 AND area_id=$2", [taskId, briefcaseArea]);
    if (!rowCount) throw new MissionError(400, "Collega una missione dell’area Lavoro.");
  }
  if (milestoneId) {
    const milestone = await getWorldItem(db, briefcaseArea, "milestones", milestoneId);
    if (projectId && milestone.projectId !== projectId) throw new MissionError(400, "Il traguardo deve appartenere al progetto.");
  }
  if (economicEntryId) {
    const { rowCount } = await db.query("SELECT 1 FROM the_plan.economic_entries WHERE id=$1 AND kind='expense'", [economicEntryId]);
    if (kind !== "tool" || !rowCount) throw new MissionError(400, "Collega un costo del registro economico.");
  }
  if (experienceId && (experienceId === id || (await getBriefcase(db, experienceId)).kind !== "experience")) {
    throw new MissionError(400, "Collega un’esperienza professionale.");
  }
  if (parentId) {
    const allowed = kind === "portfolio" ? ["progress", "evidence"] : ["skill"];
    if (!["skill", "evidence", "progress", "experience", "knowledge", "tool", "opportunity", "portfolio"].includes(kind)
      || !allowed.includes((await getBriefcase(db, parentId)).kind) || parentId === id) {
      throw new MissionError(400, "Collega una scheda compatibile.");
    }
  }
  if (prerequisiteId && (kind !== "skill" || (await getBriefcase(db, prerequisiteId)).kind !== "skill")) {
    throw new MissionError(400, "Il prerequisito deve essere una competenza.");
  }
  if (id && kind === "skill") {
    const { rowCount } = await db.query(
      `WITH RECURSIVE ancestors(id) AS (
        SELECT unnest(ARRAY[$1::uuid, $2::uuid])
        UNION
        SELECT edge FROM ${records} AS item JOIN ancestors ON item.id = ancestors.id
        CROSS JOIN LATERAL unnest(ARRAY[item.parent_id, item.prerequisite_id]) AS edge
      ) SELECT id FROM ancestors WHERE id = $3`, [parentId, prerequisiteId, id],
    );
    if (rowCount) throw new MissionError(400, "Il collegamento creerebbe un ciclo nell’albero delle competenze.");
  }
}

function values(draft: Required<BriefcaseInput>) {
  return [draft.title, draft.body, draft.date, draft.state, JSON.stringify(draft.details), draft.projectId, draft.experienceId,
    draft.parentId, draft.prerequisiteId, draft.goalId, draft.taskId, draft.resourceId, draft.milestoneId, draft.economicEntryId];
}

export async function createBriefcase(db: Queryable, kind: BriefcaseKind, input: unknown) {
  const draft = parseRecord(kind, input);
  await canonical(() => dependencies(db, kind, draft));
  const { rows } = await db.query<BriefcaseRecord>(
    `INSERT INTO ${records} (title, body, entry_date, state, details, project_id, experience_id, parent_id, prerequisite_id,
      goal_id, task_id, resource_id, milestone_id, economic_entry_id, kind) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)
      RETURNING ${projection}`, [...values(draft), kind],
  );
  return rows[0]!;
}

export async function updateBriefcase(db: Queryable, id: string, version: number, patch: unknown, archived?: boolean) {
  const current = await getBriefcase(db, id, true);
  if (version !== current.version) throw new MissionError(409, "La scheda è stata modificata. La tua bozza è ancora aperta.", { current });
  const draft = parseRecord(current.kind, { ...current, ...(patch as Partial<BriefcaseInput>) });
  if (current.kind === "project-profile" && draft.projectId !== current.projectId) throw new MissionError(400, "Il progetto di un profilo non può cambiare.");
  await canonical(() => dependencies(db, current.kind, draft, id));
  await db.query("INSERT INTO the_plan.briefcase_revisions (record_id, version, snapshot) VALUES ($1,$2,$3)", [id, version, JSON.stringify(current)]);
  const { rows } = await db.query<BriefcaseRecord>(
    `UPDATE ${records} SET title=$1, body=$2, entry_date=$3, state=$4, details=$5, project_id=$6, experience_id=$7,
      parent_id=$8, prerequisite_id=$9, goal_id=$10, task_id=$11, resource_id=$12, milestone_id=$13, economic_entry_id=$14,
      archived_at=CASE WHEN $15 THEN coalesce(archived_at,now()) WHEN NOT $15 THEN NULL ELSE archived_at END,
      version=version+1, updated_at=now() WHERE id=$16 RETURNING ${projection}`, [...values(draft), archived ?? null, id],
  );
  return rows[0]!;
}

async function canonical<T>(operation: () => Promise<T>): Promise<T> {
  try { return await operation(); }
  catch (error) {
    if (error instanceof WorldError) throw new MissionError(error.status, error.message);
    throw error;
  }
}

export async function createProject(db: PoolClient, input: { title: string; description?: string | null }) {
  return canonical(() => mutateWorldItemWith(db, briefcaseArea, "projects", validateWorldBody("projects", briefcaseArea, input, true)));
}

export async function convertIdea(db: PoolClient, id: string, version: number) {
  const idea = await getBriefcase(db, id, true);
  if (idea.kind !== "idea" || idea.archivedAt) throw new MissionError(404, "Idea attiva non trovata.");
  if (idea.projectId) return canonical(() => getWorldItem(db, briefcaseArea, "projects", idea.projectId!));
  if (idea.version !== version) throw new MissionError(409, "L’idea è cambiata. Aggiorna la scheda prima di convertirla.", { current: idea });
  const project = await createProject(db, { title: idea.title, description: idea.body.slice(0, 1000) || null });
  await createBriefcase(db, "project-profile", { title: idea.title, projectId: project.id, details: { type: "Imprenditoriale" } });
  await updateBriefcase(db, id, version, { projectId: project.id, state: "Convertita" });
  return project;
}

export async function duplicateProject(db: PoolClient, id: string, rawTitle: string) {
  const source = await canonical(() => getWorldItem(db, briefcaseArea, "projects", uuidValue(id)));
  const project = await createProject(db, { title: rawTitle, description: source.description });
  const profile = (await listBriefcase(db, "project-profile", { projectId: id, limit: 1 })).items[0];
  if (profile) await createBriefcase(db, "project-profile", { title: rawTitle, details: profile.details, body: profile.body, projectId: project.id });
  return project;
}
