
import { createHash } from "node:crypto";
import type { Pool } from "pg";
import type { ImpactAnalysis, ImpactEdge, ImpactEntity, ImpactHypotheses, ImpactSnapshot } from "../../../../packages/contracts/strategy/strategic-impact.js";
import { readHorizon } from "../strategic/horizon.js";
import { choice, date, invalid, object, text } from "../strategic/validation.js";
import { integer, list, optionalText, uuid } from "./validation.js";

export function readImpact(value: unknown, timeCount: number, economicCount: number): ImpactHypotheses {
  const raw = object(value);
  const changes = list<ImpactHypotheses["changes"][number]>(raw.changes, 60, (item) => {
    const row = object(item);
    const kind = choice(row.kind, ["introduce", "suspend", "reschedule", "priority", "resource", "relate", "unrelate"]);
    if (kind === "relate" || kind === "unrelate") {
      const from = uuid(row.from), to = uuid(row.to);
      if (from === to) invalid("Una relazione richiede due entità distinte.");
      return { kind, from, to, relation: choice(row.relation, ["dependency", "synergy", "conflict", "shared-resource", "consequence"]), detail: optionalText(row.detail) };
    }
    const id = uuid(row.id);
    if (kind === "introduce") return { kind, id, entityKind: choice(row.entityKind, ["goal", "project", "milestone", "task"]),
      title: text(row.title, 160, true), targetDate: row.targetDate == null ? null : date(row.targetDate) };
    if (kind === "reschedule") return { kind, id, targetDate: row.targetDate == null ? null : date(row.targetDate) };
    if (kind === "suspend") return { kind, id };
    return { kind, id, value: text(row.value, 500, true) };
  });
  const links = list(raw.links, 60, (item) => {
    const row = object(item);
    const from = choice(row.from, ["time", "economy"]);
    return { from, change: integer(row.change, 0, (from === "time" ? timeCount : economicCount) - 1),
      strategyChange: integer(row.strategyChange, 0, changes.length - 1), explanation: text(row.explanation, 500, true) };
  });
  return { changes, links };
}

export async function captureImpactSnapshot(pool: Pool): Promise<ImpactSnapshot> {
  const client = await pool.connect();
  try {
    await client.query("begin isolation level repeatable read read only");
    const horizon = await readHorizon(client, 4000);
    const { rows: tasks } = await client.query<ImpactEntity & { parentIds: string[] }>(`
      select id,'task' as kind,title,coalesce(due_on,(due_at at time zone 'Europe/Rome')::date)::text as "targetDate",
        status,priority,estimated_minutes as minutes,version::text as revision,
        array_remove(array[parent_id,project_id,goal_id],null) as "parentIds"
      from the_plan.tasks where deleted_at is null order by id limit 1501`);
    const nodes: ImpactEntity[] = [
      ...horizon.entities.map(({ id, kind, title, targetDate, status, revision }) => ({ id, kind, title, targetDate, status, revision, minutes: null, priority: null })),
      ...tasks.slice(0, 1500).map(({ id, kind, title, targetDate, status, priority, revision, minutes }) => ({ id, kind, title, targetDate, status, priority, revision, minutes })),
    ].sort((a, b) => a.id.localeCompare(b.id));
    const ids = new Set(nodes.map((node) => node.id));
    const edges: ImpactEdge[] = [
      ...horizon.relations.map((edge) => ({ from: edge.from, to: edge.to, kind: edge.kind, source: "canonical" as const, detail: edge.note || "Relazione fra obiettivi" })),
      ...[...horizon.entities, ...tasks.slice(0, 1500)].flatMap((node) => node.parentIds.filter((parent) => ids.has(parent)).map((from) => ({
        from, to: node.id, kind: "membership" as const, source: "canonical" as const, detail: "Appartenenza",
      }))),
    ];
    const taskIds = tasks.slice(0, 1500).map((task) => task.id);
    const { rows: dependencies } = await client.query<ImpactEdge>(`
      select dependency_id as "from",task_id as "to",'dependency' as kind,'canonical' as source,'Prerequisito missione' as detail
      from the_plan.task_dependencies where task_id=any($1) and dependency_id=any($1)
      order by dependency_id,task_id limit 5001`, [taskIds]);
    const { rows: resources } = await client.query<{ title: string; users: string[] }>(`
      select r.title, array_agg(distinct owners.id order by owners.id) as users
      from the_plan.resources r cross join lateral (
        select task_id as id from the_plan.task_resources where resource_id=r.id
        union select r.project_id union select r.goal_id
      ) owners where r.archived_at is null and owners.id=any($1::uuid[])
      group by r.id,r.title having count(distinct owners.id)>1 order by r.id limit 501`, [[...ids]]);
    edges.push(...dependencies.slice(0, 5000));
    // A chain represents a shared resource once per participant and avoids a quadratic clique.
    const resourceEdgeCount = resources.slice(0, 500).reduce((sum, item) => sum + item.users.length - 1, 0);
    let remaining = 5000;
    for (const resource of resources.slice(0, 500)) {
      if (!remaining) break;
      const users = resource.users.slice(1, remaining + 1);
      users.forEach((to, index) => edges.push({ from: resource.users[index]!, to, kind: "shared-resource", source: "canonical", detail: resource.title }));
      remaining -= users.length;
    }
    edges.sort((a, b) => (a.from + a.to + a.kind + a.detail).localeCompare(b.from + b.to + b.kind + b.detail));
    const partial = horizon.hasMore || tasks.length > 1500 || dependencies.length > 5000 || resources.length > 500 || resourceEdgeCount > 5000;
    await client.query("commit");
    const fingerprint = createHash("sha256").update(JSON.stringify({ nodes, edges, partial }, (_key, value: unknown) =>
      value && typeof value === "object" && !Array.isArray(value)
        ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b))) : value)).digest("hex");
    return { version: 1, capturedAt: new Date().toISOString(), fingerprint, nodes, edges, partial };
  } catch (error) {
    await client.query("rollback").catch(() => undefined);
    throw error;
  } finally { client.release(); }
}

export function evaluateImpact(snapshot: ImpactSnapshot, input: ImpactHypotheses): ImpactAnalysis {
  const nodes = new Map(snapshot.nodes.map((node) => [node.id, { ...node }]));
  const edges = [...snapshot.edges];
  const direct = new Map<string, ImpactHypotheses["changes"]>();
  const unresolved = new Set<string>();
  const warnings: string[] = snapshot.partial ? ["La fotografia è parziale. Le conseguenze fuori dal perimetro restano sconosciute."] : [];
  function mark(id: string, change: ImpactHypotheses["changes"][number]) {
    const changes = direct.get(id) ?? [];
    changes.push(change);
    direct.set(id, changes);
  }
  for (const change of input.changes) if (change.kind === "introduce") {
    if (nodes.has(change.id)) invalid("Una nuova entità usa un identificativo già esistente.");
    nodes.set(change.id, { id: change.id, kind: change.entityKind, title: change.title, targetDate: change.targetDate,
      status: "HYPOTHETICAL", priority: null, minutes: null, revision: null });
    mark(change.id, change);
  }
  for (const change of input.changes) {
    if (change.kind === "introduce") continue;
    if ("relation" in change) {
      if (!nodes.has(change.from)) unresolved.add(change.from);
      if (!nodes.has(change.to)) unresolved.add(change.to);
      if (nodes.has(change.from) && nodes.has(change.to)) {
        const index = edges.findIndex((edge) => edge.from === change.from && edge.to === change.to && edge.kind === change.relation
          && (change.kind === "relate" || !change.detail || edge.detail === change.detail));
        if (change.kind === "relate" && index >= 0) {
          warnings.push("Una relazione proposta esiste già nella fotografia o nello scenario.");
          continue;
        }
        if (change.kind === "unrelate") {
          if (index < 0) { warnings.push("Una relazione da rimuovere non è presente nel perimetro simulato."); continue; }
          edges.splice(index, 1);
        } else edges.push({ from: change.from, to: change.to, kind: change.relation, detail: change.detail, source: "hypothesis" });
        mark(change.from, change);
        mark(change.to, change);
      }
      continue;
    }
    const entity = nodes.get(change.id);
    if (!entity) { unresolved.add(change.id); continue; }
    mark(change.id, change);
    if (change.kind === "suspend") entity.status = "SUSPENDED";
    if (change.kind === "priority") entity.priority = change.value;
    if (change.kind === "reschedule") entity.targetDate = change.targetDate;
  }
  const graph = new Map<string, string[]>();
  const degrees = new Map([...nodes.keys()].map((id) => [id, 0]));
  for (const edge of edges) if (edge.kind === "dependency") {
    graph.set(edge.from, [...(graph.get(edge.from) ?? []), edge.to]);
    degrees.set(edge.to, degrees.get(edge.to)! + 1);
  }
  const ordered = [...degrees].filter(([, degree]) => degree === 0).map(([id]) => id);
  for (const id of ordered) for (const next of graph.get(id) ?? []) {
    const remaining = degrees.get(next)! - 1;
    degrees.set(next, remaining);
    if (remaining === 0) ordered.push(next);
  }
  const cycleBlocked = [...degrees].filter(([, degree]) => degree > 0).map(([id]) => id);
  if (cycleBlocked.length) warnings.push("Sono presenti cicli. La precedenza nei rami coinvolti o a valle non è determinabile.");
  const baseline = new Map(snapshot.nodes.map((node) => [node.id, node]));
  const indirect = new Map<string, ImpactAnalysis["indirect"][number]>();
  for (const [source, changes] of direct) {
    const queue = [source];
    const parents = new Map<string, string | null>([[source, null]]);
    const suspended = changes.some((change) => change.kind === "suspend");
    const rescheduled = changes.some((change) => change.kind === "reschedule");
    if (!suspended && !rescheduled && !changes.some((change) => change.kind === "relate" && change.relation === "dependency")) continue;
    for (const entry of queue) for (const next of graph.get(entry) ?? []) if (!parents.has(next)) {
      parents.set(next, entry);
      queue.push(next);
      const entity = nodes.get(next)!;
      const previous = indirect.get(next);
      const date = nodes.get(source)?.targetDate;
      const oldDate = baseline.get(source)?.targetDate;
      const delayed = Boolean(rescheduled && date && entity.targetDate && date > entity.targetDate && (!oldDate || oldDate <= entity.targetDate));
      if (!previous || suspended && !previous.suspendedPrerequisite || delayed && !previous.delayedPrerequisite) {
        const path = [next];
        let parent = parents.get(next);
        while (parent && path.length < 20) { path.push(parent); parent = parents.get(parent); }
        indirect.set(next, { entity, path: path.reverse(), ...(parent ? { pathTruncated: true } : {}),
          suspendedPrerequisite: suspended, delayedPrerequisite: delayed });
      }
    }
  }
  if (unresolved.size) warnings.push("Alcuni riferimenti non sono presenti nella fotografia.");
  if (direct.size) warnings.push("Risorse dichiarate, sinergie, conflitti e appartenenze sono evidenze qualitative. Le date non vengono riprogrammate.");
  return { version: 1, snapshot, input, edges,
    direct: [...direct].map(([id, changes]) => ({ entity: nodes.get(id)!, changes })),
    indirect: [...indirect.values()], unresolved: [...unresolved], cycleBlocked, warnings };
}
