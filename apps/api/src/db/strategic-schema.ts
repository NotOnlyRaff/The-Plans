
import { sql } from "drizzle-orm";
import { check, foreignKey, index, integer, jsonb, primaryKey, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { thePlan } from "./namespace.js";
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
  check("strategic_record_kind", sql`${table.kind} in ('vision','scenario','season','review','decision','indicator','dossier')`),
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
}, (table) => [
  primaryKey({ columns: [table.from, table.to, table.kind] }),
  check("strategic_relation_distinct", sql`${table.from} <> ${table.to}`),
  check("strategic_relation_kind", sql`${table.kind} in ('dependency','synergy','conflict')`),
]);
