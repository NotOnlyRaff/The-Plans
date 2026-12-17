import type { BreakItem } from "@the-plan/contracts/world-break";
import { sql } from "drizzle-orm";
import { check, date, index, integer, jsonb, primaryKey, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { thePlan } from "../namespace.js";
import { tasks } from "../core/task-schema.js";
import { goals, projects, resources } from "../core/world-schema.js";

export const breakItems = thePlan.table("break_items", {
  id: uuid("id").defaultRandom().primaryKey(),
  kind: text("kind").$type<BreakItem["kind"]>().notNull(),
  title: text("title").notNull(),
  body: text("body").default("").notNull(),
  date: date("entry_date"),
  state: text("state").default("").notNull(),
  data: jsonb("data").$type<Record<string, unknown>>().default({}).notNull(),
  projectId: uuid("project_id").references(() => projects.id),
  goalId: uuid("goal_id").references(() => goals.id, { onDelete: "set null" }),
  taskId: uuid("task_id").references(() => tasks.id, { onDelete: "set null" }),
  resourceId: uuid("resource_id").references(() => resources.id, { onDelete: "set null" }),
  version: integer("version").default(1).notNull(),
  archivedAt: timestamp("archived_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
}, (table) => [
  check("break_kind_values", sql`${table.kind} in ('module','week','activity','practice','root','listening','release','analysis','library','collection','technique','production','version','journal','glossary','settings','pattern','progression','sample','attempt','preset','legacy')`),
  check("break_title_length", sql`length(btrim(${table.title})) between 1 and 200`),
  check("break_data_object", sql`jsonb_typeof(${table.data}) = 'object'`),
  check("break_project_required", sql`${table.kind} NOT IN ('production','version') OR ${table.projectId} IS NOT NULL`),
  index("break_items_kind_date_idx").on(table.kind, table.archivedAt, table.updatedAt),
  index("break_items_project_idx").on(table.projectId),
  index("break_items_search_idx").using("gin", sql`to_tsvector('simple', ${table.title} || ' ' || ${table.body} || ' ' || ${table.data}::text)`),
  uniqueIndex("break_production_unique").on(table.projectId).where(sql`${table.kind} = 'production'`),
  uniqueIndex("break_settings_unique").on(table.kind).where(sql`${table.kind} = 'settings'`),
  uniqueIndex("break_activity_catalog_unique").on(sql`(${table.data}->>'catalogId')`).where(sql`${table.kind} = 'activity' AND ${table.data} ? 'catalogId'`),
]);

export const breakRevisions = thePlan.table("break_revisions", {
  itemId: uuid("item_id").notNull().references(() => breakItems.id),
  version: integer("version").notNull(),
  snapshot: jsonb("snapshot").$type<BreakItem>().notNull(),
  savedAt: timestamp("saved_at", { withTimezone: true }).defaultNow().notNull(),
}, (table) => [primaryKey({ columns: [table.itemId, table.version] })]);

export const breakAudioFiles = thePlan.table("break_audio_files", {
  id: uuid("id").defaultRandom().primaryKey(),
  title: text("title").notNull(),
  filename: text("filename").notNull(),
  mime: text("mime").notNull(),
  size: integer("size").notNull(),
  provenance: text("provenance").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
}, (table) => [check("break_audio_size", sql`${table.size} between 1 and 25165824`)]);

export const breakCoverFiles = thePlan.table("break_cover_files", {
  id: uuid("id").defaultRandom().primaryKey(),
  filename: text("filename").notNull(),
  mime: text("mime").notNull(),
  size: integer("size").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
}, (table) => [check("break_cover_size", sql`${table.size} between 1 and 8388608`)]);
