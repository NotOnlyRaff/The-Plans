import { sql } from "drizzle-orm";
import { type AnyPgColumn, boolean, check, date, index, integer, jsonb, primaryKey, text, timestamp, unique, uuid } from "drizzle-orm/pg-core";
import { thePlan } from "../namespace.js";
import { areas, goals, projects, topics } from "./world-schema.js";

const time = (name: string) => timestamp(name, { withTimezone: true, mode: "string" });

export const tasks = thePlan.table("tasks", {
  id: uuid().defaultRandom().primaryKey(),
  title: text().notNull(),
  description: text().notNull().default(""),
  notes: text().notNull().default(""),
  label: text().notNull().default(""),
  areaId: text("area_id").references(() => areas.id),
  projectId: uuid("project_id").references(() => projects.id),
  goalId: uuid("goal_id").references(() => goals.id),
  topicId: uuid("topic_id").references(() => topics.id),
  parentId: uuid("parent_id").references((): AnyPgColumn => tasks.id),
  status: text().notNull().default("TODO"),
  priority: text().notNull().default("MEDIUM"),
  importance: integer(),
  priorityMode: text("priority_mode").notNull().default("MANUAL"),
  essential: boolean(),
  sortOrder: integer("sort_order").notNull().default(0),
  dueOn: date("due_on"),
  dueAt: time("due_at"),
  scheduledOn: date("scheduled_on"),
  startsAt: time("starts_at"),
  endsAt: time("ends_at"),
  estimatedMinutes: integer("estimated_minutes"),
  actualMinutes: integer("actual_minutes"),
  autoCompleteChildren: boolean("auto_complete_children").notNull().default(false),
  version: integer().notNull().default(1),
  createdAt: time("created_at").notNull().defaultNow(),
  updatedAt: time("updated_at").notNull().defaultNow(),
  completedAt: time("completed_at"),
  deletedAt: time("deleted_at"),
}, (t) => [
  check("task_title_present", sql`length(btrim(${t.title})) between 1 and 200`),
  check("task_not_own_parent", sql`${t.parentId} is distinct from ${t.id}`),
  check("task_status_valid", sql`${t.status} in ('TODO', 'IN_PROGRESS', 'WAITING', 'BLOCKED', 'COMPLETED', 'CANCELLED')`),
  check("task_priority_valid", sql`${t.priority} in ('CRITICAL', 'HIGH', 'MEDIUM', 'LOW')`),
  check("task_importance_valid", sql`${t.importance} between 1 and 5`),
  check("task_priority_mode_valid", sql`${t.priorityMode} in ('MANUAL', 'ASSISTED')`),
  check("task_completion_consistent", sql`(${t.status} = 'COMPLETED') = (${t.completedAt} is not null)`),
  check("task_deadline_single_form", sql`${t.dueOn} is null or ${t.dueAt} is null`),
  check("task_schedule_form", sql`${t.scheduledOn} is null or (${t.startsAt} is null and ${t.endsAt} is null)`),
  check("task_schedule_order", sql`${t.endsAt} is null or (${t.startsAt} is not null and ${t.endsAt} > ${t.startsAt})`),
  check("task_duration_valid", sql`coalesce(${t.estimatedMinutes}, 0) >= 0 and coalesce(${t.actualMinutes}, 0) >= 0`),
  index("task_parent_idx").on(t.parentId),
  index("task_project_idx").on(t.projectId),
  index("task_goal_idx").on(t.goalId),
  index("task_topic_idx").on(t.topicId),
  index("task_area_idx").on(t.areaId),
  index("task_status_priority_idx").on(t.status, t.priority).where(sql`${t.deletedAt} is null`),
  index("task_due_on_idx").on(t.dueOn),
  index("task_due_at_idx").on(t.dueAt),
]);

export const taskAreas = thePlan.table("task_areas", {
  taskId: uuid("task_id").notNull().references(() => tasks.id),
  areaId: text("area_id").notNull().references(() => areas.id),
}, (t) => [primaryKey({ columns: [t.taskId, t.areaId] }), index("task_area_members_idx").on(t.areaId)]);

export const tags = thePlan.table("tags", {
  id: uuid().defaultRandom().primaryKey(),
  name: text().notNull(),
  key: text().notNull().unique(),
});

export const taskTags = thePlan.table("task_tags", {
  taskId: uuid("task_id").notNull().references(() => tasks.id),
  tagId: uuid("tag_id").notNull().references(() => tags.id),
}, (t) => [primaryKey({ columns: [t.taskId, t.tagId] }), index("task_tags_tag_idx").on(t.tagId)]);

export const taskDependencies = thePlan.table("task_dependencies", {
  taskId: uuid("task_id").notNull().references(() => tasks.id),
  dependencyId: uuid("dependency_id").notNull().references(() => tasks.id),
  kind: text().notNull().default("BLOCKED_BY"),
}, (t) => [
  primaryKey({ columns: [t.taskId, t.dependencyId] }),
  check("task_dependency_distinct", sql`${t.taskId} <> ${t.dependencyId}`),
  check("task_dependency_kind", sql`${t.kind} = 'BLOCKED_BY'`),
  index("task_dependencies_reverse_idx").on(t.dependencyId),
]);

export const taskChecklistItems = thePlan.table("task_checklist_items", {
  id: uuid().defaultRandom().primaryKey(),
  taskId: uuid("task_id").notNull().references(() => tasks.id),
  text: text().notNull(),
  sortOrder: integer("sort_order").notNull().default(0),
  completedAt: time("completed_at"),
  promotedTaskId: uuid("promoted_task_id").references(() => tasks.id),
  // Sprint 03.4.3 · optimistic version of a single checklist item.
  version: integer().notNull().default(1),
}, (t) => [index("task_checklist_task_idx").on(t.taskId), unique().on(t.promotedTaskId)]);

export const taskLinks = thePlan.table("task_links", {
  taskId: uuid("task_id").notNull().references(() => tasks.id),
  url: text().notNull(),
}, (t) => [primaryKey({ columns: [t.taskId, t.url] })]);

export const attachments = thePlan.table("attachments", {
  id: uuid().defaultRandom().primaryKey(),
  taskId: uuid("task_id").notNull().references(() => tasks.id),
  filename: text().notNull(),
  mime: text().notNull(),
  size: integer().notNull(),
  createdAt: time("created_at").notNull().defaultNow(),
  deletedAt: time("deleted_at"),
}, (t) => [index("attachments_task_idx").on(t.taskId), check("attachment_nonempty", sql`${t.size} > 0`)]);

export const activityLog = thePlan.table("activity_log", {
  id: uuid().defaultRandom().primaryKey(),
  taskId: uuid("task_id").notNull().references(() => tasks.id),
  action: text().notNull(),
  changes: jsonb().notNull().default({}),
  origin: text().notNull().default("local"),
  createdAt: time("created_at").notNull().defaultNow(),
}, (t) => [index("task_history_idx").on(t.taskId, t.createdAt)]);
