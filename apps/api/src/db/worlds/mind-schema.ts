import { sql } from "drizzle-orm";
import { boolean, check, index, integer, jsonb, primaryKey, real, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { thePlan } from "../namespace.js";

/**
 * Sprint 07.F · THE MIND tables (`mind_` prefix, migration 0027_world_mind).
 * Unified Inner Journal Engine (`mind_entries`, `mind_links`, `mind_groups`, `mind_group_items`, `mind_files`),
 * Mental Observatory Engine (`mind_checkins`) and Inner Vault preferences (`mind_settings`).
 * Privacy by default: `private_only = true`, `share_with_jarvis = false` on every entry and check-in.
 * Canonical reuse: missions stay in `tasks`, strategic decisions in `strategic_records`, goals in `goals`,
 * and attachments live under `PLAN_ATTACHMENT_DIR/mind`.
 */
const instant = (name: string) => timestamp(name, { withTimezone: true, mode: "string" });
const created = () => instant("created_at").notNull().defaultNow();
const updated = () => instant("updated_at").notNull().defaultNow();
const version = () => integer().notNull().default(1);

export const mindEntries = thePlan.table("mind_entries", {
  id: uuid().defaultRandom().primaryKey(),
  room: text().notNull(),
  kind: text().notNull(),
  title: text().notNull().default(""),
  body: text().notNull().default(""),
  tags: text().array().notNull().default(sql`'{}'::text[]`),
  occurredAt: instant("occurred_at"),
  datePrecision: text("date_precision").notNull().default("exact"),
  dateLabel: text("date_label").notNull().default(""),
  sourceKind: text("source_kind").notNull().default("original"),
  sourceAttribution: text("source_attribution").notNull().default(""),
  personLabel: text("person_label").notNull().default(""),
  favorite: boolean().notNull().default(false),
  inUniverse: boolean("in_universe").notNull().default(false),
  universeX: real("universe_x"),
  universeY: real("universe_y"),
  privateOnly: boolean("private_only").notNull().default(true),
  shareWithJarvis: boolean("share_with_jarvis").notNull().default(false),
  details: jsonb().notNull().default({}),
  origin: text().notNull().default("user"),
  version: version(),
  archivedAt: instant("archived_at"),
  deletedAt: instant("deleted_at"),
  createdAt: created(),
  updatedAt: updated(),
}, (t) => [
  check("mind_entry_room", sql`${t.room} in ('journal','mirror','thought','philosophy','memory','connection','quiet')`),
  check("mind_entry_kind", sql`${t.kind} in ('page','reflection','draft','identity','desire','fear','aspiration','belief','doubt','conflict','viewpoint','change','star','value','principle','quote','question','contradiction','vision','dialogue','idea','memory','dream','relationship','experience','expectation','boundary','conversation','contemplation')`),
  check("mind_entry_title", sql`length(${t.title}) <= 200`),
  check("mind_entry_body", sql`length(${t.body}) <= 40000`),
  check("mind_entry_date_precision", sql`${t.datePrecision} in ('exact','approximate','unknown')`),
  check("mind_entry_date_label", sql`length(${t.dateLabel}) <= 120`),
  check("mind_entry_source_kind", sql`${t.sourceKind} in ('original','quote','book','experience','dialogue')`),
  check("mind_entry_source_attr", sql`length(${t.sourceAttribution}) <= 240`),
  check("mind_entry_person", sql`length(${t.personLabel}) <= 120`),
  check("mind_entry_origin", sql`${t.origin} in ('user','demo','agent')`),
  check("mind_entry_version", sql`${t.version} > 0`),
  index("mind_entries_room_idx").on(t.room, t.archivedAt, t.updatedAt),
  index("mind_entries_universe_idx").on(t.inUniverse, t.archivedAt),
  index("mind_entries_occurred_idx").on(t.occurredAt),
  index("mind_entries_search_idx").using("gin", sql`to_tsvector('simple', ${t.title} || ' ' || ${t.body} || ' ' || ${t.sourceAttribution} || ' ' || ${t.personLabel} || ' ' || ${t.dateLabel})`),
]);

export const mindLinks = thePlan.table("mind_links", {
  id: uuid().defaultRandom().primaryKey(),
  sourceEntryId: uuid("source_entry_id").notNull().references(() => mindEntries.id, { onDelete: "cascade" }),
  targetEntryId: uuid("target_entry_id").references(() => mindEntries.id, { onDelete: "cascade" }),
  targetKind: text("target_kind").notNull().default("entry"),
  targetExternalId: uuid("target_external_id"),
  relation: text().notNull().default("relates"),
  note: text().notNull().default(""),
  createdAt: created(),
}, (t) => [
  check("mind_link_target_kind", sql`${t.targetKind} in ('entry','task','decision','goal')`),
  check("mind_link_relation", sql`${t.relation} in ('relates','echoes','contrasts','inspires','grounds','questions','links')`),
  check("mind_link_note", sql`length(${t.note}) <= 300`),
  check("mind_link_target_consistent", sql`(${t.targetKind} = 'entry' and ${t.targetEntryId} is not null and ${t.targetEntryId} <> ${t.sourceEntryId} and ${t.targetExternalId} is null) or (${t.targetKind} <> 'entry' and ${t.targetEntryId} is null and ${t.targetExternalId} is not null)`),
  index("mind_links_source_idx").on(t.sourceEntryId),
  index("mind_links_target_idx").on(t.targetEntryId),
  uniqueIndex("mind_links_unique_entry").on(t.sourceEntryId, t.targetEntryId, t.relation).where(sql`${t.targetKind} = 'entry'`),
  uniqueIndex("mind_links_unique_external").on(t.sourceEntryId, t.targetKind, t.targetExternalId, t.relation).where(sql`${t.targetKind} <> 'entry'`),
]);

export const mindGroups = thePlan.table("mind_groups", {
  id: uuid().defaultRandom().primaryKey(),
  kind: text().notNull(),
  name: text().notNull(),
  description: text().notNull().default(""),
  color: text().notNull().default("#9bb8ff"),
  centerX: real("center_x"),
  centerY: real("center_y"),
  version: version(),
  archivedAt: instant("archived_at"),
  createdAt: created(),
  updatedAt: updated(),
}, (t) => [
  check("mind_group_kind", sql`${t.kind} in ('constellation','nebula','orbit')`),
  check("mind_group_name", sql`length(btrim(${t.name})) between 1 and 120`),
  check("mind_group_desc", sql`length(${t.description}) <= 1000`),
  check("mind_group_color", sql`length(${t.color}) between 4 and 32`),
  check("mind_group_version", sql`${t.version} > 0`),
  index("mind_groups_kind_idx").on(t.kind, t.archivedAt),
]);

export const mindGroupItems = thePlan.table("mind_group_items", {
  groupId: uuid("group_id").notNull().references(() => mindGroups.id, { onDelete: "cascade" }),
  entryId: uuid("entry_id").notNull().references(() => mindEntries.id, { onDelete: "cascade" }),
  createdAt: created(),
}, (t) => [
  primaryKey({ name: "mind_group_items_pk", columns: [t.groupId, t.entryId] }),
  index("mind_group_items_entry_idx").on(t.entryId),
]);

export const mindCheckins = thePlan.table("mind_checkins", {
  id: uuid().defaultRandom().primaryKey(),
  recordedAt: instant("recorded_at").notNull().defaultNow(),
  emotions: text().array().notNull().default(sql`'{}'::text[]`),
  energy: integer(),
  stress: integer(),
  sleepQuality: integer("sleep_quality"),
  focus: integer(),
  rest: integer(),
  mentalLoad: integer("mental_load"),
  motivation: integer(),
  contextNote: text("context_note").notNull().default(""),
  entryId: uuid("entry_id").references(() => mindEntries.id, { onDelete: "set null" }),
  shareWithJarvis: boolean("share_with_jarvis").notNull().default(false),
  version: version(),
  createdAt: created(),
  updatedAt: updated(),
}, (t) => [
  check("mind_checkin_energy", sql`${t.energy} is null or ${t.energy} between 1 and 5`),
  check("mind_checkin_stress", sql`${t.stress} is null or ${t.stress} between 1 and 5`),
  check("mind_checkin_sleep", sql`${t.sleepQuality} is null or ${t.sleepQuality} between 1 and 5`),
  check("mind_checkin_focus", sql`${t.focus} is null or ${t.focus} between 1 and 5`),
  check("mind_checkin_rest", sql`${t.rest} is null or ${t.rest} between 1 and 5`),
  check("mind_checkin_load", sql`${t.mentalLoad} is null or ${t.mentalLoad} between 1 and 5`),
  check("mind_checkin_motivation", sql`${t.motivation} is null or ${t.motivation} between 1 and 5`),
  check("mind_checkin_note", sql`length(${t.contextNote}) <= 2000`),
  check("mind_checkin_version", sql`${t.version} > 0`),
  index("mind_checkins_recorded_idx").on(t.recordedAt),
]);

export const mindFiles = thePlan.table("mind_files", {
  id: uuid().defaultRandom().primaryKey(),
  entryId: uuid("entry_id").notNull().references(() => mindEntries.id, { onDelete: "cascade" }),
  filename: text().notNull(),
  mime: text().notNull(),
  size: integer().notNull(),
  storageKey: text("storage_key").notNull(),
  createdAt: created(),
}, (t) => [
  check("mind_file_size", sql`${t.size} > 0`),
  check("mind_file_filename", sql`length(btrim(${t.filename})) between 1 and 180`),
  index("mind_files_entry_idx").on(t.entryId),
]);

export const mindSettings = thePlan.table("mind_settings", {
  id: text().primaryKey(),
  discreetModeDefault: boolean("discreet_mode_default").notNull().default(false),
  hidePreviews: boolean("hide_previews").notNull().default(true),
  allowCrossWorldSignals: boolean("allow_cross_world_signals").notNull().default(false),
  uiLockEnabled: boolean("ui_lock_enabled").notNull().default(false),
  uiLockHash: text("ui_lock_hash"),
  quietDefaults: jsonb("quiet_defaults").notNull().default({ inhaleSec: 4, holdSec: 2, exhaleSec: 6, ambientSound: false }),
  version: version(),
  updatedAt: updated(),
}, (t) => [
  check("mind_settings_singleton", sql`${t.id} = 'default'`),
  check("mind_settings_version", sql`${t.version} > 0`),
]);
