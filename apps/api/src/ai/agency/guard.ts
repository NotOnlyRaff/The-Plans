import type { FastifyReply, FastifyRequest } from "fastify";

/**
 * Sprint 05.3 → 05.7 · protezione centralizzata di TUTTE le rotte dell'API locale (missioni, calendario, progetti, obiettivi,
 * allegati, impostazioni, importazioni, proposte, memoria, AI). Il binding su 127.0.0.1 da solo non basta:
 * - Host di loopback (contro il DNS rebinding);
 * - Sec-Fetch-Site: solo `same-origin` o `none` (navigazione diretta). `same-site` è rifiutato perché un'altra porta di
 *   localhost (per esempio la demo o un altro servizio locale) è «stesso sito» ma non la stessa applicazione;
 * - Origin, se presente: solo le origini dell'interfaccia di questo ambiente (porta WEB_PORT su loopback, oppure
 *   THE_PLAN_WEB_ORIGINS). Una pagina della demo non può quindi modificare l'ambiente personale e viceversa;
 * - metodi che modificano: corpo solo JSON (un form HTML cross-site non può inviare application/json senza preflight CORS,
 *   che l'API non concede: nessuna intestazione Access-Control-* viene mai emessa), salvo le rotte di caricamento dichiarate
 *   che accettano application/octet-stream con le stesse verifiche di Origin e Sec-Fetch-Site.
 * Client non browser locali (test, script, curl) non inviano Origin/Sec-Fetch-*: restano ammessi se l'Host è di loopback.
 * Non esiste autenticazione utente: l'API serve un solo proprietario locale (vedi docs/sprints/sprint-05-integration.md).
 */
const loopback = new Set(["127.0.0.1", "localhost", "[::1]", "::1"]);
const safeMethods = new Set(["GET", "HEAD", "OPTIONS"]);

function hostname(value: string) {
  try { return new URL(`http://${value}`).hostname; } catch { return ""; }
}

export interface LocalGuardOptions {
  /** Origini ammesse (schema://host:porta), già normalizzate. */
  allowedOrigins: Set<string>;
  /** Rotte (regex sul percorso) che accettano un corpo binario application/octet-stream. */
  binaryRoutes?: RegExp[];
}

/** Origini dell'interfaccia di questo ambiente: WEB_PORT (predefinito 5173) su loopback, più THE_PLAN_WEB_ORIGINS facoltativo. */
export function configuredOrigins(env: NodeJS.ProcessEnv = process.env): Set<string> {
  const port = Number(env.WEB_PORT || "5173");
  const origins = new Set<string>();
  if (Number.isInteger(port) && port > 0 && port < 65536) for (const host of ["127.0.0.1", "localhost", "[::1]"]) origins.add(`http://${host}:${port}`);
  for (const raw of (env.THE_PLAN_WEB_ORIGINS ?? "").split(",")) {
    const value = raw.trim();
    if (!value) continue;
    try {
      const url = new URL(value);
      if (["http:", "https:"].includes(url.protocol) && loopback.has(url.hostname)) origins.add(url.origin);
    } catch { /* origine non valida ignorata */ }
  }
  return origins;
}

export function localRequestRejection(request: Pick<FastifyRequest, "method" | "url" | "headers">, options: LocalGuardOptions = { allowedOrigins: configuredOrigins() }): string | null {
  const host = request.headers.host;
  if (!host || !loopback.has(hostname(host))) return "Host non locale.";
  const site = request.headers["sec-fetch-site"];
  if (typeof site === "string" && !["same-origin", "none"].includes(site)) return "Richiesta da un altro sito o da un'altra applicazione locale.";
  const origin = request.headers.origin;
  if (origin !== undefined) {
    let parsed: URL | null;
    try { parsed = new URL(origin); } catch { parsed = null; }
    if (!parsed || !options.allowedOrigins.has(parsed.origin)) return "Origine non consentita.";
  }
  if (safeMethods.has(request.method)) return null;
  const length = Number(request.headers["content-length"] ?? 0);
  const chunked = request.headers["transfer-encoding"] !== undefined;
  if (length > 0 || chunked) {
    const type = String(request.headers["content-type"] ?? "").toLowerCase();
    const path = request.url.split("?")[0] ?? "";
    const binary = type.startsWith("application/octet-stream") && (options.binaryRoutes ?? []).some((pattern) => pattern.test(path));
    if (!type.startsWith("application/json") && !binary) return "Corpo della richiesta non JSON.";
  }
  return null;
}

export function createLocalRequestGuard(options: LocalGuardOptions) {
  return async function localRequestGuard(request: FastifyRequest, reply: FastifyReply) {
    const reason = localRequestRejection(request, options);
    if (reason) return reply.code(403).send({ code: "forbidden_origin", message: `Richiesta rifiutata: ${reason}` });
  };
}
