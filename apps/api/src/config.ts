import { existsSync, readFileSync, statSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { loadEnvFile } from "node:process";
import { fileURLToPath } from "node:url";
import { parseEnv } from "node:util";

export const repoRoot = resolve(fileURLToPath(new URL("../../../", import.meta.url)));
const localEnvPath = resolve(repoRoot, ".env");

const LOOPBACK_HOSTS = new Set(["127.0.0.1", "localhost", "::1", "[::1]"]);

export function getLocalEnvPath() {
  return localEnvPath;
}

/**
 * If running inside a Git worktree, resolves the primary checkout directory (for safety comparisons only).
 */
export function resolvePrimaryCheckoutRoot(root = repoRoot): string | null {
  const dotGit = resolve(root, ".git");
  if (!existsSync(dotGit)) return null;
  try {
    if (statSync(dotGit).isDirectory()) return root;
    const content = readFileSync(dotGit, "utf8");
    const match = /^gitdir:\s*(.+)$/mu.exec(content);
    if (!match?.[1]) return null;
    const gitDir = resolve(root, match[1].trim());
    const normalized = gitDir.replaceAll("\\", "/");
    const marker = "/.git/worktrees/";
    const idx = normalized.lastIndexOf(marker);
    if (idx > 0) return normalized.slice(0, idx);
    return dirname(dirname(gitDir));
  } catch {
    return null;
  }
}

export function readPersonalEnvSummary(): Record<string, string | undefined> {
  const candidates = [localEnvPath];
  const primary = resolvePrimaryCheckoutRoot();
  if (primary && resolve(primary) !== resolve(repoRoot)) {
    candidates.push(resolve(primary, ".env"));
  }
  for (const path of candidates) {
    if (existsSync(path)) {
      return parseEnv(readFileSync(path, "utf8"));
    }
  }
  return {};
}

export function loadLocalEnv() {
  if (existsSync(localEnvPath)) {
    loadEnvFile(localEnvPath);
  }
}

export function readPortValue(raw: string | undefined, name: string, fallback: number): number {
  const port = Number(raw || String(fallback));
  if (!Number.isInteger(port) || port < 1 || port > 65_535) {
    throw new Error(`${name} deve essere un numero intero tra 1 e 65535.`);
  }
  return port;
}

export function readApiPort(env: NodeJS.ProcessEnv = process.env): number {
  return readPortValue(env.API_PORT, "API_PORT", 3001);
}

export function readWebPort(env: NodeJS.ProcessEnv = process.env): number {
  return readPortValue(env.WEB_PORT, "WEB_PORT", 5173);
}

export interface SanitizedDatabaseTarget {
  host: string;
  port: number;
  database: string;
  user: string;
  source: "DATABASE_URL" | "POSTGRES_*";
}

export function validateDatabaseUrl(rawUrl: string, options: { allowRemote?: boolean } = {}): URL {
  const url = URL.parse(rawUrl);
  if (!url || !["postgresql:", "postgres:"].includes(url.protocol) || !url.hostname) {
    throw new Error("DATABASE_URL deve essere un URI PostgreSQL valido con un host.");
  }
  const allowRemote = options.allowRemote ?? process.env.THE_PLAN_ALLOW_REMOTE_DB === "1";
  if (!allowRemote && !LOOPBACK_HOSTS.has(url.hostname.toLowerCase())) {
    throw new Error(`DATABASE_URL punta a un host non locale (${url.hostname}). Usa 127.0.0.1 o imposta THE_PLAN_ALLOW_REMOTE_DB=1.`);
  }
  if (url.port) {
    const port = Number(url.port);
    if (!Number.isInteger(port) || port < 1 || port > 65_535) {
      throw new Error("La porta in DATABASE_URL non è valida (1–65535).");
    }
  }
  const dbName = decodeURIComponent(url.pathname.replace(/^\/+/u, ""));
  if (!dbName) {
    throw new Error("DATABASE_URL deve indicare il nome del database nel percorso.");
  }
  return url;
}

export function sanitizeDatabaseTarget(connectionString: string, source: "DATABASE_URL" | "POSTGRES_*" = "DATABASE_URL"): SanitizedDatabaseTarget {
  const url = validateDatabaseUrl(connectionString, { allowRemote: true });
  return {
    host: url.hostname,
    port: Number(url.port || "5432"),
    database: decodeURIComponent(url.pathname.replace(/^\/+/u, "")),
    user: decodeURIComponent(url.username || "theplan"),
    source,
  };
}

export function readDatabaseUrl(env: NodeJS.ProcessEnv = process.env): string {
  const { DATABASE_URL, POSTGRES_DB, POSTGRES_USER, POSTGRES_PASSWORD, POSTGRES_PORT } = env;

  if (DATABASE_URL) {
    validateDatabaseUrl(DATABASE_URL, { allowRemote: env.THE_PLAN_ALLOW_REMOTE_DB === "1" });
    return DATABASE_URL;
  }

  if (!POSTGRES_PASSWORD) {
    throw new Error("Imposta POSTGRES_PASSWORD oppure DATABASE_URL in .env.");
  }

  const port = readPortValue(POSTGRES_PORT, "POSTGRES_PORT", 5433);
  const user = encodeURIComponent(POSTGRES_USER || "theplan");
  const password = encodeURIComponent(POSTGRES_PASSWORD);
  const database = encodeURIComponent(POSTGRES_DB || "ThePlan");

  return `postgresql://${user}:${password}@127.0.0.1:${port}/${database}`;
}

/**
 * Detects when an outer PowerShell/terminal session leaks variables (such as DATABASE_URL or API_PORT)
 * that silently redirect personal/default commands to another environment or worktree.
 */
export function findInheritedPersonalConflicts(env: NodeJS.ProcessEnv = process.env): string[] {
  const declared = env.THE_PLAN_ENV?.trim();
  if (declared && declared !== "personal") return [];
  if (env.THE_PLAN_ALLOW_ENV_OVERRIDE === "1") return [];
  if (!existsSync(localEnvPath)) return [];

  const fileEnv = parseEnv(readFileSync(localEnvPath, "utf8"));
  const conflicts: string[] = [];

  if (env.DATABASE_URL) {
    const target = sanitizeDatabaseTarget(env.DATABASE_URL);
    const isAudit = /^audit(?:_[a-z0-9]+)?$/u.test(target.database);
    if (!isAudit) {
      const fileTarget = fileEnv.DATABASE_URL
        ? sanitizeDatabaseTarget(fileEnv.DATABASE_URL)
        : {
            database: fileEnv.POSTGRES_DB || "ThePlan",
            port: Number(fileEnv.POSTGRES_PORT || "5433"),
          };
      if (target.database !== fileTarget.database || target.port !== fileTarget.port) {
        conflicts.push(`DATABASE_URL ereditata (${target.database}:${target.port}) differisce da .env (${fileTarget.database}:${fileTarget.port}).`);
      }
    }
  }

  for (const key of ["POSTGRES_DB", "POSTGRES_PORT", "API_PORT", "WEB_PORT"] as const) {
    if (env[key] && fileEnv[key] && env[key] !== fileEnv[key]) {
      conflicts.push(`Variabile di sessione ${key}=${env[key]} sovrascrive .env (${key}=${fileEnv[key]}).`);
    }
  }

  return conflicts;
}
