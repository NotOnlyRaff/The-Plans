/**
 * Sprint 05.8 · protezioni dell'ambiente di collaudo live (provider reali su database di prova).
 * La configurazione arriva solo da infra/live/live.env e viene rifiutata se:
 * - THE_PLAN_ENV non è "live" o il database non si chiama ThePlanLive su 127.0.0.1;
 * - la porta è quella del personale (5432/5433) o della demo (5434), oppure coincide con il .env personale;
 * - il database raggiunto contiene lo schema di THE PLAN senza il marcatore live (potrebbe essere il personale) o porta
 *   il marcatore demo;
 * - vault o allegati non sono cartelle dedicate (vault fuori dal repository, mai quello personale).
 */
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseEnv } from "node:util";
import pg from "pg";
import { readPersonalEnvSummary } from "../../src/config.js";

export const repoRoot = fileURLToPath(new URL("../../../../", import.meta.url));
export const liveEnvPath = resolve(repoRoot, "infra/live/live.env");
export const liveRoot = resolve(repoRoot, ".local/live");
const LIVE_DATABASE = "ThePlanLive";
const RESERVED_PORTS = new Set([5432, 5433, 5434]);

export class LiveGuardError extends Error {}
function fail(message: string): never { throw new LiveGuardError(`[live] Bloccato per sicurezza: ${message}`); }
const readEnvFile = (path: string) => existsSync(path) ? parseEnv(readFileSync(path, "utf8")) : {};

export interface LiveConfig { databaseUrl: string; database: string; port: number; apiPort: number; webPort: number; attachmentDir: string; secretsDir: string }

export function liveConfig(): LiveConfig {
  if (!existsSync(liveEnvPath)) fail(`manca ${liveEnvPath}.`);
  const env = readEnvFile(liveEnvPath);
  if (env.THE_PLAN_ENV !== "live") fail("infra/live/live.env deve contenere THE_PLAN_ENV=live.");
  if (env.DATABASE_URL) fail("infra/live/live.env non deve contenere DATABASE_URL.");
  const database = env.POSTGRES_DB ?? "";
  const port = Number(env.POSTGRES_PORT);
  if (database !== LIVE_DATABASE) fail(`il database di collaudo deve chiamarsi ${LIVE_DATABASE}.`);
  if (!Number.isInteger(port) || RESERVED_PORTS.has(port)) fail(`la porta ${env.POSTGRES_PORT} è riservata al personale o alla demo.`);
  if (!env.POSTGRES_USER || !env.POSTGRES_PASSWORD) fail("utente o password mancanti in infra/live/live.env.");
  const personal = readPersonalEnvSummary();
  if (personal.POSTGRES_DB === database || Number(personal.POSTGRES_PORT || 5433) === port) fail("la configurazione coincide con quella personale (.env).");
  if (personal.DATABASE_URL) {
    const url = URL.parse(personal.DATABASE_URL);
    if (url && (decodeURIComponent(url.pathname.slice(1)) === database || Number(url.port || 5432) === port)) fail("il DATABASE_URL personale usa lo stesso database o la stessa porta.");
  }
  if (!process.env.APPDATA) fail("APPDATA non impostata: impossibile collocare il vault dedicato.");
  const user = encodeURIComponent(env.POSTGRES_USER);
  const password = encodeURIComponent(env.POSTGRES_PASSWORD);
  return {
    databaseUrl: `postgresql://${user}:${password}@127.0.0.1:${port}/${database}`,
    database, port, apiPort: Number(env.API_PORT), webPort: Number(env.WEB_PORT),
    attachmentDir: resolve(liveRoot, "attachments"),
    secretsDir: resolve(process.env.APPDATA, "ThePlan", "live-secrets"),
  };
}

export type LiveState = "empty" | "live";

export async function verifyLiveDatabase(pool: pg.Pool, expected: string): Promise<LiveState> {
  const { rows } = await pool.query<{ db: string; live: boolean; demo: boolean; app: boolean }>(`select current_database() as db,
    to_regclass('live_meta.environment') is not null as live, to_regclass('demo_meta.environment') is not null as demo,
    exists (select 1 from information_schema.schemata where schema_name = 'the_plan') as app`);
  const info = rows[0];
  if (!info || info.db !== expected) fail(`la connessione ha raggiunto «${info?.db}», non ${expected}.`);
  if (info.demo) fail("il database porta il marcatore della demo.");
  if (info.live) {
    const marker = await pool.query<{ value: string }>("select value from live_meta.environment where key = 'environment'");
    if (marker.rows[0]?.value !== "live") fail("il marcatore live_meta.environment non vale 'live'.");
    return "live";
  }
  if (info.app) fail("il database contiene lo schema di THE PLAN ma non il marcatore live: potrebbe essere un database personale.");
  return "empty";
}

export async function writeLiveMarker(pool: pg.Pool) {
  await pool.query(`create schema if not exists live_meta;
    create table if not exists live_meta.environment (key text primary key, value text not null, updated_at timestamptz not null default now());
    insert into live_meta.environment (key, value) values ('environment', 'live') on conflict (key) do update set value = excluded.value, updated_at = now();`);
}

export const connectLive = (config: LiveConfig) => {
  const pool = new pg.Pool({
    connectionString: config.databaseUrl,
    connectionTimeoutMillis: 5_000,
    query_timeout: 30_000,
    keepAlive: true,
    max: 4,
  });
  pool.on("error", (error) => {
    console.warn(`[live] Connessione PostgreSQL interrotta: ${error.message}`);
  });
  return pool;
};

/** Variabili d'ambiente con cui l'API del collaudo live deve partire (verificate di nuovo da src/environment.ts). */
export function liveProcessEnv(config: LiveConfig) {
  return {
    THE_PLAN_ENV: "live", DATABASE_URL: config.databaseUrl, API_PORT: String(config.apiPort), WEB_PORT: String(config.webPort),
    PLAN_ATTACHMENT_DIR: config.attachmentDir, THE_PLAN_SECRETS_DIR: config.secretsDir,
  };
}
