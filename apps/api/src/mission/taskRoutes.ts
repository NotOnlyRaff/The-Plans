import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import type { Pool } from "pg";
import { MissionError, missionFailure, missionTransaction, writeAudit, type Queryable } from "./db.js";
import { areaStats, dependenciesToken, dependencyIssues, globalStats, listTasks, taskDetail } from "./taskRead.js";
import { assertDependencyOutsideHierarchy, assertLiveTask, completeTaskBranch, createTask, createTaskRecord, reorderChildren, toggleTrash, updateTask } from "./taskWrite.js";
import { areaIds, boolValue, choice, intValue, invalid, objectValue, stringValue, uuidValue } from "./validation.js";

type Request = FastifyRequest<{ Params: { id: string; item: string }; Querystring: Record<string, unknown> }>;

const checklistColumns = `id,text,sort_order as "sortOrder",completed_at as "completedAt",promoted_task_id as "promotedTaskId",version`;

/** Sprint 03.4.3 · optional expected version from the query string (`?version=`) or the body. */
function expected(value: unknown) {
  return value === undefined || value === null || value === "" ? undefined : intValue(Number(value), "versione", 1, 2147483647);
}

/**
 * Sprint 03.4.3 · a checklist change carries the item version it was made on. A different stored version, or an item
 * that no longer exists, is a 409 with the stored item, so the client can show the conflict panel.
 */
async function assertChecklistVersion(db: Queryable, task: string, item: string, version: number | undefined) {
  if (version === undefined) return;
  const { rows } = await db.query<{ version: number }>(`select ${checklistColumns} from the_plan.task_checklist_items where task_id=$1 and id=$2`, [task, item]);
  if (!rows[0]) throw new MissionError(409, "La voce della checklist è stata rimossa altrove.", { code: "VERSION", current: null });
  if (rows[0].version !== version) throw new MissionError(409, "La voce della checklist è stata modificata altrove. La tua modifica non è stata salvata.", { code: "VERSION", current: rows[0] });
}

/**
 * Sprint 03.4.3 · dependency changes carry the token of the mission whose panel shows them (`?for=<id>&token=`).
 * Another change to its dependencies in the meantime is a 409 and nothing is written.
 */
async function assertDependenciesToken(db: Queryable, query: Record<string, unknown>, ids: readonly string[]) {
  if (query.token === undefined) return;
  const owner = uuidValue(query.for ?? ids[0]);
  if (!ids.includes(owner)) invalid("La missione di riferimento non fa parte del collegamento.");
  const token = stringValue(query.token, "versione delle dipendenze", 64);
  const current = await dependenciesToken(db, owner);
  if (current !== token) throw new MissionError(409, "Le dipendenze di questa missione sono cambiate altrove. La tua modifica non è stata salvata.", { code: "VERSION", current });
}

/** Sprint 05.3 · aggiunta di un prerequisito in una transazione già aperta (stesse regole della rotta, riusata dal Proposal Engine). */
export async function addDependencyRecord(db: Queryable, id: string, dependency: string, query: Record<string, unknown> = {}, origin?: string) {
  await assertLiveTask(db, id);
  await assertLiveTask(db, dependency);
  if (id === dependency) invalid("Un'attività non può dipendere da sé stessa.");
  await assertDependenciesToken(db, query, [id, dependency]);
  await assertDependencyOutsideHierarchy(db, id, dependency);
  const cycle = await db.query(`with recursive chain as (
    select dependency_id from the_plan.task_dependencies where task_id=$2
    union select d.dependency_id from chain c join the_plan.task_dependencies d on d.task_id=c.dependency_id
  ) select 1 from chain where dependency_id=$1 limit 1`, [id, dependency]);
  if (cycle.rowCount) invalid("Il collegamento creerebbe un ciclo di dipendenze.");
  const result = await db.query("insert into the_plan.task_dependencies(task_id,dependency_id) values($1,$2) on conflict do nothing", [id, dependency]);
  if (result.rowCount) await writeAudit(db, id, "DEPENDENCY_ADDED", { dependency }, origin);
  return Boolean(result.rowCount);
}

/** Sprint 05.3 · nuova voce di checklist in una transazione già aperta. */
export async function addChecklistRecord(db: Queryable, id: string, text: string, origin?: string) {
  await assertLiveTask(db, id);
  const { rows } = await db.query<{ id: string }>(`insert into the_plan.task_checklist_items (task_id,text,sort_order)
    select $1,$2,coalesce(max(sort_order),0)+1 from the_plan.task_checklist_items where task_id=$1 returning id`, [id, text]);
  await writeAudit(db, id, "CHECKLIST_ADDED", {}, origin);
  return rows[0]!;
}

export function registerTaskRoutes(app: FastifyInstance, pool: Pool) {
  function route(method: "GET" | "POST" | "PATCH" | "DELETE" | "PUT", url: string, handler: (request: Request, reply: FastifyReply) => Promise<unknown>) {
    app.route({ method, url, async handler(request: Request, reply) {
      try { return await handler(request, reply); }
      catch (error) { return missionFailure(reply, error); }
    } });
  }

  route("GET", "/tasks", ({ query }) => listTasks(pool, query));
  route("POST", "/tasks", async ({ body }, reply) => reply.code(201).send(await createTask(pool, body)));
  route("GET", "/tasks/:id", ({ params }) => taskDetail(pool, uuidValue(params.id)));
  route("GET", "/tasks/:id/tree", async ({ params, query }) => {
    const id = uuidValue(params.id);
    const limit = intValue(Number(query.limit ?? 1000), "limite", 1, 1000);
    const offset = intValue(Number(query.offset ?? 0), "offset", 0, Number.MAX_SAFE_INTEGER);
    const { rows } = await pool.query(`with recursive branch as (
      select id,parent_id,title,status,priority,sort_order,deleted_at,version,0 as depth from the_plan.tasks where id=$1
      union all
      select t.id,t.parent_id,t.title,t.status,t.priority,t.sort_order,t.deleted_at,t.version,b.depth+1
      from the_plan.tasks t join branch b on t.parent_id=b.id where b.depth<12
    ) select id,parent_id as "parentId",title,status,priority,sort_order as "sortOrder",depth,version
      from branch where deleted_at is null order by depth,sort_order,title,id limit $2 offset $3`, [id, limit, offset]);
    if (!rows.length && !offset) throw new MissionError(404, "Missione non trovata.");
    return rows;
  });
  route("PATCH", "/tasks/:id", ({ params, body }) => updateTask(pool, uuidValue(params.id), body));
  route("PUT", "/tasks/:id/children/order", ({ params, body }) => reorderChildren(pool, uuidValue(params.id), body));
  route("POST", "/tasks/:id/complete", ({ params, body }) => completeTaskBranch(pool, uuidValue(params.id), body));
  route("DELETE", "/tasks/:id", ({ params, query }) => toggleTrash(pool, uuidValue(params.id), true,
    query.scope === undefined ? undefined : choice(query.scope, ["only", "branch"] as const, "ambito")));
  route("POST", "/tasks/:id/restore", ({ params, query }) => toggleTrash(pool, uuidValue(params.id), false,
    query.scope === undefined ? undefined : choice(query.scope, ["only", "branch"] as const, "ambito")));
  route("GET", "/tasks/dependency-issues", () => dependencyIssues(pool));
  route("GET", "/areas/stats", () => areaStats(pool));
  route("GET", "/tasks/stats", () => globalStats(pool));
  route("GET", "/tasks/preview", async ({ query }) => {
    const state = choice(query.state, ["active", "completed"] as const, "stato anteprima");
    return listTasks(pool, { [state]: true, order: state === "active" ? "importanza" : "recente", limit: 3 });
  });
  route("GET", "/areas/:id/preview", async ({ params }) => listTasks(pool, {
    areaId: choice(params.id, areaIds, "area"), order: "importanza", limit: 3, active: true,
  }));
  route("GET", "/areas/:id/stats", async ({ params }) => {
    const area = choice(params.id, areaIds, "area");
    const stats = (await areaStats(pool))[area];
    if (!stats) throw new MissionError(404, "Area non trovata.");
    return stats;
  });

  route("POST", "/tasks/:id/checklist", async ({ params, body }, reply) => {
    const id = uuidValue(params.id);
    const input = objectValue(body);
    const text = stringValue(input.text, "voce checklist", 500, true);
    const result = await missionTransaction(pool, (db) => addChecklistRecord(db, id, text));
    return reply.code(201).send(result);
  });

  route("PATCH", "/tasks/:id/checklist/:item", async ({ params, body }, reply) => {
    const id = uuidValue(params.id);
    const item = uuidValue(params.item);
    const input = objectValue(body);
    const completed = input.completed === undefined ? null : boolValue(input.completed, "completamento");
    const text = input.text === undefined ? null : stringValue(input.text, "voce checklist", 500, true);
    const sortOrder = input.sortOrder === undefined ? null : intValue(input.sortOrder, "ordine", 0, 1000000);
    const version = expected(input.version);
    const updated = await missionTransaction(pool, async (db) => {
      await assertLiveTask(db, id);
      await assertChecklistVersion(db, id, item, version);
      const result = await db.query(`update the_plan.task_checklist_items set text=coalesce($3,text),sort_order=coalesce($4,sort_order),
        completed_at=case when $5::boolean then coalesce(completed_at,now()) when $5=false then null else completed_at end,
        version=version+1
        where id=$2 and task_id=$1 and promoted_task_id is null returning ${checklistColumns}`, [id, item, text, sortOrder, completed]);
      if (!result.rowCount) throw new MissionError(404, "Voce checklist modificabile non trovata.");
      await writeAudit(db, id, "CHECKLIST_UPDATED");
      return result.rows[0];
    });
    return reply.send(updated);
  });

  route("DELETE", "/tasks/:id/checklist/:item", async ({ params, query }, reply) => {
    const id = uuidValue(params.id);
    await missionTransaction(pool, async (db) => {
      await assertLiveTask(db, id);
      await assertChecklistVersion(db, id, uuidValue(params.item), expected(query.version));
      const result = await db.query("delete from the_plan.task_checklist_items where task_id=$1 and id=$2", [id, uuidValue(params.item)]);
      if (result.rowCount) await writeAudit(db, id, "CHECKLIST_REMOVED");
    });
    return reply.code(204).send();
  });

  route("POST", "/tasks/:id/checklist/:item/promote", async ({ params, query }, reply) => {
    const id = uuidValue(params.id);
    const itemId = uuidValue(params.item);
    const task = await missionTransaction(pool, async (db) => {
      const parent = await assertLiveTask(db, id);
      await assertChecklistVersion(db, id, itemId, expected(query.version));
      const { rows } = await db.query<{ text: string; promoted_task_id: string | null }>(
        "select text,promoted_task_id from the_plan.task_checklist_items where task_id=$1 and id=$2", [id, itemId]);
      if (!rows[0]) throw new MissionError(404, "Voce checklist non trovata.");
      if (rows[0].promoted_task_id) throw new MissionError(409, "La voce è già collegata a un sottotask.");
      if (rows[0].text.length > 200) invalid("Riduci il testo della voce a 200 caratteri per convertirla in un titolo.");
      const child = await createTaskRecord(db, {
        parentId: id, title: rows[0].text, areaId: parent.areaId, projectId: parent.projectId, goalId: parent.goalId, topicId: parent.topicId,
      });
      await db.query("update the_plan.task_checklist_items set promoted_task_id=$2,version=version+1 where id=$1", [itemId, child.id]);
      await writeAudit(db, id, "CHECKLIST_PROMOTED", { childId: child.id });
      return child;
    });
    return reply.code(201).send(task);
  });

  route("PUT", "/tasks/:id/dependencies/:item", async ({ params, query }, reply) => {
    const id = uuidValue(params.id);
    const dependency = uuidValue(params.item);
    await missionTransaction(pool, (db) => addDependencyRecord(db, id, dependency, query));
    return reply.code(204).send();
  });

  route("DELETE", "/tasks/:id/dependencies/:item", async ({ params, query }, reply) => {
    const id = uuidValue(params.id);
    const dependency = uuidValue(params.item);
    await missionTransaction(pool, async (db) => {
      await assertLiveTask(db, id);
      await assertDependenciesToken(db, query, [id, dependency]);
      const result = await db.query("delete from the_plan.task_dependencies where task_id=$1 and dependency_id=$2", [id, dependency]);
      if (result.rowCount) await writeAudit(db, id, "DEPENDENCY_REMOVED", { dependency });
    });
    return reply.code(204).send();
  });
}
