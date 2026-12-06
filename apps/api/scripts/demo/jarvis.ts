/**
 * Sprint 05.7 · Demo Universe — esempi JARVIS aggiuntivi (additivi, rieseguibili, mai distruttivi).
 *
 * Tutto passa dalle API reali con l'ambiente "demo": l'unico provider è il simulatore (nessuna AI reale,
 * nessun vault, nessuna richiesta OpenAI). Ogni esempio è registrato in demo_meta.environment con una chiave
 * `jarvis-v1:*`, quindi una seconda esecuzione non crea duplicati e non sovrascrive le modifiche fatte a mano.
 * Tutti i contenuti sono sintetici ed etichettati «[DEMO]».
 */
import type { FastifyInstance } from "fastify";
import type { Pool } from "pg";
import { randomUUID } from "node:crypto";
import { verifyDemoDatabase } from "./guard.js";

export async function seedJarvisDemo(app: FastifyInstance, pool: Pool) {
  await verifyDemoDatabase(pool, "ThePlanDemo");
  const complete = async (key: string) => Boolean((await pool.query("select 1 from demo_meta.environment where key=$1", [key])).rowCount);
  if (await complete("jarvis-v1-complete") && await complete("jarvis-v2-complete")) return { added: 0 };
  let added = 0;

  async function once(key: string, action: () => Promise<string>) {
    const name = key.startsWith("v2:") ? `jarvis-${key}` : `jarvis-v1:${key}`;
    const previous = await pool.query<{ value: string }>("select value from demo_meta.environment where key=$1", [name]);
    if (previous.rowCount) return previous.rows[0]!.value;
    const id = await action();
    await pool.query("insert into demo_meta.environment(key,value) values($1,$2) on conflict(key) do nothing", [name, id]);
    added++;
    return id;
  }
  async function call(method: "GET" | "POST" | "PATCH" | "PUT", url: string, payload?: object) {
    const response = await app.inject({ method, url, payload, headers: { host: "127.0.0.1" } });
    if (response.statusCode >= 300) throw new Error(`${method} ${url}: ${response.statusCode} ${response.body.slice(0, 300)}`);
    return response;
  }
  const json = async (method: "GET" | "POST" | "PATCH" | "PUT", url: string, payload?: object) => (await call(method, url, payload)).json();

  const connection = await once("connection", async () => {
    const created = await json("POST", "/ai/connections", { provider: "mock", label: "[DEMO] Simulatore JARVIS · nessuna AI reale" });
    await call("PATCH", `/ai/connections/${created.id}`, { modes: { rapida: { model: "mock-rapido" }, bilanciata: { model: "mock-bilanciato" }, approfondita: { model: "mock-bilanciato" } } });
    await call("POST", `/ai/connections/${created.id}/activate`);
    return created.id as string;
  });

  const memories: [string, string, string][] = [
    ["studio", "preference", "[DEMO] Preferisco studiare la sera, dopo le 18."],
    ["obiettivo", "goal", "[DEMO] Superare l'esame di analisi entro fine semestre."],
    ["abitudine", "habit", "[DEMO] Mi esercito al pianoforte tre volte a settimana."],
  ];
  for (const [key, kind, content] of memories) {
    await once(`memory:${key}`, async () => {
      const memory = await json("POST", "/memory", { kind, content });
      // Condivisione esplicita col simulatore: in demo i ricordi sono utilizzabili dal contesto di JARVIS.
      await call("PATCH", `/memory/${memory.id}`, { version: memory.version, sharedConnectionIds: [connection] });
      return memory.id as string;
    });
  }

  const conversation = await once("conversation", async () => (await json("POST", "/ai/conversations", { title: "[DEMO] Prima conversazione con JARVIS" })).id);
  const send = (content: string) => call("POST", `/ai/conversations/${conversation}/messages`, { content, idempotencyKey: randomUUID(), connectionId: connection });
  await once("message:hello", async () => { await send("Ciao JARVIS, cosa mi conviene pianificare questa settimana?"); return conversation; });
  await once("message:proposal", async () => { await send("#mock:propose Preparare l'esame di analisi (demo)"); return conversation; });

  await once("import", async () => {
    const preview = await json("POST", "/ai/imports", {
      kind: "markdown",
      title: "[DEMO] Conversazione importata sintetica",
      text: "# Idea per il quartetto (demo)\n\nUtente: vorrei organizzare le prove del quartetto ogni giovedì sera.\n\nAssistente: potresti iniziare fissando una prova di un'ora.",
    });
    await call("POST", `/ai/imports/${preview.id}/confirm`, { itemIds: preview.items.map((item: { id: string }) => item.id) });
    return preview.id as string;
  });

  await pool.query("insert into demo_meta.environment(key,value) values('jarvis-v1-complete', now()::text) on conflict(key) do nothing");

  // Sprint 05.8 · memoria suggerita da valutare nel Memory Center (nasce da un messaggio demo, resta privata finché non accettata).
  await once("v2:suggested-memory", async () => {
    const { rows } = await pool.query<{ id: string }>(
      "select id from the_plan.ai_messages where conversation_id=$1 and role='user' and status='completed' order by seq limit 1", [conversation]);
    if (!rows[0]) throw new Error("Messaggio demo non trovato per la memoria suggerita.");
    const proposed = await json("POST", "/memory/proposals", { kind: "goal", content: "[DEMO] Pianificare la settimana con almeno due sessioni di studio.", sourceMessageId: rows[0].id });
    return proposed.id as string;
  });
  await pool.query("insert into demo_meta.environment(key,value) values('jarvis-v2-complete', now()::text) on conflict(key) do nothing");
  return { added };
}
