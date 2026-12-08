import { resolve } from "node:path";
import type { DataEnvironment, ReadinessState } from "@the-plan/contracts";
import type { Pool } from "pg";
import { readPersonalEnvSummary, repoRoot, validateDatabaseUrl } from "./config.js";
import { withDbReadRetry } from "./db/database.js";
import { classifyDatabaseError } from "./db/errors.js";

/**
 * Sprint 05.8 · fonte canonica dell'ambiente. Si decide una sola volta all'avvio dell'API, confrontando:
 * - la dichiarazione esplicita THE_PLAN_ENV (personal | demo | test | live, facoltativa solo per personale e test);
 * - il database raggiunto: marcatori demo_meta.environment / live_meta.environment, nome `audit`/`audit_*` per i test;
 * - vault e allegati (il collaudo live deve avere cartelle proprie, mai quelle del personale).
 * Qualunque contraddizione ferma l'avvio con un messaggio comprensibile: una configurazione incompleta non diventa mai
 * «personale» per esclusione se il database porta un marcatore di demo, test o collaudo.
 */
export class EnvironmentError extends Error {}

const declaredValues = new Set<DataEnvironment>(["personal", "demo", "test", "live"]);
const defaultAttachmentDir = resolve(repoRoot, ".local/attachments");

export const environmentLabels: Record<DataEnvironment, string> = {
  personal: "Ambiente personale",
  demo: "Ambiente demo · dati fittizi",
  test: "Ambiente di test · simulatore",
  live: "Collaudo live · database di prova isolato",
};

export function isAuditDatabaseName(name: string | undefined | null) {
  return typeof name === "string" && /^audit(?:_[a-z0-9]+)?$/u.test(name);
}

/** Ensures integration tests and browser suites can never point at personal, demo, or live databases. */
export function assertAuditDatabaseUrl(connectionString: string, variableName = "THE_PLAN_TEST_DATABASE_URL"): URL {
  const url = validateDatabaseUrl(connectionString);
  const database = decodeURIComponent(url.pathname.replace(/^\/+/u, ""));
  if (!isAuditDatabaseName(database)) {
    throw new EnvironmentError(`${variableName} deve puntare a un database usa e getta "audit" o "audit_*", trovato "${database}".`);
  }
  return url;
}

/** Cartella del vault personale predefinita (senza THE_PLAN_SECRETS_DIR). */
export function personalSecretsDir(env: NodeJS.ProcessEnv = process.env) {
  return env.APPDATA ? resolve(env.APPDATA, "ThePlan", "secrets") : null;
}

export interface DatabaseFacts { database: string; demoMarker: boolean; liveMarker: boolean; schema: boolean }

export async function readDatabaseFacts(pool: Pick<Pool, "query">): Promise<DatabaseFacts> {
  const { rows } = await pool.query<{ db: string; demo: boolean; live: boolean; schema: boolean }>(`select current_database() as db,
    to_regclass('demo_meta.environment') is not null as demo, to_regclass('live_meta.environment') is not null as live,
    exists (select 1 from information_schema.schemata where schema_name = 'the_plan') as schema`);
  const facts = rows[0]!;
  const marker = async (table: string, expected: string) => {
    const result = await pool.query<{ value: string }>(`select value from ${table} where key = 'environment'`);
    return result.rows[0]?.value === expected;
  };
  return {
    database: facts.db,
    demoMarker: facts.demo ? await marker("demo_meta.environment", "demo") : false,
    liveMarker: facts.live ? await marker("live_meta.environment", "live") : false,
    schema: facts.schema,
  };
}

/** Decide l'ambiente o lancia EnvironmentError. Funzione pura sui fatti raccolti (testabile senza database). */
export function decideEnvironment(facts: DatabaseFacts, env: NodeJS.ProcessEnv = process.env, personal = readPersonalEnvSummary()): DataEnvironment {
  const raw = env.THE_PLAN_ENV?.trim();
  if (raw && !declaredValues.has(raw as DataEnvironment)) throw new EnvironmentError(`THE_PLAN_ENV="${raw}" non è valido: usa personal, demo, test oppure live.`);
  const declared = raw as DataEnvironment | undefined;
  if (facts.demoMarker && facts.liveMarker) throw new EnvironmentError(`Il database ${facts.database} porta sia il marcatore demo sia quello del collaudo live: avvio annullato.`);
  const audit = isAuditDatabaseName(facts.database);
  const detected: DataEnvironment = facts.demoMarker ? "demo" : facts.liveMarker ? "live" : audit ? "test" : "personal";
  if (audit && (facts.demoMarker || facts.liveMarker)) throw new EnvironmentError(`Il database di test ${facts.database} porta un marcatore di demo o collaudo: avvio annullato.`);

  if (declared && declared !== detected) {
    const what = { personal: "il database personale", demo: "la demo", test: "un database di test", live: "il collaudo live" };
    throw new EnvironmentError(`Configurazione contraddittoria: THE_PLAN_ENV=${declared} ma il database ${facts.database} è ${what[detected]}. Avvio annullato.`);
  }
  // Il collaudo live richiede una dichiarazione esplicita: un database di prova non si usa con provider reali per esclusione.
  if (detected === "live" && declared !== "live") throw new EnvironmentError(`Il database ${facts.database} è quello del collaudo live: dichiara THE_PLAN_ENV=live (usa il launcher infra/live).`);

  if (detected === "live") {
    const secrets = env.THE_PLAN_SECRETS_DIR ? resolve(env.THE_PLAN_SECRETS_DIR) : null;
    const personalSecrets = personalSecretsDir(env);
    if (!secrets) throw new EnvironmentError("Collaudo live: THE_PLAN_SECRETS_DIR è obbligatoria (vault separato da quello personale).");
    if (personalSecrets && secrets.toLowerCase() === personalSecrets.toLowerCase()) throw new EnvironmentError("Collaudo live: il vault indicato coincide con quello personale.");
    const attachments = env.PLAN_ATTACHMENT_DIR ? resolve(env.PLAN_ATTACHMENT_DIR) : null;
    if (!attachments || attachments.toLowerCase() === defaultAttachmentDir.toLowerCase()) throw new EnvironmentError("Collaudo live: PLAN_ATTACHMENT_DIR deve indicare una cartella dedicata, non quella del personale.");
    if (env.THE_PLAN_AI_MOCK === "1") throw new EnvironmentError("Collaudo live: il simulatore non va attivato (THE_PLAN_AI_MOCK=1).");
  }
  if (detected === "demo" || detected === "live" || detected === "test") {
    // Il database non deve coincidere con quello configurato nel .env personale.
    const personalDb = personal.DATABASE_URL ? decodeURIComponent(URL.parse(personal.DATABASE_URL)?.pathname.slice(1) ?? "") : personal.POSTGRES_DB;
    if (personalDb && personalDb === facts.database && detected !== "test") throw new EnvironmentError(`Il database ${facts.database} coincide con quello del .env personale: avvio annullato.`);
  }
  if (detected === "personal" && env.THE_PLAN_AI_MOCK === "1") throw new EnvironmentError("THE_PLAN_AI_MOCK=1 è ammesso solo sui database di test `audit`: rimuovilo per l'ambiente personale.");
  return detected;
}

export interface ResolvedEnvironment {
  environment: DataEnvironment;
  database: string | null;
  databaseState?: Exclude<ReadinessState, "initializing">;
  message?: string;
}

export async function resolveEnvironmentDetailed(
  pool: Pick<Pool, "query">,
  env: NodeJS.ProcessEnv = process.env,
  options: { retries?: number; baseDelayMs?: number } = {},
): Promise<ResolvedEnvironment> {
  let facts: DatabaseFacts;
  try {
    facts = await withDbReadRetry(() => readDatabaseFacts(pool), {
      retries: options.retries ?? 0,
      baseDelayMs: options.baseDelayMs ?? 300,
    });
  } catch (error) {
    const classified = classifyDatabaseError(error);
    const state = classified.readinessState ?? "unreachable";
    // Solo l'ambiente personale (o non dichiarato) può avviarsi in modalità degradata per mantenere attiva la Home.
    // Demo, test e live richiedono la verifica immediata dell'identità del database.
    const declared = env.THE_PLAN_ENV?.trim();
    if (declared && declared !== "personal") {
      throw new EnvironmentError(
        `THE_PLAN_ENV=${declared} ma il database non è verificabile (${classified.userMessage}) Avvio annullato.`,
        { cause: error },
      );
    }
    if (env.THE_PLAN_AI_MOCK === "1") {
      throw new EnvironmentError("Database non raggiungibile con THE_PLAN_AI_MOCK=1: impossibile verificare che sia un database di test.", { cause: error });
    }
    return { environment: "personal", database: null, databaseState: state, message: classified.userMessage };
  }
  return { environment: decideEnvironment(facts, env), database: facts.database, databaseState: "ready" };
}

export async function resolveEnvironment(
  pool: Pick<Pool, "query">,
  env: NodeJS.ProcessEnv = process.env,
): Promise<{ environment: DataEnvironment; database: string | null }> {
  const { environment, database } = await resolveEnvironmentDetailed(pool, env);
  return { environment, database };
}

export function attachmentStorageKind(env: NodeJS.ProcessEnv = process.env): "default" | "dedicated" {
  return env.PLAN_ATTACHMENT_DIR && resolve(env.PLAN_ATTACHMENT_DIR).toLowerCase() !== defaultAttachmentDir.toLowerCase() ? "dedicated" : "default";
}
