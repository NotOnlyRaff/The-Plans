import { drizzle } from "drizzle-orm/node-postgres";
import pg, { type Pool, type PoolClient } from "pg";
import { isTransientDatabaseError, safeRelease, safeRollback, sanitizeErrorMessage } from "./errors.js";

export interface ConnectDatabaseOptions {
  max?: number;
  idleTimeoutMillis?: number;
  connectionTimeoutMillis?: number;
  queryTimeoutMillis?: number;
  onPoolError?: (error: Error) => void;
}

export function connectDatabase(connectionString: string, options: ConnectDatabaseOptions = {}) {
  const pool = new pg.Pool({
    connectionString,
    max: options.max ?? 10,
    idleTimeoutMillis: options.idleTimeoutMillis ?? 30_000,
    connectionTimeoutMillis: options.connectionTimeoutMillis ?? 5_000,
    query_timeout: options.queryTimeoutMillis ?? 15_000,
    keepAlive: true,
    keepAliveInitialDelayMillis: 10_000,
  });

  // Always register a pool error listener so an idle client disconnect (sleep, DB restart) never crashes Node.
  pool.on("error", (error) => {
    if (options.onPoolError) {
      options.onPoolError(error);
    } else {
      console.warn(`[the-plan] Connessione PostgreSQL interrotta: ${sanitizeErrorMessage(error.message)}`);
    }
  });

  return { db: drizzle(pool), pool };
}

export interface RetryOptions {
  retries?: number;
  baseDelayMs?: number;
  maxDelayMs?: number;
  sleep?: (ms: number) => Promise<void>;
}

const defaultSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * Retries ONLY idempotent read operations when PostgreSQL fails transiently (startup, brief restart, idle socket drop).
 * Permanent errors (bad password, missing database, missing table, constraint/validation) fail immediately.
 */
export async function withDbReadRetry<T>(operation: () => Promise<T>, options: RetryOptions = {}): Promise<T> {
  const retries = options.retries ?? 2;
  const baseDelayMs = options.baseDelayMs ?? 150;
  const maxDelayMs = options.maxDelayMs ?? 1_500;
  const sleep = options.sleep ?? defaultSleep;

  let attempt = 0;
  for (;;) {
    try {
      return await operation();
    } catch (error) {
      if (attempt >= retries || !isTransientDatabaseError(error)) {
        throw error;
      }
      const delayMs = Math.min(maxDelayMs, baseDelayMs * 2 ** attempt);
      attempt += 1;
      await sleep(delayMs);
    }
  }
}

export async function dbTransaction<T>(
  pool: Pool,
  action: (client: PoolClient) => Promise<T>,
  options: { lockKey?: number; readOnly?: boolean } = {},
): Promise<T> {
  const client = await pool.connect();
  let failure: unknown;
  try {
    await client.query(options.readOnly ? "BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY" : "BEGIN");
    if (options.lockKey !== undefined && !options.readOnly) {
      await client.query("SELECT pg_advisory_xact_lock($1)", [options.lockKey]);
    }
    const result = await action(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    failure = error;
    await safeRollback(client);
    throw error;
  } finally {
    safeRelease(client, failure);
  }
}
