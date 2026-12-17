import { sql } from "drizzle-orm";
import { boolean, check, date, foreignKey, index, integer, jsonb, primaryKey, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { thePlan } from "../namespace.js";
import { calendarEvents } from "../core/temporal-schema.js";
import { tasks } from "../core/task-schema.js";
import { goals, milestones, resources, topics } from "../core/world-schema.js";

/**
 * Sprint 07 · THE ACADEMY tables (`academy_` prefix, migration 0023_world_academy, after THE BODY's 0022).
 * Canonical reuse: knowledge topics ARE the canonical `topics` of the `universita` area (extended by academy_topics),
 * library entries ARE canonical `resources` (extended by academy_resources), lessons/sittings/sessions are canonical
 * `calendar_events` (origin `academy`), missions stay `tasks`, goals and milestones stay strategic records.
 * Separations kept by the model: bookmark ≠ subject, subject ≠ exam ≠ sitting ≠ attempt, official ≠ personal program,
 * exercise ≠ attempt, flashcard ≠ review history, planned ≠ actual session, self-assessment ≠ official result.
 */
const instant = (name: string) => timestamp(name, { withTimezone: true, mode: "string" });
const created = () => instant("created_at").notNull().defaultNow();
const updated = () => instant("updated_at").notNull().defaultNow();
const version = () => integer().notNull().default(1);

/** One row (id = 1): optional identity of the book and of the academic career (all fields optional). */
export const academyProfile = thePlan.table("academy_profile", {
  id: integer().primaryKey(),
  displayName: text("display_name").notNull().default(""),
  subtitle: text().notNull().default(""),
  motto: text().notNull().default(""),
  university: text().notNull().default(""),
  degreeCourse: text("degree_course").notNull().default(""),
  degreeClass: text("degree_class").notNull().default(""),
  academicYear: text("academic_year").notNull().default(""),
  courseYear: integer("course_year"),
  enrollmentStatus: text("enrollment_status").notNull().default("unspecified"),
  plannedCredits: integer("planned_credits"),
  adminNotes: text("admin_notes").notNull().default(""),
  contacts: text().notNull().default(""),
  /** Strategic goal of the whole career (e.g. graduation), canonical. */
  goalId: uuid("goal_id").references(() => goals.id),
  version: version(),
  updatedAt: updated(),
}, (t) => [
  check("academy_profile_singleton", sql`${t.id} = 1`),
  check("academy_profile_status", sql`${t.enrollmentStatus} in ('unspecified','enrolled','part_time','suspended','graduated','withdrawn')`),
  check("academy_profile_course_year", sql`${t.courseYear} between 1 and 10`),
  check("academy_profile_credits", sql`${t.plannedCredits} between 1 and 1000`),
]);

/** Academic years, semesters or custom periods (validity of lessons, filters). */
export const academyPeriods = thePlan.table("academy_periods", {
  id: uuid().defaultRandom().primaryKey(),
  label: text().notNull(),
  kind: text().notNull().default("semester"),
  academicYear: text("academic_year").notNull().default(""),
  startsOn: date("starts_on", { mode: "string" }),
  endsOn: date("ends_on", { mode: "string" }),
  archivedAt: instant("archived_at"),
  version: version(),
  createdAt: created(),
}, (t) => [
  check("academy_period_kind", sql`${t.kind} in ('academic_year','semester','term','custom')`),
  check("academy_period_label", sql`length(btrim(${t.label})) between 1 and 80`),
  check("academy_period_order", sql`${t.endsOn} is null or ${t.startsOn} is null or ${t.endsOn} >= ${t.startsOn}`),
]);

/** A chapter of the book: university subject, free topic, course, learning path, language or collection. One engine for all kinds. */
export const academySubjects = thePlan.table("academy_subjects", {
  id: uuid().defaultRandom().primaryKey(),
  title: text().notNull(),
  kind: text().notNull().default("subject"),
  description: text().notNull().default(""),
  color: text().notNull().default("#702633"),
  symbol: text().notNull().default(""),
  teacher: text().notNull().default(""),
  periodId: uuid("period_id").references(() => academyPeriods.id),
  credits: integer(),
  objective: text().notNull().default(""),
  goalId: uuid("goal_id").references(() => goals.id),
  /** Ordered optional modules [{key, visible}]; hiding a module never deletes its content. */
  modules: jsonb().notNull(),
  status: text().notNull().default("active"),
  position: integer().notNull().default(0),
  origin: text().notNull().default("user"),
  version: version(),
  archivedAt: instant("archived_at"),
  createdAt: created(),
  updatedAt: updated(),
}, (t) => [
  check("academy_subject_kind", sql`${t.kind} in ('subject','topic','course','path','language','collection')`),
  check("academy_subject_title", sql`length(btrim(${t.title})) between 1 and 120`),
  check("academy_subject_status", sql`${t.status} in ('active','paused','completed')`),
  check("academy_subject_color", sql`${t.color} ~ '^#[0-9a-fA-F]{6}$'`),
  check("academy_subject_credits", sql`${t.credits} between 0 and 60`),
  check("academy_subject_origin", sql`${t.origin} in ('user','import','demo','agent')`),
  index("academy_subject_position_idx").on(t.position),
]);

/** The physical marker. Hiding or removing it never deletes the subject it points to. */
export const academyBookmarks = thePlan.table("academy_bookmarks", {
  id: uuid().defaultRandom().primaryKey(),
  subjectId: uuid("subject_id").notNull().references(() => academySubjects.id),
  label: text().notNull(),
  color: text().notNull(),
  material: text().notNull().default("ribbon"),
  groupLabel: text("group_label").notNull().default(""),
  position: integer().notNull().default(0),
  visible: boolean().notNull().default(true),
  version: version(),
  createdAt: created(),
}, (t) => [
  uniqueIndex("academy_bookmark_subject_idx").on(t.subjectId),
  check("academy_bookmark_material", sql`${t.material} in ('ribbon','card','leather')`),
  check("academy_bookmark_label", sql`length(btrim(${t.label})) between 1 and 4`),
  check("academy_bookmark_color", sql`${t.color} ~ '^#[0-9a-fA-F]{6}$'`),
]);

/** Extension of a canonical topic (area `universita`): which chapter it belongs to, its order and the optional learning state. */
export const academyTopics = thePlan.table("academy_topics", {
  topicId: uuid("topic_id").primaryKey().references(() => topics.id),
  subjectId: uuid("subject_id").notNull().references(() => academySubjects.id),
  position: integer().notNull().default(0),
  learningState: text("learning_state"),
  stateUpdatedAt: instant("state_updated_at"),
  version: version(),
}, (t) => [
  check("academy_topic_state", sql`${t.learningState} is null or ${t.learningState} in ('to_study','studying','read','understood','applied','to_review','verified')`),
  index("academy_topic_subject_idx").on(t.subjectId, t.position),
]);

/** Official program: what the course documents (source, academic year, version). Never changed by the personal order of study. */
export const academyCurricula = thePlan.table("academy_curricula", {
  id: uuid().defaultRandom().primaryKey(),
  subjectId: uuid("subject_id").notNull().references(() => academySubjects.id),
  title: text().notNull(),
  academicYear: text("academic_year").notNull().default(""),
  sourceLabel: text("source_label").notNull().default(""),
  sourceUrl: text("source_url"),
  versionLabel: text("version_label").notNull().default(""),
  notes: text().notNull().default(""),
  status: text().notNull().default("current"),
  version: version(),
  createdAt: created(),
}, (t) => [
  check("academy_curriculum_status", sql`${t.status} in ('current','superseded')`),
  index("academy_curriculum_subject_idx").on(t.subjectId),
]);

export const academyCurriculumItems = thePlan.table("academy_curriculum_items", {
  id: uuid().defaultRandom().primaryKey(),
  curriculumId: uuid("curriculum_id").notNull().references(() => academyCurricula.id, { onDelete: "cascade" }),
  parentId: uuid("parent_id"),
  position: integer().notNull().default(0),
  title: text().notNull(),
  notes: text().notNull().default(""),
  /** Correspondence with the personal program (a canonical topic), optional. */
  topicId: uuid("topic_id").references(() => topics.id),
}, (t) => [
  foreignKey({ columns: [t.parentId], foreignColumns: [t.id], name: "academy_curriculum_item_parent_fk" }).onDelete("cascade"),
  check("academy_curriculum_item_title", sql`length(btrim(${t.title})) between 1 and 300`),
  index("academy_curriculum_item_idx").on(t.curriculumId, t.parentId, t.position),
]);

/** Local files of THE ACADEMY (PDF, PNG, JPEG; magic bytes checked). Deduplicated by content hash: one file, many links. */
export const academyFiles = thePlan.table("academy_files", {
  id: uuid().defaultRandom().primaryKey(),
  filename: text().notNull(),
  mime: text().notNull(),
  size: integer().notNull(),
  sha256: text().notNull(),
  storageKey: text("storage_key").notNull(),
  width: integer(),
  height: integer(),
  origin: text().notNull().default("upload"),
  createdAt: created(),
  deletedAt: instant("deleted_at"),
}, (t) => [
  check("academy_file_mime", sql`${t.mime} in ('application/pdf','image/png','image/jpeg')`),
  check("academy_file_size", sql`${t.size} > 0`),
  check("academy_file_origin", sql`${t.origin} in ('upload','import','demo')`),
  uniqueIndex("academy_file_hash_idx").on(t.sha256).where(sql`${t.deletedAt} is null`),
]);

/** Knowledge page: a document of blocks (format `academy-blocks/1`), linked to one or more topics. */
export const academyPages = thePlan.table("academy_pages", {
  id: uuid().defaultRandom().primaryKey(),
  subjectId: uuid("subject_id").notNull().references(() => academySubjects.id),
  title: text().notNull(),
  kind: text().notNull().default("notes"),
  /** Personal content vs transcription of an official source (kept distinct). */
  provenance: text().notNull().default("personal"),
  sourceLabel: text("source_label").notNull().default(""),
  blocks: jsonb().notNull(),
  /** Plain text extracted from the blocks, for full-text search and JARVIS reading (never HTML). */
  plainText: text("plain_text").notNull().default(""),
  position: integer().notNull().default(0),
  origin: text().notNull().default("user"),
  version: version(),
  archivedAt: instant("archived_at"),
  createdAt: created(),
  updatedAt: updated(),
}, (t) => [
  check("academy_page_kind", sql`${t.kind} in ('notes','summary','lesson','outline','definitions','other')`),
  check("academy_page_provenance", sql`${t.provenance} in ('personal','official','teacher','import')`),
  check("academy_page_title", sql`length(btrim(${t.title})) between 1 and 200`),
  check("academy_page_origin", sql`${t.origin} in ('user','import','demo','agent')`),
  index("academy_page_subject_idx").on(t.subjectId, t.position),
  index("academy_page_search_idx").using("gin", sql`to_tsvector('simple', ${t.title} || ' ' || ${t.plainText})`),
]);

export const academyPageTopics = thePlan.table("academy_page_topics", {
  pageId: uuid("page_id").notNull().references(() => academyPages.id, { onDelete: "cascade" }),
  topicId: uuid("topic_id").notNull().references(() => topics.id),
}, (t) => [primaryKey({ columns: [t.pageId, t.topicId] }), index("academy_page_topic_idx").on(t.topicId)]);

/** Proportionate history: one revision kept per page per 10 minutes of editing (and at every explicit restore). */
export const academyPageRevisions = thePlan.table("academy_page_revisions", {
  id: uuid().defaultRandom().primaryKey(),
  pageId: uuid("page_id").notNull().references(() => academyPages.id, { onDelete: "cascade" }),
  pageVersion: integer("page_version").notNull(),
  title: text().notNull(),
  blocks: jsonb().notNull(),
  createdAt: created(),
}, (t) => [index("academy_page_revision_idx").on(t.pageId, t.createdAt)]);

/** Library entry: extension of a canonical `resources` row (title, url, description, archive live there). */
export const academyResources = thePlan.table("academy_resources", {
  resourceId: uuid("resource_id").primaryKey().references(() => resources.id),
  subjectId: uuid("subject_id").references(() => academySubjects.id),
  kind: text().notNull().default("document"),
  author: text().notNull().default(""),
  publisher: text().notNull().default(""),
  year: integer(),
  identifier: text().notNull().default(""),
  provenance: text().notNull().default("personal"),
  consultState: text("consult_state").notNull().default("to_read"),
  fileId: uuid("file_id").references(() => academyFiles.id),
  /** Past exams: the exam they belong to and the documented date with its certainty. */
  examId: uuid("exam_id"),
  heldOn: date("held_on", { mode: "string" }),
  heldCertainty: text("held_certainty").notNull().default("unknown"),
  version: version(),
}, (t) => [
  check("academy_resource_kind", sql`${t.kind} in ('pdf','handout','slides','document','image','chart','photo','book','article','video','recording','website','teacher_material','past_exam','other')`),
  check("academy_resource_provenance", sql`${t.provenance} in ('official','teacher','personal','import','other')`),
  check("academy_resource_state", sql`${t.consultState} in ('to_read','reading','read','reference')`),
  check("academy_resource_certainty", sql`${t.heldCertainty} in ('confirmed','provisional','estimated','unknown')`),
  check("academy_resource_year", sql`${t.year} between 1000 and 2200`),
  index("academy_resource_subject_idx").on(t.subjectId),
  index("academy_resource_file_idx").on(t.fileId),
]);

/** A resource linked to many topics (optionally to a page range of the document). */
export const academyResourceTopics = thePlan.table("academy_resource_topics", {
  resourceId: uuid("resource_id").notNull().references(() => resources.id),
  topicId: uuid("topic_id").notNull().references(() => topics.id),
  pages: text().notNull().default(""),
}, (t) => [primaryKey({ columns: [t.resourceId, t.topicId] }), index("academy_resource_topic_idx").on(t.topicId)]);

/** Weekly recurring lesson (or lab, office hours) valid in a date range. A future change closes it and opens a successor. */
export const academyLessonSeries = thePlan.table("academy_lesson_series", {
  id: uuid().defaultRandom().primaryKey(),
  subjectId: uuid("subject_id").notNull().references(() => academySubjects.id),
  kind: text().notNull().default("lesson"),
  teacher: text().notNull().default(""),
  room: text().notNull().default(""),
  location: text().notNull().default(""),
  onlineUrl: text("online_url"),
  weekday: integer().notNull(),
  startsTime: text("starts_time").notNull(),
  endsTime: text("ends_time").notNull(),
  validFrom: date("valid_from", { mode: "string" }).notNull(),
  validTo: date("valid_to", { mode: "string" }).notNull(),
  periodId: uuid("period_id").references(() => academyPeriods.id),
  previousId: uuid("previous_id"),
  notes: text().notNull().default(""),
  status: text().notNull().default("active"),
  version: version(),
  createdAt: created(),
}, (t) => [
  foreignKey({ columns: [t.previousId], foreignColumns: [t.id], name: "academy_lesson_series_previous_fk" }),
  check("academy_lesson_kind", sql`${t.kind} in ('lesson','lab','exercise_class','office_hours','seminar')`),
  check("academy_lesson_weekday", sql`${t.weekday} between 1 and 7`),
  check("academy_lesson_time", sql`${t.startsTime} ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' and ${t.endsTime} ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' and ${t.endsTime} > ${t.startsTime}`),
  check("academy_lesson_validity", sql`${t.validTo} >= ${t.validFrom} and ${t.validTo} - ${t.validFrom} <= 366`),
  check("academy_lesson_status", sql`${t.status} in ('active','closed','suspended')`),
  index("academy_lesson_series_subject_idx").on(t.subjectId),
]);

/** One concrete occurrence (a canonical calendar event). Attendance is never presumed: null until the owner says so. */
export const academyLessonOccurrences = thePlan.table("academy_lesson_occurrences", {
  id: uuid().defaultRandom().primaryKey(),
  seriesId: uuid("series_id").notNull().references(() => academyLessonSeries.id),
  onDate: date("on_date", { mode: "string" }).notNull(),
  calendarEventId: uuid("calendar_event_id").references(() => calendarEvents.id),
  status: text().notNull().default("scheduled"),
  attendance: text(),
  note: text().notNull().default(""),
  version: version(),
}, (t) => [
  uniqueIndex("academy_lesson_occurrence_idx").on(t.seriesId, t.onDate),
  check("academy_lesson_occurrence_status", sql`${t.status} in ('scheduled','moved','cancelled','retired')`),
  check("academy_lesson_attendance", sql`${t.attendance} is null or ${t.attendance} in ('attended','missed','partial')`),
]);

export const academyExams = thePlan.table("academy_exams", {
  id: uuid().defaultRandom().primaryKey(),
  subjectId: uuid("subject_id").notNull().references(() => academySubjects.id),
  title: text().notNull(),
  mode: text().notNull().default("written_oral"),
  grading: text().notNull().default("grade30"),
  credits: integer(),
  /** Program of reference (an official curriculum of the subject), optional. */
  curriculumId: uuid("curriculum_id").references(() => academyCurricula.id),
  milestoneId: uuid("milestone_id").references(() => milestones.id),
  info: text().notNull().default(""),
  prepGoals: text("prep_goals").notNull().default(""),
  version: version(),
  archivedAt: instant("archived_at"),
  createdAt: created(),
}, (t) => [
  check("academy_exam_mode", sql`${t.mode} in ('written','oral','written_oral','project','practical','other')`),
  check("academy_exam_grading", sql`${t.grading} in ('grade30','pass_fail')`),
  check("academy_exam_credits", sql`${t.credits} between 0 and 60`),
  check("academy_exam_title", sql`length(btrim(${t.title})) between 1 and 160`),
  index("academy_exam_subject_idx").on(t.subjectId),
]);

/** Documented prerequisite between exams (shown, never enforced: the regulation is the source). */
export const academyExamPrerequisites = thePlan.table("academy_exam_prerequisites", {
  examId: uuid("exam_id").notNull().references(() => academyExams.id),
  requiresExamId: uuid("requires_exam_id").notNull().references(() => academyExams.id),
  sourceNote: text("source_note").notNull().default(""),
}, (t) => [primaryKey({ columns: [t.examId, t.requiresExamId] }), check("academy_prerequisite_self", sql`${t.examId} <> ${t.requiresExamId}`)]);

/** Appello. Date certainty is explicit; a hypothetical date is never shown as official. */
export const academyExamSittings = thePlan.table("academy_exam_sittings", {
  id: uuid().defaultRandom().primaryKey(),
  examId: uuid("exam_id").notNull().references(() => academyExams.id),
  onDate: date("on_date", { mode: "string" }),
  startsAt: instant("starts_at"),
  endsAt: instant("ends_at"),
  certainty: text().notNull().default("unknown"),
  mode: text().notNull().default(""),
  location: text().notNull().default(""),
  bookingDeadline: date("booking_deadline", { mode: "string" }),
  status: text().notNull().default("scheduled"),
  booking: text().notNull().default("none"),
  calendarEventId: uuid("calendar_event_id").references(() => calendarEvents.id),
  prepTaskId: uuid("prep_task_id").references(() => tasks.id),
  notes: text().notNull().default(""),
  version: version(),
  createdAt: created(),
}, (t) => [
  check("academy_sitting_certainty", sql`${t.certainty} in ('confirmed','provisional','estimated','unknown')`),
  check("academy_sitting_unknown", sql`(${t.certainty} = 'unknown') = (${t.onDate} is null)`),
  check("academy_sitting_time", sql`(${t.startsAt} is null and ${t.endsAt} is null) or (${t.startsAt} is not null and ${t.endsAt} is not null and ${t.endsAt} > ${t.startsAt})`),
  check("academy_sitting_status", sql`${t.status} in ('scheduled','changed','cancelled','held')`),
  check("academy_sitting_booking", sql`${t.booking} in ('none','planned','booked','cancelled')`),
  index("academy_sitting_exam_idx").on(t.examId, t.onDate),
]);

/** A real attempt at an exam and its outcome. Official (registered) results are distinguished from reported ones. */
export const academyExamAttempts = thePlan.table("academy_exam_attempts", {
  id: uuid().defaultRandom().primaryKey(),
  examId: uuid("exam_id").notNull().references(() => academyExams.id),
  sittingId: uuid("sitting_id").references(() => academyExamSittings.id),
  attemptedOn: date("attempted_on", { mode: "string" }).notNull(),
  outcome: text().notNull().default("pending"),
  grade: integer(),
  honors: boolean().notNull().default(false),
  source: text().notNull().default("reported"),
  notes: text().notNull().default(""),
  version: version(),
  createdAt: created(),
}, (t) => [
  check("academy_attempt_outcome", sql`${t.outcome} in ('pending','passed','failed','withdrawn','absent','declined')`),
  check("academy_attempt_grade", sql`${t.grade} is null or (${t.grade} between 18 and 30 and ${t.outcome} in ('passed','declined'))`),
  check("academy_attempt_honors", sql`not ${t.honors} or ${t.grade} = 30`),
  check("academy_attempt_source", sql`${t.source} in ('official','reported')`),
  index("academy_attempt_exam_idx").on(t.examId, t.attemptedOn),
]);

/** Study session: the plan (calendar event) and what really happened are separate fields; only one session runs at a time. */
export const academyStudySessions = thePlan.table("academy_study_sessions", {
  id: uuid().defaultRandom().primaryKey(),
  subjectId: uuid("subject_id").references(() => academySubjects.id),
  topicId: uuid("topic_id").references(() => topics.id),
  pageId: uuid("page_id").references(() => academyPages.id),
  sittingId: uuid("sitting_id").references(() => academyExamSittings.id),
  taskId: uuid("task_id").references(() => tasks.id),
  kind: text().notNull().default("study"),
  goal: text().notNull().default(""),
  plannedStart: instant("planned_start"),
  plannedDate: date("planned_date", { mode: "string" }),
  plannedMinutes: integer("planned_minutes"),
  calendarEventId: uuid("calendar_event_id").references(() => calendarEvents.id),
  status: text().notNull().default("planned"),
  startedAt: instant("started_at"),
  runningSince: instant("running_since"),
  pausedSince: instant("paused_since"),
  activeSeconds: integer("active_seconds").notNull().default(0),
  pausedSeconds: integer("paused_seconds").notNull().default(0),
  timer: boolean().notNull().default(true),
  endedAt: instant("ended_at"),
  outcome: text().notNull().default(""),
  notes: text().notNull().default(""),
  doubts: text().notNull().default(""),
  nextSteps: text("next_steps").notNull().default(""),
  materials: jsonb().notNull().default(sql`'[]'::jsonb`),
  origin: text().notNull().default("spontaneous"),
  actor: text().notNull().default("owner"),
  version: version(),
  createdAt: created(),
}, (t) => [
  check("academy_session_kind", sql`${t.kind} in ('study','review','exercises','reading','exam_prep','other')`),
  check("academy_session_status", sql`${t.status} in ('planned','running','paused','completed','abandoned','cancelled')`),
  check("academy_session_origin", sql`${t.origin} in ('planner','subject','topic','page','spontaneous','exam','agent')`),
  check("academy_session_minutes", sql`${t.plannedMinutes} between 1 and 1440`),
  check("academy_session_actor", sql`${t.actor} in ('owner','agent','import','demo')`),
  check("academy_session_seconds", sql`${t.activeSeconds} >= 0 and ${t.pausedSeconds} >= 0`),
  uniqueIndex("academy_session_live_idx").on(t.status).where(sql`${t.status} in ('running','paused')`),
  index("academy_session_planned_idx").on(t.plannedStart, t.plannedDate),
  index("academy_session_started_idx").on(t.startedAt),
]);

export const academyExercises = thePlan.table("academy_exercises", {
  id: uuid().defaultRandom().primaryKey(),
  subjectId: uuid("subject_id").notNull().references(() => academySubjects.id),
  topicId: uuid("topic_id").references(() => topics.id),
  title: text().notNull(),
  kind: text().notNull().default("text"),
  difficulty: integer(),
  sourceKind: text("source_kind").notNull().default("personal"),
  sourceLabel: text("source_label").notNull().default(""),
  prompt: jsonb().notNull(),
  hints: jsonb().notNull(),
  solution: jsonb().notNull(),
  explanation: jsonb().notNull(),
  /** Optional deterministic key: {type:'exact'|'numeric', value, tolerance?}. Never keyword matching. */
  answerKey: jsonb("answer_key"),
  plainText: text("plain_text").notNull().default(""),
  version: version(),
  archivedAt: instant("archived_at"),
  createdAt: created(),
  updatedAt: updated(),
}, (t) => [
  check("academy_exercise_kind", sql`${t.kind} in ('math','theory','programming','text','other')`),
  check("academy_exercise_difficulty", sql`${t.difficulty} between 1 and 5`),
  check("academy_exercise_source", sql`${t.sourceKind} in ('official','teacher','past_exam','book','personal','generated')`),
  check("academy_exercise_title", sql`length(btrim(${t.title})) between 1 and 200`),
  index("academy_exercise_subject_idx").on(t.subjectId, t.topicId),
]);

/** Attempts keep the solution as it was: editing the solution later never rewrites them. */
export const academyExerciseAttempts = thePlan.table("academy_exercise_attempts", {
  id: uuid().defaultRandom().primaryKey(),
  exerciseId: uuid("exercise_id").notNull().references(() => academyExercises.id),
  exerciseVersion: integer("exercise_version").notNull(),
  solutionSnapshot: jsonb("solution_snapshot").notNull(),
  sessionId: uuid("session_id").references(() => academyStudySessions.id),
  runId: uuid("run_id"),
  attemptedAt: instant("attempted_at").notNull().defaultNow(),
  answer: text().notNull().default(""),
  durationSeconds: integer("duration_seconds"),
  outcome: text().notNull().default("unassessed"),
  evaluationSource: text("evaluation_source").notNull().default("none"),
  correction: text().notNull().default(""),
  notes: text().notNull().default(""),
  solutionViewed: boolean("solution_viewed").notNull().default(false),
  version: version(),
}, (t) => [
  check("academy_exercise_attempt_outcome", sql`${t.outcome} in ('unassessed','correct','partial','wrong')`),
  check("academy_exercise_attempt_source", sql`${t.evaluationSource} in ('none','self','manual','deterministic','jarvis')`),
  check("academy_exercise_attempt_duration", sql`${t.durationSeconds} between 0 and 86400`),
  index("academy_exercise_attempt_idx").on(t.exerciseId, t.attemptedAt),
]);

/** Error journal: a learning error to revisit, never a penalty. */
export const academyErrors = thePlan.table("academy_errors", {
  id: uuid().defaultRandom().primaryKey(),
  subjectId: uuid("subject_id").notNull().references(() => academySubjects.id),
  topicId: uuid("topic_id").references(() => topics.id),
  exerciseId: uuid("exercise_id").references(() => academyExercises.id),
  attemptId: uuid("attempt_id").references(() => academyExerciseAttempts.id),
  pageId: uuid("page_id").references(() => academyPages.id),
  resourceId: uuid("resource_id").references(() => resources.id),
  sessionId: uuid("session_id").references(() => academyStudySessions.id),
  questionId: uuid("question_id"),
  description: text().notNull(),
  correction: text().notNull().default(""),
  cause: text().notNull().default("unknown"),
  concept: text().notNull().default(""),
  status: text().notNull().default("open"),
  version: version(),
  createdAt: created(),
  updatedAt: updated(),
}, (t) => [
  check("academy_error_cause", sql`${t.cause} in ('unknown','concept','method','calculation','reading','memory','distraction','other')`),
  check("academy_error_status", sql`${t.status} in ('open','reviewing','resolved')`),
  check("academy_error_description", sql`length(btrim(${t.description})) between 1 and 4000`),
  index("academy_error_subject_idx").on(t.subjectId, t.status),
]);

/** Question bank. Provenance is mandatory: a generated question is never presented as a real exam question. */
export const academyQuestions = thePlan.table("academy_questions", {
  id: uuid().defaultRandom().primaryKey(),
  subjectId: uuid("subject_id").notNull().references(() => academySubjects.id),
  topicId: uuid("topic_id").references(() => topics.id),
  examId: uuid("exam_id").references(() => academyExams.id),
  kind: text().notNull().default("theory"),
  format: text().notNull().default("open"),
  prompt: text().notNull(),
  /** Multiple choice: {options: string[], correct: number}. */
  choices: jsonb(),
  answer: text().notNull().default(""),
  provenance: text().notNull().default("user"),
  provenanceNote: text("provenance_note").notNull().default(""),
  collectedOn: date("collected_on", { mode: "string" }),
  version: version(),
  archivedAt: instant("archived_at"),
  createdAt: created(),
}, (t) => [
  check("academy_question_kind", sql`${t.kind} in ('theory','practice')`),
  check("academy_question_format", sql`${t.format} in ('open','oral','written','multiple_choice')`),
  check("academy_question_provenance", sql`${t.provenance} in ('real_exam','teacher','user','generated')`),
  check("academy_question_choices", sql`(${t.format} = 'multiple_choice') = (${t.choices} is not null)`),
  check("academy_question_prompt", sql`length(btrim(${t.prompt})) between 1 and 4000`),
  index("academy_question_subject_idx").on(t.subjectId, t.examId),
]);

/** A simulation built from existing questions and exercises. */
export const academyAssessments = thePlan.table("academy_assessments", {
  id: uuid().defaultRandom().primaryKey(),
  subjectId: uuid("subject_id").notNull().references(() => academySubjects.id),
  examId: uuid("exam_id").references(() => academyExams.id),
  title: text().notNull(),
  items: jsonb().notNull(),
  durationMinutes: integer("duration_minutes"),
  version: version(),
  archivedAt: instant("archived_at"),
  createdAt: created(),
}, (t) => [
  check("academy_assessment_duration", sql`${t.durationMinutes} between 1 and 600`),
  check("academy_assessment_title", sql`length(btrim(${t.title})) between 1 and 160`),
]);

/** One run of a simulation: answers, per-item evaluation with its source, and the frozen item content. */
export const academyAssessmentRuns = thePlan.table("academy_assessment_runs", {
  id: uuid().defaultRandom().primaryKey(),
  assessmentId: uuid("assessment_id").notNull().references(() => academyAssessments.id),
  status: text().notNull().default("running"),
  startedAt: instant("started_at").notNull().defaultNow(),
  endedAt: instant("ended_at"),
  items: jsonb().notNull(),
  answers: jsonb().notNull(),
  reflection: text().notNull().default(""),
  version: version(),
}, (t) => [check("academy_run_status", sql`${t.status} in ('running','submitted','reviewed')`), index("academy_run_assessment_idx").on(t.assessmentId)]);

export const academyFlashcards = thePlan.table("academy_flashcards", {
  id: uuid().defaultRandom().primaryKey(),
  subjectId: uuid("subject_id").notNull().references(() => academySubjects.id),
  topicId: uuid("topic_id").references(() => topics.id),
  pageId: uuid("page_id").references(() => academyPages.id),
  front: text().notNull(),
  back: text().notNull(),
  source: text().notNull().default(""),
  notes: text().notNull().default(""),
  spaced: boolean().notNull().default(true),
  box: integer().notNull().default(0),
  dueOn: date("due_on", { mode: "string" }),
  suspended: boolean().notNull().default(false),
  origin: text().notNull().default("user"),
  version: version(),
  archivedAt: instant("archived_at"),
  createdAt: created(),
  updatedAt: updated(),
}, (t) => [
  check("academy_flashcard_box", sql`${t.box} between 0 and 8`),
  check("academy_flashcard_front", sql`length(btrim(${t.front})) between 1 and 2000`),
  check("academy_flashcard_back", sql`length(${t.back}) <= 4000`),
  check("academy_flashcard_origin", sql`${t.origin} in ('user','import','demo','agent')`),
  index("academy_flashcard_due_idx").on(t.dueOn).where(sql`${t.archivedAt} is null and not ${t.suspended}`),
  index("academy_flashcard_subject_idx").on(t.subjectId, t.topicId),
]);

/** Review history: append-only; reproduces every due date (box and due before/after). */
export const academyReviews = thePlan.table("academy_reviews", {
  id: uuid().defaultRandom().primaryKey(),
  flashcardId: uuid("flashcard_id").notNull().references(() => academyFlashcards.id),
  kind: text().notNull().default("review"),
  reviewedAt: instant("reviewed_at").notNull().defaultNow(),
  reviewedOn: date("reviewed_on", { mode: "string" }).notNull(),
  grade: text(),
  answer: text().notNull().default(""),
  boxBefore: integer("box_before").notNull(),
  boxAfter: integer("box_after").notNull(),
  dueBefore: date("due_before", { mode: "string" }),
  dueAfter: date("due_after", { mode: "string" }),
  sessionId: uuid("session_id").references(() => academyStudySessions.id),
}, (t) => [
  check("academy_review_kind", sql`${t.kind} in ('review','reschedule','suspend','resume','reset')`),
  check("academy_review_grade", sql`${t.grade} is null or ${t.grade} in ('again','hard','good','easy')`),
  index("academy_review_card_idx").on(t.flashcardId, t.reviewedAt),
  index("academy_review_day_idx").on(t.reviewedOn),
]);

/** Generic canonical cross-links (topic/page ↔ resource, exercise, flashcard, question, session, goal, task). */
export const academyLinks = thePlan.table("academy_links", {
  id: uuid().defaultRandom().primaryKey(),
  fromKind: text("from_kind").notNull(),
  fromId: uuid("from_id").notNull(),
  toKind: text("to_kind").notNull(),
  toId: uuid("to_id").notNull(),
  note: text().notNull().default(""),
  createdAt: created(),
}, (t) => [
  uniqueIndex("academy_link_unique_idx").on(t.fromKind, t.fromId, t.toKind, t.toId),
  index("academy_link_to_idx").on(t.toKind, t.toId),
  check("academy_link_kinds", sql`${t.fromKind} in ('topic','page') and ${t.toKind} in ('topic','page','resource','exercise','flashcard','question','session','goal','task')`),
]);

export const academyImportRuns = thePlan.table("academy_import_runs", {
  id: uuid().defaultRandom().primaryKey(),
  format: text().notNull(),
  status: text().notNull().default("previewed"),
  subjectId: uuid("subject_id").references(() => academySubjects.id),
  summary: jsonb().notNull(),
  createdAt: created(),
  appliedAt: instant("applied_at"),
}, (t) => [
  check("academy_import_format", sql`${t.format} in ('markdown','csv','notion')`),
  check("academy_import_status", sql`${t.status} in ('previewed','applied','cancelled')`),
]);

/** Original identifiers of imported records: re-importing the same source updates instead of duplicating. */
export const academyExternalRefs = thePlan.table("academy_external_refs", {
  source: text().notNull(),
  externalId: text("external_id").notNull(),
  entity: text().notNull(),
  entityId: uuid("entity_id").notNull(),
  contentHash: text("content_hash").notNull(),
  runId: uuid("run_id").references(() => academyImportRuns.id),
  updatedAt: updated(),
}, (t) => [primaryKey({ columns: [t.source, t.externalId] }), check("academy_external_entity", sql`${t.entity} in ('subject','topic','page','flashcard','question','exercise','resource')`)]);

export const academyHistory = thePlan.table("academy_history", {
  id: uuid().defaultRandom().primaryKey(),
  entity: text().notNull(),
  entityId: text("entity_id").notNull(),
  action: text().notNull(),
  actor: text().notNull().default("owner"),
  before: jsonb(),
  after: jsonb(),
  createdAt: created(),
}, (t) => [
  check("academy_history_actor", sql`${t.actor} in ('owner','agent','import','demo')`),
  index("academy_history_entity_idx").on(t.entity, t.entityId, t.createdAt),
]);
