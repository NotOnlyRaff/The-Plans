import type { AcademyCurriculum, AcademyLink, AcademyPage, AcademyPageSummary, AcademySearchHit, AcademyTopic } from "@the-plan/contracts/world-academy";
import type { PoolClient } from "pg";
import { MissionError, type Queryable } from "../../mission/db.js";
import { mutateWorldItemWith } from "../../mission/worldStore.js";
import { parseDocument, plainText, referencedFiles, referencedResources } from "./blocks.js";
import {
  type Actor, AREA, assertSubject, assertTopic, canonical, changes, choice, expected, history, insertRow, intValue, invalid, lockRow, objectValue, optUrl, optUuid, text, updateRow, uuidValue, omit } from "./common.js";

/**
 * Sprint 07 · Knowledge architecture. Topics are the canonical Sprint 03 `topics` of the `universita` area (cycle and depth checks,
 * activity log and area page included): THE ACADEMY adds subject, order and an optional learning state. A topic is never turned
 * into a mission automatically: missions link to it through the canonical `tasks.topic_id`.
 */
export const learningStates = ["to_study", "studying", "read", "understood", "applied", "to_review", "verified"] as const;
export const pageKinds = ["notes", "summary", "lesson", "outline", "definitions", "other"] as const;
export const pageProvenance = ["personal", "official", "teacher", "import"] as const;

// ── Topics ──────────────────────────────────────────────────────────────────
const topicColumns = `t.id,a.subject_id as "subjectId",t.parent_id as "parentId",t.title,coalesce(t.description,'') as description,a.position,
  a.learning_state as "learningState",a.state_updated_at as "stateUpdatedAt",t.archived_at as "archivedAt",t.updated_at as "updatedAt",a.version,
  json_build_object(
    'pages',(select count(*)::int from the_plan.academy_page_topics pt join the_plan.academy_pages p on p.id=pt.page_id where pt.topic_id=t.id and p.archived_at is null),
    'resources',(select count(*)::int from the_plan.academy_resource_topics rt join the_plan.resources r on r.id=rt.resource_id where rt.topic_id=t.id and r.archived_at is null),
    'exercises',(select count(*)::int from the_plan.academy_exercises e where e.topic_id=t.id and e.archived_at is null),
    'flashcards',(select count(*)::int from the_plan.academy_flashcards f where f.topic_id=t.id and f.archived_at is null),
    'missions',(select count(*)::int from the_plan.tasks k where k.topic_id=t.id and k.deleted_at is null)) as counts`;

export async function listTopics(db: Queryable, subjectId: string, archived = false): Promise<AcademyTopic[]> {
  return (await db.query(`select ${topicColumns} from the_plan.academy_topics a join the_plan.topics t on t.id=a.topic_id
    where a.subject_id=$1 and (t.archived_at is null) <> $2 order by a.position,t.created_at`, [uuidValue(subjectId), archived])).rows;
}

export async function topicDetail(db: Queryable, id: string): Promise<AcademyTopic & { missions: { id: string; title: string; status: string; dueOn: string | null }[] }> {
  const row = (await db.query(`select ${topicColumns} from the_plan.academy_topics a join the_plan.topics t on t.id=a.topic_id where t.id=$1`, [uuidValue(id)])).rows[0];
  if (!row) throw new MissionError(404, "Argomento non trovato.");
  const missions = (await db.query(`select id,title,status,due_on::text as "dueOn" from the_plan.tasks where topic_id=$1 and deleted_at is null order by created_at`, [id])).rows;
  return { ...row, missions };
}

async function siblingsEnd(db: Queryable, subjectId: string, parentId: string | null) {
  return (await db.query<{ n: number }>(`select coalesce(max(a.position),0)+1 as n from the_plan.academy_topics a join the_plan.topics t on t.id=a.topic_id
    where a.subject_id=$1 and t.parent_id is not distinct from $2`, [subjectId, parentId])).rows[0]!.n;
}

export async function createTopic(db: Queryable, raw: { subjectId: unknown; title: unknown; description?: unknown; parentId?: unknown }, actor: Actor = "owner") {
  const subjectId = uuidValue(raw.subjectId);
  await assertSubject(db, subjectId);
  const parentId = optUuid(raw.parentId);
  if (parentId) await assertTopic(db, parentId, subjectId);
  const title = text(raw.title, "titolo dell’argomento", 200, true);
  const row = await canonical(() => mutateWorldItemWith(db as PoolClient, AREA, "topics", { columns: { title, description: text(raw.description, "descrizione", 4000) || null, parent_id: parentId }, lists: {} }));
  await insertRow(db, "academy_topics", { topic_id: row.id, subject_id: subjectId, position: await siblingsEnd(db, subjectId, parentId) }, "topic_id");
  await history(db, "topic", row.id, "CREATED", actor, null, { subjectId, parentId, title });
  return row.id as string;
}

export async function updateTopic(db: Queryable, id: string, raw: unknown) {
  const before = await lockRow(db, "academy_topics", uuidValue(id), expected(raw), "Argomento", "topic_id");
  const set = changes(raw, {
    title: ["title", (v) => text(v, "titolo dell’argomento", 200, true)],
    description: ["description", (v) => text(v, "descrizione", 4000) || null],
    learningState: ["learning_state", (v) => (v === null || v === "" ? null : choice(v, learningStates, "stato di apprendimento"))],
  });
  const columns: Record<string, string | null> = {};
  if ("title" in set) columns.title = set.title as string;
  if ("description" in set) columns.description = set.description as string | null;
  if (Object.keys(columns).length) await canonical(() => mutateWorldItemWith(db as PoolClient, AREA, "topics", { columns, lists: {} }, id));
  const own: Record<string, unknown> = {};
  if ("learning_state" in set) { own.learning_state = set.learning_state; own.state_updated_at = new Date().toISOString(); }
  await updateRow(db, "academy_topics", id, own, { key: "topic_id" });
  await history(db, "topic", id, "UPDATED", "owner", { learningState: before.learning_state }, set);
}

/** Moves a topic under another parent of the same chapter (or to the root) and/or to a position among its siblings. */
export async function moveTopic(db: Queryable, id: string, raw: unknown) {
  const body = objectValue(raw);
  const row = await lockRow<{ subject_id: string; version: number }>(db, "academy_topics", uuidValue(id), expected(raw), "Argomento", "topic_id");
  const current = (await db.query<{ parent_id: string | null }>("select parent_id from the_plan.topics where id=$1", [id])).rows[0]!;
  const parentId = "parentId" in body ? optUuid(body.parentId) : current.parent_id;
  if (parentId) await assertTopic(db, parentId, row.subject_id);
  if (parentId !== current.parent_id) await canonical(() => mutateWorldItemWith(db as PoolClient, AREA, "topics", { columns: { parent_id: parentId }, lists: {} }, id));
  const siblings = (await db.query<{ id: string }>(`select t.id from the_plan.academy_topics a join the_plan.topics t on t.id=a.topic_id
    where a.subject_id=$1 and t.parent_id is not distinct from $2 and t.id<>$3 order by a.position,t.created_at`, [row.subject_id, parentId, id])).rows.map((r) => r.id);
  const index = body.position === undefined ? siblings.length : Math.min(siblings.length, intValue(body.position, "posizione", 0, 10_000));
  siblings.splice(index, 0, id);
  for (const [i, sid] of siblings.entries()) await db.query("update the_plan.academy_topics set position=$2 where topic_id=$1", [sid, i + 1]);
  await updateRow(db, "academy_topics", id, {}, { key: "topic_id" });
  await history(db, "topic", id, "MOVED", "owner", { parentId: current.parent_id }, { parentId, position: index });
}

async function subtree(db: Queryable, id: string) {
  return (await db.query<{ id: string }>(`with recursive d as (select id from the_plan.topics where id=$1 union all select t.id from the_plan.topics t join d on t.parent_id=d.id) select id from d`, [id])).rows.map((r) => r.id);
}

/** Archiving a topic archives its subtree; every page, exercise, card and link stays attached and comes back on restore. */
export async function setTopicArchived(db: Queryable, id: string, archived: boolean) {
  await lockRow(db, "academy_topics", uuidValue(id), undefined, "Argomento", "topic_id");
  if (!archived) {
    const parent = (await db.query<{ archived: boolean }>("select p.archived_at is not null as archived from the_plan.topics t join the_plan.topics p on p.id=t.parent_id where t.id=$1", [id])).rows[0];
    if (parent?.archived) throw new MissionError(400, "Ripristina prima l’argomento che lo contiene.");
  }
  for (const tid of await subtree(db, id)) {
    await canonical(() => mutateWorldItemWith(db as PoolClient, AREA, "topics", { columns: {}, lists: {}, archived }, tid));
    await updateRow(db, "academy_topics", tid, {}, { key: "topic_id" });
  }
  await history(db, "topic", id, archived ? "ARCHIVED" : "RESTORED");
}

/** Duplicates a topic and its sub-topics (structure only: content is linked, never copied silently). */
export async function duplicateTopic(db: Queryable, id: string) {
  const root = await topicDetail(db, id);
  const map = new Map<string, string>();
  const nodes = (await db.query<{ id: string; parent_id: string | null; title: string; description: string | null }>(`with recursive d as (
      select id,parent_id,title,description,0 as depth from the_plan.topics where id=$1
      union all select t.id,t.parent_id,t.title,t.description,d.depth+1 from the_plan.topics t join d on t.parent_id=d.id where t.archived_at is null)
    select id,parent_id,title,description from d order by depth`, [id])).rows;
  for (const n of nodes) {
    const parent = n.id === id ? root.parentId : map.get(n.parent_id!) ?? null;
    map.set(n.id, await createTopic(db, { subjectId: root.subjectId, title: n.id === id ? `${n.title} (copia)`.slice(0, 200) : n.title, description: n.description ?? "", parentId: parent }));
  }
  return map.get(id)!;
}

// ── Official programs ───────────────────────────────────────────────────────
interface OutlineItem { title: string; children: OutlineItem[] }

/** Parses an indented outline (two spaces or a tab per level, optional bullets/numbers) into a tree. */
export function parseOutline(value: string): OutlineItem[] {
  const roots: OutlineItem[] = [];
  const stack: { depth: number; item: OutlineItem }[] = [];
  let count = 0;
  for (const line of value.split(/\r?\n/)) {
    if (!line.trim()) continue;
    if (++count > 400) invalid("Il programma contiene troppe voci (massimo 400).");
    const indent = line.match(/^[ \t]*/)![0].replace(/\t/g, "  ").length;
    const depth = Math.floor(indent / 2);
    const title = line.trim().replace(/^(?:[-*•–]\s+|\d+(?:\.\d+)*[.)]?\s+)/u, "").slice(0, 300);
    if (!title) continue;
    const item = { title, children: [] };
    while (stack.length && stack.at(-1)!.depth >= depth) stack.pop();
    (stack.length ? stack.at(-1)!.item.children : roots).push(item);
    stack.push({ depth, item });
  }
  return roots;
}

function parseItems(raw: unknown): OutlineItem[] {
  if (typeof raw === "string") return parseOutline(raw);
  if (!Array.isArray(raw)) return [];
  let count = 0;
  const walk = (list: unknown[], depth: number): OutlineItem[] => {
    if (depth > 8) invalid("Il programma è troppo profondo.");
    return list.map((entry) => {
      if (++count > 400) invalid("Il programma contiene troppe voci (massimo 400).");
      const o = objectValue(entry);
      return { title: text(o.title, "voce del programma", 300, true), children: Array.isArray(o.children) ? walk(o.children, depth + 1) : [] };
    });
  };
  return walk(raw, 0);
}

async function insertItems(db: Queryable, curriculumId: string, items: OutlineItem[], parentId: string | null) {
  for (const [index, item] of items.entries()) {
    const row = await insertRow(db, "academy_curriculum_items", { curriculum_id: curriculumId, parent_id: parentId, position: index + 1, title: item.title });
    await insertItems(db, curriculumId, item.children, row.id);
  }
}

export async function listCurricula(db: Queryable, subjectId: string): Promise<AcademyCurriculum[]> {
  const rows = (await db.query(`select id,subject_id as "subjectId",title,academic_year as "academicYear",source_label as "sourceLabel",source_url as "sourceUrl",
    version_label as "versionLabel",notes,status,version from the_plan.academy_curricula where subject_id=$1 order by status,created_at desc`, [uuidValue(subjectId)])).rows;
  for (const c of rows) {
    c.items = (await db.query(`select id,parent_id as "parentId",position,title,notes,topic_id as "topicId" from the_plan.academy_curriculum_items where curriculum_id=$1 order by parent_id nulls first,position`, [c.id])).rows;
    const mapped = c.items.filter((i: { topicId: string | null }) => i.topicId);
    const states = mapped.length ? (await db.query<{ n: number }>("select count(*)::int as n from the_plan.academy_topics where topic_id = any($1) and learning_state is not null", [mapped.map((i: { topicId: string }) => i.topicId)])).rows[0]!.n : 0;
    c.coverage = { items: c.items.length, mapped: mapped.length, withState: states, definition: "Voci del programma ufficiale collegate a un argomento personale; tra queste, quelle con uno stato di apprendimento indicato da te. Non misura la preparazione." };
  }
  return rows;
}

/** A new official program; with `supersedes` the previous one is kept as `superseded` (versions are never overwritten). */
export async function createCurriculum(db: Queryable, raw: unknown) {
  const b = objectValue(raw);
  const subjectId = uuidValue(b.subjectId);
  await assertSubject(db, subjectId);
  const supersedes = optUuid(b.supersedes);
  const row = await insertRow(db, "academy_curricula", {
    subject_id: subjectId, title: text(b.title, "titolo del programma", 200, true), academic_year: text(b.academicYear, "anno accademico", 20),
    source_label: text(b.sourceLabel, "fonte", 300), source_url: optUrl(b.sourceUrl), version_label: text(b.versionLabel, "versione", 60), notes: text(b.notes, "note", 4000),
  });
  await insertItems(db, row.id, parseItems(b.items), null);
  if (supersedes) await db.query("update the_plan.academy_curricula set status='superseded',version=version+1 where id=$1 and subject_id=$2", [supersedes, subjectId]);
  await history(db, "curriculum", row.id, "CREATED", "owner", null, { subjectId, supersedes });
  return row.id;
}

export async function updateCurriculum(db: Queryable, id: string, raw: unknown) {
  await lockRow(db, "academy_curricula", uuidValue(id), expected(raw), "Programma ufficiale");
  const set = changes(raw, {
    title: ["title", (v) => text(v, "titolo del programma", 200, true)], academicYear: ["academic_year", (v) => text(v, "anno accademico", 20)],
    sourceLabel: ["source_label", (v) => text(v, "fonte", 300)], sourceUrl: ["source_url", optUrl], versionLabel: ["version_label", (v) => text(v, "versione", 60)],
    notes: ["notes", (v) => text(v, "note", 4000)], status: ["status", (v) => choice(v, ["current", "superseded"] as const, "stato")],
  });
  await updateRow(db, "academy_curricula", id, set);
}

/** Maps an official item to a personal topic (or removes the mapping). The official text itself never changes. */
export async function mapCurriculumItem(db: Queryable, id: string, raw: unknown) {
  const b = objectValue(raw);
  const item = (await db.query<{ subject_id: string }>(`select c.subject_id from the_plan.academy_curriculum_items i join the_plan.academy_curricula c on c.id=i.curriculum_id where i.id=$1`, [uuidValue(id)])).rows[0];
  if (!item) throw new MissionError(404, "Voce del programma non trovata.");
  const topicId = optUuid(b.topicId);
  await assertTopic(db, topicId, item.subject_id);
  await db.query("update the_plan.academy_curriculum_items set topic_id=$2 where id=$1", [id, topicId]);
}

/** Creates personal topics for the unmapped items of an official program, keeping its hierarchy, and maps them. */
export async function topicsFromCurriculum(db: Queryable, id: string) {
  const c = (await db.query<{ subject_id: string }>("select subject_id from the_plan.academy_curricula where id=$1", [uuidValue(id)])).rows[0];
  if (!c) throw new MissionError(404, "Programma ufficiale non trovato.");
  const items = (await db.query<{ id: string; parent_id: string | null; title: string; topic_id: string | null }>(`select id,parent_id,title,topic_id from the_plan.academy_curriculum_items
    where curriculum_id=$1 order by position`, [id])).rows;
  const created: string[] = [];
  const topicOf = new Map(items.filter((i) => i.topic_id).map((i) => [i.id, i.topic_id!]));
  const pending = items.filter((i) => !i.topic_id);
  let guard = 0;
  while (pending.length && guard++ < 20) {
    for (const item of [...pending]) {
      if (item.parent_id && !topicOf.has(item.parent_id) && pending.some((p) => p.id === item.parent_id)) continue;
      const topic = await createTopic(db, { subjectId: c.subject_id, title: item.title, parentId: item.parent_id ? topicOf.get(item.parent_id) ?? null : null });
      await db.query("update the_plan.academy_curriculum_items set topic_id=$2 where id=$1", [item.id, topic]);
      topicOf.set(item.id, topic);
      created.push(topic);
      pending.splice(pending.indexOf(item), 1);
    }
  }
  return { created: created.length };
}

// ── Pages ───────────────────────────────────────────────────────────────────
const pageColumns = `p.id,p.subject_id as "subjectId",p.title,p.kind,p.provenance,p.position,p.version,p.archived_at as "archivedAt",p.updated_at as "updatedAt",
  left(p.plain_text,220) as excerpt,coalesce((select array_agg(topic_id) from the_plan.academy_page_topics where page_id=p.id),'{}') as "topicIds"`;

export async function listPages(db: Queryable, filter: { subjectId?: string | null; topicId?: string | null; archived?: boolean }): Promise<AcademyPageSummary[]> {
  return (await db.query(`select ${pageColumns} from the_plan.academy_pages p
    where ($1::uuid is null or p.subject_id=$1) and ($2::uuid is null or exists(select 1 from the_plan.academy_page_topics t where t.page_id=p.id and t.topic_id=$2))
    and (p.archived_at is null) <> $3 order by p.position,p.created_at`, [filter.subjectId ?? null, filter.topicId ?? null, filter.archived === true])).rows;
}

export async function pageDetail(db: Queryable, id: string): Promise<AcademyPage> {
  const row = (await db.query(`select ${pageColumns},p.source_label as "sourceLabel",p.blocks as document from the_plan.academy_pages p where p.id=$1`, [uuidValue(id)])).rows[0];
  if (!row) throw new MissionError(404, "Pagina non trovata.");
  row.links = await listLinks(db, "page", id);
  row.revisions = (await db.query(`select id,page_version as "pageVersion",created_at as "createdAt" from the_plan.academy_page_revisions where page_id=$1 order by created_at desc limit 30`, [id])).rows;
  return row;
}

async function checkDocumentRefs(db: Queryable, blocks: ReturnType<typeof parseDocument>) {
  const files = referencedFiles(blocks);
  if (files.length) {
    const found = (await db.query<{ id: string; mime: string }>("select id,mime from the_plan.academy_files where id=any($1) and deleted_at is null", [files])).rows;
    if (found.length !== new Set(files).size) invalid("Un’immagine della pagina non è più disponibile.");
    if (found.some((f) => f.mime === "application/pdf")) invalid("Un blocco immagine accetta solo PNG o JPEG: collega il PDF come allegato.");
  }
  const res = referencedResources(blocks);
  if (res.length) {
    const found = (await db.query("select resource_id from the_plan.academy_resources where resource_id=any($1)", [res])).rowCount;
    if (found !== new Set(res).size) invalid("Un allegato della pagina non è più disponibile nella biblioteca.");
  }
}

async function setPageTopics(db: Queryable, pageId: string, subjectId: string, raw: unknown) {
  if (!Array.isArray(raw) || raw.length > 50) invalid("Argomenti non validi.");
  const ids = [...new Set(raw.map(uuidValue))];
  for (const t of ids) await assertTopic(db, t, subjectId);
  await db.query("delete from the_plan.academy_page_topics where page_id=$1 and not (topic_id = any($2::uuid[]))", [pageId, ids]);
  for (const t of ids) await db.query("insert into the_plan.academy_page_topics(page_id,topic_id) values($1,$2) on conflict do nothing", [pageId, t]);
}

export async function createPage(db: Queryable, raw: unknown, actor: Actor = "owner") {
  const b = objectValue(raw);
  const subjectId = uuidValue(b.subjectId);
  await assertSubject(db, subjectId);
  const doc = parseDocument(b.document, "pagina");
  await checkDocumentRefs(db, doc);
  const position = (await db.query<{ n: number }>("select coalesce(max(position),0)+1 as n from the_plan.academy_pages where subject_id=$1", [subjectId])).rows[0]!.n;
  const row = await insertRow(db, "academy_pages", {
    subject_id: subjectId, title: text(b.title, "titolo della pagina", 200, true), kind: b.kind === undefined ? "notes" : choice(b.kind, pageKinds, "tipo di pagina"),
    provenance: b.provenance === undefined ? "personal" : choice(b.provenance, pageProvenance, "provenienza"), source_label: text(b.sourceLabel, "fonte", 300),
    blocks: doc, plain_text: plainText(doc), position, origin: actor === "owner" ? "user" : actor,
  });
  if (b.topicIds !== undefined) await setPageTopics(db, row.id, subjectId, b.topicIds);
  await history(db, "page", row.id, "CREATED", actor, null, { subjectId, title: b.title });
  return row.id;
}

/** Saves a page. A revision of the previous state is kept at most every 10 minutes (proportionate history). */
export async function savePage(db: Queryable, id: string, raw: unknown) {
  const b = objectValue(raw);
  if (b.expectedVersion === undefined && b.version === undefined) invalid("Indica la versione della pagina che stai modificando.");
  const before = await lockRow<{ subject_id: string; title: string; blocks: unknown; version: number }>(db, "academy_pages", uuidValue(id), expected(raw), "Pagina");
  const set = changes(raw, {
    title: ["title", (v) => text(v, "titolo della pagina", 200, true)], kind: ["kind", (v) => choice(v, pageKinds, "tipo di pagina")],
    provenance: ["provenance", (v) => choice(v, pageProvenance, "provenienza")], sourceLabel: ["source_label", (v) => text(v, "fonte", 300)],
    document: ["blocks", (v) => parseDocument(v, "pagina")], topicIds: ["topic_ids", (v) => v],
  });
  if (set.blocks) {
    await checkDocumentRefs(db, set.blocks as ReturnType<typeof parseDocument>);
    set.plain_text = plainText(set.blocks as ReturnType<typeof parseDocument>);
    const last = (await db.query<{ recent: boolean }>("select created_at > now() - interval '10 minutes' as recent from the_plan.academy_page_revisions where page_id=$1 order by created_at desc limit 1", [id])).rows[0];
    if (!last?.recent) await insertRow(db, "academy_page_revisions", { page_id: id, page_version: before.version, title: before.title, blocks: before.blocks });
  }
  if ("topic_ids" in set) { await setPageTopics(db, id, before.subject_id, set.topic_ids); delete set.topic_ids; }
  const version = await updateRow(db, "academy_pages", id, set, { touch: true });
  return { id, version };
}

export async function restoreRevision(db: Queryable, pageId: string, revisionId: string, raw: unknown) {
  const before = await lockRow<{ title: string; blocks: unknown; version: number }>(db, "academy_pages", uuidValue(pageId), expected(raw), "Pagina");
  const rev = (await db.query<{ title: string; blocks: ReturnType<typeof parseDocument> }>("select title,blocks from the_plan.academy_page_revisions where id=$1 and page_id=$2", [uuidValue(revisionId), pageId])).rows[0];
  if (!rev) throw new MissionError(404, "Revisione non trovata.");
  await insertRow(db, "academy_page_revisions", { page_id: pageId, page_version: before.version, title: before.title, blocks: before.blocks });
  const version = await updateRow(db, "academy_pages", pageId, { title: rev.title, blocks: rev.blocks, plain_text: plainText(rev.blocks) }, { touch: true });
  await history(db, "page", pageId, "RESTORED_REVISION", "owner", { version: before.version }, { revisionId });
  return { id: pageId, version };
}

export async function setPageArchived(db: Queryable, id: string, archived: boolean) {
  await lockRow(db, "academy_pages", uuidValue(id), undefined, "Pagina");
  await updateRow(db, "academy_pages", id, { archived_at: archived ? new Date().toISOString() : null }, { touch: true });
  await history(db, "page", id, archived ? "ARCHIVED" : "RESTORED");
}

// ── Links ───────────────────────────────────────────────────────────────────
const linkTargets: Record<string, string> = {
  topic: "select t.title from the_plan.topics t join the_plan.academy_topics a on a.topic_id=t.id where t.id=$1",
  page: "select title from the_plan.academy_pages where id=$1",
  resource: "select r.title from the_plan.resources r join the_plan.academy_resources a on a.resource_id=r.id where r.id=$1",
  exercise: "select title from the_plan.academy_exercises where id=$1",
  flashcard: "select left(front,120) as title from the_plan.academy_flashcards where id=$1",
  question: "select left(prompt,120) as title from the_plan.academy_questions where id=$1",
  session: "select coalesce(nullif(goal,''),'Sessione di studio') as title from the_plan.academy_study_sessions where id=$1",
  goal: "select title from the_plan.goals where id=$1",
  task: "select title from the_plan.tasks where id=$1 and deleted_at is null",
};

export async function listLinks(db: Queryable, kind: "topic" | "page", id: string): Promise<AcademyLink[]> {
  const rows = (await db.query(`select id,from_kind as "fromKind",from_id as "fromId",to_kind as "toKind",to_id as "toId",note from the_plan.academy_links
    where (from_kind=$1 and from_id=$2) or (to_kind=$1 and to_id=$2) order by created_at`, [kind, id])).rows;
  for (const r of rows) {
    const [k, target] = r.fromKind === kind && r.fromId === id ? [r.toKind, r.toId] : [r.fromKind, r.fromId];
    r.title = (await db.query<{ title: string }>(linkTargets[k]!, [target])).rows[0]?.title ?? "Elemento non più disponibile";
  }
  return rows;
}

export async function createLink(db: Queryable, raw: unknown) {
  const b = objectValue(raw);
  const fromKind = choice(b.fromKind, ["topic", "page"] as const, "origine del collegamento");
  const toKind = choice(b.toKind, ["topic", "page", "resource", "exercise", "flashcard", "question", "session", "goal", "task"] as const, "destinazione del collegamento");
  const fromId = uuidValue(b.fromId); const toId = uuidValue(b.toId);
  if (fromKind === toKind && fromId === toId) invalid("Un elemento non può collegarsi a sé stesso.");
  for (const [k, i] of [[fromKind, fromId], [toKind, toId]] as const) if (!(await db.query(linkTargets[k]!, [i])).rowCount) throw new MissionError(400, "Uno degli elementi da collegare non esiste.");
  const row = await db.query<{ id: string }>(`insert into the_plan.academy_links(from_kind,from_id,to_kind,to_id,note) values($1,$2,$3,$4,$5) on conflict do nothing returning id`, [fromKind, fromId, toKind, toId, text(b.note, "nota", 300)]);
  if (!row.rowCount) throw new MissionError(409, "Il collegamento esiste già.");
  return row.rows[0]!.id;
}

export async function deleteLink(db: Queryable, id: string) {
  const r = await db.query("delete from the_plan.academy_links where id=$1", [uuidValue(id)]);
  if (!r.rowCount) throw new MissionError(404, "Collegamento non trovato.");
}

// ── Search ──────────────────────────────────────────────────────────────────
/** Local full-text search (PostgreSQL `simple` configuration plus prefix match on titles). Archived content is excluded. */
export async function search(db: Queryable, rawQuery: unknown, subjectId: string | null): Promise<AcademySearchHit[]> {
  const q = text(rawQuery, "ricerca", 200).trim();
  if (q.length < 2) return [];
  const like = `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
  const rows = (await db.query(`
    select 'subject' as kind,s.id,s.id as "subjectId",s.title,left(s.description,160) as snippet,0 as rank from the_plan.academy_subjects s where s.archived_at is null and s.title ilike $2 and ($3::uuid is null or s.id=$3)
    union all
    select 'topic',t.id,a.subject_id,t.title,left(coalesce(t.description,''),160),1 from the_plan.academy_topics a join the_plan.topics t on t.id=a.topic_id
      where t.archived_at is null and (t.title ilike $2 or coalesce(t.description,'') ilike $2) and ($3::uuid is null or a.subject_id=$3)
    union all
    select 'page',p.id,p.subject_id,p.title,
      ts_headline('simple',p.plain_text,websearch_to_tsquery('simple',$1),'MaxWords=24,MinWords=8,StartSel=«,StopSel=»'),2
      from the_plan.academy_pages p where p.archived_at is null and ($3::uuid is null or p.subject_id=$3)
      and (to_tsvector('simple',p.title || ' ' || p.plain_text) @@ websearch_to_tsquery('simple',$1) or p.title ilike $2)
    union all
    select 'resource',r.id,a.subject_id,r.title,concat_ws(' · ',nullif(a.author,''),nullif(a.publisher,''),a.year::text),3 from the_plan.academy_resources a join the_plan.resources r on r.id=a.resource_id
      where r.archived_at is null and (r.title ilike $2 or a.author ilike $2 or coalesce(r.description,'') ilike $2) and ($3::uuid is null or a.subject_id=$3)
    union all
    select 'exercise',e.id,e.subject_id,e.title,left(e.plain_text,160),4 from the_plan.academy_exercises e where e.archived_at is null and (e.title ilike $2 or e.plain_text ilike $2) and ($3::uuid is null or e.subject_id=$3)
    union all
    select 'flashcard',f.id,f.subject_id,left(f.front,160),left(f.back,160),5 from the_plan.academy_flashcards f where f.archived_at is null and (f.front ilike $2 or f.back ilike $2) and ($3::uuid is null or f.subject_id=$3)
    union all
    select 'question',x.id,x.subject_id,left(x.prompt,160),x.provenance,6 from the_plan.academy_questions x where x.archived_at is null and x.prompt ilike $2 and ($3::uuid is null or x.subject_id=$3)
    order by rank,title limit 60`, [q, like, subjectId])).rows;
  return rows.map((hit) => omit(hit, "rank") as unknown as AcademySearchHit);
}
