import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import type { Pool } from "pg";

export const defaultMigrationsFolder = fileURLToPath(new URL("../../drizzle/", import.meta.url));

export interface JournalEntry {
  idx: number;
  version: string;
  when: number;
  tag: string;
  breakpoints?: boolean;
  hash: string;
}

export interface AppliedMigrationRow {
  id: number;
  hash: string;
  created_at: string | number;
}

export type MigrationStateKind = "up_to_date" | "empty" | "pending" | "ahead" | "mismatch";

export interface MigrationCheckResult {
  state: MigrationStateKind;
  expectedCount: number;
  appliedCount: number;
  pendingTags: string[];
  missingCoreTables: string[];
  reason?: string;
}

export class MigrationManifestError extends Error {}

const CORE_TABLES = [
  "tasks",
  "ai_connections",
  "strategic_records",
  "body_programs",
  "academy_subjects",
  "briefcase_records",
  "cypher_texts",
  "mind_entries",
  "break_items",
] as const;

export function readJournalManifest(migrationsFolder = defaultMigrationsFolder): JournalEntry[] {
  const journalPath = join(migrationsFolder, "meta", "_journal.json");
  if (!existsSync(journalPath)) {
    throw new MigrationManifestError(`Journal delle migrazioni assente: ${journalPath}`);
  }
  const raw = JSON.parse(readFileSync(journalPath, "utf8")) as { entries?: unknown };
  if (!Array.isArray(raw.entries) || raw.entries.length === 0) {
    throw new MigrationManifestError("Il journal delle migrazioni non contiene voci valide.");
  }

  const seenIdx = new Set<number>();
  const seenTag = new Set<string>();
  const entries: JournalEntry[] = [];

  for (let i = 0; i < raw.entries.length; i += 1) {
    const item = raw.entries[i] as Partial<JournalEntry> | null;
    if (!item || typeof item.idx !== "number" || typeof item.tag !== "string" || typeof item.when !== "number") {
      throw new MigrationManifestError(`Voce non valida nel journal alla posizione ${i}.`);
    }
    if (item.idx !== i) {
      throw new MigrationManifestError(`Indice non sequenziale nel journal per «${item.tag}»: atteso ${i}, trovato ${item.idx}.`);
    }
    if (seenIdx.has(item.idx) || seenTag.has(item.tag)) {
      throw new MigrationManifestError(`Identificativo duplicato nel journal: ${item.idx} (${item.tag}).`);
    }
    seenIdx.add(item.idx);
    seenTag.add(item.tag);

    const sqlPath = join(migrationsFolder, `${item.tag}.sql`);
    if (!existsSync(sqlPath)) {
      throw new MigrationManifestError(`File SQL mancante per la migrazione «${item.tag}».`);
    }
    const sqlContent = readFileSync(sqlPath, "utf8");
    const hash = createHash("sha256").update(sqlContent).digest("hex");
    entries.push({ idx: item.idx, version: String(item.version ?? "7"), when: item.when, tag: item.tag, breakpoints: item.breakpoints, hash });
  }

  return entries;
}

/**
 * Pure comparison between the expected Drizzle journal and rows found in PostgreSQL.
 */
export function evaluateMigrationRows(
  expected: readonly JournalEntry[],
  opts: { hasAppSchema: boolean; hasMigrationsTable: boolean; applied: readonly AppliedMigrationRow[]; missingCoreTables?: string[] },
): MigrationCheckResult {
  const { hasAppSchema, hasMigrationsTable, applied, missingCoreTables = [] } = opts;

  if (!hasAppSchema && !hasMigrationsTable) {
    return {
      state: "empty",
      expectedCount: expected.length,
      appliedCount: 0,
      pendingTags: expected.map((entry) => entry.tag),
      missingCoreTables: [...CORE_TABLES],
      reason: "Database vuoto: nessuna tabella applicativa o registro delle migrazioni presente.",
    };
  }

  if (hasAppSchema && !hasMigrationsTable) {
    return {
      state: "mismatch",
      expectedCount: expected.length,
      appliedCount: 0,
      pendingTags: [],
      missingCoreTables,
      reason: "Lo schema the_plan esiste ma manca il registro drizzle.__drizzle_migrations.",
    };
  }

  if (applied.length > expected.length) {
    return {
      state: "ahead",
      expectedCount: expected.length,
      appliedCount: applied.length,
      pendingTags: [],
      missingCoreTables,
      reason: `Il database ha ${applied.length} migrazioni applicate ma questa versione del codice ne prevede ${expected.length}.`,
    };
  }

  for (let i = 0; i < applied.length; i += 1) {
    const row = applied[i]!;
    const exp = expected[i]!;
    if (row.hash !== exp.hash) {
      return {
        state: "mismatch",
        expectedCount: expected.length,
        appliedCount: applied.length,
        pendingTags: [],
        missingCoreTables,
        reason: `Divergenza alla migrazione ${exp.tag}: hash nel database non coerente con il file SQL.`,
      };
    }
  }

  if (applied.length < expected.length) {
    const pendingTags = expected.slice(applied.length).map((entry) => entry.tag);
    return {
      state: "pending",
      expectedCount: expected.length,
      appliedCount: applied.length,
      pendingTags,
      missingCoreTables,
      reason: `${pendingTags.length} migrazioni pendenti (${pendingTags[0]} → ${pendingTags[pendingTags.length - 1]}).`,
    };
  }

  if (missingCoreTables.length > 0) {
    return {
      state: "mismatch",
      expectedCount: expected.length,
      appliedCount: applied.length,
      pendingTags: [],
      missingCoreTables,
      reason: `Registro migrazioni completo ma tabelle mancanti nello schema the_plan: ${missingCoreTables.join(", ")}.`,
    };
  }

  return {
    state: "up_to_date",
    expectedCount: expected.length,
    appliedCount: applied.length,
    pendingTags: [],
    missingCoreTables: [],
  };
}

export async function inspectMigrationState(pool: Pick<Pool, "query">, migrationsFolder = defaultMigrationsFolder): Promise<MigrationCheckResult> {
  const expected = readJournalManifest(migrationsFolder);
  const { rows } = await pool.query<{ app_schema: boolean; mig_table: boolean }>(`
    SELECT
      exists(SELECT 1 FROM information_schema.schemata WHERE schema_name = 'the_plan') AS app_schema,
      to_regclass('drizzle.__drizzle_migrations') IS NOT NULL AS mig_table
  `);
  const flags = rows[0]!;

  let applied: AppliedMigrationRow[] = [];
  if (flags.mig_table) {
    const mig = await pool.query<AppliedMigrationRow>(
      "SELECT id, hash, created_at FROM drizzle.__drizzle_migrations ORDER BY created_at ASC, id ASC",
    );
    applied = mig.rows;
  }

  let missingCoreTables: string[] = [];
  if (flags.app_schema && applied.length >= expected.length) {
    const tables = await pool.query<{ table_name: string }>(
      "SELECT table_name FROM information_schema.tables WHERE table_schema = 'the_plan' AND table_name = ANY($1::text[])",
      [[...CORE_TABLES]],
    );
    const present = new Set(tables.rows.map((r) => r.table_name));
    missingCoreTables = CORE_TABLES.filter((name) => !present.has(name));
  }

  return evaluateMigrationRows(expected, {
    hasAppSchema: flags.app_schema,
    hasMigrationsTable: flags.mig_table,
    applied,
    missingCoreTables,
  });
}
