import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseEnv } from "node:util";
import type { DataEnvironment } from "@the-plan/contracts";
import {
  findInheritedPersonalConflicts,
  getLocalEnvPath,
  readApiPort,
  readDatabaseUrl,
  readPersonalEnvSummary,
  readWebPort,
  repoRoot,
  sanitizeDatabaseTarget,
} from "../src/config.js";
import { connectDatabase } from "../src/db/database.js";
import { classifyDatabaseError } from "../src/db/errors.js";
import { inspectMigrationState, readJournalManifest } from "../src/db/migrations.js";
import { decideEnvironment, readDatabaseFacts } from "../src/environment.js";

export type CheckTargetMode = "personal" | "demo" | "live";

export interface InfraCheckReport {
  ok: boolean;
  mode: CheckTargetMode;
  envFileExists: boolean;
  envFilePath: string;
  inheritedConflicts: string[];
  configError?: string;
  target?: {
    host: string;
    port: number;
    database: string;
    user: string;
    source: "DATABASE_URL" | "POSTGRES_*";
    apiPort: number;
    webPort: number;
    composeManaged: boolean;
  };
  journal?: { count: number; latestTag: string; error?: string };
  database: {
    reachable: boolean;
    state: "ready" | "unreachable" | "auth_failed" | "database_missing" | "migrations_required" | "schema_incompatible" | "env_mismatch" | "not_checked";
    detectedEnvironment?: DataEnvironment;
    pendingMigrations?: number;
    pendingTags?: string[];
    message?: string;
  };
}

function buildEnvForMode(mode: CheckTargetMode): { env: NodeJS.ProcessEnv; envFilePath: string; exists: boolean } {
  if (mode === "personal") {
    const envPath = getLocalEnvPath();
    const exists = existsSync(envPath);
    const parsed = exists ? parseEnv(readFileSync(envPath, "utf8")) : {};
    return {
      env: { ...process.env, ...parsed, THE_PLAN_ENV: process.env.THE_PLAN_ENV || "personal" },
      envFilePath: envPath,
      exists,
    };
  }
  const rel = mode === "demo" ? "infra/demo/demo.env" : "infra/live/live.env";
  const envPath = resolve(repoRoot, rel);
  const exists = existsSync(envPath);
  const parsed = exists ? parseEnv(readFileSync(envPath, "utf8")) : {};
  const extra: Record<string, string | undefined> = mode === "live"
    ? {
        PLAN_ATTACHMENT_DIR: resolve(repoRoot, ".local/live/attachments"),
        THE_PLAN_SECRETS_DIR: process.env.APPDATA ? resolve(process.env.APPDATA, "ThePlan", "live-secrets") : undefined,
      }
    : {
        PLAN_ATTACHMENT_DIR: resolve(repoRoot, ".local/demo/attachments"),
      };
  return {
    env: { ...process.env, ...parsed, ...extra },
    envFilePath: envPath,
    exists,
  };
}

export async function runInfraCheck(mode: CheckTargetMode, options: { connect?: boolean } = {}): Promise<InfraCheckReport> {
  const { env, envFilePath, exists } = buildEnvForMode(mode);
  const inheritedConflicts = mode === "personal" ? findInheritedPersonalConflicts(process.env) : [];
  const report: InfraCheckReport = {
    ok: false,
    mode,
    envFileExists: exists,
    envFilePath,
    inheritedConflicts,
    database: { reachable: false, state: "not_checked" },
  };

  try {
    const entries = readJournalManifest();
    report.journal = { count: entries.length, latestTag: entries.at(-1)!.tag };
  } catch (error) {
    report.journal = { count: 0, latestTag: "", error: error instanceof Error ? error.message : "Journal non valido." };
    return report;
  }

  if (!exists) {
    report.configError = mode === "personal"
      ? "File .env mancante nella radice del repository (copia .env.example in .env e imposta POSTGRES_PASSWORD o DATABASE_URL)."
      : `File di configurazione mancante: ${envFilePath}`;
    return report;
  }

  let connectionString: string;
  let apiPort: number;
  let webPort: number;
  try {
    // For personal mode, check using file values cleanly if no inherited override, or surface exact URL error.
    connectionString = readDatabaseUrl(env);
    apiPort = readApiPort(env);
    webPort = readWebPort(env);
  } catch (error) {
    report.configError = error instanceof Error ? error.message : "Configurazione non valida.";
    return report;
  }

  const sanitized = sanitizeDatabaseTarget(connectionString, env.DATABASE_URL ? "DATABASE_URL" : "POSTGRES_*");
  const composeManaged = mode !== "personal" || (!env.DATABASE_URL && sanitized.host === "127.0.0.1" && sanitized.port === Number(env.POSTGRES_PORT || "5433"));
  report.target = { ...sanitized, apiPort, webPort, composeManaged };

  if (mode !== "personal") {
    const personal = readPersonalEnvSummary();
    const personalDb = personal.DATABASE_URL
      ? sanitizeDatabaseTarget(personal.DATABASE_URL).database
      : personal.POSTGRES_DB;
    if (personalDb && personalDb === sanitized.database) {
      report.configError = `Il database ${sanitized.database} coincide con quello personale (.env).`;
      return report;
    }
  }

  if (options.connect === false) {
    report.ok = inheritedConflicts.length === 0;
    return report;
  }

  const { pool } = connectDatabase(connectionString, { connectionTimeoutMillis: 3_000, queryTimeoutMillis: 5_000, max: 2, onPoolError: () => undefined });
  try {
    const facts = await readDatabaseFacts(pool);
    const detected = decideEnvironment(facts, env);
    if (detected !== mode) {
      report.database = {
        reachable: true,
        state: "env_mismatch",
        detectedEnvironment: detected,
        message: `Il database ${facts.database} appartiene all'ambiente "${detected}", non "${mode}".`,
      };
      return report;
    }

    const mig = await inspectMigrationState(pool);
    if (mig.state === "empty" || mig.state === "pending") {
      report.database = {
        reachable: true,
        state: "migrations_required",
        detectedEnvironment: detected,
        pendingMigrations: mig.pendingTags.length,
        pendingTags: mig.pendingTags,
        message: mig.reason,
      };
      report.ok = inheritedConflicts.length === 0 && mode !== "personal";
      return report;
    }
    if (mig.state === "ahead" || mig.state === "mismatch") {
      report.database = {
        reachable: true,
        state: "schema_incompatible",
        detectedEnvironment: detected,
        message: mig.reason,
      };
      return report;
    }

    report.database = { reachable: true, state: "ready", detectedEnvironment: detected, pendingMigrations: 0 };
    report.ok = inheritedConflicts.length === 0;
    return report;
  } catch (error) {
    const classified = classifyDatabaseError(error);
    report.database = {
      reachable: false,
      state: classified.readinessState ?? "unreachable",
      message: error instanceof Error && classified.readinessState === undefined ? error.message : classified.userMessage,
    };
    return report;
  } finally {
    await pool.end();
  }
}

if (import.meta.url === `file://${process.argv[1]?.replaceAll("\\", "/")}` || process.argv[1]?.endsWith("infra-check.ts")) {
  const modeArg = (process.argv[2] as CheckTargetMode | undefined) ?? "personal";
  if (!["personal", "demo", "live"].includes(modeArg)) {
    console.error("Uso: tsx scripts/infra-check.ts <personal|demo|live> [--no-connect]");
    process.exit(2);
  }
  const noConnect = process.argv.includes("--no-connect");
  const report = await runInfraCheck(modeArg, { connect: !noConnect });
  console.log(JSON.stringify(report));
}
