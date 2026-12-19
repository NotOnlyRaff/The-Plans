import { sql } from "drizzle-orm";
import { boolean, check, index, integer, jsonb, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { aiConnections, aiConversations } from "./ai-schema.js";
import { thePlan } from "../namespace.js";

/**
 * Sprint 05.3/05.5/05.6 · JARVIS Agency (branch feature/jarvis-agency, migrazione 0011_agency_foundation: sviluppata come 0020_agency_* e rinumerata in 05.7).
 * Proposte operative, autorizzazioni, esecuzioni dell'agente, operazioni applicate, importazioni e stato dei suggerimenti.
 * Nessun segreto: credenziali e token restano nel vault DPAPI del backend.
 * Non esportato da `schema.ts` (file condiviso): l'integratore lo unirà nello schema unico (vedi docs/sprints/sprint-05-agency.md).
 */
const environments = sql`('personal','demo','test','live')`;

export const aiAgentPermissions = thePlan.table("ai_agent_permissions", {
  id: uuid().defaultRandom().primaryKey(),
  environment: text().notNull(),
  permission: text().notNull(),
  /** `*` = tutte le connessioni, altrimenti l'ID di una connessione. */
  connectionScope: text("connection_scope").notNull().default("*"),
  granted: boolean().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  check("ai_agent_permission_env", sql`${t.environment} in ${environments}`),
  // Sprint 05.7 · tre livelli: lettura locale (read.*), condivisione con il modello (share.*), proposte (propose.*).
  check("ai_agent_permission_key", sql`${t.permission} in ('read.missions','read.areas','read.calendar','read.history','read.imports','read.memory','read.conversations','share.missions','share.areas','share.calendar','share.history','share.imports','share.memory','share.conversations','propose.missions','propose.planning','read.strategy','read.economy','share.strategy','share.economy','propose.strategy','propose.economy','read.body','share.body','read.health','share.health','propose.body','read.academy','share.academy','propose.academy','read.briefcase','share.briefcase','propose.briefcase','read.break','share.break','propose.break','read.cypher','share.cypher','propose.cypher','read.mind','share.mind','propose.mind')`),

  uniqueIndex("ai_agent_permission_unique").on(t.environment, t.permission, t.connectionScope),
]);

export const aiAgentRuns = thePlan.table("ai_agent_runs", {
  id: uuid().defaultRandom().primaryKey(),
  environment: text().notNull(),
  conversationId: uuid("conversation_id").references(() => aiConversations.id, { onDelete: "cascade" }),
  messageId: uuid("message_id"),
  connectionId: uuid("connection_id").references(() => aiConnections.id, { onDelete: "set null" }),
  provider: text(),
  model: text(),
  status: text().notNull().default("running"),
  stopReason: text("stop_reason"),
  generativeCalls: integer("generative_calls").notNull().default(0),
  toolCalls: integer("tool_calls").notNull().default(0),
  steps: integer().notNull().default(0),
  limits: jsonb().notNull(),
  contextMode: text("context_mode").notNull(),
  startedAt: timestamp("started_at", { withTimezone: true }).notNull().defaultNow(),
  endedAt: timestamp("ended_at", { withTimezone: true }),
}, (t) => [
  check("ai_agent_run_env", sql`${t.environment} in ${environments}`),
  check("ai_agent_run_status", sql`${t.status} in ('running','completed','limit_reached','failed','cancelled','timeout')`),
  index("ai_agent_run_conversation_idx").on(t.conversationId, t.startedAt),
]);

export const aiToolInvocations = thePlan.table("ai_tool_invocations", {
  id: uuid().defaultRandom().primaryKey(),
  runId: uuid("run_id").notNull().references(() => aiAgentRuns.id, { onDelete: "cascade" }),
  seq: integer().notNull(),
  tool: text().notNull(),
  category: text().notNull(),
  status: text().notNull(),
  /** Argomenti già validati (solo per strumenti esistenti): mai credenziali, mai SQL. */
  args: jsonb(),
  errorCode: text("error_code"),
  resultChars: integer("result_chars").notNull().default(0),
  durationMs: integer("duration_ms").notNull().default(0),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  check("ai_tool_invocation_status", sql`${t.status} in ('completed','denied','invalid','failed','limit_reached')`),
  check("ai_tool_invocation_tool", sql`length(${t.tool}) between 1 and 80`),
  uniqueIndex("ai_tool_invocation_seq").on(t.runId, t.seq),
]);

export const aiProposals = thePlan.table("ai_proposals", {
  id: uuid().defaultRandom().primaryKey(),
  environment: text().notNull(),
  /** Proprietario locale (installazione), non l'account AI. */
  owner: text().notNull(),
  origin: text().notNull(),
  kind: text().notNull(),
  status: text().notNull(),
  title: text().notNull(),
  rationale: text().notNull().default(""),
  revision: integer().notNull().default(1),
  hash: text().notNull(),
  operations: jsonb(),
  planning: jsonb(),
  /** Sprint 06.5 · strategic proposal payload (goals, relations, indicators, seasons, review plans, planned flows, missions). */
  strategy: jsonb(),
  /** Sprint 07 · Personal World proposal payload ({ worldId, operations, unsupported }). */
  world: jsonb(),
  preview: jsonb().notNull().default(sql`'[]'::jsonb`),
  sources: jsonb().notNull().default(sql`'[]'::jsonb`),
  conflicts: jsonb().notNull().default(sql`'[]'::jsonb`),
  conversationId: uuid("conversation_id").references(() => aiConversations.id, { onDelete: "set null" }),
  runId: uuid("run_id").references(() => aiAgentRuns.id, { onDelete: "set null" }),
  connectionId: uuid("connection_id").references(() => aiConnections.id, { onDelete: "set null" }),
  expiresAt: timestamp("expires_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  decidedAt: timestamp("decided_at", { withTimezone: true }),
  result: jsonb(),
  error: jsonb(),
}, (t) => [
  check("ai_proposal_env", sql`${t.environment} in ${environments}`),
  check("ai_proposal_origin", sql`${t.origin} in ('agent','suggestion','owner')`),
  check("ai_proposal_kind", sql`${t.kind} in ('missions','planning','strategy','world')`),
  check("ai_proposal_status", sql`${t.status} in ('draft','awaiting_confirmation','applied','rejected','expired','failed')`),
  check("ai_proposal_title", sql`length(${t.title}) between 1 and 200`),
  check("ai_proposal_payload", sql`(${t.kind} = 'missions' and ${t.operations} is not null) or (${t.kind} = 'planning' and ${t.planning} is not null) or (${t.kind} = 'strategy' and ${t.strategy} is not null) or (${t.kind} = 'world' and ${t.world} is not null)`),
  index("ai_proposal_status_idx").on(t.environment, t.status, t.createdAt),
]);

export const aiOperations = thePlan.table("ai_operations", {
  id: uuid().defaultRandom().primaryKey(),
  proposalId: uuid("proposal_id").notNull().references(() => aiProposals.id, { onDelete: "cascade" }),
  proposalRevision: integer("proposal_revision").notNull(),
  proposalHash: text("proposal_hash").notNull(),
  environment: text().notNull(),
  confirmationKey: text("confirmation_key").notNull(),
  status: text().notNull(),
  result: jsonb(),
  error: jsonb(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  check("ai_operation_status", sql`${t.status} in ('applied','failed')`),
  uniqueIndex("ai_operation_confirmation").on(t.proposalId, t.confirmationKey),
  /** Una proposta si applica al massimo una volta, anche con conferme concorrenti. */
  uniqueIndex("ai_operation_single_apply").on(t.proposalId).where(sql`${t.status} = 'applied'`),
]);

export const aiImports = thePlan.table("ai_imports", {
  id: uuid().defaultRandom().primaryKey(),
  environment: text().notNull(),
  kind: text().notNull(),
  title: text().notNull(),
  origin: text().notNull(),
  filename: text(),
  sizeBytes: integer("size_bytes").notNull(),
  contentHash: text("content_hash").notNull(),
  status: text().notNull().default("preview"),
  warnings: jsonb().notNull().default(sql`'[]'::jsonb`),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  importedAt: timestamp("imported_at", { withTimezone: true }),
}, (t) => [
  check("ai_import_env", sql`${t.environment} in ${environments}`),
  check("ai_import_kind", sql`${t.kind} in ('text','markdown','chatgpt-export-json','chatgpt-export-zip')`),
  check("ai_import_status", sql`${t.status} in ('preview','imported','discarded')`),
  check("ai_import_title", sql`length(${t.title}) between 1 and 200`),
  index("ai_import_env_idx").on(t.environment, t.createdAt),
]);

export const aiImportItems = thePlan.table("ai_import_items", {
  id: uuid().defaultRandom().primaryKey(),
  importId: uuid("import_id").notNull().references(() => aiImports.id, { onDelete: "cascade" }),
  environment: text().notNull(),
  externalId: text("external_id"),
  title: text().notNull(),
  sourceCreatedAt: timestamp("source_created_at", { withTimezone: true }),
  sourceUpdatedAt: timestamp("source_updated_at", { withTimezone: true }),
  messages: jsonb().notNull(),
  messageCount: integer("message_count").notNull(),
  chars: integer().notNull(),
  contentHash: text("content_hash").notNull(),
  status: text().notNull().default("preview"),
  duplicateOf: uuid("duplicate_of"),
  warnings: jsonb().notNull().default(sql`'[]'::jsonb`),
  searchText: text("search_text").notNull().default(""),
  importedAt: timestamp("imported_at", { withTimezone: true }),
}, (t) => [
  check("ai_import_item_status", sql`${t.status} in ('preview','imported','skipped','duplicate')`),
  /** Deduplicazione: lo stesso contenuto è importato una sola volta per ambiente. */
  uniqueIndex("ai_import_item_unique_content").on(t.environment, t.contentHash).where(sql`${t.status} = 'imported'`),
  index("ai_import_item_import_idx").on(t.importId),
]);

export const aiSuggestionStates = thePlan.table("ai_suggestion_states", {
  id: uuid().defaultRandom().primaryKey(),
  environment: text().notNull(),
  key: text().notNull(),
  status: text().notNull(),
  until: timestamp({ withTimezone: true }),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  check("ai_suggestion_status", sql`${t.status} in ('dismissed','snoozed')`),
  uniqueIndex("ai_suggestion_unique").on(t.environment, t.key),
]);

export const aiBriefings = thePlan.table("ai_briefings", {
  id: uuid().defaultRandom().primaryKey(),
  environment: text().notNull(),
  kind: text().notNull(),
  periodStart: text("period_start").notNull(),
  factsHash: text("facts_hash").notNull(),
  text: text().notNull(),
  connectionId: uuid("connection_id").references(() => aiConnections.id, { onDelete: "set null" }),
  model: text(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  check("ai_briefing_kind", sql`${t.kind} in ('daily','weekly')`),
  uniqueIndex("ai_briefing_unique").on(t.environment, t.kind, t.periodStart, t.factsHash),
]);
