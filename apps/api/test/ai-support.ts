/** Strumenti condivisi dai test AI (Sprint 05.1): fetch finto verso OpenAI, ID token firmati con chiave di test. */
import { createSign, generateKeyPairSync, type JsonWebKey } from "node:crypto";

export const testKeys = (() => {
  const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const jwk = publicKey.export({ format: "jwk" }) as JsonWebKey;
  return { privateKey, jwk: { ...jwk, kid: "test-key", alg: "RS256", use: "sig" } };
})();

export function signIdToken(claims: Record<string, unknown>, options: { kid?: string; alg?: string } = {}) {
  const header = Buffer.from(JSON.stringify({ alg: options.alg ?? "RS256", kid: options.kid ?? "test-key", typ: "JWT" })).toString("base64url");
  const payload = Buffer.from(JSON.stringify(claims)).toString("base64url");
  const signer = createSign("RSA-SHA256");
  signer.update(`${header}.${payload}`);
  return `${header}.${payload}.${signer.sign(testKeys.privateKey).toString("base64url")}`;
}

export function sse(events: object[], close = true) {
  const encoder = new TextEncoder();
  return new ReadableStream<Uint8Array>({
    start(controller) {
      for (const event of events) controller.enqueue(encoder.encode(`event: ${(event as { type: string }).type}\ndata: ${JSON.stringify(event)}\n\n`));
      if (close) controller.close();
    },
  });
}

export function sseResponse(events: object[], headers: Record<string, string> = {}) {
  return new Response(sse(events), { status: 200, headers: { "Content-Type": "text/event-stream", ...headers } });
}

export function jsonResponse(status: number, body: unknown, headers: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", ...headers } });
}

export interface RecordedCall { url: string; method: string; headers: Record<string, string>; body: string }

/** Fetch finto: registra ogni chiamata e risponde tramite il gestore del test. Nessuna richiesta reale esce dalla macchina. */
export function fakeFetch(handler: (call: RecordedCall) => Response | Promise<Response>) {
  const calls: RecordedCall[] = [];
  const impl = async (input: string, init: RequestInit = {}) => {
    const headers: Record<string, string> = {};
    new Headers(init.headers).forEach((value, key) => { headers[key] = value; });
    const call = { url: input, method: init.method ?? "GET", headers, body: typeof init.body === "string" ? init.body : "" };
    calls.push(call);
    return handler(call);
  };
  return { impl, calls };
}

export const completedText = (text: string, usage?: object) => [
  { type: "response.created" },
  ...text.split(" ").map((word, i) => ({ type: "response.output_text.delta", delta: (i ? " " : "") + word })),
  { type: "response.completed", response: usage ? { usage } : {} },
];
