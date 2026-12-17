import { sql } from "drizzle-orm";
import { bigint, check, index, integer, primaryKey, text, uuid } from "drizzle-orm/pg-core";
import { briefcaseRecords } from "./briefcase-schema.js";
import { economicEntries } from "../core/economic-schema.js";
import { thePlan } from "../namespace.js";
import { projects } from "../core/world-schema.js";

export const briefcaseCareerFinance = thePlan.table("briefcase_career_finance", {
  entryId: uuid("entry_id").primaryKey().references(() => economicEntries.id, { onDelete: "cascade" }),
  experienceId: uuid("experience_id").notNull().references(() => briefcaseRecords.id),
  grossCents: bigint("gross_cents", { mode: "number" }),
  workMinutes: integer("work_minutes"),
  benefit: text(),
}, (table) => [
  index("briefcase_career_finance_experience").on(table.experienceId),
  check("briefcase_career_finance_gross", sql`${table.grossCents} between 1 and 100000000000`),
  check("briefcase_career_finance_minutes", sql`${table.workMinutes} between 1 and 527040`),
  check("briefcase_career_finance_benefit", sql`length(${table.benefit}) between 1 and 500`),
]);

export const briefcaseProjectAllocations = thePlan.table("briefcase_project_allocations", {
  entryId: uuid("entry_id").notNull().references(() => economicEntries.id, { onDelete: "cascade" }),
  projectId: uuid("project_id").notNull().references(() => projects.id),
  cents: bigint("cents", { mode: "number" }).notNull(),
}, (table) => [
  primaryKey({ columns: [table.entryId, table.projectId] }),
  index("briefcase_project_allocations_project").on(table.projectId),
  check("briefcase_project_allocation_cents", sql`${table.cents} between 1 and 100000000000`),
]);
