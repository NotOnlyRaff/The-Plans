import type { AreaId, WorldArea, WorldDetail, WorldEntity, WorldHistory, WorldSearchResult } from "@the-plan/contracts";
import type { Pool, PoolClient } from "pg";
import { safeRelease, safeRollback } from "../db/errors.js";
import { recordKinds } from "./worldKinds.js";
import { areaIds, WorldError, worldEntities, worldFields, type WorldMutation } from "./worldValidation.js";

type Queryable = Pick<Pool, "query">;

const commonColumns = 't.id, t.title, t.description, t.notes, t.archived_at AS "archivedAt", t.created_at AS "createdAt", t.updated_at AS "updatedAt"';

const projectScope = "EXISTS (SELECT 1 FROM the_plan.project_areas m WHERE m.project_id = t.id AND m.area_id = $1)";
const goalScope = "EXISTS (SELECT 1 FROM the_plan.goal_areas m WHERE m.goal_id = t.id AND m.area_id = $1)";
const ownScope = "t.area_id = $1";
const milestoneScope = `EXISTS (SELECT 1 FROM the_plan.goal_areas m WHERE m.goal_id = t.goal_id AND m.area_id = $1)
  OR EXISTS (SELECT 1 FROM the_plan.project_areas m WHERE m.project_id = t.project_id AND m.area_id = $1)`;

const entityConfig: Record<WorldEntity, { table: string; scope: string; extra: string }> = {
  goals: {
    table: "goals", scope: goalScope,
    extra: 'ARRAY(SELECT m.area_id FROM the_plan.goal_areas m WHERE m.goal_id = t.id ORDER BY m.area_id) AS "areaIds"',
  },
  projects: {
    table: "projects", scope: projectScope,
    extra: `ARRAY(SELECT m.area_id FROM the_plan.project_areas m WHERE m.project_id = t.id ORDER BY m.area_id) AS "areaIds",
      ARRAY(SELECT m.goal_id FROM the_plan.project_goals m WHERE m.project_id = t.id ORDER BY m.goal_id) AS "goalIds"`,
  },
  topics: { table: "topics", scope: ownScope, extra: 't.area_id AS "areaId"' },
  resources: {
    table: "resources", scope: ownScope,
    extra: `t.area_id AS "areaId",
      ARRAY(SELECT m.task_id FROM the_plan.task_resources m WHERE m.resource_id = t.id ORDER BY m.task_id) AS "taskIds"`,
  },
  records: {
    table: "area_records", scope: ownScope,
    extra: `t.area_id AS "areaId", ARRAY(SELECT m.task_id FROM the_plan.area_record_tasks m WHERE m.record_id = t.id ORDER BY m.task_id) AS "taskIds"`,
  },
  milestones: { table: "milestones", scope: milestoneScope, extra: "" },
};

function itemSelect(entity: WorldEntity) {
  const { table, extra } = entityConfig[entity];
  const specific = Object.entries(worldFields[entity])
    .filter(([name]) => !["title", "description", "notes"].includes(name))
    .map(([name, [column, type]]) => `t.${column}${type === "date" ? "::text" : ""} AS "${name}"`);
  const columns = [commonColumns, ...specific, extra].filter(Boolean).join(", ");
  return `SELECT ${columns} FROM the_plan.${table} t`;
}

export async function listAreas(db: Queryable) {
  const results = await db.query<WorldArea>("SELECT id, title, accent FROM the_plan.areas ORDER BY array_position($1::text[], id)", [areaIds]);
  return results.rows;
}

export async function getArea(db: Queryable, area: AreaId) {
  const result = await db.query<WorldArea>("SELECT id, title, accent FROM the_plan.areas WHERE id = $1", [area]);
  const row = result.rows[0];
  if (!row) throw new WorldError(404, "Area non trovata.");
  return row;
}

type WorldRow<E extends WorldEntity> = WorldDetail[E][number];

export async function listWorldItems<E extends WorldEntity>(db: Queryable, area: AreaId, entity: E) {
  const result = await db.query<WorldRow<E>>(
    `${itemSelect(entity)} WHERE (${entityConfig[entity].scope}) ORDER BY t.archived_at NULLS FIRST, t.updated_at DESC, t.id`,
    [area],
  );
  return result.rows;
}

export async function getWorldItem<E extends WorldEntity>(db: Queryable, area: AreaId, entity: E, id: string) {
  const result = await db.query<WorldRow<E>>(`${itemSelect(entity)} WHERE (${entityConfig[entity].scope}) AND t.id = $2`, [area, id]);
  const row = result.rows[0];
  if (!row) throw new WorldError(404, "Contenuto non trovato in quest'area.");
  return row;
}

export async function worldHistory(db: Queryable, area: AreaId) {
  const result = await db.query<WorldHistory>(`SELECT id, entity, entity_id AS "entityId", action, title, created_at AS "createdAt"
    FROM the_plan.world_activity_log t WHERE t.area_id = $1
      OR (t.entity = 'goals' AND EXISTS (SELECT 1 FROM the_plan.goal_areas m WHERE m.goal_id = t.entity_id AND m.area_id = $1))
      OR (t.entity = 'projects' AND EXISTS (SELECT 1 FROM the_plan.project_areas m WHERE m.project_id = t.entity_id AND m.area_id = $1))
    ORDER BY t.created_at DESC, t.id LIMIT 40`, [area]);
  return result.rows;
}

export async function getWorld(db: Queryable, area: AreaId): Promise<WorldDetail> {
  const [info, goals, projects, topics, resources, records, milestones, history] = await Promise.all([
    getArea(db, area),
    listWorldItems(db, area, "goals"),
    listWorldItems(db, area, "projects"),
    listWorldItems(db, area, "topics"),
    listWorldItems(db, area, "resources"),
    listWorldItems(db, area, "records"),
    listWorldItems(db, area, "milestones"),
    worldHistory(db, area),
  ]);
  return { area: info, goals, projects, topics, resources, records, milestones, history, recordKinds: recordKinds(area) };
}

const searchAreas: Record<WorldEntity, string> = {
  goals: "(SELECT min(m.area_id) FROM the_plan.goal_areas m WHERE m.goal_id = t.id)",
  projects: "(SELECT min(m.area_id) FROM the_plan.project_areas m WHERE m.project_id = t.id)",
  topics: "t.area_id",
  resources: "t.area_id",
  records: "t.area_id",
  milestones: `COALESCE((SELECT min(m.area_id) FROM the_plan.goal_areas m WHERE m.goal_id = t.goal_id),
    (SELECT min(m.area_id) FROM the_plan.project_areas m WHERE m.project_id = t.project_id))`,
};

export async function searchWorlds(db: Queryable, query: string) {
  const unions = worldEntities.map((entity) => {
    const text = entity === "records" ? ", t.body_text, t.subject" : entity === "resources" ? ", t.url" : "";
    return `SELECT t.id, '${entity}' AS entity, ${searchAreas[entity]} AS "areaId", t.title, t.updated_at
      FROM the_plan.${entityConfig[entity].table} t WHERE t.archived_at IS NULL
      AND strpos(lower(concat_ws(' ', t.title, t.description, t.notes${text})), lower($1)) > 0`;
  });
  const result = await db.query<WorldSearchResult>(`SELECT id, entity, "areaId", title FROM (${unions.join(" UNION ALL ")}) s
    WHERE s."areaId" IS NOT NULL ORDER BY s.updated_at DESC, s.id LIMIT 80`, [query]);
  return result.rows;
}

async function validateLink(db: Queryable, area: AreaId, entity: WorldEntity, id: string) {
  const { table, scope } = entityConfig[entity];
  const result = await db.query(`SELECT t.id FROM the_plan.${table} t
    WHERE (${scope}) AND t.id = $2 AND t.archived_at IS NULL`, [area, id]);
  if (result.rowCount !== 1) throw new WorldError(400, "Il contenuto collegato deve essere disponibile nell'area corrente.");
}

const maxTopicDepth = 12;

async function validateTopicParent(db: Queryable, area: AreaId, id: string | undefined, parentId: string) {
  await validateLink(db, area, "topics", parentId);
  if (id === parentId) throw new WorldError(400, "Un argomento non può essere il proprio genitore.");
  const result = await db.query<{ cycle: boolean; depth: number }>(`WITH RECURSIVE ancestors AS (
      SELECT id, parent_id, 1 AS depth FROM the_plan.topics WHERE id = $1
      UNION ALL
      SELECT t.id, t.parent_id, a.depth + 1 FROM ancestors a JOIN the_plan.topics t ON t.id = a.parent_id
        WHERE a.depth <= ${maxTopicDepth}
    ), descendants AS (
      SELECT id, 1 AS depth FROM the_plan.topics WHERE id = $2
      UNION ALL
      SELECT t.id, d.depth + 1 FROM descendants d JOIN the_plan.topics t ON t.parent_id = d.id
        WHERE d.depth <= ${maxTopicDepth}
    )
    SELECT EXISTS (SELECT 1 FROM ancestors WHERE id = $2) AS cycle,
      (SELECT max(depth) FROM ancestors) + COALESCE((SELECT max(depth) FROM descendants), 1) AS depth`, [parentId, id ?? null]);
  const graph = result.rows[0];
  if (!graph) throw new WorldError(404, "Argomento genitore non trovato.");
  if (graph.cycle) throw new WorldError(400, "La gerarchia degli argomenti conterrebbe un ciclo.");
  if (graph.depth > maxTopicDepth) throw new WorldError(400, "La gerarchia degli argomenti supera la profondità consentita.");
}

async function validateReferences(
  db: Queryable, area: AreaId, entity: WorldEntity, mutation: WorldMutation, id?: string, current?: WorldDetail["projects"][number] | WorldDetail["milestones"][number],
) {
  const columns = mutation.columns;
  for (const [field, linkedEntity] of [
    ["topic_id", "topics"], ["project_id", "projects"], ["goal_id", "goals"], ["record_id", "records"],
  ] as const) {
    const target = columns[field];
    if (typeof target === "string") await validateLink(db, area, linkedEntity, target);
  }
  if (entity === "topics" && typeof columns.parent_id === "string") await validateTopicParent(db, area, id, columns.parent_id);
  if (entity === "records" && typeof columns.kind === "string" && !recordKinds(area).some((kind) => kind.id === columns.kind)) {
    throw new WorldError(400, "Questa sezione non appartiene all'area selezionata.");
  }

  if (entity === "projects") {
    const previous = current as WorldDetail["projects"][number] | undefined;
    const start = "start_date" in columns ? columns.start_date : previous?.startDate;
    const target = "target_date" in columns ? columns.target_date : previous?.targetDate;
    if (typeof start === "string" && typeof target === "string" && target < start) {
      throw new WorldError(400, "La data obiettivo deve essere uguale o successiva all'inizio.");
    }
  }

  if (entity === "milestones") {
    const previous = current as WorldDetail["milestones"][number] | undefined;
    const project = "project_id" in columns ? columns.project_id : previous?.projectId;
    const goal = "goal_id" in columns ? columns.goal_id : previous?.goalId;
    if (Boolean(project) === Boolean(goal)) throw new WorldError(400, "Collega la milestone a un progetto oppure a un obiettivo.");
  }

  if (mutation.lists.goalIds?.length) {
    const result = await db.query(`SELECT g.id FROM the_plan.goals g
      WHERE g.id = ANY($1::uuid[]) AND g.archived_at IS NULL
      AND EXISTS (SELECT 1 FROM the_plan.goal_areas m WHERE m.goal_id = g.id AND m.area_id = ANY($2::text[]))`,
    [mutation.lists.goalIds, mutation.lists.areaIds ?? [area]]);
    if (result.rowCount !== mutation.lists.goalIds.length) throw new WorldError(400, "Uno degli obiettivi non è disponibile nelle aree selezionate.");
  }

  if (mutation.lists.taskIds?.length) {
    const result = await db.query("SELECT id FROM the_plan.tasks WHERE id = ANY($1::uuid[]) AND deleted_at IS NULL", [mutation.lists.taskIds]);
    if (result.rowCount !== mutation.lists.taskIds.length) throw new WorldError(400, "Uno dei task collegati non è disponibile.");
  }
}

async function replaceLinks(db: Queryable, entity: WorldEntity, id: string, lists: WorldMutation["lists"]) {
  const joins = [];

  if (entity === "goals") joins.push(["goal_areas", "goal_id", "area_id", "text", lists.areaIds] as const);
  if (entity === "projects") {
    joins.push(["project_areas", "project_id", "area_id", "text", lists.areaIds] as const);
    joins.push(["project_goals", "project_id", "goal_id", "uuid", lists.goalIds] as const);
  }
  if (entity === "records") joins.push(["area_record_tasks", "record_id", "task_id", "uuid", lists.taskIds] as const);
  if (entity === "resources") joins.push(["task_resources", "resource_id", "task_id", "uuid", lists.taskIds] as const);

  for (const [table, parent, child, type, ids] of joins) {
    if (!ids) continue;
    await db.query(`DELETE FROM the_plan.${table} WHERE ${parent} = $1 AND NOT (${child} = ANY($2::${type}[]))`, [id, ids]);
    if (ids.length > 0) {
      await db.query(`INSERT INTO the_plan.${table} (${parent}, ${child}) SELECT $1, unnest($2::${type}[]) ON CONFLICT DO NOTHING`, [id, ids]);
    }
  }
}

// pg returns timestamptz as Date; clients compare the same millisecond value sent to them as JSON.
function storedTime(value: unknown) {
  return value instanceof Date ? value.getTime() : Date.parse(String(value));
}

export async function mutateWorldItem(pool: Pool, area: AreaId, entity: WorldEntity, mutation: WorldMutation, requestedId?: string) {
  const client = await pool.connect();
  let failure: unknown;
  try {
    await client.query("BEGIN");
    const row = await mutateWorldItemWith(client, area, entity, mutation, requestedId);
    await client.query("COMMIT");
    return row;
  } catch (error) {
    failure = error;
    await safeRollback(client);
    throw error;
  } finally {
    safeRelease(client, failure);
  }
}

/** Same mutation in a transaction owned by the caller (Sprint 06.5 · strategic proposals create projects and milestones). */
export async function mutateWorldItemWith(client: PoolClient, area: AreaId, entity: WorldEntity, mutation: WorldMutation, requestedId?: string) {
  const { columns, archived, lists } = mutation;
  const { table, scope } = entityConfig[entity];
  {
    // Serialize topic graph mutations so concurrent reparenting cannot create cycles.
    await client.query("SELECT pg_advisory_xact_lock(309317812)");
    await getArea(client, area);
    const currentProject = requestedId && entity === "projects" ? await getWorldItem(client, area, "projects", requestedId) : undefined;
    const currentMilestone = requestedId && entity === "milestones" ? await getWorldItem(client, area, "milestones", requestedId) : undefined;
    const effectiveMutation = currentProject && lists.goalIds && !lists.areaIds
      ? { ...mutation, lists: { ...lists, areaIds: currentProject.areaIds } } : mutation;
    await validateReferences(client, area, entity, effectiveMutation, requestedId, currentProject ?? currentMilestone);

    let id: string;
    let event: WorldHistory["action"];
    if (requestedId) {
      const current = await getWorldItem(client, area, entity, requestedId);
      // The advisory lock above serializes world writes, so this check cannot race the UPDATE.
      if (mutation.expectedUpdatedAt !== undefined &&
          storedTime((current as { updatedAt: unknown }).updatedAt) !== Date.parse(mutation.expectedUpdatedAt)) {
        throw new WorldError(409, "Questo contenuto è stato modificato altrove dopo che l'hai aperto. Le tue modifiche non sono state salvate.");
      }
      const entries = Object.entries(columns);
      const assignments = entries.map(([column], index) => `${column} = $${index + 3}`);
      if (archived !== undefined) assignments.push(archived ? "archived_at = COALESCE(archived_at, now())" : "archived_at = NULL");
      assignments.push("updated_at = now()");
      const result = await client.query(`UPDATE the_plan.${table} t SET ${assignments.join(", ")} WHERE (${scope}) AND t.id = $2`,
        [area, requestedId, ...entries.map(([, value]) => value)]);
      if (result.rowCount !== 1) throw new WorldError(404, "Contenuto non trovato in quest'area.");
      id = requestedId;
      event = archived === true && !current.archivedAt ? "ARCHIVED" : archived === false && current.archivedAt ? "RESTORED" : "UPDATED";
    } else {
      const payload = scope === ownScope ? { ...columns, area_id: area } : columns;
      const entries = Object.entries(payload);
      const values = entries.map(([, value]) => value);
      const result = await client.query<{ id: string }>(
        `INSERT INTO the_plan.${table} (${entries.map(([key]) => key).join(", ")})
          VALUES (${values.map((_, index) => "$" + (index + 1)).join(", ")}) RETURNING id`, values,
      );
      const inserted = result.rows[0];
      if (!inserted) throw new Error("Contenuto non creato.");
      id = inserted.id;
      event = "CREATED";
    }
    await replaceLinks(client, entity, id, lists);
    const row = await getWorldItem(client, area, entity, id);
    await client.query(`INSERT INTO the_plan.world_activity_log (area_id, entity, entity_id, action, title) VALUES ($1, $2, $3, $4, $5)`,
      [area, entity, id, event, row.title]);
    return row;
  }
}
