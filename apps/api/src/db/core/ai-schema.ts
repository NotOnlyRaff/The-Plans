import { sql } from "drizzle-orm";
import { bigint, boolean, check, index, integer, jsonb, numeric, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { thePlan } from "../namespace.js";

/**
 * Sprint 05.1 · JARVIS Intelligence Foundation.
 * Solo metadati: token, chiavi API e ID token vivono nel vault cifrato del backend, mai in PostgreSQL.
 * Un account AI non possiede conversazioni né memoria: i messaggi registrano soltanto quale connessione e modello li hanno prodotti.
 */
export const aiConnections = thePlan.table("ai_connections", {
  id: uuid().defaultRandom().primaryKey(),
  provider: text().notNull(),
  label: text().notNull(),
  accountEmail: text("account_email"),
  /** `sub` verificato dell'ID token: identità dell'account, non un segreto. */
  accountSubject: text("account_subject"),
  status: text().notNull().default("not_connected"),
  statusDetail: text("status_detail"),
  scopes: text().array().notNull().default(sql`'{}'::text[]`),
  planUsageAuthorized: boolean("plan_usage_authorized").notNull().default(false),
  isActive: boolean("is_active").notNull().default(false),
  keyHint: text("key_hint"),
  hasAdminKey: boolean("has_admin_key").notNull().default(false),
  modes: jsonb().notNull().default(sql`'{}'::jsonb`),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  lastUsedAt: timestamp("last_used_at", { withTimezone: true }),
  removedAt: timestamp("removed_at", { withTimezone: true }),
}, (t) => [
  check("ai_connection_provider", sql`${t.provider} in ('openai-chatgpt-plan','openai-api','mock')`),
  check("ai_connection_status", sql`${t.status} in ('not_connected','authenticating','connected','plan_not_authorized','credentials_expired','limit_reached','unavailable','error')`),
  check("ai_connection_label", sql`length(${t.label}) between 1 and 80`),
  uniqueIndex("ai_connection_single_active").on(t.isActive).where(sql`${t.isActive} and ${t.removedAt} is null`),
]);

export const aiConversations = thePlan.table("ai_conversations", {
  id: uuid().defaultRandom().primaryKey(),
  title: text().notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  deletedAt: timestamp("deleted_at", { withTimezone: true }),
}, (t) => [
  check("ai_conversation_title", sql`length(${t.title}) between 1 and 160`),
  index("ai_conversation_recent_idx").on(t.updatedAt),
]);

export const aiMessages = thePlan.table("ai_messages", {
  id: uuid().defaultRandom().primaryKey(),
  /** Ordine stabile all'interno della conversazione, indipendente dagli orologi. */
  seq: bigint({ mode: "number" }).generatedAlwaysAsIdentity(),
  conversationId: uuid("conversation_id").notNull().references(() => aiConversations.id, { onDelete: "cascade" }),
  role: text().notNull(),
  content: text().notNull().default(""),
  status: text().notNull(),
  connectionId: uuid("connection_id").references(() => aiConnections.id, { onDelete: "set null" }),
  connectionLabel: text("connection_label"),
  provider: text(),
  model: text(),
  mode: text(),
  /** Sprint 08 · livello di ragionamento fissato all'invio (null = parametro non inviato). */
  reasoningEffort: text("reasoning_effort"),
  idempotencyKey: text("idempotency_key"),
  replyTo: uuid("reply_to"),
  errorCode: text("error_code"),
  errorMessage: text("error_message"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  completedAt: timestamp("completed_at", { withTimezone: true }),
}, (t) => [
  check("ai_message_role", sql`${t.role} in ('user','assistant')`),
  check("ai_message_status", sql`${t.status} in ('pending','streaming','completed','partial','failed','cancelled')`),
  uniqueIndex("ai_message_idempotency").on(t.conversationId, t.idempotencyKey),
  /** Un solo stream attivo per conversazione, anche fra processi diversi. */
  uniqueIndex("ai_message_single_stream").on(t.conversationId).where(sql`${t.status} in ('pending','streaming')`),
  index("ai_message_conversation_idx").on(t.conversationId, t.seq),
]);

export const aiUsageEvents = thePlan.table("ai_usage_events", {
  id: uuid().defaultRandom().primaryKey(),
  connectionId: uuid("connection_id").references(() => aiConnections.id, { onDelete: "set null" }),
  connectionLabel: text("connection_label"),
  provider: text().notNull(),
  model: text(),
  conversationId: uuid("conversation_id"),
  messageId: uuid("message_id"),
  outcome: text().notNull(),
  inputTokens: integer("input_tokens"),
  outputTokens: integer("output_tokens"),
  cachedTokens: integer("cached_tokens"),
  reasoningTokens: integer("reasoning_tokens"),
  estimatedCostUsd: numeric("estimated_cost_usd", { precision: 14, scale: 6 }),
  priceListDate: text("price_list_date"),
  rateLimit: jsonb("rate_limit"),
  /** Sprint 05.3 · `inference` (generazione) oppure `metadata` (elenco modelli): solo le generazioni contano nelle soglie. */
  callKind: text("call_kind").notNull().default("inference"),
  /** Sprint 05.3 · esecuzione dell'agente a cui appartiene la chiamata generativa. */
  runId: uuid("run_id"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  index("ai_usage_connection_idx").on(t.connectionId, t.createdAt),
  check("ai_usage_call_kind", sql`${t.callKind} in ('inference','metadata')`),
]);

export const aiSettings = thePlan.table("ai_settings", {
  key: text().primaryKey(),
  value: jsonb().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const aiPersonas = thePlan.table("ai_personas", {
  id: text().primaryKey(),
  name: text().notNull(),
  instructions: text().notNull(),
  version: integer().notNull().default(1),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  check("ai_persona_instructions", sql`length(${t.instructions}) between 1 and 20000`),
]);
