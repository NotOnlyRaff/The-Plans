import type { AcademyCareer, AcademyCareerExam, AcademyExam } from "@the-plan/contracts/world-academy";
import { MissionError, type Queryable } from "../../mission/db.js";
import { createTaskRecord, taskInput } from "../../mission/taskWrite.js";
import { cancelEvent, createEvent, updateEvent } from "./calendar.js";
import {
  type Actor, AREA, addDays, assertExists, assertSubject, assertTopic, bool, changes, choice, dateValue, expected, history, insertRow, invalid, lockRow, objectValue, optDate, optInstant, optInt, optUuid, text, updateRow, uuidValue, omit } from "./common.js";
import { profile } from "./subjects.js";

/**
 * Sprint 07 · Exams. Subject ≠ exam ≠ sitting (appello) ≠ attempt. Sitting dates carry an explicit certainty: only confirmed and
 * provisional dates reach the canonical calendar (the provisional ones say so in the title); estimated and unknown ones never do.
 * THE ACADEMY never invents university rules: prerequisites are documented and shown, not enforced; averages state their criteria.
 */
export const examModes = ["written", "oral", "written_oral", "project", "practical", "other"] as const;
export const certainties = ["confirmed", "provisional", "estimated", "unknown"] as const;
const outcomes = ["pending", "passed", "failed", "withdrawn", "absent", "declined"] as const;

const examColumns = `x.id,x.subject_id as "subjectId",x.title,x.mode,x.grading,x.credits,x.curriculum_id as "curriculumId",x.milestone_id as "milestoneId",x.info,x.prep_goals as "prepGoals",
  x.version,x.archived_at as "archivedAt"`;
const sittingColumns = `id,exam_id as "examId",on_date::text as "onDate",starts_at as "startsAt",ends_at as "endsAt",certainty,mode,location,booking_deadline::text as "bookingDeadline",
  status,booking,calendar_event_id as "calendarEventId",prep_task_id as "prepTaskId",notes,version`;
const attemptColumns = `id,exam_id as "examId",sitting_id as "sittingId",attempted_on::text as "attemptedOn",outcome,grade,honors,source,notes,version`;

export async function listExams(db: Queryable, subjectId: string | null, archived = false): Promise<AcademyExam[]> {
  const exams = (await db.query(`select ${examColumns} from the_plan.academy_exams x where ($1::uuid is null or x.subject_id=$1) and (x.archived_at is null) <> $2 order by x.created_at`, [subjectId, archived])).rows;
  for (const e of exams) Object.assign(e, await examParts(db, e.id));
  return exams;
}

async function examParts(db: Queryable, id: string) {
  return {
    sittings: (await db.query(`select ${sittingColumns} from the_plan.academy_exam_sittings where exam_id=$1 order by on_date nulls last,created_at`, [id])).rows,
    attempts: (await db.query(`select ${attemptColumns} from the_plan.academy_exam_attempts where exam_id=$1 order by attempted_on,created_at`, [id])).rows,
    prerequisites: (await db.query(`select p.requires_exam_id as "examId",x.title,p.source_note as "sourceNote" from the_plan.academy_exam_prerequisites p join the_plan.academy_exams x on x.id=p.requires_exam_id where p.exam_id=$1`, [id])).rows,
  };
}

export async function examDetail(db: Queryable, id: string): Promise<AcademyExam> {
  const row = (await db.query(`select ${examColumns} from the_plan.academy_exams x where x.id=$1`, [uuidValue(id)])).rows[0];
  if (!row) throw new MissionError(404, "Esame non trovato.");
  return { ...row, ...(await examParts(db, id)) };
}

function examSpec() {
  return {
    title: ["title", (v: unknown) => text(v, "nome dell’esame", 160, true)], mode: ["mode", (v: unknown) => choice(v, examModes, "modalità")],
    grading: ["grading", (v: unknown) => choice(v, ["grade30", "pass_fail"] as const, "valutazione")], credits: ["credits", (v: unknown) => optInt(v, "CFU", 0, 60)],
    curriculumId: ["curriculum_id", optUuid], milestoneId: ["milestone_id", optUuid], info: ["info", (v: unknown) => text(v, "informazioni", 8000)],
    prepGoals: ["prep_goals", (v: unknown) => text(v, "obiettivi di preparazione", 4000)],
  } as const;
}

export async function createExam(db: Queryable, raw: unknown) {
  const b = objectValue(raw);
  const subjectId = uuidValue(b.subjectId);
  await assertSubject(db, subjectId);
  const rest = omit(b, "subjectId");
  const set = changes(rest, examSpec());
  if (!set.title) set.title = (await db.query<{ title: string }>("select title from the_plan.academy_subjects where id=$1", [subjectId])).rows[0]!.title;
  await assertExists(db, "academy_curricula", (set.curriculum_id as string | null) ?? null, "Il programma");
  await assertExists(db, "milestones", (set.milestone_id as string | null) ?? null, "La milestone");
  const row = await insertRow(db, "academy_exams", { subject_id: subjectId, ...set });
  await history(db, "exam", row.id, "CREATED", "owner", null, set);
  return row.id;
}

export async function updateExam(db: Queryable, id: string, raw: unknown) {
  await lockRow(db, "academy_exams", uuidValue(id), expected(raw), "Esame");
  const set = changes(raw, { ...examSpec(), archived: ["archived_at", (v: unknown) => (bool(v, "archiviato") ? new Date().toISOString() : null)] });
  await assertExists(db, "academy_curricula", (set.curriculum_id as string | null) ?? null, "Il programma");
  await assertExists(db, "milestones", (set.milestone_id as string | null) ?? null, "La milestone");
  if (set.grading === "pass_fail" && (await db.query("select 1 from the_plan.academy_exam_attempts where exam_id=$1 and grade is not null", [id])).rowCount) {
    invalid("Ci sono esiti con voto: un’idoneità non può averne.");
  }
  await updateRow(db, "academy_exams", id, set);
  await history(db, "exam", id, "UPDATED", "owner", null, set);
}

export async function setPrerequisites(db: Queryable, id: string, raw: unknown) {
  const list = objectValue(raw).prerequisites;
  if (!Array.isArray(list) || list.length > 30) invalid("Propedeuticità non valide.");
  await lockRow(db, "academy_exams", uuidValue(id), undefined, "Esame");
  const parsed = list.map((p) => { const o = objectValue(p); return { examId: uuidValue(o.examId), sourceNote: text(o.sourceNote, "fonte", 300) }; });
  for (const p of parsed) { if (p.examId === id) invalid("Un esame non può essere propedeutico a sé stesso."); await assertExists(db, "academy_exams", p.examId, "L’esame propedeutico"); }
  // Documented prerequisites must not form a cycle (A requires B requires A).
  for (const p of parsed) {
    const cycle = await db.query(`with recursive r as (select requires_exam_id as id from the_plan.academy_exam_prerequisites where exam_id=$1
      union select p.requires_exam_id from the_plan.academy_exam_prerequisites p join r on p.exam_id=r.id) select 1 from r where id=$2`, [p.examId, id]);
    if (cycle.rowCount) invalid("Le propedeuticità formerebbero un ciclo.");
  }
  await db.query("delete from the_plan.academy_exam_prerequisites where exam_id=$1", [id]);
  for (const p of parsed) await db.query("insert into the_plan.academy_exam_prerequisites(exam_id,requires_exam_id,source_note) values($1,$2,$3)", [id, p.examId, p.sourceNote]);
  await updateRow(db, "academy_exams", id, {});
}

// ── Sittings ────────────────────────────────────────────────────────────────
type SittingRow = { id: string; exam_id: string; certainty: string; status: string; calendar_event_id: string | null; version: number };

async function syncSittingEvent(db: Queryable, sittingId: string) {
  const s = (await db.query<{ on_date: string | null; starts_at: string | null; ends_at: string | null; certainty: string; status: string; location: string; calendar_event_id: string | null; title: string; subject: string; mode: string }>(`
    select x.on_date::text as on_date,to_json(x.starts_at)#>>'{}' as starts_at,to_json(x.ends_at)#>>'{}' as ends_at,x.certainty,x.status,x.location,x.calendar_event_id,e.title,s.title as subject,x.mode
    from the_plan.academy_exam_sittings x join the_plan.academy_exams e on e.id=x.exam_id join the_plan.academy_subjects s on s.id=e.subject_id where x.id=$1`, [sittingId])).rows[0]!;
  const inCalendar = s.on_date && ["confirmed", "provisional"].includes(s.certainty) && s.status !== "cancelled";
  if (!inCalendar) { await cancelEvent(db, s.calendar_event_id); return; }
  const fields = {
    title: `Appello · ${s.title}${s.certainty === "provisional" ? " (data provvisoria)" : ""}`,
    notes: [s.subject !== s.title && `Materia: ${s.subject}`, s.mode && `Modalità: ${s.mode}`, s.location && `Sede: ${s.location}`, "THE ACADEMY · Exam Planner"].filter(Boolean).join("\n"),
    ...(s.starts_at ? { startsAt: s.starts_at, endsAt: s.ends_at } : { date: s.on_date }), occupancy: "BUSY" as const, flexibility: "FIXED" as const, status: "PLANNED" as const,
  };
  if (s.calendar_event_id) await updateEvent(db, s.calendar_event_id, fields);
  else await db.query("update the_plan.academy_exam_sittings set calendar_event_id=$2 where id=$1", [sittingId, await createEvent(db, fields)]);
}

function sittingSpec() {
  return {
    onDate: ["on_date", optDate], startsAt: ["starts_at", optInstant], endsAt: ["ends_at", optInstant], certainty: ["certainty", (v: unknown) => choice(v, certainties, "certezza della data")],
    mode: ["mode", (v: unknown) => text(v, "modalità", 120)], location: ["location", (v: unknown) => text(v, "sede", 200)], bookingDeadline: ["booking_deadline", optDate],
    status: ["status", (v: unknown) => choice(v, ["scheduled", "changed", "cancelled", "held"] as const, "stato dell’appello")],
    booking: ["booking", (v: unknown) => choice(v, ["none", "planned", "booked", "cancelled"] as const, "prenotazione")], notes: ["notes", (v: unknown) => text(v, "note", 4000)],
  } as const;
}

function checkSitting(s: { on_date: string | null; starts_at: string | null; ends_at: string | null; certainty: string }) {
  if (s.certainty === "unknown" && s.on_date) invalid("Una data sconosciuta non può avere un valore: scegli «stimata» o «provvisoria».");
  if (s.certainty !== "unknown" && !s.on_date) invalid("Indica la data dell’appello, oppure segna la data come sconosciuta.");
  if (Boolean(s.starts_at) !== Boolean(s.ends_at)) invalid("Indica sia l’inizio sia la fine, oppure solo la data.");
  if (s.starts_at && s.ends_at && s.ends_at <= s.starts_at) invalid("L’appello deve finire dopo l’inizio.");
  if (s.starts_at && s.on_date && s.starts_at.slice(0, 10) !== s.on_date && Math.abs(Date.parse(s.starts_at) - Date.parse(s.on_date)) > 86_400_000) invalid("L’orario non corrisponde alla data dell’appello.");
}

export async function createSitting(db: Queryable, examId: string, raw: unknown) {
  await lockRow(db, "academy_exams", uuidValue(examId), undefined, "Esame");
  const set = changes(raw, sittingSpec());
  const row = { on_date: null, starts_at: null, ends_at: null, certainty: set.on_date ? "confirmed" : "unknown", ...set } as Record<string, string | null>;
  checkSitting(row as never);
  const created = await insertRow(db, "academy_exam_sittings", { exam_id: examId, ...row });
  await syncSittingEvent(db, created.id);
  await history(db, "sitting", created.id, "CREATED", "owner", null, row);
  return created.id;
}

export async function updateSitting(db: Queryable, id: string, raw: unknown) {
  await lockRow<SittingRow>(db, "academy_exam_sittings", uuidValue(id), expected(raw), "Appello");
  const set = changes(raw, sittingSpec());
  const current = (await db.query("select on_date::text as on_date,to_json(starts_at)#>>'{}' as starts_at,to_json(ends_at)#>>'{}' as ends_at,certainty from the_plan.academy_exam_sittings where id=$1", [id])).rows[0];
  const next = { ...current, ...set };
  checkSitting(next);
  if (("on_date" in set || "starts_at" in set) && !("status" in set) && (current.on_date !== next.on_date)) set.status = "changed";
  await updateRow(db, "academy_exam_sittings", id, set);
  await syncSittingEvent(db, id);
  await history(db, "sitting", id, "UPDATED", "owner", current, set);
}

/**
 * Backward preparation plan: an explicit owner action that creates ONE canonical mission (due the day before the sitting when the
 * date is confirmed or provisional) with a sub-mission per chosen topic. Sessions are then planned with the canonical Smart Planning,
 * which proposes and never applies by itself. The calendar is not touched here.
 */
export async function createPrepPlan(db: Queryable, sittingId: string, raw: unknown, actor: Actor = "owner") {
  const b = objectValue(raw ?? {});
  const s = (await db.query<{ exam_id: string; on_date: string | null; certainty: string; prep_task_id: string | null; title: string; subject_id: string }>(`select x.exam_id,x.on_date::text as on_date,x.certainty,x.prep_task_id,e.title,e.subject_id
    from the_plan.academy_exam_sittings x join the_plan.academy_exams e on e.id=x.exam_id where x.id=$1 for update of x`, [uuidValue(sittingId)])).rows[0];
  if (!s) throw new MissionError(404, "Appello non trovato.");
  if (s.prep_task_id && (await db.query("select 1 from the_plan.tasks where id=$1 and deleted_at is null", [s.prep_task_id])).rowCount) throw new MissionError(409, "Questo appello ha già una missione di preparazione.", { taskId: s.prep_task_id });
  const topicIds = Array.isArray(b.topicIds) ? [...new Set(b.topicIds.map(uuidValue))].slice(0, 60) : [];
  for (const t of topicIds) await assertTopic(db, t, s.subject_id);
  const dueOn = s.on_date && ["confirmed", "provisional"].includes(s.certainty) ? addDays(s.on_date, -1) : null;
  const parent = await createTaskRecord(db, taskInput({ title: `Preparare l’esame: ${s.title}`.slice(0, 200), areaId: AREA, dueOn, description: dueOn ? `Appello del ${s.on_date}${s.certainty === "provisional" ? " (data provvisoria)" : ""}. Creata da THE ACADEMY.` : "Data dell’appello non ancora confermata. Creata da THE ACADEMY.", ...(actor === "agent" ? { origin: "jarvis" } : {}) }));
  const parentId = typeof parent === "string" ? parent : (parent as { id: string }).id;
  const topics = topicIds.length ? (await db.query<{ id: string; title: string }>("select id,title from the_plan.topics where id=any($1)", [topicIds])).rows : [];
  for (const t of topicIds) {
    const title = topics.find((x) => x.id === t)!.title;
    await createTaskRecord(db, taskInput({ title: `Studiare: ${title}`.slice(0, 200), areaId: AREA, parentId, topicId: t, ...(dueOn ? { dueOn } : {}) }));
  }
  await db.query("update the_plan.academy_exam_sittings set prep_task_id=$2,version=version+1 where id=$1", [sittingId, parentId]);
  await history(db, "sitting", sittingId, "PREP_PLAN", actor, null, { taskId: parentId, topics: topicIds.length, dueOn });
  return { taskId: parentId, subtasks: topicIds.length, dueOn };
}

// ── Attempts ────────────────────────────────────────────────────────────────
function attemptSpec() {
  return {
    sittingId: ["sitting_id", optUuid], attemptedOn: ["attempted_on", dateValue], outcome: ["outcome", (v: unknown) => choice(v, outcomes, "esito")],
    grade: ["grade", (v: unknown) => optInt(v, "voto", 18, 30)], honors: ["honors", (v: unknown) => bool(v, "lode")],
    source: ["source", (v: unknown) => choice(v, ["official", "reported"] as const, "fonte dell’esito")], notes: ["notes", (v: unknown) => text(v, "note", 4000)],
  } as const;
}

async function checkAttempt(db: Queryable, examId: string, a: Record<string, unknown>) {
  const exam = (await db.query<{ grading: string }>("select grading from the_plan.academy_exams where id=$1", [examId])).rows[0]!;
  if (exam.grading === "pass_fail" && a.grade != null) invalid("Un’idoneità non ha voto.");
  if (a.grade != null && !["passed", "declined"].includes(a.outcome as string)) invalid("Il voto si registra solo per un esame superato o un voto rifiutato.");
  if (a.honors && a.grade !== 30) invalid("La lode richiede il voto 30.");
  if (a.sitting_id) {
    const ok = await db.query("select 1 from the_plan.academy_exam_sittings where id=$1 and exam_id=$2", [a.sitting_id, examId]);
    if (!ok.rowCount) invalid("L’appello indicato appartiene a un altro esame.");
  }
}

export async function createAttempt(db: Queryable, examId: string, raw: unknown) {
  await lockRow(db, "academy_exams", uuidValue(examId), undefined, "Esame");
  const set = { outcome: "pending", honors: false, source: "reported", ...changes(raw, attemptSpec()) } as Record<string, unknown>;
  if (!set.attempted_on) invalid("Indica la data del tentativo.");
  await checkAttempt(db, examId, set);
  const row = await insertRow(db, "academy_exam_attempts", { exam_id: examId, ...set });
  if (set.sitting_id && set.outcome !== "pending") await db.query("update the_plan.academy_exam_sittings set status='held',version=version+1 where id=$1 and status<>'cancelled'", [set.sitting_id]);
  await history(db, "exam_attempt", row.id, "CREATED", "owner", null, set);
  return row.id;
}

export async function updateAttempt(db: Queryable, id: string, raw: unknown) {
  const before = await lockRow<{ exam_id: string }>(db, "academy_exam_attempts", uuidValue(id), expected(raw), "Esito");
  const set = changes(raw, attemptSpec());
  const current = (await db.query("select outcome,grade,honors,sitting_id from the_plan.academy_exam_attempts where id=$1", [id])).rows[0];
  await checkAttempt(db, before.exam_id, { ...current, ...set });
  await updateRow(db, "academy_exam_attempts", id, set);
  await history(db, "exam_attempt", id, "UPDATED", "owner", current, set);
}

// ── Career ──────────────────────────────────────────────────────────────────
export async function career(db: Queryable): Promise<AcademyCareer> {
  const p = await profile(db);
  const exams = (await db.query<{ id: string; subject_id: string; subject: string; title: string; credits: number | null; grading: "grade30" | "pass_fail" }>(`
    select x.id,x.subject_id,s.title as subject,x.title,coalesce(x.credits,s.credits) as credits,x.grading from the_plan.academy_exams x
    join the_plan.academy_subjects s on s.id=x.subject_id where x.archived_at is null order by s.position,x.created_at`)).rows;
  const attempts = (await db.query(`select ${attemptColumns} from the_plan.academy_exam_attempts order by attempted_on desc,created_at desc`)).rows;
  const prereq = (await db.query<{ exam_id: string; requires_exam_id: string; source_note: string }>("select * from the_plan.academy_exam_prerequisites")).rows;
  const sittings = (await db.query<{ exam_id: string }>("select distinct exam_id from the_plan.academy_exam_sittings where status in ('scheduled','changed') and (on_date is null or on_date >= current_date)")).rows;
  const passed = new Map<string, (typeof attempts)[number]>();
  for (const a of attempts) if (a.outcome === "passed" && !passed.has(a.examId)) passed.set(a.examId, a);
  const list: AcademyCareerExam[] = exams.map((e) => {
    const r = passed.get(e.id);
    return {
      examId: e.id, subjectId: e.subject_id, subjectTitle: e.subject, title: e.title, credits: e.credits, grading: e.grading,
      status: r ? "passed" : sittings.some((s) => s.exam_id === e.id) ? "planned" : "pending",
      result: r ? { attemptId: r.id, on: r.attemptedOn, grade: r.grade, honors: r.honors, source: r.source } : null,
      attempts: attempts.filter((a) => a.examId === e.id).length,
      prerequisites: prereq.filter((x) => x.exam_id === e.id).map((x) => ({ examId: x.requires_exam_id, title: exams.find((y) => y.id === x.requires_exam_id)?.title ?? "Esame archiviato", satisfied: passed.has(x.requires_exam_id), sourceNote: x.source_note })),
    };
  });
  const done = list.filter((e) => e.status === "passed");
  const graded = done.filter((e) => e.grading === "grade30" && e.result?.grade != null);
  const weighted = graded.filter((e) => e.credits);
  const sumCredits = weighted.reduce((n, e) => n + e.credits!, 0);
  return {
    profile: p, exams: list,
    totals: {
      plannedCredits: p.plannedCredits, creditsFromExams: list.reduce((n, e) => n + (e.credits ?? 0), 0),
      creditsPassed: done.reduce((n, e) => n + (e.credits ?? 0), 0), creditsPassedOfficial: done.filter((e) => e.result!.source === "official").reduce((n, e) => n + (e.credits ?? 0), 0),
      examsPassed: done.length, examsPending: list.length - done.length, examsWithoutCredits: list.filter((e) => e.credits == null).length,
      mean: graded.length ? Math.round((graded.reduce((n, e) => n + e.result!.grade!, 0) / graded.length) * 100) / 100 : null,
      weightedMean: sumCredits ? Math.round((weighted.reduce((n, e) => n + e.result!.grade! * e.credits!, 0) / sumCredits) * 100) / 100 : null,
      gradedCount: graded.length,
      criteria: "Esami superati con voto registrato in THE ACADEMY; la lode vale 30; idoneità e voti mancanti esclusi dalle medie; la media ponderata usa i CFU dell’esame (o della materia). Il regolamento del tuo ateneo può usare criteri diversi.",
    },
  };
}
