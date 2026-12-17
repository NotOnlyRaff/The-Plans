import { sql } from "drizzle-orm";
import { boolean, check, foreignKey, index, integer, jsonb, real, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { academyFlashcards } from "./academy-schema.js";
import { thePlan } from "../namespace.js";
import { calendarEvents } from "../core/temporal-schema.js";
import { projects, resources } from "../core/world-schema.js";

/**
 * Sprint 07 · THE CYPHER tables (`cypher_` prefix, migration 0026_world_cypher, after THE BRIEFCASE's 0025).
 * Canonical reuse: artistic projects ARE canonical `projects` of the `rap` area (one optional profile record extends them),
 * the library IS canonical `resources`, planned sessions are canonical `calendar_events` (origin `cypher`), missions stay
 * `tasks`, flashcards stay THE ACADEMY's (`academy_flashcards`), economy stays Economic Intelligence.
 * Separations kept by the model: text ≠ revision ≠ annotation, analysis (computed, never stored) ≠ artist corrections
 * (`overrides`), idea ≠ its insertion in a text, flow variation ≠ text, take metadata ≠ audio file, session (actual) ≠ plan.
 */
const instant = (name: string) => timestamp(name, { withTimezone: true, mode: "string" });
const created = () => instant("created_at").notNull().defaultNow();
const updated = () => instant("updated_at").notNull().defaultNow();
const version = () => integer().notNull().default(1);
const origin = () => text().notNull().default("user");

export const cypherTexts = thePlan.table("cypher_texts", {
  id: uuid().defaultRandom().primaryKey(),
  title: text().notNull(),
  form: text().notNull().default("libero"),
  concept: text().notNull().default(""),
  theme: text().notNull().default(""),
  genre: text().notNull().default(""),
  mood: text().notNull().default(""),
  pointOfView: text("point_of_view").notNull().default(""),
  bpm: integer(),
  beatRef: text("beat_ref").notNull().default(""),
  projectId: uuid("project_id").references(() => projects.id),
  /** [{ id, kind, label, lines: string[], note }]: the whole structure is one versioned document. */
  sections: jsonb().notNull().default([]),
  notes: text().notNull().default(""),
  /** Artist corrections of the deterministic analysis (stress forms, interpreted syllables, rhyme families). */
  overrides: jsonb().notNull().default({}),
  origin: origin(),
  source: text(),
  externalId: text("external_id"),
  version: version(),
  archivedAt: instant("archived_at"),
  createdAt: created(),
  updatedAt: updated(),
}, (t) => [
  check("cypher_text_title", sql`length(btrim(${t.title})) between 1 and 160`),
  check("cypher_text_form", sql`${t.form} in ('rap','poesia','spoken-word','monologo','canzone','libero')`),
  check("cypher_text_bpm", sql`${t.bpm} is null or ${t.bpm} between 20 and 300`),
  check("cypher_text_origin", sql`${t.origin} in ('user','import','demo','agent')`),
  check("cypher_text_sections", sql`jsonb_typeof(${t.sections}) = 'array'`),
  check("cypher_text_version", sql`${t.version} > 0`),
  index("cypher_texts_updated_idx").on(t.archivedAt, t.updatedAt),
  index("cypher_texts_project_idx").on(t.projectId),
  index("cypher_texts_search_idx").using("gin", sql`to_tsvector('simple', ${t.title} || ' ' || ${t.concept} || ' ' || ${t.theme} || ' ' || ${t.sections}::text)`),
  uniqueIndex("cypher_texts_external_idx").on(t.source, t.externalId).where(sql`${t.externalId} is not null`),
]);

/** Immutable history: every checkpoint, named snapshot and restore keeps the previous document. */
export const cypherTextRevisions = thePlan.table("cypher_text_revisions", {
  id: uuid().defaultRandom().primaryKey(),
  textId: uuid("text_id").notNull().references(() => cypherTexts.id),
  version: integer().notNull(),
  reason: text().notNull().default("checkpoint"),
  note: text().notNull().default(""),
  snapshot: jsonb().notNull(),
  savedAt: instant("saved_at").notNull().defaultNow(),
}, (t) => [
  check("cypher_revision_reason", sql`${t.reason} in ('checkpoint','snapshot','restore','import')`),
  uniqueIndex("cypher_revision_unique").on(t.textId, t.version, t.reason),
  index("cypher_revision_text_idx").on(t.textId, t.savedAt),
]);

export const cypherAnnotations = thePlan.table("cypher_annotations", {
  id: uuid().defaultRandom().primaryKey(),
  textId: uuid("text_id").notNull().references(() => cypherTexts.id),
  /** Address of the verse («section:position»); empty for a comment on the page and for one whose verse is gone. */
  lineId: text("line_id"),
  anchor: text().notNull().default("line"),
  /** Words of the verse at the last save: they tell whether the address still holds. `quote` keeps the original ones. */
  lastLine: text("last_line"),
  quote: text().notNull().default(""),
  kind: text().notNull(),
  label: text().notNull().default(""),
  body: text().notNull().default(""),
  status: text().notNull().default("accepted"),
  origin: text().notNull().default("user"),
  version: version(),
  archivedAt: instant("archived_at"),
  createdAt: created(),
  updatedAt: updated(),
}, (t) => [
  check("cypher_annotation_kind", sql`${t.kind} in ('nota','figura','rima','accento','flow','revisione')`),
  check("cypher_annotation_status", sql`${t.status} in ('accepted','hypothesis','rejected')`),
  check("cypher_annotation_origin", sql`${t.origin} in ('user','analysis','agent')`),
  check("cypher_annotation_body", sql`length(${t.body}) <= 4000 and length(${t.label}) <= 120`),
  check("cypher_annotation_anchor", sql`${t.anchor} in ('line','page','lost') and (${t.anchor} = 'line') = (${t.lineId} is not null) and (${t.anchor} = 'line' or ${t.kind} = 'nota')`),
  index("cypher_annotation_text_idx").on(t.textId, t.lineId),
]);

export const cypherSessions = thePlan.table("cypher_sessions", {
  id: uuid().defaultRandom().primaryKey(),
  kind: text().notNull(),
  mode: text().notNull().default(""),
  title: text().notNull().default(""),
  config: jsonb().notNull().default({}),
  seed: integer(),
  words: jsonb().notNull().default([]),
  status: text().notNull().default("active"),
  startedAt: instant("started_at").notNull().defaultNow(),
  endedAt: instant("ended_at"),
  notes: text().notNull().default(""),
  reflection: text().notNull().default(""),
  textId: uuid("text_id").references(() => cypherTexts.id),
  calendarEventId: uuid("calendar_event_id").references(() => calendarEvents.id),
  version: version(),
  createdAt: created(),
  updatedAt: updated(),
}, (t) => [
  check("cypher_session_kind", sql`${t.kind} in ('freestyle','scrittura','voce','esercizio')`),
  check("cypher_session_status", sql`${t.status} in ('active','completed','abandoned')`),
  check("cypher_session_end", sql`${t.endedAt} is null or ${t.endedAt} >= ${t.startedAt}`),
  index("cypher_session_kind_idx").on(t.kind, t.startedAt),
]);

/** Recording metadata. The audio file lives in PLAN_ATTACHMENT_DIR/cypher (never in PostgreSQL). */
export const cypherTakes = thePlan.table("cypher_takes", {
  id: uuid().defaultRandom().primaryKey(),
  title: text().notNull(),
  textId: uuid("text_id").references(() => cypherTexts.id),
  textVersion: integer("text_version"),
  flowId: uuid("flow_id"),
  sessionId: uuid("session_id").references(() => cypherSessions.id),
  storageKey: text("storage_key").notNull(),
  mime: text().notNull(),
  bytes: integer().notNull(),
  durationMs: integer("duration_ms").notNull(),
  peak: real(),
  rmsDb: real("rms_db"),
  silence: jsonb().notNull().default([]),
  silenceThresholdDb: real("silence_threshold_db"),
  beatRef: text("beat_ref").notNull().default(""),
  offsetMs: integer("offset_ms").notNull().default(0),
  notes: text().notNull().default(""),
  favorite: boolean().notNull().default(false),
  origin: text().notNull().default("recording"),
  version: version(),
  archivedAt: instant("archived_at"),
  createdAt: created(),
  updatedAt: updated(),
}, (t) => [
  check("cypher_take_mime", sql`${t.mime} in ('audio/webm','audio/ogg','audio/mp4','audio/wav')`),
  check("cypher_take_size", sql`${t.bytes} between 1 and 104857600 and ${t.durationMs} between 0 and 3600000`),
  check("cypher_take_peak", sql`${t.peak} is null or ${t.peak} between 0 and 1`),
  check("cypher_take_origin", sql`${t.origin} in ('recording','import','demo')`),
  uniqueIndex("cypher_take_storage_idx").on(t.storageKey),
  index("cypher_take_text_idx").on(t.textId, t.createdAt),
]);

export const cypherFlows = thePlan.table("cypher_flows", {
  id: uuid().defaultRandom().primaryKey(),
  textId: uuid("text_id").notNull().references(() => cypherTexts.id),
  textVersion: integer("text_version"),
  name: text().notNull(),
  bpm: integer().notNull().default(90),
  beatsPerBar: integer("beats_per_bar").notNull().default(4),
  stepsPerBeat: integer("steps_per_beat").notNull().default(4),
  bars: integer().notNull().default(4),
  /** [{ bar, step, syllable, lineId, accent, pause, note }] placed by the artist. */
  cells: jsonb().notNull().default([]),
  lineIds: jsonb("line_ids").notNull().default([]),
  notes: text().notNull().default(""),
  beatRef: text("beat_ref").notNull().default(""),
  takeId: uuid("take_id").references(() => cypherTakes.id),
  version: version(),
  archivedAt: instant("archived_at"),
  createdAt: created(),
  updatedAt: updated(),
}, (t) => [
  check("cypher_flow_name", sql`length(btrim(${t.name})) between 1 and 120`),
  check("cypher_flow_grid", sql`${t.bpm} between 20 and 300 and ${t.beatsPerBar} between 1 and 12 and ${t.stepsPerBeat} in (1,2,3,4,6,8) and ${t.bars} between 1 and 64`),
  index("cypher_flow_text_idx").on(t.textId),
]);

export const cypherRecordKind = thePlan.enum("cypher_record_kind", [
  "idea", "lexeme", "collection", "journal", "artist", "work", "analysis", "identity", "project-profile", "exercise-attempt", "path-step", "technique-note",
]);

/**
 * One versioned record family for the lighter entities (Idea Bank, Personal Dictionary, collections, journal, atlas,
 * analyses, identity, project profiles, exercise attempts, learning path, technique notes): one table, validated per kind.
 */
export const cypherRecords = thePlan.table("cypher_records", {
  id: uuid().defaultRandom().primaryKey(),
  kind: cypherRecordKind().notNull(),
  title: text().notNull(),
  body: text().notNull().default(""),
  details: jsonb().$type<Record<string, unknown>>().notNull().default({}),
  tags: text().array().notNull().default(sql`'{}'::text[]`),
  state: text().notNull().default(""),
  textId: uuid("text_id").references(() => cypherTexts.id),
  projectId: uuid("project_id").references(() => projects.id),
  takeId: uuid("take_id").references(() => cypherTakes.id),
  sessionId: uuid("session_id").references(() => cypherSessions.id),
  recordId: uuid("record_id"),
  flashcardId: uuid("flashcard_id").references(() => academyFlashcards.id),
  resourceId: uuid("resource_id").references(() => resources.id),
  technique: text(),
  portfolio: boolean().notNull().default(false),
  origin: origin(),
  source: text(),
  externalId: text("external_id"),
  version: version(),
  archivedAt: instant("archived_at"),
  createdAt: created(),
  updatedAt: updated(),
}, (t) => [
  foreignKey({ name: "cypher_record_link_fk", columns: [t.recordId], foreignColumns: [t.id] }),
  check("cypher_record_title", sql`length(btrim(${t.title})) between 1 and 200`),
  check("cypher_record_body", sql`length(${t.body}) <= 20000`),
  check("cypher_record_origin", sql`${t.origin} in ('user','import','demo','agent')`),
  check("cypher_record_no_self", sql`${t.recordId} is null or ${t.recordId} <> ${t.id}`),
  check("cypher_record_version", sql`${t.version} > 0`),
  index("cypher_records_kind_idx").on(t.kind, t.archivedAt, t.updatedAt),
  index("cypher_records_text_idx").on(t.textId),
  index("cypher_records_project_idx").on(t.projectId),
  index("cypher_records_record_idx").on(t.recordId),
  index("cypher_records_search_idx").using("gin", sql`to_tsvector('simple', ${t.title} || ' ' || ${t.body} || ' ' || ${t.details}::text)`),
  uniqueIndex("cypher_records_external_idx").on(t.source, t.externalId).where(sql`${t.externalId} is not null`),
  uniqueIndex("cypher_project_profile_unique").on(t.projectId).where(sql`${t.kind} = 'project-profile'`),
  uniqueIndex("cypher_identity_unique").on(t.kind).where(sql`${t.kind} = 'identity'`),
  uniqueIndex("cypher_path_step_unique").on(t.technique).where(sql`${t.kind} = 'path-step'`),
]);

export const cypherRecordRevisions = thePlan.table("cypher_record_revisions", {
  recordId: uuid("record_id").notNull().references(() => cypherRecords.id),
  version: integer().notNull(),
  snapshot: jsonb().notNull(),
  savedAt: instant("saved_at").notNull().defaultNow(),
}, (t) => [uniqueIndex("cypher_record_revision_unique").on(t.recordId, t.version)]);

/** Insertion of an idea (or another record) into a text: the idea stays one record, the text keeps where it was used. */
export const cypherLinks = thePlan.table("cypher_links", {
  id: uuid().defaultRandom().primaryKey(),
  recordId: uuid("record_id").notNull().references(() => cypherRecords.id),
  textId: uuid("text_id").notNull().references(() => cypherTexts.id),
  lineId: text("line_id").notNull().default(""),
  relation: text().notNull().default("inserita"),
  createdAt: created(),
}, (t) => [
  check("cypher_link_relation", sql`${t.relation} in ('inserita','ispirazione','riferimento')`),
  uniqueIndex("cypher_link_unique").on(t.recordId, t.textId, t.relation),
  index("cypher_link_text_idx").on(t.textId),
]);
