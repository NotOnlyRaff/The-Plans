
import { sql } from "drizzle-orm";
import { check, date, foreignKey, index, integer, jsonb, primaryKey, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { thePlan } from "../namespace.js";
import { goals } from "./world-schema.js";

export const strategicRecords = thePlan.table("strategic_records", {
  id: uuid().defaultRandom().primaryKey(),
  kind: text().notNull(),
  title: text().notNull(),
  status: text().notNull().default("active"),
  data: jsonb().notNull(),
  goalId: uuid("goal_id").references(() => goals.id),
  version: integer().notNull().default(1),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
}, (table) => [
  check("strategic_record_kind", sql`${table.kind} in ('vision','scenario','season','review','decision','indicator','dossier','review-plan','analysis')`),
  check("strategic_indicator_goal", sql`(${table.kind} = 'indicator') = (${table.goalId} is not null)`),
  index("strategic_record_goal").on(table.goalId),
  check("strategic_record_status", sql`${table.status} in ('active','paused','archived')`),
  check("strategic_record_title", sql`length(btrim(${table.title})) between 1 and 160`),
  index("strategic_record_kind_updated").on(table.kind, table.updatedAt, table.id),
]);

export const strategicRevisions = thePlan.table("strategic_revisions", {
  recordId: uuid("record_id").notNull().references(() => strategicRecords.id),
  version: integer().notNull(),
  snapshot: jsonb().notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
}, (table) => [primaryKey({ columns: [table.recordId, table.version] })]);

export const strategicDecisionSources = thePlan.table("strategic_decision_sources", {
  dossierId: uuid("dossier_id").notNull(),
  dossierVersion: integer("dossier_version").notNull(),
  sourceId: uuid("source_id").notNull(),
  sourceVersion: integer("source_version").notNull(),
}, (table) => [
  primaryKey({ columns: [table.dossierId, table.dossierVersion, table.sourceId, table.sourceVersion] }),
  foreignKey({ columns: [table.dossierId, table.dossierVersion], foreignColumns: [strategicRevisions.recordId, strategicRevisions.version], name: "decision_dossier_revision_fk" }),
  foreignKey({ columns: [table.sourceId, table.sourceVersion], foreignColumns: [strategicRevisions.recordId, strategicRevisions.version], name: "decision_source_revision_fk" }),
  index("decision_source_revision_idx").on(table.sourceId, table.sourceVersion),
]);

export const strategicGoalRelations = thePlan.table("strategic_goal_relations", {
  from: uuid("from_goal").notNull().references(() => goals.id),
  to: uuid("to_goal").notNull().references(() => goals.id),
  kind: text().notNull(),
  note: text().notNull().default(""),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
}, (table) => [
  primaryKey({ columns: [table.from, table.to, table.kind] }),
  check("strategic_relation_distinct", sql`${table.from} <> ${table.to}`),
  check("strategic_relation_kind", sql`${table.kind} in ('dependency','synergy','conflict','shared-resource','consequence')`),
]);

/** Sprint 06.4 · append-only history of goal lifecycle, relations, seasons and review plans. No foreign key: a removed relation keeps its trace. */
export const strategicEvents = thePlan.table("strategic_events", {
  id: uuid().defaultRandom().primaryKey(),
  subjectKind: text("subject_kind").notNull(),
  subjectId: text("subject_id").notNull(),
  action: text().notNull(),
  detail: jsonb().notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
}, (table) => [
  check("strategic_event_subject", sql`${table.subjectKind} in ('goal','relation')`),
  index("strategic_event_subject_idx").on(table.subjectKind, table.subjectId, table.createdAt),
]);

/** Sprint 06.4 · local, deduplicated suggestions to revisit something. Evaluated on access, never applied automatically. */
export const strategicSignals = thePlan.table("strategic_signals", {
  id: uuid().defaultRandom().primaryKey(),
  key: text().notNull(),
  origin: text().notNull(),
  subjectKind: text("subject_kind").notNull(),
  subjectId: text("subject_id"),
  title: text().notNull(),
  reason: text().notNull(),
  evidence: jsonb().notNull(),
  evidenceHash: text("evidence_hash").notNull(),
  status: text().notNull().default("open"),
  seenCount: integer("seen_count").notNull().default(1),
  firstSeenAt: timestamp("first_seen_at", { withTimezone: true }).defaultNow().notNull(),
  lastSeenAt: timestamp("last_seen_at", { withTimezone: true }).defaultNow().notNull(),
  snoozedUntil: date("snoozed_until"),
  handledAt: timestamp("handled_at", { withTimezone: true }),
  reviewId: uuid("review_id").references(() => strategicRecords.id),
  version: integer().notNull().default(1),
}, (table) => [
  uniqueIndex("strategic_signal_key").on(table.key),
  check("strategic_signal_status", sql`${table.status} in ('open','snoozed','dismissed','cleared','reviewed')`),
  check("strategic_signal_origin", sql`${table.origin} in ('periodic','adaptive','checkpoint')`),
  index("strategic_signal_status_idx").on(table.status, table.lastSeenAt),
]);

/** Sprint 06.4 · exact revision links between strategic records (decision to dossier, review to what it examined). */
export const strategicLinks = thePlan.table("strategic_links", {
  ownerId: uuid("owner_id").notNull(),
  ownerVersion: integer("owner_version").notNull(),
  targetId: uuid("target_id").notNull(),
  targetVersion: integer("target_version").notNull(),
  role: text().notNull(),
}, (table) => [
  primaryKey({ columns: [table.ownerId, table.ownerVersion, table.targetId, table.targetVersion, table.role] }),
  foreignKey({ columns: [table.ownerId, table.ownerVersion], foreignColumns: [strategicRevisions.recordId, strategicRevisions.version], name: "strategic_link_owner_fk" }),
  foreignKey({ columns: [table.targetId, table.targetVersion], foreignColumns: [strategicRevisions.recordId, strategicRevisions.version], name: "strategic_link_target_fk" }),
  index("strategic_link_target_idx").on(table.targetId, table.targetVersion),
]);
