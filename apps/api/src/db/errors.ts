import type { ReadinessState } from "@the-plan/contracts";
import type { FastifyReply } from "fastify";
import type { PoolClient } from "pg";

export type DatabaseFailureKind =
  | "transient_unreachable"
  | "auth_failed"
  | "database_missing"
  | "migration_needed"
  | "schema_incompatible"
  | "conflict"
  | "validation"
  | "internal";

export interface ClassifiedDatabaseError {
  kind: DatabaseFailureKind;
  readinessState?: Exclude<ReadinessState, "ready" | "initializing">;
  httpStatus: number;
  apiCode: string;
  userMessage: string;
  pgCode?: string;
}

const TRANSIENT_NET_CODES = new Set([
  "ECONNREFUSED",
  "ECONNRESET",
  "ETIMEDOUT",
  "ENOTFOUND",
  "EAI_AGAIN",
  "EPIPE",
  "EHOSTUNREACH",
  "ENETUNREACH",
  "UND_ERR_CONNECT_TIMEOUT",
]);

const TRANSIENT_PG_CODES = new Set([
  "57P01", // admin_shutdown
  "57P02", // crash_shutdown
  "57P03", // cannot_connect_now (PostgreSQL starting up)
  "53300", // too_many_connections
]);

const TRANSIENT_MESSAGE_PATTERNS = [
  /\b(ECONNREFUSED|ECONNRESET|ETIMEDOUT|ENOTFOUND|EAI_AGAIN|EPIPE|EHOSTUNREACH|ENETUNREACH)\b/i,
  /connection terminated unexpectedly/i,
  /connection terminated due to connection timeout/i,
  /query read timeout/i,
  /timeout exceeded when trying to connect/i,
  /client has encountered a connection error/i,
  /the database system is starting up/i,
  /sorry, too many clients already/i,
];

function extractCode(error: unknown): string {
  if (!error || typeof error !== "object") return "";
  if ("code" in error && typeof error.code === "string" && error.code) return error.code;
  if ("cause" in error) return extractCode(error.cause);
  return "";
}

function extractMessage(error: unknown): string {
  if (!error) return "";
  if (typeof error === "string") return error;
  if (error instanceof Error) {
    const causeMsg = error.cause ? ` ${extractMessage(error.cause)}` : "";
    return `${error.message}${causeMsg}`;
  }
  return "";
}

export function classifyDatabaseError(error: unknown): ClassifiedDatabaseError {
  const code = extractCode(error);
  const msg = extractMessage(error);

  if (code === "28P01" || code === "28000" || /password authentication failed/i.test(msg)) {
    return {
      kind: "auth_failed",
      readinessState: "auth_failed",
      httpStatus: 503,
      apiCode: "db_auth_failed",
      userMessage: "Autenticazione PostgreSQL non riuscita. Verifica utente e password configurati per l'ambiente.",
      pgCode: code || "28P01",
    };
  }

  if (code === "3D000" || /database ".*" does not exist/i.test(msg)) {
    return {
      kind: "database_missing",
      readinessState: "database_missing",
      httpStatus: 503,
      apiCode: "db_missing",
      userMessage: "Il database configurato non esiste ancora sull'istanza PostgreSQL.",
      pgCode: code || "3D000",
    };
  }

  if (code === "42P01" || code === "3F000") {
    return {
      kind: "migration_needed",
      readinessState: "migrations_required",
      httpStatus: 503,
      apiCode: "migrations_required",
      userMessage: "Lo schema del database non è ancora allineato alla versione corrente. Applica le migrazioni previste.",
      pgCode: code,
    };
  }

  if (code === "42703" || code === "42883" || code === "42P07") {
    return {
      kind: "schema_incompatible",
      readinessState: "schema_incompatible",
      httpStatus: 503,
      apiCode: "schema_incompatible",
      userMessage: "Lo schema del database non è compatibile con questa versione dell'applicazione. Verifica le migrazioni.",
      pgCode: code,
    };
  }

  if (
    TRANSIENT_NET_CODES.has(code) ||
    TRANSIENT_PG_CODES.has(code) ||
    /^08/u.test(code) ||
    TRANSIENT_MESSAGE_PATTERNS.some((pattern) => pattern.test(msg))
  ) {
    return {
      kind: "transient_unreachable",
      readinessState: "unreachable",
      httpStatus: 503,
      apiCode: "db_unavailable",
      userMessage: "PostgreSQL è temporaneamente non raggiungibile. Verifica che il servizio sia avviato e riprova.",
      pgCode: code || undefined,
    };
  }

  if (code === "23503" || code === "23505" || code === "23514" || code === "40001" || code === "40P01") {
    return {
      kind: "conflict",
      httpStatus: 409,
      apiCode: "db_conflict",
      userMessage: "I dati o i collegamenti sono cambiati. Aggiorna la vista e riprova.",
      pgCode: code,
    };
  }

  if (code === "22P02" || code === "22003" || code === "22001") {
    return {
      kind: "validation",
      httpStatus: 400,
      apiCode: "invalid_input",
      userMessage: "Verifica i valori inseriti.",
      pgCode: code,
    };
  }

  return {
    kind: "internal",
    httpStatus: 500,
    apiCode: "internal_error",
    userMessage: "Errore interno imprevisto durante l'operazione.",
    pgCode: code || undefined,
  };
}

export function isTransientDatabaseError(error: unknown): boolean {
  return classifyDatabaseError(error).kind === "transient_unreachable";
}

export async function safeRollback(client: Pick<PoolClient, "query">): Promise<void> {
  await client.query("ROLLBACK").catch(() => undefined);
}

export function safeRelease(client: PoolClient, error?: unknown): void {
  const destroy = error !== undefined && isTransientDatabaseError(error);
  client.release(destroy);
}

/**
 * Redacts connection URIs or key=value secrets before logging or surfacing diagnostics.
 */
export function sanitizeErrorMessage(message: string): string {
  return message
    .replace(/postgres(?:ql)?:\/\/[^/\s]+@/giu, "postgresql://***@")
    .replace(/(password|token|secret|key)\s*[:=]\s*[^\s,;]+/giu, "$1=***");
}

export function httpDatabaseFailure(
  reply: FastifyReply,
  error: unknown,
  options: { label: string; conflictMessage?: string; validationMessage?: string } = { label: "Operazione" },
) {
  const classified = classifyDatabaseError(error);
  if (classified.kind === "conflict") {
    return reply.code(409).send({ code: classified.apiCode, message: options.conflictMessage ?? classified.userMessage });
  }
  if (classified.kind === "validation") {
    return reply.code(400).send({ code: classified.apiCode, message: options.validationMessage ?? classified.userMessage });
  }
  if (classified.httpStatus === 503) {
    reply.log.warn({ pgCode: classified.pgCode, kind: classified.kind }, `${options.label}: PostgreSQL non pronto`);
    return reply.code(503).send({ code: classified.apiCode, message: classified.userMessage });
  }
  reply.log.error({ pgCode: classified.pgCode, detail: sanitizeErrorMessage(error instanceof Error ? error.message : "") }, `${options.label} non riuscita`);
  return reply.code(500).send({ code: classified.apiCode, message: classified.userMessage });
}
