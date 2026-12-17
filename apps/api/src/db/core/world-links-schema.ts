import { index, primaryKey, uuid } from "drizzle-orm/pg-core";
import { thePlan } from "../namespace.js";
import { tasks } from "./task-schema.js";
import { areaRecords, resources } from "./world-schema.js";

export const taskResources = thePlan.table("task_resources", {
  taskId: uuid("task_id").references(() => tasks.id).notNull(),
  resourceId: uuid("resource_id").references(() => resources.id).notNull(),
}, (table) => [
  primaryKey({ columns: [table.resourceId, table.taskId] }),
  index("task_resources_task_idx").on(table.taskId),
]);

export const areaRecordTasks = thePlan.table("area_record_tasks", {
  taskId: uuid("task_id").references(() => tasks.id).notNull(),
  recordId: uuid("record_id").references(() => areaRecords.id).notNull(),
}, (table) => [
  primaryKey({ columns: [table.recordId, table.taskId] }),
  index("area_record_tasks_task_idx").on(table.taskId),
]);
