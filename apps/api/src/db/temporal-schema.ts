import { sql } from "drizzle-orm";
import { check, index, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { thePlan } from "./namespace.js";
import { tasks } from "./task-schema.js";
import { projects } from "./world-schema.js";

const instant = (name: string) => timestamp(name, { withTimezone: true, mode: "string" });

export const scheduleBlocks = thePlan.table("schedule_blocks", {
  id: uuid().defaultRandom().primaryKey(),
  taskId: uuid("task_id").notNull().references(() => tasks.id),
  occurrenceKey: text("occurrence_key"),
  startsAt: instant("starts_at").notNull(),
  endsAt: instant("ends_at").notNull(),
  flexibility: text().notNull().default("FLEXIBLE"),
  createdAt: instant("created_at").notNull().defaultNow(),
  updatedAt: instant("updated_at").notNull().defaultNow(),
}, (table) => [
  check("schedule_block_order", sql`${table.endsAt} > ${table.startsAt}`),
  check("schedule_block_flexibility", sql`${table.flexibility} in ('FIXED', 'FLEXIBLE')`),
  index("schedule_block_range_idx").on(table.startsAt, table.endsAt),
  index("schedule_block_task_idx").on(table.taskId),
]);

export const calendarEvents = thePlan.table("calendar_events", {
  id: uuid().defaultRandom().primaryKey(),
  title: text().notNull(),
  notes: text().notNull().default(""),
  taskId: uuid("task_id").references(() => tasks.id),
  projectId: uuid("project_id").references(() => projects.id),
  startsAt: instant("starts_at").notNull(),
  endsAt: instant("ends_at").notNull(),
  flexibility: text().notNull().default("FIXED"),
  createdAt: instant("created_at").notNull().defaultNow(),
  updatedAt: instant("updated_at").notNull().defaultNow(),
}, (table) => [
  check("calendar_event_title", sql`length(btrim(${table.title})) between 1 and 200`),
  check("calendar_event_order", sql`${table.endsAt} > ${table.startsAt}`),
  check("calendar_event_flexibility", sql`${table.flexibility} in ('FIXED', 'FLEXIBLE')`),
  index("calendar_event_range_idx").on(table.startsAt, table.endsAt),
  index("calendar_event_task_idx").on(table.taskId),
]);
