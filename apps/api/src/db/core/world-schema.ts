import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  date,
  foreignKey,
  index,
  integer,
  primaryKey,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import { thePlan } from "../namespace.js";

function worldItem() {
  return {
    id: uuid("id").defaultRandom().primaryKey(),
    title: text("title").notNull(),
    description: text("description"),
    notes: text("notes"),
    archivedAt: timestamp("archived_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  };
}

export const worldStatus = thePlan.enum("world_status", ["PLANNED", "ACTIVE", "PAUSED", "COMPLETED"]);
export const goalHorizon = thePlan.enum("goal_horizon", ["SHORT", "MEDIUM", "LONG"]);
export const worldActivityAction = thePlan.enum("world_activity_action", ["CREATED", "UPDATED", "ARCHIVED", "RESTORED"]);

export const areas = thePlan.table("areas", {
  id: text("id").primaryKey(),
  title: text("title").notNull(),
  accent: text("accent").notNull(),
});

export const goals = thePlan.table("goals", {
  ...worldItem(),
  status: worldStatus("status").default("PLANNED").notNull(),
  horizon: goalHorizon("horizon"),
  targetDate: date("target_date"),
  progress: integer("progress"),
}, (table) => [
  check("goal_progress_range", sql`${table.progress} BETWEEN 0 AND 100`),
]);

export const goalAreas = thePlan.table("goal_areas", {
  goalId: uuid("goal_id").references(() => goals.id).notNull(),
  areaId: text("area_id").references(() => areas.id).notNull(),
}, (table) => [
  primaryKey({ columns: [table.goalId, table.areaId] }),
  index("goal_areas_area_idx").on(table.areaId),
]);

export const projects = thePlan.table("projects", {
  ...worldItem(),
  status: worldStatus("status").default("PLANNED").notNull(),
  startDate: date("start_date"),
  targetDate: date("target_date"),
  progress: integer("progress"),
  bpm: integer("bpm"),
  musicalKey: text("musical_key"),
  genre: text("genre"),
  daw: text("daw"),
}, (table) => [
  check("project_progress_range", sql`${table.progress} BETWEEN 0 AND 100`),
  check("project_bpm_range", sql`${table.bpm} BETWEEN 1 AND 999`),
  check("project_dates_order", sql`${table.targetDate} >= ${table.startDate}`),
]);

export const projectAreas = thePlan.table("project_areas", {
  projectId: uuid("project_id").references(() => projects.id).notNull(),
  areaId: text("area_id").references(() => areas.id).notNull(),
}, (table) => [
  primaryKey({ columns: [table.projectId, table.areaId] }),
  index("project_areas_area_idx").on(table.areaId),
]);

export const projectGoals = thePlan.table("project_goals", {
  projectId: uuid("project_id").references(() => projects.id).notNull(),
  goalId: uuid("goal_id").references(() => goals.id).notNull(),
}, (table) => [
  primaryKey({ columns: [table.projectId, table.goalId] }),
  index("project_goals_goal_idx").on(table.goalId),
]);

export const topics = thePlan.table("topics", {
  ...worldItem(),
  areaId: text("area_id").references(() => areas.id).notNull(),
  parentId: uuid("parent_id"),
  projectId: uuid("project_id").references(() => projects.id),
}, (table) => [
  foreignKey({ columns: [table.parentId], foreignColumns: [table.id], name: "topics_parent_fk" }),
  check("topics_no_self_parent", sql`${table.parentId} <> ${table.id}`),
  index("topics_area_idx").on(table.areaId),
  index("topics_parent_idx").on(table.parentId),
  index("topics_project_idx").on(table.projectId),
]);

export const milestones = thePlan.table("milestones", {
  ...worldItem(),
  goalId: uuid("goal_id").references(() => goals.id),
  projectId: uuid("project_id").references(() => projects.id),
  targetDate: date("target_date"),
  completed: boolean("completed").default(false).notNull(),
}, (table) => [
  check("milestones_one_container", sql`num_nonnulls(${table.goalId}, ${table.projectId}) = 1`),
  index("milestones_goal_idx").on(table.goalId),
  index("milestones_project_idx").on(table.projectId),
]);

export const areaRecords = thePlan.table("area_records", {
  ...worldItem(),
  areaId: text("area_id").references(() => areas.id).notNull(),
  kind: text("kind").notNull(),
  status: worldStatus("status").default("PLANNED").notNull(),
  date: date("entry_date"),
  durationMinutes: integer("duration_minutes"),
  actualMinutes: integer("actual_minutes"),
  progress: integer("progress"),
  subject: text("subject"),
  principleKey: text("principle_key"),
  topicId: uuid("topic_id").references(() => topics.id),
  projectId: uuid("project_id").references(() => projects.id),
  goalId: uuid("goal_id").references(() => goals.id),
  text: text("body_text"),
}, (table) => [
  index("area_records_area_kind_idx").on(table.areaId, table.kind),
  index("area_records_topic_idx").on(table.topicId),
  index("area_records_project_idx").on(table.projectId),
  index("area_records_goal_idx").on(table.goalId),
  check("area_records_duration_range", sql`${table.durationMinutes} >= 0 AND ${table.actualMinutes} >= 0`),
  check("area_records_progress_range", sql`${table.progress} BETWEEN 0 AND 100`),
]);

export const resources = thePlan.table("resources", {
  ...worldItem(),
  areaId: text("area_id").references(() => areas.id).notNull(),
  url: text("url"),
  topicId: uuid("topic_id").references(() => topics.id),
  projectId: uuid("project_id").references(() => projects.id),
  goalId: uuid("goal_id").references(() => goals.id),
  recordId: uuid("record_id").references(() => areaRecords.id),
}, (table) => [
  index("resources_area_idx").on(table.areaId),
  index("resources_topic_idx").on(table.topicId),
  index("resources_project_idx").on(table.projectId),
  index("resources_goal_idx").on(table.goalId),
  index("resources_record_idx").on(table.recordId),
]);

export const worldActivityLog = thePlan.table("world_activity_log", {
  id: uuid("id").defaultRandom().primaryKey(),
  areaId: text("area_id").references(() => areas.id).notNull(),
  entity: text("entity").notNull(),
  entityId: uuid("entity_id").notNull(),
  action: worldActivityAction("action").notNull(),
  title: text("title").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
}, (table) => [index("world_activity_area_date_idx").on(table.areaId, table.createdAt)]);
