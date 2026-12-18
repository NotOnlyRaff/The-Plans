import { randomUUID } from "node:crypto";
import type { FastifyInstance } from "fastify";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { AiConnection, AiConversation, AiMessage } from "@the-plan/contracts";
import { createApp } from "../../src/app.js";
import { MockProvider } from "../../src/ai/providers/mock.js";
import { createAiRuntime, type AiRuntime } from "../../src/ai/runtime.js";
import { MemoryVault } from "../../src/ai/vault.js";

/**
 * Sprint 08 · protocollo di invio di JARVIS: selezione fissata all'invio, identità dell'invio (idempotenza con recupero),
 * interruzione mirata, cronologia paginata, missioni con permessi. Solo simulatore su PostgreSQL `audit`.
 */
const url = process.env.THE_PLAN_TEST_DATABASE_URL;
const key = () => randomUUID().replaceAll("-", "");
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- risposte JSON eterogenee lette dai test
type Json = any;

function events(body: string): Json[] {
  return body.split("\n\n").filter((block) => block.includes("data: ")).map((block) => JSON.parse(block.split("\n").find((line) => line.startsWith("data: "))!.slice(6)));
}
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

describe.skipIf(!url)("JARVIS · protocollo di invio (Sprint 08, simulatore)", () => {
  let pool: pg.Pool;
  let app: FastifyInstance;
  let runtime: AiRuntime;
  let mock: MockProvider;
  let primary: AiConnection;
  const tag = randomUUID().slice(0, 8);
  const tasks: string[] = [];

  async function req(method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE", path: string, body?: object, status = 200): Promise<Json> {
    const response = await app.inject({ method, url: path, payload: body });
    expect(response.statusCode, `${method} ${path}: ${response.body}`).toBe(status);
    if (response.statusCode === 204) return null;
    return response.headers["content-type"]?.toString().includes("event-stream") ? events(response.body) : response.json();
  }
  async function connection(label: string, modes: object = { bilanciata: { model: "mock-bilanciato" }, rapida: { model: "mock-rapido" } }): Promise<AiConnection> {
    const created = await req("POST", "/ai/connections", { provider: "mock", label }, 201);
    return req("PATCH", `/ai/connections/${created.id}`, { modes });
  }
  const conversation = async (): Promise<AiConversation> => req("POST", "/ai/conversations", {}, 201);
  const post = (conversationId: string, body: object) => app.inject({ method: "POST", url: `/ai/conversations/${conversationId}/messages`, payload: body });
  async function running(conversationId: string) {
    for (let i = 0; i < 200 && !runtime.streams.has(conversationId); i++) await pause(10);
    return runtime.streams.get(conversationId)!;
  }

  beforeAll(async () => {
    pool = new pg.Pool({ connectionString: url });
    expect((await pool.query("select current_database() as db")).rows[0].db).toMatch(/^audit(?:_[a-z0-9]+)?$/u);
    mock = new MockProvider();
    mock.delayMs = 2;
    runtime = createAiRuntime(pool, { vault: new MemoryVault(), mock, callbackPort: 0 });
    await runtime.ready;
    app = createApp({ pool, checkDatabase: () => pool.query("select 1"), ai: runtime });
    primary = await connection(`Primaria ${tag}`);
    await req("POST", `/ai/connections/${primary.id}/activate`);
    await pool.query("delete from the_plan.ai_agent_permissions where environment='test'");
  });

  afterAll(async () => {
    if (app) {
      for (const id of tasks) await app.inject({ method: "PATCH", url: `/tasks/${id}`, payload: { status: "CANCELLED" } }).catch(() => undefined);
      await pool.query("delete from the_plan.ai_agent_permissions where environment='test'").catch(() => undefined);
      await app.close();
    }
    await pool?.end();
  });

  it("caso 1 · la connessione e il modello mostrati sono quelli che rispondono; un cambio è un conflitto esplicito", async () => {
    const other = await connection(`Primaria ${tag} bis`);
    const chat = await conversation();
    // Senza connectionId risponde la connessione attiva (compatibilità dei chiamanti esistenti).
    expect((await req("POST", `/ai/conversations/${chat.id}/messages`, { content: "Ciao", idempotencyKey: key() })).at(-1).message)
      .toMatchObject({ connectionId: primary.id, connectionLabel: primary.label, model: "mock-bilanciato", mode: "bilanciata" });
    // Un'altra scheda attiva la seconda connessione: questa scheda invia con la selezione che mostrava, nessun passaggio implicito.
    await req("POST", `/ai/connections/${other.id}/activate`);
    const pinned = await req("POST", `/ai/conversations/${chat.id}/messages`, { content: "Ancora", idempotencyKey: key(), connectionId: primary.id, model: "mock-bilanciato", mode: "bilanciata" });
    expect(pinned.at(-1).message).toMatchObject({ connectionId: primary.id });
    await req("POST", `/ai/connections/${primary.id}/activate`);
    // Il modello del profilo è cambiato dopo che l'utente l'ha visto: conflitto con la selezione corrente, nessun invio.
    await req("PATCH", `/ai/connections/${primary.id}`, { modes: { bilanciata: { model: "mock-rapido" } } });
    const before = mock.requests;
    const conflict = await req("POST", `/ai/conversations/${chat.id}/messages`, { content: "Con il vecchio modello", idempotencyKey: key(), connectionId: primary.id, model: "mock-bilanciato", mode: "bilanciata" }, 409);
    expect(conflict).toMatchObject({ code: "model_changed", current: { connectionId: primary.id, label: primary.label, model: "mock-rapido", mode: "bilanciata", reasoningEffort: null } });
    expect(mock.requests).toBe(before);
    await req("PATCH", `/ai/connections/${primary.id}`, { modes: { bilanciata: { model: "mock-bilanciato" } } });
    // L'attribuzione resta dopo rinomina e scollegamento.
    await req("PATCH", `/ai/connections/${other.id}`, { label: "Rinominata" });
    const solo = await conversation();
    await req("POST", `/ai/conversations/${solo.id}/messages`, { content: "Da B", idempotencyKey: key(), connectionId: other.id });
    await req("PATCH", `/ai/connections/${other.id}`, { label: "Rinominata di nuovo" });
    await req("POST", `/ai/connections/${other.id}/disconnect`);
    const kept: AiConversation = await req("GET", `/ai/conversations/${solo.id}`);
    expect(kept.messages[1]).toMatchObject({ connectionId: other.id, connectionLabel: "Rinominata", model: "mock-bilanciato" });
  });

  it("livello di ragionamento: solo se la combinazione connessione·modello lo supporta, fissato e attribuito", async () => {
    const reasoning = await connection(`Ragionamento ${tag}`, { approfondita: { model: "mock-ragionamento", reasoningEffort: "high" } });
    expect(reasoning.modes.approfondita).toMatchObject({ model: "mock-ragionamento", reasoningEffort: "high" });
    const models = await req("GET", `/ai/connections/${reasoning.id}/models`);
    expect(models.models.find((m: Json) => m.id === "mock-ragionamento").reasoningEfforts).toEqual(["low", "medium", "high"]);
    expect(models.models.find((m: Json) => m.id === "mock-bilanciato").reasoningEfforts).toEqual([]);
    // Un livello su un modello che non lo supporta non viene salvato né inviato in silenzio.
    expect((await req("PATCH", `/ai/connections/${reasoning.id}`, { modes: { bilanciata: { model: "mock-bilanciato", reasoningEffort: "high" } } }, 400)).code).toBe("unsupported_parameter");
    const chat = await conversation();
    const done = (await req("POST", `/ai/conversations/${chat.id}/messages`, { content: "Analizza", idempotencyKey: key(), connectionId: reasoning.id, mode: "approfondita", model: "mock-ragionamento", reasoningEffort: "high" })).at(-1);
    expect(done.message).toMatchObject({ model: "mock-ragionamento", mode: "approfondita", reasoningEffort: "high" });
    expect(mock.bodies.at(-1)).toMatchObject({ model: "mock-ragionamento", reasoning: { effort: "high" } });
    const stale = await req("POST", `/ai/conversations/${chat.id}/messages`, { content: "Con un altro livello", idempotencyKey: key(), connectionId: reasoning.id, mode: "approfondita", model: "mock-ragionamento", reasoningEffort: "low" }, 409);
    expect(stale).toMatchObject({ code: "model_changed", current: { reasoningEffort: "high" } });
  });

  it("caso 2 · stessa intenzione, stessa chiave: la ripresa ritrova l'invio senza una nuova coppia di messaggi", async () => {
    const chat = await conversation();
    const idempotencyKey = key();
    const body = { content: "Una sola volta", idempotencyKey, connectionId: primary.id, model: "mock-bilanciato", mode: "bilanciata" };
    const first = events((await post(chat.id, body)).body);
    expect(first[0]).toMatchObject({ type: "accepted" });
    const requests = mock.requests;
    // La risposta `accepted` è andata perduta: il client ripresenta la stessa chiave.
    const again = await post(chat.id, body);
    expect(again.statusCode).toBe(200);
    const replay = events(again.body);
    expect(replay[0]).toMatchObject({ type: "accepted", replayed: true, userMessage: { id: first[0].userMessage.id }, assistantMessage: { id: first[0].assistantMessage.id } });
    expect(replay.at(-1)).toMatchObject({ type: "done", message: { id: first[0].assistantMessage.id, status: "completed" } });
    expect(mock.requests).toBe(requests);
    // Stessa chiave con un altro contenuto: conflitto, nessuna scrittura.
    expect((await req("POST", `/ai/conversations/${chat.id}/messages`, { ...body, content: "Un'altra cosa" }, 409)).code).toBe("idempotency_conflict");
    // Anche se nel frattempo la selezione è cambiata, la ripresa riguarda l'invio già accettato.
    await req("PATCH", `/ai/connections/${primary.id}`, { modes: { bilanciata: { model: "mock-rapido" } } });
    expect(events((await post(chat.id, body)).body)[0]).toMatchObject({ type: "accepted", replayed: true });
    await req("PATCH", `/ai/connections/${primary.id}`, { modes: { bilanciata: { model: "mock-bilanciato" } } });
    expect((await req("GET", `/ai/conversations/${chat.id}`)).messages).toHaveLength(2);
  });

  it("caso 2 · doppio invio concorrente e ripresa durante la generazione", async () => {
    const chat = await conversation();
    const body = { content: "Doppio Enter", idempotencyKey: key(), connectionId: primary.id };
    const [a, b] = await Promise.all([post(chat.id, body), post(chat.id, body)]);
    const ids = [a, b].map((response) => events(response.body)[0]?.userMessage?.id);
    expect(ids[0]).toBeDefined();
    expect(ids[1]).toBe(ids[0]);
    expect((await req("GET", `/ai/conversations/${chat.id}`)).messages).toHaveLength(2);

    const slow = { content: "Lenta #mock:slow", idempotencyKey: key(), connectionId: primary.id };
    const pending = post(chat.id, slow);
    const stream = await running(chat.id);
    await pause(150);
    const resumed = events((await post(chat.id, slow)).body);
    expect(resumed[0]).toMatchObject({ type: "accepted", replayed: true, assistantMessage: { id: stream.messageId } });
    expect(resumed.at(-1)).toMatchObject({ type: "in_progress", message: { id: stream.messageId } });
    expect(["pending", "streaming"]).toContain(resumed.at(-1).message.status);
    expect(events((await pending).body).at(-1).type).toBe("done");
    expect((await req("GET", `/ai/conversations/${chat.id}`)).messages).toHaveLength(4);
  });

  it("caso 3 · Interrompi riguarda l'esecuzione giusta: una richiesta tardiva per A non ferma B", async () => {
    const chat = await conversation();
    const a = events((await post(chat.id, { content: "Risposta A", idempotencyKey: key(), connectionId: primary.id })).body);
    const aId = a[0].assistantMessage.id as string;
    const pendingB = post(chat.id, { content: "Risposta B #mock:slow", idempotencyKey: key(), connectionId: primary.id });
    const b = await running(chat.id);
    expect(b.messageId).not.toBe(aId);
    // Interrompi tardivo per A, arrivato quando A è conclusa e B è iniziata.
    expect(await req("POST", `/ai/conversations/${chat.id}/abort`, { messageId: aId })).toEqual({ aborted: false, state: "already_finished" });
    expect(await req("POST", `/ai/conversations/${chat.id}/abort`, { messageId: randomUUID() })).toEqual({ aborted: false, state: "not_running" });
    await pause(100);
    expect(runtime.streams.get(chat.id)?.messageId).toBe(b.messageId);
    // Interrompi con l'ID della risposta in corso.
    const keyed = await req("POST", `/ai/conversations/${chat.id}/abort`, { messageId: b.messageId });
    expect(keyed).toEqual({ aborted: true, state: "stopping" });
    const result = events((await pendingB).body);
    expect(result.at(-1)).toMatchObject({ type: "error", code: "cancelled", message: { id: b.messageId, status: "cancelled" } });
    const saved: AiMessage[] = (await req("GET", `/ai/conversations/${chat.id}`)).messages;
    expect(saved.map((m) => m.status)).toEqual(["completed", "completed", "completed", "cancelled"]);
  });

  it("caso 3 · due conversazioni in parallelo, interruzione tramite la chiave dell'invio", async () => {
    const [one, two] = [await conversation(), await conversation()];
    const keyOne = key();
    const p1 = post(one.id, { content: "Prima #mock:slow", idempotencyKey: keyOne, connectionId: primary.id });
    const p2 = post(two.id, { content: "Seconda #mock:slow", idempotencyKey: key(), connectionId: primary.id });
    await running(one.id); await running(two.id);
    expect(await req("POST", `/ai/conversations/${one.id}/abort`, { idempotencyKey: keyOne })).toEqual({ aborted: true, state: "stopping" });
    expect(events((await p1).body).at(-1)).toMatchObject({ code: "cancelled" });
    expect(events((await p2).body).at(-1)).toMatchObject({ type: "done" });
  });

  it("caso 4 · rete interrotta prima e dopo il testo, stream fermo: stato esplicito, testo conservato, nessun secondo tentativo", async () => {
    const chat = await conversation();
    const outcome = async (content: string) => {
      const before = mock.requests;
      const last = (await req("POST", `/ai/conversations/${chat.id}/messages`, { content, idempotencyKey: key(), connectionId: primary.id })).at(-1);
      return { ...last, attempts: mock.requests - before };
    };
    expect(await outcome("Dopo il testo #mock:drop")).toMatchObject({ type: "error", code: "stream_interrupted", attempts: 1, message: { status: "partial" } });
    expect(await outcome("Prima del testo #mock:drop-early")).toMatchObject({ type: "error", code: "stream_interrupted", attempts: 1, message: { status: "failed", content: "" } });
    mock.timeouts = { idleMs: 80 };
    try {
      expect(await outcome("Silenzio #mock:stall")).toMatchObject({ type: "error", code: "stream_stalled", attempts: 1, message: { status: "failed" } });
    } finally { mock.timeouts = {}; }
    // La connessione resta utilizzabile: un problema di rete non la marca come scaduta né passa ad altre credenziali.
    expect((await req("GET", "/ai/status")).connections.find((c: Json) => c.id === primary.id).status).toBe("connected");
    expect(await outcome("Ora risponde")).toMatchObject({ type: "done", attempts: 1 });
  });

  it("cronologia caricata progressivamente: ultimi messaggi e pagina precedente", async () => {
    const chat = await conversation();
    for (const text of ["uno", "due", "tre"]) await req("POST", `/ai/conversations/${chat.id}/messages`, { content: text, idempotencyKey: key(), connectionId: primary.id });
    const full: AiConversation = await req("GET", `/ai/conversations/${chat.id}`);
    expect(full.messages).toHaveLength(6);
    const tail: AiConversation = await req("GET", `/ai/conversations/${chat.id}?limit=2`);
    expect(tail).toMatchObject({ messageCount: 6, hasEarlier: true });
    expect(tail.messages.map((m) => m.id)).toEqual(full.messages.slice(4).map((m) => m.id));
    const earlier: AiConversation = await req("GET", `/ai/conversations/${chat.id}?limit=3&before=${tail.messages[0]!.id}`);
    expect(earlier.messages.map((m) => m.id)).toEqual(full.messages.slice(1, 4).map((m) => m.id));
    expect(earlier.hasEarlier).toBe(true);
    const first: AiConversation = await req("GET", `/ai/conversations/${chat.id}?limit=3&before=${earlier.messages[0]!.id}`);
    expect(first.messages.map((m) => m.id)).toEqual([full.messages[0]!.id]);
    expect(first.hasEarlier).toBe(false);
  });

  it("missioni aperte in Università: stessi ID del Reattore con permessi, dato locale senza condivisione", async () => {
    const make = async (title: string, extra: object = {}) => {
      const row = (await app.inject({ method: "POST", url: "/tasks", payload: { title, areaId: "universita", ...extra } })).json();
      tasks.push(row.id);
      return row as { id: string; version: number };
    };
    await make(`Analisi ${tag}`);
    await make(`Fisica ${tag}`);
    const closed = await make(`Chiusa ${tag}`);
    await app.inject({ method: "PATCH", url: `/tasks/${closed.id}`, payload: { status: "COMPLETED", version: closed.version } });
    const reactor = ((await app.inject({ url: "/tasks?areaId=universita&active=true&limit=25" })).json() as { id: string }[]).map((t) => t.id);
    for (const permission of ["read.missions", "share.missions"]) await req("PUT", "/ai/agent/permissions", { permission, granted: true, connectionId: primary.id });
    const chat = await conversation();
    const answer = await req("POST", `/ai/conversations/${chat.id}/messages`, { content: "Quali missioni aperte ho in Università?", idempotencyKey: key(), connectionId: primary.id });
    const sources = answer.filter((e: Json) => e.type === "sources").flatMap((e: Json) => e.sources).filter((s: Json) => s.kind === "task").map((s: Json) => s.id);
    expect(new Set(sources)).toEqual(new Set(reactor));
    expect(sources).not.toContain(closed.id);
    expect(answer.at(-1).message.content).toContain(`Analisi ${tag}`);
    // Sola lettura locale: il risultato non arriva al modello.
    await req("PUT", "/ai/agent/permissions", { permission: "share.missions", granted: false, connectionId: primary.id });
    await req("POST", `/ai/conversations/${chat.id}/messages`, { content: "Quali missioni aperte ho in Università?", idempotencyKey: key(), connectionId: primary.id });
    expect(JSON.stringify(mock.bodies.at(-1))).not.toContain(`Analisi ${tag}`);
  });
});
