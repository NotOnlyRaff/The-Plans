import { sql } from "drizzle-orm";
import { boolean, date, integer, check, index, jsonb, text, uniqueIndex, timestamp, uuid } from "drizzle-orm/pg-core";
import { thePlan } from "../namespace.js";
import { tasks } from "./task-schema.js";
import { areas, projects } from "./world-schema.js";

const instant = (name: string) => timestamp(name, { withTimezone: true, mode: "string" });

export const scheduleBlocks = thePlan.table("schedule_blocks", {
  id: uuid().defaultRandom().primaryKey(),
  taskId: uuid("task_id").notNull().references(() => tasks.id),
  occurrenceKey: text("occurrence_key"),
  startsAt: instant("starts_at"),
  endsAt: instant("ends_at"),
  date: date("scheduled_date"),
  endDate: date("end_date"),
  allDay: boolean("all_day").notNull().default(false),
  status: text().notNull().default("PLANNED"),
  version: integer().notNull().default(1),
  origin: text().notNull().default("manual"),
  flexibility: text().notNull().default("FLEXIBLE"),
  createdAt: instant("created_at").notNull().defaultNow(),
  updatedAt: instant("updated_at").notNull().defaultNow(),
}, (table) => [
  check("schedule_block_order", sql`(
    ${table.date} is not null and ${table.startsAt} is null and ${table.endsAt} is null and (${table.endDate} is null or ${table.endDate} = ${table.date}) and not ${table.allDay}
  ) or (${table.date} is null and ${table.endDate} is null and ${table.startsAt} is not null and (${table.endsAt} is null or ${table.endsAt} > ${table.startsAt}))`),
  check("schedule_block_flexibility", sql`${table.flexibility} in ('FIXED', 'FLEXIBLE')`),
  check("schedule_block_status", sql`${table.status} in ('PLANNED', 'COMPLETED', 'CANCELLED')`),
  index("schedule_block_date_idx").on(table.date),
  index("schedule_block_range_idx").on(table.startsAt, table.endsAt),
  uniqueIndex("schedule_block_occurrence_unique").on(table.taskId,table.occurrenceKey).where(sql`${table.occurrenceKey} is not null and ${table.status}<>'CANCELLED'`),
  uniqueIndex("schedule_block_legacy_unique").on(table.taskId).where(sql`${table.origin}='legacy' and ${table.status}<>'CANCELLED'`),
  index("schedule_block_task_idx").on(table.taskId),
]);

export const calendarEvents = thePlan.table("calendar_events", {
  id: uuid().defaultRandom().primaryKey(),
  title: text().notNull(),
  notes: text().notNull().default(""),
  taskId: uuid("task_id").references(() => tasks.id),
  areaId: text("area_id").references(() => areas.id),
  projectId: uuid("project_id").references(() => projects.id),
  startsAt: instant("starts_at"),
  endsAt: instant("ends_at"),
  date: date("scheduled_date"),
  endDate: date("end_date"),
  allDay: boolean("all_day").notNull().default(false),
  status: text().notNull().default("PLANNED"),
  version: integer().notNull().default(1),
  origin: text().notNull().default("manual"),
  flexibility: text().notNull().default("FIXED"),
  /** Sprint 06.0 · BUSY impegno che occupa tempo, INFO solo informativo, REST riposo protetto (non occupato, non disponibile). */
  occupancy: text().notNull().default("BUSY"),
  createdAt: instant("created_at").notNull().defaultNow(),
  updatedAt: instant("updated_at").notNull().defaultNow(),
}, (table) => [
  check("calendar_event_occupancy", sql`${table.occupancy} in ('BUSY','INFO','REST')`),
  check("calendar_event_title", sql`length(btrim(${table.title})) between 1 and 200`),
  check("calendar_event_order", sql`(
    ${table.date} is not null and ${table.startsAt} is null and ${table.endsAt} is null and (${table.endDate} is null or ${table.endDate} >= ${table.date})
  ) or (${table.date} is null and ${table.endDate} is null and not ${table.allDay} and ${table.startsAt} is not null and ${table.endsAt} is not null and ${table.endsAt} > ${table.startsAt})`),
  check("calendar_event_flexibility", sql`${table.flexibility} in ('FIXED', 'FLEXIBLE')`),
  check("calendar_event_status", sql`${table.status} in ('PLANNED', 'COMPLETED', 'CANCELLED')`),
  index("calendar_event_date_idx").on(table.date),
  index("calendar_event_range_idx").on(table.startsAt, table.endsAt),
  index("calendar_event_task_idx").on(table.taskId),
]);

export const temporalHistory = thePlan.table("temporal_history",{
 id:uuid().defaultRandom().primaryKey(),targetId:uuid("target_id").notNull(),kind:text().notNull(),action:text().notNull(),
 before:jsonb(),after:jsonb(),createdAt:instant("created_at").notNull().defaultNow(),
}, t=>[index("temporal_history_target_idx").on(t.targetId,t.createdAt)]);
