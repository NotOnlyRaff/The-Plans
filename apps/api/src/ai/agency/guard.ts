import type { FastifyReply, FastifyRequest } from "fastify";

/**
 * Sprint 05.3 · protezione delle rotte locali /ai/*: il binding su 127.0.0.1 da solo non basta.
 * - Host di loopback (contro il DNS rebinding);
 * - per i metodi che modificano: Origin assente o di loopback, Sec-Fetch-Site non cross-site;
 * - corpo solo JSON (un form HTML cross-site non può inviare application/json senza preflight CORS, che l'API non concede).
 */
const loopback = new Set(["127.0.0.1", "localhost", "[::1]", "::1"]);
const safeMethods = new Set(["GET", "HEAD", "OPTIONS"]);

function hostname(value: string) {
  try { return new URL(`http://${value}`).hostname; } catch { return ""; }
}

export function localRequestRejection(request: Pick<FastifyRequest, "method" | "url" | "headers">): string | null {
  const host = request.headers.host;
  if (!host || !loopback.has(hostname(host))) return "Host non locale.";
  if (safeMethods.has(request.method)) return null;
  const origin = request.headers.origin;
  if (origin !== undefined) {
    let parsed: URL | null = null;
    try { parsed = new URL(origin); } catch { parsed = null; }
    if (!parsed || !["http:", "https:"].includes(parsed.protocol) || !loopback.has(parsed.hostname)) return "Origine non consentita.";
  }
  const site = request.headers["sec-fetch-site"];
  if (typeof site === "string" && !["same-origin", "same-site", "none"].includes(site)) return "Richiesta da un altro sito.";
  const length = Number(request.headers["content-length"] ?? 0);
  const chunked = request.headers["transfer-encoding"] !== undefined;
  if ((length > 0 || chunked) && !String(request.headers["content-type"] ?? "").toLowerCase().startsWith("application/json")) return "Corpo della richiesta non JSON.";
  return null;
}

export async function localRequestGuard(request: FastifyRequest, reply: FastifyReply) {
  if (!request.url.startsWith("/ai/") && request.url !== "/ai") return;
  const reason = localRequestRejection(request);
  if (reason) return reply.code(403).send({ code: "forbidden_origin", message: `Richiesta rifiutata: ${reason}` });
}
