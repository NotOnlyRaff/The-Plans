import { randomUUID } from "node:crypto";
import type { FastifyInstance } from "fastify";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { AiConnection, AiConversation } from "@the-plan/contracts";
import { createApp } from "../../src/app.js";
import { MockProvider } from "../../src/ai/providers/mock.js";
import { createAiRuntime, type AiRuntime } from "../../src/ai/runtime.js";
import { MemoryVault } from "../../src/ai/vault.js";
import { createContextComposer } from "../../src/context/index.js";

/**
 * Sprint 05.8 · percorsi usati dall'interfaccia (Bridge, memorie suggerite, briefing) su PostgreSQL usa e getta, solo simulatore.
 * Le chiamate al provider sono misurate con `mock.requests`.
 */
const url = process.env.THE_PLAN_TEST_DATABASE_URL;
const key = () => randomUUID().replaceAll("-", "");
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- risposte JSON eterogenee lette dai test
type Json = any;
const events = (body: string): Json[] => body.split("\n\n").filter(Boolean).map((block) => JSON.parse(block.split("\n").find((line) => line.startsWith("data: "))!.slice(6)));

describe.skipIf(!url)("Sprint 05.8 · Bridge, memorie suggerite e briefing dall'interfaccia (simulatore)", () => {
  let pool: pg.Pool;
  let app: FastifyInstance;
  let runtime: AiRuntime;
  let mock: MockProvider;
  let connection: AiConnection;
  const tag = randomUUID().slice(0, 8);
  const tasks: string[] = [];
  const importIds: string[] = [];

  async function req(method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE", path: string, body?: object, status = 200): Promise<Json> {
    const response = await app.inject({ method, url: path, payload: body });
    expect(response.statusCode, `${method} ${path}: ${response.body}`).toBe(status);
    if (response.statusCode === 204) return null;
    return response.headers["content-type"]?.toString().includes("event-stream") ? events(response.body) : response.json();
  }
  const conversation = (title?: string): Promise<AiConversation> => req("POST", "/ai/conversations", title ? { title } : {}, 201);
  const send = (id: string, content: string) => req("POST", `/ai/conversations/${id}/messages`, { content, idempotencyKey: key(), connectionId: connection.id });
  const grant = (permission: string, granted: boolean, connectionId?: string) => req("PUT", "/ai/agent/permissions", { permission, granted, ...(connectionId ? { connectionId } : {}) });
  const count = async (sql: string, params: unknown[]) => (await pool.query<{ n: number }>(sql, params)).rows[0]!.n;

  beforeAll(async () => {
    pool = new pg.Pool({ connectionString: url });
    expect((await pool.query("select current_database() as db")).rows[0].db).toMatch(/^audit(?:_[a-z]+)?$/u);
    mock = new MockProvider();
    mock.delayMs = 0;
    runtime = createAiRuntime(pool, { vault: new MemoryVault(), mock, callbackPort: 0, context: createContextComposer(pool) });
    await runtime.ready;
    expect(runtime.environment).toBe("test");
    app = createApp({ pool, checkDatabase: () => pool.query("select 1"), ai: runtime });
    connection = await req("POST", "/ai/connections", { provider: "mock", label: `Finalizzazione ${tag}` }, 201);
    await req("PATCH", `/ai/connections/${connection.id}`, { modes: { bilanciata: { model: "mock-bilanciato" } } });
    await pool.query("delete from the_plan.ai_agent_permissions where environment='test'");
  });

  afterAll(async () => {
    if (app) {
      for (const id of tasks) await app.inject({ method: "PATCH", url: `/tasks/${id}`, payload: { status: "CANCELLED" } }).catch(() => undefined);
      for (const id of importIds) await app.inject({ method: "DELETE", url: `/ai/imports/${id}` }).catch(() => undefined);
      await pool.query("delete from the_plan.ai_agent_permissions where environment='test'").catch(() => undefined);
      await app.close();
    }
    await pool?.end();
  });

  it("A · import → proposta: l'import non crea attività né ricordi; #mock:import cita l'import come fonte; nulla si scrive senza conferma", async () => {
    const title = `Viaggio a Lisbona ${tag}`;
    const tasksBefore = await count("select count(*)::int as n from the_plan.tasks", []);
    const memoriesBefore = await count("select count(*)::int as n from the_plan.personal_memories where environment='test'", []);
    const requestsBefore = mock.requests;
    const preview = await req("POST", "/ai/imports", { kind: "text", text: `${title}\n\nPrenotare voli e alloggio entro maggio.`, origin: "Testo incollato" }, 201);
    importIds.push(preview.id);
    const item = preview.items[0];
    await req("POST", `/ai/imports/${preview.id}/confirm`, { itemIds: [item.id] });
    expect(mock.requests).toBe(requestsBefore); // nessuna chiamata AI durante l'import
    expect(await count("select count(*)::int as n from the_plan.tasks", [])).toBe(tasksBefore);
    expect(await count("select count(*)::int as n from the_plan.personal_memories where environment='test'", [])).toBe(memoriesBefore);

    const chat = await conversation(`Proposta da import: ${item.title}`.slice(0, 160));
    const result = await send(chat.id, `#mock:import ${item.id} ${item.title}`);
    expect(mock.requests - requestsBefore).toBeGreaterThanOrEqual(1);
    const proposal = result.find((e: Json) => e.type === "proposal")?.proposal;
    expect(proposal, JSON.stringify(result.filter((e: Json) => e.type === "activity"))).toBeTruthy();
    const full = await req("GET", `/ai/proposals/${proposal.id}`);
    expect(full.sources).toEqual([expect.objectContaining({ kind: "import_item", id: item.id })]);
    expect(await count("select count(*)::int as n from the_plan.tasks", [])).toBe(tasksBefore); // solo proposta
    const applied = await req("POST", `/ai/proposals/${proposal.id}/confirm`, { revision: full.revision, hash: full.hash, confirmationKey: key() });
    const root = applied.operation.result.refs.$m as string;
    tasks.push(root, applied.operation.result.refs.$a, applied.operation.result.refs.$b);
    const children = await count("select count(*)::int as n from the_plan.tasks where parent_id=$1", [root]);
    expect(children).toBe(2); // F · missione con sottoattività, solo dopo l'approvazione
  });

  it("B/C · memorie suggerite: nascono da un messaggio su richiesta, private finché non accettate; accetta con modifica, rifiuta", async () => {
    const chat = await conversation();
    await send(chat.id, `Preferisco allenarmi al mattino presto ${tag}`);
    const message = (await req("GET", `/ai/conversations/${chat.id}`)).messages.find((m: Json) => m.role === "user");
    const proposed = await req("POST", "/memory/proposals", { kind: "preference", content: `Allenamento al mattino ${tag}`, sourceMessageId: message.id }, 201);
    const rejected = await req("POST", "/memory/proposals", { kind: "fact", content: `Da rifiutare ${tag}`, sourceMessageId: message.id }, 201);
    expect(proposed).toMatchObject({ status: "proposed", sensitivity: "sensitive", provenance: "extracted", sharedConnectionIds: [] });
    expect(proposed.source).toMatchObject({ kind: "conversation_message", id: message.id });
    const listed = await req("GET", "/memory?status=proposed&limit=100");
    expect(listed.items.map((m: Json) => m.id)).toEqual(expect.arrayContaining([proposed.id, rejected.id]));

    const accepted = await req("PATCH", `/memory/${proposed.id}`, { version: proposed.version, content: `Allenamento al mattino presto ${tag}`, status: "confirmed" });
    expect(accepted).toMatchObject({ status: "confirmed", content: `Allenamento al mattino presto ${tag}`, sensitivity: "sensitive" });
    const found = await req("GET", `/memory?q=${encodeURIComponent(`mattino presto ${tag}`)}&status=confirmed`);
    expect(found.items.map((m: Json) => m.id)).toContain(proposed.id); // recuperabile dopo l'accettazione

    await req("DELETE", `/memory/${rejected.id}`, { version: rejected.version });
    const after = await req("GET", "/memory?status=proposed&limit=100");
    expect(after.items.map((m: Json) => m.id)).not.toContain(rejected.id);
    // La fonte resta: il messaggio originale è ancora nella conversazione.
    expect((await req("GET", `/ai/conversations/${chat.id}`)).messages.some((m: Json) => m.id === message.id)).toBe(true);
  });

  it("D/E · sintesi del briefing: bloccata senza condivisione di missioni e calendario, nessuna chiamata; il briefing resta locale", async () => {
    // Fatti nuovi (scadenza odierna con etichetta unica): nessuna sintesi già calcolata può essere riusata.
    const fresh = await req("POST", "/tasks", { title: `Scadenza briefing ${tag}`, dueOn: new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Rome" }) }, 201);
    tasks.push(fresh.id);
    await grant("share.calendar", false, connection.id);
    const before = mock.requests;
    const denied = await req("POST", "/ai/briefing/synthesis", { connectionId: connection.id }, 409);
    expect(denied.code ?? denied.error?.code).toBe("permission_missing");
    expect(mock.requests).toBe(before);
    await req("GET", "/ai/briefing");
    await req("GET", "/ai/summary/weekly");
    await req("GET", "/ai/situations");
    expect(mock.requests).toBe(before); // zero chiamate generative per briefing, riepilogo e suggerimenti
    await grant("share.calendar", true, connection.id);
    mock.script.push("Sintesi simulata.");
    expect((await req("POST", "/ai/briefing/synthesis", { connectionId: connection.id, mode: "bilanciata" })).text).toBe("Sintesi simulata.");
    expect(mock.requests).toBe(before + 1);
  });
});
