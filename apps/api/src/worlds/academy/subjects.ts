import type { AcademyBookmark, AcademyModule, AcademyModuleKey, AcademyPeriod, AcademyProfile, AcademySubject, AcademySubjectKind } from "@the-plan/contracts/world-academy";
import { MissionError, type Queryable } from "../../mission/db.js";
import { cancelEvent } from "./calendar.js";
import {
  type Actor, assertExists, bool, changes, choice, color, dateValue, expected, history, insertRow, intValue, invalid, lockRow, objectValue, optDate, optInt, optUuid, text, updateRow, uuidValue,
} from "./common.js";

/** Sprint 07 · THE ACADEMY chapters (subjects), their physical bookmarks, the book profile and academic periods. */
export const subjectKinds = ["subject", "topic", "course", "path", "language", "collection"] as const;
export const moduleKeys = ["intro", "program", "notes", "library", "exercises", "exams", "review", "sessions", "progress"] as const;
const materials = ["ribbon", "card", "leather"] as const;

const defaults: Record<AcademySubjectKind, AcademyModuleKey[]> = {
  subject: ["intro", "program", "notes", "library", "exercises", "exams", "review", "sessions", "progress"],
  course: ["intro", "program", "notes", "library", "exercises", "review", "sessions", "progress"],
  path: ["intro", "program", "notes", "library", "exercises", "review", "sessions", "progress"],
  language: ["intro", "notes", "library", "review", "sessions", "progress"],
  topic: ["intro", "notes", "library", "review", "sessions"],
  collection: ["intro", "notes", "library", "review"],
};

/** Every module is listed (order matters); the ones not in the kind's default start hidden, never absent. */
export function defaultModules(kind: AcademySubjectKind): AcademyModule[] {
  const on = defaults[kind];
  return [...on.map((key) => ({ key, visible: true })), ...moduleKeys.filter((k) => !on.includes(k)).map((key) => ({ key, visible: false }))];
}

function parseModules(raw: unknown): AcademyModule[] {
  if (!Array.isArray(raw) || raw.length > moduleKeys.length) invalid("Moduli non validi.");
  const seen = new Set<string>();
  const list = raw.map((entry) => {
    const m = objectValue(entry);
    const key = choice(m.key, moduleKeys, "modulo");
    if (seen.has(key)) invalid("Modulo ripetuto.");
    seen.add(key);
    return { key, visible: m.visible !== false };
  });
  if (!list.find((m) => m.key === "intro")?.visible) invalid("L’introduzione del capitolo resta sempre visibile.");
  return [...list, ...moduleKeys.filter((k) => !seen.has(k)).map((key) => ({ key, visible: false }))];
}

/** Short label of a physical bookmark (max 4 characters): initials or the first letters. */
export function abbreviation(title: string) {
  const words = title.normalize("NFC").split(/[\s\-–—/]+/u).filter((w) => w.length > 2 || /^[A-Z0-9]+$/u.test(w));
  const initials = words.map((w) => w[0]!.toLocaleUpperCase("it")).join("");
  const label = initials.length >= 2 ? initials.slice(0, 3) : title.replace(/\s+/g, "").slice(0, 3);
  return label.slice(0, 4) || "§";
}

const subjectColumns = `s.id,s.title,s.kind,s.description,s.color,s.symbol,s.teacher,s.period_id as "periodId",s.credits,s.objective,s.goal_id as "goalId",
  s.modules,s.status,s.position,s.origin,s.version,s.archived_at as "archivedAt",s.created_at as "createdAt",s.updated_at as "updatedAt",
  (select row_to_json(b) from (select id,subject_id as "subjectId",label,color,material,group_label as "groupLabel",position,visible,version from the_plan.academy_bookmarks where subject_id=s.id) b) as bookmark,
  json_build_object(
    'topics',(select count(*)::int from the_plan.academy_topics a join the_plan.topics t on t.id=a.topic_id where a.subject_id=s.id and t.archived_at is null),
    'pages',(select count(*)::int from the_plan.academy_pages p where p.subject_id=s.id and p.archived_at is null),
    'resources',(select count(*)::int from the_plan.academy_resources r join the_plan.resources c on c.id=r.resource_id where r.subject_id=s.id and c.archived_at is null),
    'exercises',(select count(*)::int from the_plan.academy_exercises e where e.subject_id=s.id and e.archived_at is null),
    'flashcards',(select count(*)::int from the_plan.academy_flashcards f where f.subject_id=s.id and f.archived_at is null),
    'exams',(select count(*)::int from the_plan.academy_exams x where x.subject_id=s.id and x.archived_at is null)) as counts`;

export async function listSubjects(db: Queryable, archived: "active" | "archived" | "all" = "active"): Promise<AcademySubject[]> {
  const where = archived === "all" ? "true" : archived === "archived" ? "s.archived_at is not null" : "s.archived_at is null";
  return (await db.query(`select ${subjectColumns} from the_plan.academy_subjects s where ${where} order by s.position,s.created_at`)).rows;
}

export async function subjectDetail(db: Queryable, id: string): Promise<AcademySubject> {
  const row = (await db.query(`select ${subjectColumns} from the_plan.academy_subjects s where s.id=$1`, [uuidValue(id)])).rows[0];
  if (!row) throw new MissionError(404, "Capitolo non trovato.");
  return row;
}

function subjectSpec() {
  return {
    title: ["title", (v: unknown) => text(v, "nome", 120, true)],
    kind: ["kind", (v: unknown) => choice(v, subjectKinds, "tipologia")],
    description: ["description", (v: unknown) => text(v, "descrizione", 4000)],
    color: ["color", color],
    symbol: ["symbol", (v: unknown) => text(v, "simbolo", 4)],
    teacher: ["teacher", (v: unknown) => text(v, "docente", 160)],
    periodId: ["period_id", optUuid],
    credits: ["credits", (v: unknown) => optInt(v, "CFU", 0, 60)],
    objective: ["objective", (v: unknown) => text(v, "obiettivo", 1000)],
    goalId: ["goal_id", optUuid],
    status: ["status", (v: unknown) => choice(v, ["active", "paused", "completed"] as const, "stato")],
    modules: ["modules", parseModules],
  } as const;
}

async function checkSubjectLinks(db: Queryable, set: Record<string, unknown>) {
  await assertExists(db, "academy_periods", (set.period_id as string | null) ?? null, "Il periodo");
  await assertExists(db, "goals", (set.goal_id as string | null) ?? null, "L’obiettivo", "and archived_at is null");
}

/** Only a name is required; the chapter gets its bookmark at the end of the ribbon order. */
export async function createSubject(db: Queryable, raw: unknown, actor: Actor = "owner") {
  const set = changes(raw, { ...subjectSpec(), bookmarkLabel: ["bookmark_label", (v: unknown) => text(v, "etichetta", 4)], material: ["material", (v: unknown) => choice(v, materials, "materiale")] });
  if (!set.title) invalid("Il nome del capitolo è obbligatorio.");
  const kind = (set.kind as AcademySubjectKind | undefined) ?? "subject";
  await checkSubjectLinks(db, set);
  const label = (set.bookmark_label as string | undefined) || abbreviation(set.title as string);
  const material = (set.material as string | undefined) ?? "ribbon";
  delete set.bookmark_label; delete set.material;
  const position = (await db.query<{ n: number }>("select coalesce(max(position),0)+1 as n from the_plan.academy_subjects")).rows[0]!.n;
  const row = await insertRow(db, "academy_subjects", { ...set, kind, modules: set.modules ?? defaultModules(kind), position, origin: actor === "owner" ? "user" : actor });
  const bpos = (await db.query<{ n: number }>("select coalesce(max(position),0)+1 as n from the_plan.academy_bookmarks")).rows[0]!.n;
  await insertRow(db, "academy_bookmarks", { subject_id: row.id, label, color: (set.color as string | undefined) ?? "#702633", material, position: bpos });
  await history(db, "subject", row.id, "CREATED", actor, null, { title: set.title, kind });
  return row.id;
}

export async function updateSubject(db: Queryable, id: string, raw: unknown) {
  const before = await lockRow(db, "academy_subjects", uuidValue(id), expected(raw), "Capitolo");
  const set = changes(raw, subjectSpec());
  await checkSubjectLinks(db, set);
  await updateRow(db, "academy_subjects", id, set, { touch: true });
  await history(db, "subject", id, "UPDATED", "owner", { title: before.title, version: before.version }, set);
}

/** Archive keeps every content; restore brings the chapter back with its bookmark visibility unchanged. */
export async function setSubjectArchived(db: Queryable, id: string, archived: boolean, version?: number) {
  await lockRow(db, "academy_subjects", uuidValue(id), version, "Capitolo");
  await db.query(`update the_plan.academy_subjects set archived_at=${archived ? "coalesce(archived_at,now())" : "null"},version=version+1,updated_at=now() where id=$1`, [id]);
  await history(db, "subject", id, archived ? "ARCHIVED" : "RESTORED");
}

/** Copies the structure (topics, official programs) and the pages; never attempts, reviews, sessions or exams. */
export async function duplicateSubject(db: Queryable, id: string, createTopic: (db: Queryable, input: { subjectId: string; title: string; description: string; parentId: string | null }) => Promise<string>) {
  const source = await subjectDetail(db, id);
  const copy = await createSubject(db, { title: `Copia di ${source.title}`.slice(0, 120), kind: source.kind, description: source.description, color: source.color, symbol: source.symbol, teacher: source.teacher, credits: source.credits, objective: source.objective, modules: source.modules });
  const topics = (await db.query<{ id: string; parent_id: string | null; title: string; description: string | null; position: number }>(`select t.id,t.parent_id,t.title,t.description,a.position
    from the_plan.academy_topics a join the_plan.topics t on t.id=a.topic_id where a.subject_id=$1 and t.archived_at is null`, [id])).rows;
  const map = new Map<string, string>();
  const pending = [...topics];
  while (pending.length) {
    const ready = pending.filter((t) => !t.parent_id || map.has(t.parent_id) || !topics.some((x) => x.id === t.parent_id));
    if (!ready.length) break;
    for (const t of ready) {
      map.set(t.id, await createTopic(db, { subjectId: copy, title: t.title, description: t.description ?? "", parentId: t.parent_id ? map.get(t.parent_id) ?? null : null }));
      await db.query("update the_plan.academy_topics set position=$2 where topic_id=$1", [map.get(t.id), t.position]);
      pending.splice(pending.indexOf(t), 1);
    }
  }
  const pages = (await db.query("select id,title,kind,provenance,source_label,blocks,plain_text,position from the_plan.academy_pages where subject_id=$1 and archived_at is null", [id])).rows;
  for (const p of pages) {
    const row = await insertRow(db, "academy_pages", { subject_id: copy, title: p.title, kind: p.kind, provenance: p.provenance, source_label: p.source_label, blocks: p.blocks, plain_text: p.plain_text, position: p.position });
    const topicIds = (await db.query<{ topic_id: string }>("select topic_id from the_plan.academy_page_topics where page_id=$1", [p.id])).rows.map((r) => map.get(r.topic_id)).filter(Boolean);
    for (const t of topicIds) await db.query("insert into the_plan.academy_page_topics(page_id,topic_id) values($1,$2)", [row.id, t]);
  }
  await history(db, "subject", copy, "DUPLICATED", "owner", null, { from: id });
  return copy;
}

/**
 * Permanent deletion: only an archived chapter, with the exact title typed again. Without `deleteContent`, a chapter that still
 * has content is refused (409 with the counts). With it, personal content is removed, canonical topics and resources are archived
 * (they belong to the area and may be referenced by missions), calendar events are cancelled (the calendar history stays).
 */
export async function deleteSubject(db: Queryable, id: string, raw: unknown) {
  const body = objectValue(raw);
  const subject = await subjectDetail(db, id);
  if (!subject.archivedAt) throw new MissionError(400, "Archivia il capitolo prima di eliminarlo definitivamente.");
  if (body.confirmTitle !== subject.title) throw new MissionError(400, "Per confermare scrivi esattamente il nome del capitolo.");
  const total = Object.values(subject.counts).reduce((a, b) => a + b, 0);
  if (total > 0 && body.deleteContent !== true) throw new MissionError(409, "Il capitolo contiene ancora contenuti: scegli esplicitamente se eliminarli.", { code: "HAS_CONTENT", counts: subject.counts });
  const events = (await db.query<{ id: string }>(`select calendar_event_id as id from the_plan.academy_study_sessions where subject_id=$1 and calendar_event_id is not null
    union select o.calendar_event_id from the_plan.academy_lesson_occurrences o join the_plan.academy_lesson_series s on s.id=o.series_id where s.subject_id=$1 and o.calendar_event_id is not null
    union select x.calendar_event_id from the_plan.academy_exam_sittings x join the_plan.academy_exams e on e.id=x.exam_id where e.subject_id=$1 and x.calendar_event_id is not null`, [id])).rows;
  for (const e of events) await cancelEvent(db, e.id);
  const q = (sql: string) => db.query(sql, [id]);
  await q("delete from the_plan.academy_reviews where flashcard_id in (select id from the_plan.academy_flashcards where subject_id=$1)");
  await q("delete from the_plan.academy_flashcards where subject_id=$1");
  await q("delete from the_plan.academy_errors where subject_id=$1");
  await q("delete from the_plan.academy_exercise_attempts where exercise_id in (select id from the_plan.academy_exercises where subject_id=$1)");
  await q("delete from the_plan.academy_assessment_runs where assessment_id in (select id from the_plan.academy_assessments where subject_id=$1)");
  await q("delete from the_plan.academy_assessments where subject_id=$1");
  await q("delete from the_plan.academy_questions where subject_id=$1");
  await q("delete from the_plan.academy_exercises where subject_id=$1");
  await q("delete from the_plan.academy_study_sessions where subject_id=$1");
  await q("delete from the_plan.academy_lesson_occurrences where series_id in (select id from the_plan.academy_lesson_series where subject_id=$1)");
  await q("update the_plan.academy_lesson_series set previous_id=null where subject_id=$1");
  await q("delete from the_plan.academy_lesson_series where subject_id=$1");
  await q("delete from the_plan.academy_exam_attempts where exam_id in (select id from the_plan.academy_exams where subject_id=$1)");
  await q("delete from the_plan.academy_exam_sittings where exam_id in (select id from the_plan.academy_exams where subject_id=$1)");
  await q("delete from the_plan.academy_exam_prerequisites where exam_id in (select id from the_plan.academy_exams where subject_id=$1) or requires_exam_id in (select id from the_plan.academy_exams where subject_id=$1)");
  await q("update the_plan.academy_resources set exam_id=null where exam_id in (select id from the_plan.academy_exams where subject_id=$1)");
  await q("delete from the_plan.academy_exams where subject_id=$1");
  await q("delete from the_plan.academy_links where from_id in (select id from the_plan.academy_pages where subject_id=$1) or to_id in (select id from the_plan.academy_pages where subject_id=$1)");
  await q("delete from the_plan.academy_pages where subject_id=$1");
  await q("delete from the_plan.academy_curricula where subject_id=$1");
  await q("update the_plan.resources set archived_at=coalesce(archived_at,now()) where id in (select resource_id from the_plan.academy_resources where subject_id=$1)");
  await q("update the_plan.academy_resources set subject_id=null where subject_id=$1");
  await q("update the_plan.topics set archived_at=coalesce(archived_at,now()) where id in (select topic_id from the_plan.academy_topics where subject_id=$1)");
  await q("delete from the_plan.academy_links where from_id in (select topic_id from the_plan.academy_topics where subject_id=$1)");
  await q("delete from the_plan.academy_topics where subject_id=$1");
  await q("delete from the_plan.academy_external_refs where entity_id=$1");
  await q("update the_plan.academy_import_runs set subject_id=null where subject_id=$1");
  await q("delete from the_plan.academy_bookmarks where subject_id=$1");
  await q("delete from the_plan.academy_subjects where id=$1");
  await history(db, "subject", id, "DELETED", "owner", { title: subject.title, counts: subject.counts }, { deleteContent: body.deleteContent === true });
}

export async function reorderSubjects(db: Queryable, raw: unknown) {
  const ids = objectValue(raw).ids;
  if (!Array.isArray(ids) || ids.length > 500) invalid("Ordine non valido.");
  const list = ids.map(uuidValue);
  for (const [index, id] of list.entries()) await db.query("update the_plan.academy_subjects set position=$2 where id=$1", [id, index + 1]);
}

// ── Bookmarks ───────────────────────────────────────────────────────────────
export async function listBookmarks(db: Queryable): Promise<AcademyBookmark[]> {
  return (await db.query(`select b.id,b.subject_id as "subjectId",b.label,b.color,b.material,b.group_label as "groupLabel",b.position,b.visible,b.version
    from the_plan.academy_bookmarks b join the_plan.academy_subjects s on s.id=b.subject_id order by b.position`)).rows;
}

export async function updateBookmark(db: Queryable, id: string, raw: unknown) {
  await lockRow(db, "academy_bookmarks", uuidValue(id), expected(raw), "Segnalibro");
  const set = changes(raw, {
    label: ["label", (v) => text(v, "etichetta", 4, true)], color: ["color", color], material: ["material", (v) => choice(v, materials, "materiale")],
    groupLabel: ["group_label", (v) => text(v, "gruppo", 40)], visible: ["visible", (v) => bool(v, "visibilità")],
  });
  await updateRow(db, "academy_bookmarks", id, set);
  await history(db, "bookmark", id, "UPDATED", "owner", null, set);
}

/** Removes the physical marker only: the chapter and every content remain (reachable from the index and the archive). */
export async function removeBookmark(db: Queryable, id: string) {
  const row = (await db.query("delete from the_plan.academy_bookmarks where id=$1 returning subject_id", [uuidValue(id)])).rows[0];
  if (!row) throw new MissionError(404, "Segnalibro non trovato.");
  await history(db, "bookmark", id, "REMOVED", "owner", { subjectId: row.subject_id });
}

export async function addBookmark(db: Queryable, subjectId: string, raw: unknown) {
  const subject = await subjectDetail(db, subjectId);
  if (subject.bookmark) throw new MissionError(409, "Il capitolo ha già un segnalibro.");
  const b = objectValue(raw ?? {});
  const position = (await db.query<{ n: number }>("select coalesce(max(position),0)+1 as n from the_plan.academy_bookmarks")).rows[0]!.n;
  const row = await insertRow(db, "academy_bookmarks", { subject_id: subject.id, label: b.label ? text(b.label, "etichetta", 4, true) : abbreviation(subject.title), color: b.color ? color(b.color) : subject.color, material: b.material ? choice(b.material, materials, "materiale") : "ribbon", position });
  await history(db, "bookmark", row.id, "CREATED", "owner", null, { subjectId });
  return row.id;
}

export async function reorderBookmarks(db: Queryable, raw: unknown) {
  const ids = objectValue(raw).ids;
  if (!Array.isArray(ids) || ids.length > 500) invalid("Ordine non valido.");
  for (const [index, id] of ids.map(uuidValue).entries()) await db.query("update the_plan.academy_bookmarks set position=$2,version=version+1 where id=$1", [id, index + 1]);
}

// ── Profile & periods ───────────────────────────────────────────────────────
const profileColumns = `display_name as "displayName",subtitle,motto,university,degree_course as "degreeCourse",degree_class as "degreeClass",academic_year as "academicYear",
  course_year as "courseYear",enrollment_status as "enrollmentStatus",planned_credits as "plannedCredits",admin_notes as "adminNotes",contacts,goal_id as "goalId",version`;

export async function profile(db: Queryable): Promise<AcademyProfile> {
  const row = (await db.query(`select ${profileColumns} from the_plan.academy_profile where id=1`)).rows[0];
  return row ?? { displayName: "", subtitle: "", motto: "", university: "", degreeCourse: "", degreeClass: "", academicYear: "", courseYear: null, enrollmentStatus: "unspecified", plannedCredits: null, adminNotes: "", contacts: "", goalId: null, version: 1 };
}

export async function updateProfile(db: Queryable, raw: unknown) {
  await db.query("insert into the_plan.academy_profile(id,version) values(1,1) on conflict (id) do nothing");
  await lockRow(db, "academy_profile", "1", expected(raw), "Profilo accademico");
  const set = changes(raw, {
    displayName: ["display_name", (v) => text(v, "nome", 80)], subtitle: ["subtitle", (v) => text(v, "sottotitolo", 160)], motto: ["motto", (v) => text(v, "frase", 300)],
    university: ["university", (v) => text(v, "ateneo", 160)], degreeCourse: ["degree_course", (v) => text(v, "corso di laurea", 160)], degreeClass: ["degree_class", (v) => text(v, "classe di laurea", 40)],
    academicYear: ["academic_year", (v) => text(v, "anno accademico", 20)], courseYear: ["course_year", (v) => optInt(v, "anno di corso", 1, 10)],
    enrollmentStatus: ["enrollment_status", (v) => choice(v, ["unspecified", "enrolled", "part_time", "suspended", "graduated", "withdrawn"] as const, "stato dell’iscrizione")],
    plannedCredits: ["planned_credits", (v) => optInt(v, "CFU previsti", 1, 1000)], adminNotes: ["admin_notes", (v) => text(v, "note amministrative", 8000)],
    contacts: ["contacts", (v) => text(v, "contatti utili", 4000)], goalId: ["goal_id", optUuid],
  });
  await assertExists(db, "goals", (set.goal_id as string | null) ?? null, "L’obiettivo");
  await updateRow(db, "academy_profile", "1", set, { touch: true });
  await history(db, "profile", "1", "UPDATED", "owner", null, Object.keys(set));
  return profile(db);
}

const periodColumns = `id,label,kind,academic_year as "academicYear",starts_on::text as "startsOn",ends_on::text as "endsOn",archived_at as "archivedAt",version`;
export async function listPeriods(db: Queryable): Promise<AcademyPeriod[]> {
  return (await db.query(`select ${periodColumns} from the_plan.academy_periods order by starts_on nulls last,label`)).rows;
}
function periodSpec() {
  return {
    label: ["label", (v: unknown) => text(v, "nome del periodo", 80, true)], kind: ["kind", (v: unknown) => choice(v, ["academic_year", "semester", "term", "custom"] as const, "tipo di periodo")],
    academicYear: ["academic_year", (v: unknown) => text(v, "anno accademico", 20)], startsOn: ["starts_on", optDate], endsOn: ["ends_on", optDate],
  } as const;
}
export async function createPeriod(db: Queryable, raw: unknown) {
  const set = changes(raw, periodSpec());
  if (!set.label) invalid("Il nome del periodo è obbligatorio.");
  if (set.starts_on && set.ends_on && (set.ends_on as string) < (set.starts_on as string)) invalid("La fine del periodo precede l’inizio.");
  return (await insertRow(db, "academy_periods", set)).id;
}
export async function updatePeriod(db: Queryable, id: string, raw: unknown) {
  await lockRow(db, "academy_periods", uuidValue(id), expected(raw), "Periodo");
  const set = changes(raw, { ...periodSpec(), archived: ["archived_at", (v: unknown) => (bool(v, "archiviato") ? new Date().toISOString() : null)] });
  const before = (await db.query<{ s: string | null; e: string | null }>("select starts_on::text as s,ends_on::text as e from the_plan.academy_periods where id=$1", [id])).rows[0]!;
  const start = "starts_on" in set ? (set.starts_on as string | null) : before.s; const end = "ends_on" in set ? (set.ends_on as string | null) : before.e;
  if (start && end && end < start) invalid("La fine del periodo precede l’inizio.");
  await updateRow(db, "academy_periods", id, set);
}

export { dateValue, intValue };
