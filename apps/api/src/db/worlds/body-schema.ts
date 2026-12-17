import { sql } from "drizzle-orm";
import { check, date, foreignKey, index, integer, jsonb, numeric, primaryKey, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { thePlan } from "../namespace.js";
import { calendarEvents } from "../core/temporal-schema.js";
import { tasks } from "../core/task-schema.js";
import { goals } from "../core/world-schema.js";

/**
 * Sprint 07 · THE BODY tables (`body_` prefix, owner: the BODY branch, migration 0022_world_body).
 * Catalog rows (origin `catalog`) are synced idempotently from versioned code content; every personal row is separate.
 * Health rows (injuries, events, journeys, measurements, journal, files of category `health`) are never overwritten:
 * corrections are new rows that supersede old ones. Program versions and session snapshots are immutable.
 */
const instant = (name: string) => timestamp(name, { withTimezone: true, mode: "string" });
const created = () => instant("created_at").notNull().defaultNow();
const sides = sql`('left','right','bilateral','none','unknown')`;

export const bodyCatalogState = thePlan.table("body_catalog_state", {
  key: text().primaryKey(),
  version: text().notNull(),
  syncedAt: instant("synced_at").notNull().defaultNow(),
});

export const bodyStructures = thePlan.table("body_structures", {
  id: text().primaryKey(),
  kind: text().notNull(),
  parentId: text("parent_id"),
  nameIt: text("name_it").notNull(),
  nameEn: text("name_en").notNull(),
  data: jsonb().notNull(),
}, (t) => [
  foreignKey({ columns: [t.parentId], foreignColumns: [t.id], name: "body_structure_parent_fk" }),
  check("body_structure_kind", sql`${t.kind} in ('region','group','muscle','head','portion','joint','ligament','tendon','meniscus','cartilage','bone','fascia')`),
  index("body_structure_parent_idx").on(t.parentId),
]);

export const bodyMovements = thePlan.table("body_movements", {
  id: text().primaryKey(),
  nameIt: text("name_it").notNull(),
  jointId: text("joint_id").notNull().references(() => bodyStructures.id),
  data: jsonb().notNull(),
});

export const bodyExercises = thePlan.table("body_exercises", {
  id: text().primaryKey(),
  origin: text().notNull(),
  nameIt: text("name_it").notNull(),
  nameEn: text("name_en").notNull().default(""),
  pattern: text().notNull(),
  level: text().notNull(),
  laterality: text().notNull(),
  data: jsonb().notNull(),
  version: integer().notNull().default(1),
  archivedAt: instant("archived_at"),
  createdAt: created(),
  updatedAt: instant("updated_at").notNull().defaultNow(),
}, (t) => [
  check("body_exercise_origin", sql`${t.origin} in ('catalog','personal','import')`),
  check("body_exercise_name", sql`length(btrim(${t.nameIt})) between 1 and 160`),
  check("body_exercise_level", sql`${t.level} in ('base','intermedio','avanzato')`),
  check("body_exercise_laterality", sql`${t.laterality} in ('bilateral','unilateral','alternating')`),
  index("body_exercise_pattern_idx").on(t.pattern),
]);

export const bodyExerciseMuscles = thePlan.table("body_exercise_muscles", {
  exerciseId: text("exercise_id").notNull().references(() => bodyExercises.id, { onDelete: "cascade" }),
  structureId: text("structure_id").notNull().references(() => bodyStructures.id),
  role: text().notNull(),
}, (t) => [
  primaryKey({ columns: [t.exerciseId, t.structureId, t.role] }),
  check("body_exercise_muscle_role", sql`${t.role} in ('primary','secondary','stabilizer')`),
  index("body_exercise_muscle_structure_idx").on(t.structureId),
]);

/** Private notes of the owner on any exercise (catalog included): never part of the public catalog. */
export const bodyExerciseNotes = thePlan.table("body_exercise_notes", {
  exerciseId: text("exercise_id").primaryKey().references(() => bodyExercises.id),
  notes: text().notNull(),
  origin: text().notNull().default("owner"),
  updatedAt: instant("updated_at").notNull().defaultNow(),
}, (t) => [check("body_exercise_note_origin", sql`${t.origin} in ('owner','import')`)]);

/** Local files of THE BODY (exercise images, clinical documents). Category `health` follows the health permissions. */
export const bodyFiles = thePlan.table("body_files", {
  id: uuid().defaultRandom().primaryKey(),
  category: text().notNull(),
  ownerKind: text("owner_kind").notNull(),
  ownerId: text("owner_id").notNull(),
  filename: text().notNull(),
  mime: text().notNull(),
  size: integer().notNull(),
  storageKey: text("storage_key").notNull(),
  title: text().notNull().default(""),
  /** Provenance: who made it and under which license (user upload = personal, never redistributed). */
  author: text().notNull().default(""),
  license: text().notNull().default("personale"),
  sourceUrl: text("source_url"),
  origin: text().notNull().default("upload"),
  createdAt: created(),
  deletedAt: instant("deleted_at"),
}, (t) => [
  check("body_file_category", sql`${t.category} in ('body','health')`),
  check("body_file_owner", sql`${t.ownerKind} in ('exercise','injury','injury_event','journey','measurement','journal')`),
  check("body_file_origin", sql`${t.origin} in ('upload','import')`),
  check("body_file_size", sql`${t.size} > 0`),
  index("body_file_owner_idx").on(t.ownerKind, t.ownerId),
]);

export const bodyPrograms = thePlan.table("body_programs", {
  id: uuid().defaultRandom().primaryKey(),
  title: text().notNull(),
  kind: text().notNull(),
  status: text().notNull().default("draft"),
  currentVersion: integer("current_version").notNull().default(1),
  goalId: uuid("goal_id").references(() => goals.id),
  taskId: uuid("task_id").references(() => tasks.id),
  notes: text().notNull().default(""),
  version: integer().notNull().default(1),
  archivedAt: instant("archived_at"),
  createdAt: created(),
  updatedAt: instant("updated_at").notNull().defaultNow(),
}, (t) => [
  check("body_program_kind", sql`${t.kind} in ('single','weekly','progressive')`),
  check("body_program_status", sql`${t.status} in ('draft','active','completed','archived')`),
  check("body_program_title", sql`length(btrim(${t.title})) between 1 and 160`),
]);

/** Immutable snapshots: editing a program always adds a version; sessions keep the version they were planned from. */
export const bodyProgramVersions = thePlan.table("body_program_versions", {
  programId: uuid("program_id").notNull().references(() => bodyPrograms.id),
  number: integer().notNull(),
  structure: jsonb().notNull(),
  note: text().notNull().default(""),
  createdAt: created(),
}, (t) => [primaryKey({ columns: [t.programId, t.number] })]);

export const bodyProgramVersionExercises = thePlan.table("body_program_version_exercises", {
  programId: uuid("program_id").notNull(),
  number: integer().notNull(),
  exerciseId: text("exercise_id").notNull().references(() => bodyExercises.id),
}, (t) => [
  primaryKey({ columns: [t.programId, t.number, t.exerciseId] }),
  foreignKey({ columns: [t.programId, t.number], foreignColumns: [bodyProgramVersions.programId, bodyProgramVersions.number], name: "body_pve_version_fk" }),
  index("body_pve_exercise_idx").on(t.exerciseId),
]);

export const bodySessions = thePlan.table("body_sessions", {
  id: uuid().defaultRandom().primaryKey(),
  programId: uuid("program_id").references(() => bodyPrograms.id),
  programVersion: integer("program_version"),
  /** Path of the planned session inside the program version, e.g. `w2/d1/s1`. */
  sessionKey: text("session_key"),
  title: text().notNull(),
  status: text().notNull().default("planned"),
  plannedFor: date("planned_for", { mode: "string" }),
  calendarEventId: uuid("calendar_event_id").references(() => calendarEvents.id),
  /** Frozen copy of the planned session: later program edits never change it. */
  planSnapshot: jsonb("plan_snapshot").notNull(),
  startedAt: instant("started_at"),
  pausedAt: instant("paused_at"),
  /** Set while the session clock runs; active time = active_seconds + (now - running_since). */
  runningSince: instant("running_since"),
  endedAt: instant("ended_at"),
  activeSeconds: integer("active_seconds").notNull().default(0),
  perceivedEffort: integer("perceived_effort"),
  notes: text().notNull().default(""),
  origin: text().notNull().default("app"),
  version: integer().notNull().default(1),
  createdAt: created(),
  updatedAt: instant("updated_at").notNull().defaultNow(),
}, (t) => [
  check("body_session_status", sql`${t.status} in ('planned','in_progress','paused','completed','abandoned','skipped')`),
  check("body_session_effort", sql`${t.perceivedEffort} is null or ${t.perceivedEffort} between 1 and 10`),
  check("body_session_program", sql`(${t.programId} is null) = (${t.programVersion} is null)`),
  check("body_session_origin", sql`${t.origin} in ('app','import','agent')`),
  foreignKey({ columns: [t.programId, t.programVersion], foreignColumns: [bodyProgramVersions.programId, bodyProgramVersions.number], name: "body_session_version_fk" }),
  index("body_session_planned_idx").on(t.plannedFor),
  uniqueIndex("body_session_single_live").on(t.status).where(sql`${t.status} in ('in_progress','paused')`),
]);

export const bodySessionExercises = thePlan.table("body_session_exercises", {
  id: uuid().defaultRandom().primaryKey(),
  sessionId: uuid("session_id").notNull().references(() => bodySessions.id),
  position: integer().notNull(),
  blockLabel: text("block_label").notNull().default(""),
  exerciseId: text("exercise_id").notNull().references(() => bodyExercises.id),
  /** Planned parameters copied from the snapshot (sets, reps range, load, rest, tempo, RPE/RIR, side…). */
  planned: jsonb().notNull(),
  substitutedFrom: text("substituted_from").references(() => bodyExercises.id),
  status: text().notNull().default("pending"),
  notes: text().notNull().default(""),
}, (t) => [
  check("body_session_exercise_status", sql`${t.status} in ('pending','done','skipped')`),
  uniqueIndex("body_session_exercise_position").on(t.sessionId, t.position),
  index("body_session_exercise_exercise_idx").on(t.exerciseId),
]);

/** One row per executed set. Missing values stay null: null never means zero. */
export const bodySetLogs = thePlan.table("body_set_logs", {
  id: uuid().defaultRandom().primaryKey(),
  sessionExerciseId: uuid("session_exercise_id").notNull().references(() => bodySessionExercises.id),
  setNumber: integer("set_number").notNull(),
  side: text().notNull().default("none"),
  reps: integer(),
  loadKg: numeric("load_kg", { precision: 7, scale: 2 }),
  durationSeconds: integer("duration_seconds"),
  distanceMeters: numeric("distance_meters", { precision: 9, scale: 1 }),
  rpe: numeric({ precision: 3, scale: 1 }),
  rir: integer(),
  kind: text().notNull().default("work"),
  notes: text().notNull().default(""),
  loggedAt: instant("logged_at").notNull().defaultNow(),
  deletedAt: instant("deleted_at"),
}, (t) => [
  check("body_set_side", sql`${t.side} in ${sides}`),
  check("body_set_kind", sql`${t.kind} in ('work','warmup','drop','failure')`),
  check("body_set_values", sql`(${t.reps} is null or ${t.reps} between 0 and 1000) and (${t.loadKg} is null or ${t.loadKg} between 0 and 2000) and (${t.durationSeconds} is null or ${t.durationSeconds} between 0 and 86400) and (${t.rpe} is null or ${t.rpe} between 1 and 10) and (${t.rir} is null or ${t.rir} between 0 and 20) and (${t.distanceMeters} is null or ${t.distanceMeters} >= 0)`),
  check("body_set_something", sql`${t.reps} is not null or ${t.durationSeconds} is not null or ${t.distanceMeters} is not null`),
  index("body_set_exercise_idx").on(t.sessionExerciseId, t.setNumber),
]);

export const bodyInjuries = thePlan.table("body_injuries", {
  id: uuid().defaultRandom().primaryKey(),
  title: text().notNull(),
  side: text().notNull().default("unknown"),
  status: text().notNull().default("active"),
  /** Partial dates are allowed: precision tells how much of `onset_on` is known. */
  onsetOn: date("onset_on", { mode: "string" }),
  onsetPrecision: text("onset_precision").notNull().default("unknown"),
  notes: text().notNull().default(""),
  version: integer().notNull().default(1),
  archivedAt: instant("archived_at"),
  createdAt: created(),
  updatedAt: instant("updated_at").notNull().defaultNow(),
}, (t) => [
  check("body_injury_side", sql`${t.side} in ${sides}`),
  check("body_injury_status", sql`${t.status} in ('active','recovering','resolved','chronic','unknown')`),
  check("body_injury_precision", sql`${t.onsetPrecision} in ('day','month','year','unknown') and ((${t.onsetPrecision} = 'unknown') = (${t.onsetOn} is null))`),
  check("body_injury_title", sql`length(btrim(${t.title})) between 1 and 160`),
]);

export const bodyInjuryStructures = thePlan.table("body_injury_structures", {
  injuryId: uuid("injury_id").notNull().references(() => bodyInjuries.id),
  structureId: text("structure_id").notNull().references(() => bodyStructures.id),
}, (t) => [primaryKey({ columns: [t.injuryId, t.structureId] })]);

/** Insert-only timeline of an injury: procedures and revisions are separate events, corrections supersede. */
export const bodyInjuryEvents = thePlan.table("body_injury_events", {
  id: uuid().defaultRandom().primaryKey(),
  injuryId: uuid("injury_id").notNull().references(() => bodyInjuries.id),
  kind: text().notNull(),
  title: text().notNull(),
  occurredOn: date("occurred_on", { mode: "string" }),
  precision: text().notNull().default("unknown"),
  side: text().notNull().default("unknown"),
  details: text().notNull().default(""),
  professional: text().notNull().default(""),
  supersedes: uuid(),
  createdAt: created(),
}, (t) => [
  foreignKey({ columns: [t.supersedes], foreignColumns: [t.id], name: "body_injury_event_supersedes_fk" }),
  check("body_injury_event_kind", sql`${t.kind} in ('onset','diagnosis','procedure','revision','visit','imaging','therapy','milestone','setback','note')`),
  check("body_injury_event_side", sql`${t.side} in ${sides}`),
  check("body_injury_event_precision", sql`${t.precision} in ('day','month','year','unknown') and ((${t.precision} = 'unknown') = (${t.occurredOn} is null))`),
  uniqueIndex("body_injury_event_superseded_once").on(t.supersedes).where(sql`${t.supersedes} is not null`),
  index("body_injury_event_injury_idx").on(t.injuryId, t.occurredOn),
]);

/** A recovery path indicated by a professional and transcribed by the owner: THE BODY never generates or advances it. */
export const bodyRecoveryJourneys = thePlan.table("body_recovery_journeys", {
  id: uuid().defaultRandom().primaryKey(),
  injuryId: uuid("injury_id").notNull().references(() => bodyInjuries.id),
  title: text().notNull(),
  status: text().notNull().default("active"),
  indicatedBy: text("indicated_by").notNull().default(""),
  startedOn: date("started_on", { mode: "string" }),
  notes: text().notNull().default(""),
  version: integer().notNull().default(1),
  createdAt: created(),
  updatedAt: instant("updated_at").notNull().defaultNow(),
}, (t) => [check("body_journey_status", sql`${t.status} in ('active','paused','completed','archived')`)]);

export const bodyRecoveryPhases = thePlan.table("body_recovery_phases", {
  id: uuid().defaultRandom().primaryKey(),
  journeyId: uuid("journey_id").notNull().references(() => bodyRecoveryJourneys.id),
  position: integer().notNull(),
  title: text().notNull(),
  goals: text().notNull().default(""),
  /** Criteria as written by the professional: displayed, never evaluated automatically. */
  criteria: text().notNull().default(""),
  status: text().notNull().default("planned"),
  startedOn: date("started_on", { mode: "string" }),
  endedOn: date("ended_on", { mode: "string" }),
  version: integer().notNull().default(1),
}, (t) => [
  check("body_phase_status", sql`${t.status} in ('planned','active','completed')`),
  uniqueIndex("body_phase_position").on(t.journeyId, t.position),
]);

export const bodyRestrictions = thePlan.table("body_restrictions", {
  id: uuid().defaultRandom().primaryKey(),
  journeyId: uuid("journey_id").notNull().references(() => bodyRecoveryJourneys.id),
  phaseId: uuid("phase_id").references(() => bodyRecoveryPhases.id),
  description: text().notNull(),
  structureId: text("structure_id").references(() => bodyStructures.id),
  movementId: text("movement_id").references(() => bodyMovements.id),
  exerciseId: text("exercise_id").references(() => bodyExercises.id),
  limitText: text("limit_text").notNull().default(""),
  validFrom: date("valid_from", { mode: "string" }),
  validTo: date("valid_to", { mode: "string" }),
  source: text().notNull().default(""),
  liftedAt: instant("lifted_at"),
  createdAt: created(),
}, (t) => [check("body_restriction_range", sql`${t.validTo} is null or ${t.validFrom} is null or ${t.validTo} >= ${t.validFrom}`)]);

/** Measurements: a missing value is simply not recorded (never a zero). */
export const bodyMeasurements = thePlan.table("body_measurements", {
  id: uuid().defaultRandom().primaryKey(),
  injuryId: uuid("injury_id").references(() => bodyInjuries.id),
  measuredOn: date("measured_on", { mode: "string" }).notNull(),
  kind: text().notNull(),
  label: text().notNull(),
  side: text().notNull().default("none"),
  value: numeric({ precision: 10, scale: 2 }).notNull(),
  unit: text().notNull(),
  method: text().notNull().default(""),
  source: text().notNull().default("self"),
  context: text().notNull().default(""),
  supersedes: uuid(),
  createdAt: created(),
}, (t) => [
  foreignKey({ columns: [t.supersedes], foreignColumns: [t.id], name: "body_measurement_supersedes_fk" }),
  check("body_measurement_side", sql`${t.side} in ${sides}`),
  check("body_measurement_kind", sql`${t.kind} in ('rom','circumference','strength','pain','hop','balance','bodyweight','other')`),
  check("body_measurement_source", sql`${t.source} in ('self','professional','device','import')`),
  check("body_measurement_unit", sql`length(btrim(${t.unit})) between 1 and 20`),
  uniqueIndex("body_measurement_superseded_once").on(t.supersedes).where(sql`${t.supersedes} is not null`),
  index("body_measurement_kind_idx").on(t.kind, t.label, t.measuredOn),
]);

export const bodyJournal = thePlan.table("body_journal", {
  id: uuid().defaultRandom().primaryKey(),
  injuryId: uuid("injury_id").references(() => bodyInjuries.id),
  entryOn: date("entry_on", { mode: "string" }).notNull(),
  pain: integer(),
  swelling: text(),
  sleep: text(),
  notes: text().notNull().default(""),
  version: integer().notNull().default(1),
  createdAt: created(),
  updatedAt: instant("updated_at").notNull().defaultNow(),
}, (t) => [
  check("body_journal_pain", sql`${t.pain} is null or ${t.pain} between 0 and 10`),
  check("body_journal_swelling", sql`${t.swelling} is null or ${t.swelling} in ('none','mild','moderate','marked')`),
]);

export const bodyImportRuns = thePlan.table("body_import_runs", {
  id: uuid().defaultRandom().primaryKey(),
  source: text().notNull(),
  status: text().notNull().default("preview"),
  preview: jsonb().notNull(),
  result: jsonb(),
  createdAt: created(),
  appliedAt: instant("applied_at"),
}, (t) => [
  check("body_import_source", sql`${t.source} in ('notion-export')`),
  check("body_import_status", sql`${t.status} in ('preview','applied','cancelled')`),
]);

/** Idempotency of imports: the same external record always maps to the same local record. */
export const bodyExternalRefs = thePlan.table("body_external_refs", {
  source: text().notNull(),
  externalId: text("external_id").notNull(),
  entityKind: text("entity_kind").notNull(),
  entityId: text("entity_id").notNull(),
  contentHash: text("content_hash").notNull(),
  runId: uuid("run_id").notNull().references(() => bodyImportRuns.id),
  createdAt: created(),
}, (t) => [
  primaryKey({ columns: [t.source, t.externalId] }),
  check("body_external_kind", sql`${t.entityKind} in ('exercise','muscle_group','program','session','file')`),
]);

export const bodyHistory = thePlan.table("body_history", {
  id: uuid().defaultRandom().primaryKey(),
  entity: text().notNull(),
  entityId: text("entity_id").notNull(),
  action: text().notNull(),
  actor: text().notNull().default("owner"),
  before: jsonb(),
  after: jsonb(),
  createdAt: created(),
}, (t) => [
  check("body_history_actor", sql`${t.actor} in ('owner','agent','import','catalog')`),
  index("body_history_entity_idx").on(t.entity, t.entityId, t.createdAt),
]);

