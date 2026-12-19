import { sql } from "drizzle-orm";
import { boolean, check, date, index, integer, jsonb, primaryKey, text, time, timestamp, uuid } from "drizzle-orm/pg-core";
import { thePlan } from "../namespace.js";
import { tasks } from "./task-schema.js";

export const recurrenceRules = thePlan.table("recurrence_rules", {
  taskId: uuid("task_id").primaryKey().references(() => tasks.id),
  kind: text("kind").notNull(),
  anchorDate: date("anchor_date").notNull(),
  interval: integer("interval").notNull().default(1),
  weekdays: integer("weekdays").array().notNull().default(sql`'{}'::integer[]`),
  timesPerWeek: integer("times_per_week"),
  endDate: date("end_date"),
  maxOccurrences: integer("max_occurrences"),
  time: time("local_time", { precision: 0 }),
  active: boolean("active").notNull().default(true),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  // Sprint 03.4.3 · optimistic version of the series rule and first day governed by it after a whole-series edit.
  version: integer("version").notNull().default(1),
  effectiveFrom: date("effective_from"),
}, (table) => [
  check("recurrence_rules_kind", sql`${table.kind} in ('once', 'daily', 'weekly', 'monthly', 'weekly-target')`),
  check("recurrence_rules_interval", sql`${table.interval} between 1 and 365`),
  check("recurrence_rules_unit_interval", sql`${table.kind} not in ('weekly-target', 'once') or ${table.interval} = 1`),
  check("recurrence_rules_end", sql`${table.endDate} is null or ${table.endDate} >= ${table.anchorDate}`),
  check("recurrence_rules_limit", sql`${table.maxOccurrences} is null or ${table.maxOccurrences} between 1 and 10000`),
  check("recurrence_rules_weekdays", sql`case when ${table.kind} = 'weekly' then cardinality(${table.weekdays}) between 1 and 7 and ${table.weekdays} <@ array[1, 2, 3, 4, 5, 6, 7] else cardinality(${table.weekdays}) = 0 end`),
  check("recurrence_rules_target", sql`case when ${table.kind} = 'weekly-target' then ${table.timesPerWeek} is not null and ${table.timesPerWeek} between 1 and 21 and ${table.time} is null else ${table.timesPerWeek} is null end`),
]);

export const recurrenceExceptions = thePlan.table("recurrence_exceptions", {
  taskId: uuid("task_id").notNull().references(() => recurrenceRules.taskId),
  key: text("occurrence_key").notNull(),
  kind: text("kind").notNull(),
  originalDate: date("original_date"),
  originalTime: time("original_time", { precision: 0 }),
  windowStart: date("window_start"),
  windowEnd: date("window_end"),
  slot: integer("slot"),
  scheduledDate: date("scheduled_date"),
  scheduledTime: time("scheduled_time", { precision: 0 }),
  timeOverrideSet: boolean("time_override_set").notNull().default(false),
  status: text("status").notNull().default("pending"),
  completedAt: timestamp("completed_at", { withTimezone: true }),
  notes: text("notes"),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  version: integer("version").notNull().default(1),
  // Sprint 03.4.3 · set when the user chose to keep this occurrence after a series edit no longer generated it.
  keptAt: timestamp("kept_at", { withTimezone: true }),
  // Sprint 09.1 · frozen step structure for historical accuracy + explicit reschedule timestamp.
  stepSnapshot: jsonb("step_snapshot"),
  rescheduledAt: timestamp("rescheduled_at", { withTimezone: true }),
}, (table) => [
  primaryKey({ columns: [table.taskId, table.key] }),
  index("recurrence_exceptions_original").on(table.taskId, table.originalDate),
  index("recurrence_exceptions_window").on(table.taskId, table.windowStart, table.windowEnd),
  index("recurrence_exceptions_override").on(table.taskId, table.scheduledDate),
  check("recurrence_exceptions_status", sql`${table.status} in ('pending', 'completed', 'skipped')`),
  check("recurrence_exceptions_completion", sql`(${table.status} = 'completed') = (${table.completedAt} is not null)`),
  check("recurrence_exceptions_identity", sql`(
    ${table.kind} = 'scheduled' and ${table.originalDate} is not null and ${table.windowStart} is null and ${table.windowEnd} is null and ${table.slot} is null
    or ${table.kind} = 'weekly-target' and ${table.originalDate} is null and ${table.originalTime} is null and ${table.windowStart} is not null and ${table.windowEnd} is not null and ${table.windowEnd} >= ${table.windowStart} and ${table.slot} is not null and ${table.slot} between 1 and 21
  )`),
]);


/**
 * Sprint 03.4.3 · earlier rules of a series. A whole-series edit keeps the days before the edit
 * on the rule that governed them, so past occurrences and their history never move.
 */
export const recurrenceRuleSegments = thePlan.table("recurrence_rule_segments", {
  id: uuid("id").defaultRandom().primaryKey(),
  taskId: uuid("task_id").notNull().references(() => recurrenceRules.taskId),
  validFrom: date("valid_from"),
  validUntil: date("valid_until").notNull(),
  kind: text("kind").notNull(),
  anchorDate: date("anchor_date").notNull(),
  interval: integer("interval").notNull().default(1),
  weekdays: integer("weekdays").array().notNull().default(sql`'{}'::integer[]`),
  timesPerWeek: integer("times_per_week"),
  endDate: date("end_date"),
  maxOccurrences: integer("max_occurrences"),
  time: time("local_time", { precision: 0 }),
  active: boolean("active").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  index("recurrence_rule_segments_task").on(table.taskId, table.validUntil),
  check("recurrence_rule_segments_range", sql`${table.validFrom} is null or ${table.validFrom} <= ${table.validUntil}`),
  check("recurrence_rule_segments_kind", sql`${table.kind} in ('once', 'daily', 'weekly', 'monthly', 'weekly-target')`),
]);

/**
 * Sprint 09.1 · per-session completion of subtask steps in a recurring series.
 * Keeps Monday's 3/7 progress independent from Wednesday's 0/7 and preserves step titles/order for history.
 */
export const recurrenceOccurrenceSteps = thePlan.table("recurrence_occurrence_steps", {
  taskId: uuid("task_id").notNull().references(() => recurrenceRules.taskId, { onDelete: "cascade" }),
  occurrenceKey: text("occurrence_key").notNull(),
  stepTaskId: uuid("step_task_id").notNull().references(() => tasks.id, { onDelete: "cascade" }),
  stepTitle: text("step_title").notNull(),
  sortOrder: integer("sort_order").notNull().default(0),
  completed: boolean("completed").notNull().default(false),
  completedAt: timestamp("completed_at", { withTimezone: true }),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  primaryKey({ name: "recurrence_occurrence_steps_pk", columns: [table.taskId, table.occurrenceKey, table.stepTaskId] }),
  index("recurrence_occurrence_steps_occ_idx").on(table.taskId, table.occurrenceKey, table.sortOrder),
  check("recurrence_occurrence_steps_completion", sql`(${table.completed}) = (${table.completedAt} is not null)`),
]);
