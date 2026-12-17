import type { BriefcaseRecord } from "@the-plan/contracts/world-briefcase";
import { sql } from "drizzle-orm";
import { check, date, foreignKey, index, integer, jsonb, primaryKey, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { economicEntries } from "../core/economic-schema.js";
import { thePlan } from "../namespace.js";
import { tasks } from "../core/task-schema.js";
import { goals, milestones, projects, resources } from "../core/world-schema.js";

export const briefcaseKind = thePlan.enum("briefcase_kind", [
  "experience", "role", "progress", "career-settings", "project-profile", "phase",
  "skill", "evidence", "knowledge", "tool", "opportunity", "portfolio", "idea",
]);

export const briefcaseRecords = thePlan.table("briefcase_records", {
  id: uuid("id").defaultRandom().primaryKey(),
  kind: briefcaseKind("kind").notNull(),
  title: text("title").notNull(),
  body: text("body").default("").notNull(),
  date: date("entry_date"),
  state: text("state").default("").notNull(),
  details: jsonb("details").$type<Record<string, string>>().default({}).notNull(),
  projectId: uuid("project_id").references(() => projects.id),
  experienceId: uuid("experience_id"),
  parentId: uuid("parent_id"),
  prerequisiteId: uuid("prerequisite_id"),
  goalId: uuid("goal_id").references(() => goals.id),
  taskId: uuid("task_id").references(() => tasks.id),
  resourceId: uuid("resource_id").references(() => resources.id),
  milestoneId: uuid("milestone_id").references(() => milestones.id),
  economicEntryId: uuid("economic_entry_id").references(() => economicEntries.id, { onDelete: "set null" }),
  version: integer("version").default(1).notNull(),
  archivedAt: timestamp("archived_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
}, (table) => [
  foreignKey({ name: "briefcase_experience_fk", columns: [table.experienceId], foreignColumns: [table.id] }),
  foreignKey({ name: "briefcase_parent_fk", columns: [table.parentId], foreignColumns: [table.id] }),
  foreignKey({ name: "briefcase_prerequisite_fk", columns: [table.prerequisiteId], foreignColumns: [table.id] }),
  check("briefcase_title_length", sql`length(btrim(${table.title})) BETWEEN 1 AND 160`),
  check("briefcase_version_positive", sql`${table.version} > 0`),
  check("briefcase_project_required", sql`${table.kind} NOT IN ('project-profile','phase') OR ${table.projectId} IS NOT NULL`),
  check("briefcase_no_self_link", sql`${table.id} <> ${table.parentId} AND ${table.id} <> ${table.prerequisiteId} AND ${table.id} <> ${table.experienceId}`),
  index("briefcase_records_kind_date_idx").on(table.kind, table.archivedAt, table.updatedAt),
  index("briefcase_records_search_idx").using("gin", sql`to_tsvector('simple', ${table.title} || ' ' || ${table.body} || ' ' || ${table.details}::text)`),
  index("briefcase_records_economic_idx").on(table.economicEntryId),
  index("briefcase_records_project_idx").on(table.projectId),
  index("briefcase_records_experience_idx").on(table.experienceId),
  uniqueIndex("briefcase_project_profile_unique").on(table.projectId).where(sql`${table.kind} = 'project-profile'`),
  uniqueIndex("briefcase_career_settings_unique").on(table.kind).where(sql`${table.kind} = 'career-settings'`),
]);

export const briefcaseRevisions = thePlan.table("briefcase_revisions", {
  recordId: uuid("record_id").notNull().references(() => briefcaseRecords.id),
  version: integer("version").notNull(),
  snapshot: jsonb("snapshot").$type<BriefcaseRecord>().notNull(),
  savedAt: timestamp("saved_at", { withTimezone: true }).defaultNow().notNull(),
}, (table) => [
  primaryKey({ columns: [table.recordId, table.version] }),
]);
