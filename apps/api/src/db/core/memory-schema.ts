import { sql } from "drizzle-orm";
import { check, index, integer, jsonb, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { thePlan } from "../namespace.js";

export const personalMemories = thePlan.table("personal_memories", {
  id: uuid().defaultRandom().primaryKey(),
  environment: text().notNull(),
  kind: text().notNull(),
  content: text().notNull(),
  status: text().notNull().default("proposed"),
  sensitivity: text().notNull().default("normal"),
  provenance: text().notNull(),
  source: jsonb(),
  sharedConnectionIds: jsonb("shared_connection_ids").notNull().default(sql`'[]'::jsonb`),
  validFrom: timestamp("valid_from", { withTimezone: true }),
  validUntil: timestamp("valid_until", { withTimezone: true }),
  supersedesId: uuid("supersedes_id"),
  version: integer().notNull().default(1),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  check("memory_environment", sql`${t.environment} in ('personal','demo','test','live')`),
  check("memory_kind", sql`${t.kind} in ('fact','preference','interest','principle','decision','habit','goal','other')`),
  check("memory_status", sql`${t.status} in ('proposed','confirmed','suspended','superseded','deleted')`),
  check("memory_sensitivity", sql`${t.sensitivity} in ('normal','sensitive')`),
  check("memory_provenance", sql`${t.provenance} in ('explicit','extracted','inferred')`),
  check("memory_content", sql`length(${t.content}) between 1 and 4000`),
  index("memory_environment_status_idx").on(t.environment, t.status),
  index("memory_content_fts_idx").using("gin", sql`to_tsvector('italian', ${t.content})`),
]);
