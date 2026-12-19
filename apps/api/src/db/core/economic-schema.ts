
import { sql } from "drizzle-orm";
import { bigint, check, date, index, integer, jsonb, primaryKey, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { thePlan } from "../namespace.js";
import { goals, projects } from "./world-schema.js";
import { tasks } from "./task-schema.js";
import type { AnyPgColumn } from "drizzle-orm/pg-core";

const cents = (name: string) => bigint(name, { mode: "number" });
const identity = () => ({
  id: uuid().defaultRandom().primaryKey(), title: text().notNull(), version: integer().notNull().default(1),
});
export const economicAccounts = thePlan.table("economic_accounts", {
  ...identity(), kind: text().notNull(),
}, (t) => [check("economic_account_kind", sql`${t.kind} in ('account','cash')`)]);

export const economicPositions = thePlan.table("economic_positions", {
  ...identity(), kind: text().notNull(), goalId: uuid("goal_id").references(() => goals.id),
  cents: cents("cents"), targetCents: cents("target_cents"), due: date(), datePrecision: text("date_precision").notNull(),
  initialCents: cents("initial_cents"), monthlyCents: cents("monthly_cents"), firstDue: date("first_due"),
  nominalBps: integer("nominal_bps"), aprBps: integer("apr_bps"), feesCents: cents("fees_cents"),
  // Sprint 09.5.B · missione di risparmio collegata; opening_cents presente = il saldo deriva dal registro dei versamenti.
  taskId: uuid("task_id").references(() => tasks.id, { onDelete: "set null" }), openingCents: cents("opening_cents"),
}, (t) => [
  check("economic_position_kind", sql`${t.kind} in ('debt','receivable','savings','reserve')`),
  check("economic_position_precision", sql`${t.datePrecision} in ('exact','indicative')`),
  check("economic_position_amounts", sql`${t.cents} >= 0 and ${t.cents} <= 100000000000 and ${t.targetCents} >= 0 and ${t.targetCents} <= 100000000000`),
  check("economic_position_goal_scope", sql`${t.goalId} is null or ${t.kind} in ('savings','reserve')`),
  uniqueIndex("economic_position_goal").on(t.goalId),
  uniqueIndex("economic_position_task").on(t.taskId),
  check("economic_position_task_scope", sql`${t.taskId} is null or ${t.kind} = 'savings'`),
  check("economic_position_ledger", sql`${t.openingCents} is null or (${t.kind} = 'savings' and ${t.cents} is not null and ${t.openingCents} between 0 and 100000000000)`),
]);

export const economicEntries = thePlan.table("economic_entries", {
  ...identity(), kind: text().notNull(), state: text().notNull(), cents: cents("cents").notNull(),
  day: date().notNull(), until: date(), cadence: text().notNull(), category: text().notNull(),
  accountId: uuid("account_id").references(() => economicAccounts.id),
  toAccountId: uuid("to_account_id").references(() => economicAccounts.id),
  sourceId: uuid("source_id").references((): AnyPgColumn => economicEntries.id),
  occurrenceDay: date("occurrence_day"),
  goalId: uuid("goal_id").references(() => goals.id), projectId: uuid("project_id").references(() => projects.id),
  taskId: uuid("task_id").references(() => tasks.id), positionId: uuid("position_id").references(() => economicPositions.id),
}, (t) => [
  check("economic_entry_kind", sql`${t.kind} in ('observation','income','expense','transfer','aggregate-income','aggregate-expense')`),
  check("economic_entry_state", sql`${t.state} in ('actual','planned','estimated','cancelled')`),
  check("economic_entry_amount", sql`abs(${t.cents}) <= 100000000000 and (${t.kind} = 'observation' or ${t.cents} > 0)`),
  check("economic_entry_cadence", sql`${t.cadence} in ('once','weekly','monthly','yearly') and (${t.state} <> 'actual' or ${t.cadence} = 'once')`),
  check("economic_entry_dates", sql`${t.until} is null or ${t.until} >= ${t.day}`),
  check("economic_entry_accounts", sql`
    (${t.accountId} is null) = (${t.kind} in ('aggregate-income','aggregate-expense'))
    and (${t.toAccountId} is not null) = (${t.kind} = 'transfer')
    and (${t.toAccountId} is null or ${t.toAccountId} <> ${t.accountId})`),
  check("economic_entry_source", sql`(${t.sourceId} is null) = (${t.occurrenceDay} is null) and ${t.sourceId} is distinct from ${t.id}`),
  index("economic_entry_date").on(t.day),
  index("economic_entry_account").on(t.accountId, t.day),
  uniqueIndex("economic_entry_override").on(t.sourceId, t.occurrenceDay),
]);

/**
 * Sprint 09.5.B · versamenti e prelievi effettivi di una posizione di risparmio. Non sono movimenti economici.
 * Le righe non si cancellano: una correzione lascia la vecchia («corrected») e ne aggiunge una nuova con replaces_id.
 * I trigger della 0033 garantiscono saldo = apertura + versamenti − prelievi e quote entro l'entrata d'origine.
 */
export const savingsContributions = thePlan.table("savings_contributions", {
  id: uuid().defaultRandom().primaryKey(),
  positionId: uuid("position_id").notNull().references(() => economicPositions.id),
  kind: text().notNull(), cents: cents("cents").notNull(), day: date().notNull(), note: text().notNull().default(""),
  sourceEntryId: uuid("source_entry_id").references(() => economicEntries.id),
  state: text().notNull().default("active"),
  replacesId: uuid("replaces_id").references((): AnyPgColumn => savingsContributions.id),
  version: integer().notNull().default(1),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  voidedAt: timestamp("voided_at", { withTimezone: true }),
}, (t) => [
  check("savings_contribution_kind", sql`${t.kind} in ('deposit','withdrawal')`),
  check("savings_contribution_amount", sql`${t.cents} between 1 and 100000000000`),
  check("savings_contribution_state", sql`${t.state} in ('active','corrected','reversed') and (${t.state} = 'active') = (${t.voidedAt} is null)`),
  check("savings_contribution_source", sql`${t.sourceEntryId} is null or ${t.kind} = 'deposit'`),
  check("savings_contribution_note", sql`length(${t.note}) <= 500`),
  check("savings_contribution_not_self", sql`${t.replacesId} is distinct from ${t.id}`),
  index("savings_contribution_position").on(t.positionId, t.day, t.createdAt),
  index("savings_contribution_source_entry").on(t.sourceEntryId),
  uniqueIndex("savings_contribution_replaces").on(t.replacesId),
]);

export const economicRevisions = thePlan.table("economic_revisions", {
  entity: text().notNull(), recordId: uuid("record_id").notNull(), version: integer().notNull(),
  snapshot: jsonb().notNull(), at: timestamp({ withTimezone: true }).notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.entity, t.recordId, t.version] })]);
