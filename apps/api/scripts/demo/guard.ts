/**
 * Sprint 03.5 · Demo Universe — protezioni dell'ambiente dimostrativo.
 *
 * Ogni script demo passa da qui prima di aprire una connessione. La configurazione arriva solo da
 * infra/demo/demo.env (mai da .env, che punta al database personale) e viene rifiutata se:
 * - THE_PLAN_ENV non è "demo";
 * - il database non si chiama ThePlanDemo, non è su 127.0.0.1 o usa una porta del database personale;
 * - coincide con il DATABASE_URL (o con POSTGRES_DB/POSTGRES_PORT) del file .env personale;
 * - il database raggiunto non è ThePlanDemo oppure contiene lo schema di THE PLAN senza il marcatore demo;
 * - la cartella degli allegati non è dentro .local/demo/.
 */
import { existsSync, readFileSync } from "node:fs";
import { relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { parseEnv } from "node:util";
import pg from "pg";
import { readPersonalEnvSummary } from "../../src/config.js";

export const repoRoot = fileURLToPath(new URL("../../../../", import.meta.url));
export const demoEnvPath = resolve(repoRoot, "infra/demo/demo.env");
export const demoRoot = resolve(repoRoot, ".local/demo");
export const demoAttachmentDir = resolve(demoRoot, "attachments");
export const materialsDir = fileURLToPath(new URL("./materials/", import.meta.url));

const DEMO_DATABASE = "ThePlanDemo";
const PERSONAL_PORTS = new Set([5432, 5433]);

export class DemoGuardError extends Error {}

function fail(message: string): never {
  throw new DemoGuardError(`[demo] Bloccato per sicurezza: ${message}`);
}

function readEnvFile(path: string) {
  return existsSync(path) ? parseEnv(readFileSync(path, "utf8")) : {};
}

export interface DemoConfig {
  databaseUrl: string;
  database: string;
  port: number;
  apiPort: number;
  webPort: number;
  attachmentDir: string;
}

/** Reads infra/demo/demo.env and checks it against the personal .env before anything connects. */
export function demoConfig(): DemoConfig {
  if (!existsSync(demoEnvPath)) fail(`manca ${demoEnvPath}.`);
  const env = readEnvFile(demoEnvPath);
  if (env.THE_PLAN_ENV !== "demo") fail("infra/demo/demo.env deve contenere THE_PLAN_ENV=demo.");
  if (env.DATABASE_URL) fail("infra/demo/demo.env non deve contenere DATABASE_URL: l'indirizzo demo è costruito qui.");

  const database = env.POSTGRES_DB ?? "";
  const port = Number(env.POSTGRES_PORT);
  if (database !== DEMO_DATABASE) fail(`il database demo deve chiamarsi ${DEMO_DATABASE} (trovato «${database}»).`);
  if (!Number.isInteger(port) || PERSONAL_PORTS.has(port)) fail(`la porta ${env.POSTGRES_PORT} è riservata al database personale.`);
  if (!env.POSTGRES_USER || !env.POSTGRES_PASSWORD) fail("utente o password demo mancanti in infra/demo/demo.env.");

  const personal = readPersonalEnvSummary();
  if (personal.POSTGRES_DB === database && Number(personal.POSTGRES_PORT || 5433) === port) {
    fail("la configurazione demo coincide con quella personale (.env).");
  }
  if (personal.DATABASE_URL) {
    const url = URL.parse(personal.DATABASE_URL);
    const personalDb = url ? decodeURIComponent(url.pathname.slice(1)) : "";
    const personalPort = url ? Number(url.port || 5432) : NaN;
    if (personalDb === database || personalPort === port) fail("il DATABASE_URL personale in .env usa lo stesso database o la stessa porta della demo.");
  }

  const user = encodeURIComponent(env.POSTGRES_USER);
  const password = encodeURIComponent(env.POSTGRES_PASSWORD);
  const databaseUrl = `postgresql://${user}:${password}@127.0.0.1:${port}/${database}`;
  const attachmentDir = demoAttachmentDir;
  const inside = relative(demoRoot, attachmentDir);
  if (!inside || inside.startsWith("..") || inside.includes(`..${sep}`)) fail("la cartella degli allegati demo deve stare dentro .local/demo/.");

  return { databaseUrl, database, port, apiPort: Number(env.API_PORT), webPort: Number(env.WEB_PORT), attachmentDir };
}

export type DemoState = "empty" | "demo";

/**
 * Connects and confirms the database is the demo one. "empty" = no THE PLAN schema yet (fresh volume);
 * "demo" = schema present and marked as demo. Anything else is refused.
 */
export async function verifyDemoDatabase(pool: pg.Pool, expected: string): Promise<DemoState> {
  const { rows } = await pool.query<{ db: string; marker: boolean; app: boolean }>(`select current_database() as db,
    to_regclass('demo_meta.environment') is not null as marker,
    exists (select 1 from information_schema.schemata where schema_name = 'the_plan') as app`);
  const info = rows[0];
  if (!info || info.db !== expected) fail(`la connessione ha raggiunto «${info?.db}», non ${expected}.`);
  if (info.marker) {
    const marker = await pool.query<{ value: string }>("select value from demo_meta.environment where key = 'environment'");
    if (marker.rows[0]?.value !== "demo") fail("il marcatore demo_meta.environment non vale 'demo'.");
    return "demo";
  }
  if (info.app) fail("il database contiene lo schema di THE PLAN ma non il marcatore demo: potrebbe essere un database personale.");
  return "empty";
}

export async function writeDemoMarker(pool: pg.Pool) {
  await pool.query(`create schema if not exists demo_meta;
    create table if not exists demo_meta.environment (key text primary key, value text not null, updated_at timestamptz not null default now());
    insert into demo_meta.environment (key, value) values ('environment', 'demo')
      on conflict (key) do update set value = excluded.value, updated_at = now();`);
}

export function connectDemo(config: DemoConfig) {
  const pool = new pg.Pool({
    connectionString: config.databaseUrl,
    connectionTimeoutMillis: 5_000,
    query_timeout: 30_000,
    keepAlive: true,
    max: 4,
  });
  pool.on("error", (error) => {
    console.warn(`[demo] Connessione PostgreSQL interrotta: ${error.message}`);
  });
  return pool;
}
