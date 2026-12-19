import { randomUUID } from "node:crypto";
import type { FastifyInstance } from "fastify";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { AiConnection, AiConversation } from "@the-plan/contracts";
import { createApp } from "../../src/app.js";
import { MockProvider } from "../../src/ai/providers/mock.js";
import { createAiRuntime, type AiRuntime } from "../../src/ai/runtime.js";
import { MemoryVault } from "../../src/ai/vault.js";

/**
 * Sprint 09.4 · JARVIS dice quale permesso manca. Una capacità non concessa è nelle istruzioni del modello per nome; chiederla
 * produce un rifiuto registrato e l'evento `permission_required` con account e permessi giusti, nessuna proposta. Gli esiti
 * restano leggibili dopo la ricarica e dicono se nel frattempo il permesso è stato concesso. Solo simulatore.
 */
const url = process.env.THE_PLAN_TEST_DATABASE_URL;
const key = () => randomUUID().replaceAll("-", "");
const action = (tool: string, args: object) => `\n\`\`\`jarvis-action\n${JSON.stringify({ tool, args })}\n\`\`\`\n`;

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- risposte JSON eterogenee lette dai test
type Json = any;

function events(body: string): Json[] {
  return body.split("\n\n").filter(Boolean).map((block) => JSON.parse(block.split("\n").find((line) => line.startsWith("data: "))!.slice(6)));
}

describe.skipIf(!url)("Sprint 09.4 · permessi mancanti spiegati nella chat (simulatore)", () => {
  let pool: pg.Pool;
  let app: FastifyInstance;
  let runtime: AiRuntime;
  let mock: MockProvider;
  let studio: AiConnection;
  let lavoro: AiConnection;
  const tag = randomUUID().slice(0, 8);

  async function req(method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE", path: string, body?: object, status = 200): Promise<Json> {
    const response = await app.inject({ method, url: path, payload: body });
    expect(response.statusCode, `${method} ${path}: ${response.body}`).toBe(status);
    if (response.statusCode === 204) return null;
    return response.headers["content-type"]?.toString().includes("event-stream") ? events(response.body) : response.json();
  }
  const conversation = (): Promise<AiConversation> => req("POST", "/ai/conversations", {}, 201);
  const send = (conversationId: string, content: string, connection: AiConnection) =>
    req("POST", `/ai/conversations/${conversationId}/messages`, { content, idempotencyKey: key(), connectionId: connection.id });
  const grant = (permission: string, granted: boolean, connectionId?: string) => req("PUT", "/ai/agent/permissions", { permission, granted, ...(connectionId ? { connectionId } : {}) });

  beforeAll(async () => {
    pool = new pg.Pool({ connectionString: url });
    expect((await pool.query("select current_database() as db")).rows[0].db).toMatch(/^audit(?:_[a-z]+)?$/u);
    mock = new MockProvider();
    mock.delayMs = 0;
    runtime = createAiRuntime(pool, { vault: new MemoryVault(), mock, callbackPort: 0 });
    await runtime.ready;
    app = createApp({ pool, checkDatabase: () => pool.query("select 1"), ai: runtime });
    studio = await req("POST", "/ai/connections", { provider: "mock", label: `Studio ${tag}` }, 201);
    lavoro = await req("POST", "/ai/connections", { provider: "mock", label: `Lavoro ${tag}` }, 201);
    for (const connection of [studio, lavoro]) await req("PATCH", `/ai/connections/${connection.id}`, { modes: { bilanciata: { model: "mock-bilanciato" } } });
    await pool.query("delete from the_plan.ai_agent_permissions where environment='test'");
    // Come nel personale per THE BODY: proposte negate per tutte le connessioni.
    await grant("propose.body", false);
  });

  afterAll(async () => {
    if (app) {
      await pool.query("delete from the_plan.ai_agent_permissions where environment='test'").catch(() => undefined);
      await app.close();
    }
    await pool?.end();
  });

  it("una scheda chiesta senza «Proposte · THE BODY»: rifiuto registrato, riquadro con account e permesso, nessuna proposta", async () => {
    const chat = await conversation();
    mock.script.push(`Preparo la scheda.${action("proposals.body", {})}`, "Per preparare la scheda serve il permesso Proposte · THE BODY.");
    const before = mock.bodies.length;
    const list = await send(chat.id, "Creami una scheda gambe in THE BODY", studio);

    // Il modello conosce la capacità non concessa per nome, con il permesso che manca.
    const instructions = String(mock.bodies[before]!.instructions);
    expect(instructions).toContain("CAPACITÀ NON CONCESSE");
    expect(instructions).toMatch(/proposals\.body · manca propose\.body/u);
    expect(instructions).toContain("Mai il passato prossimo per una modifica");

    const needs = list.filter((event: Json) => event.type === "permission_required");
    expect(needs).toHaveLength(1);
    expect(needs[0].need).toMatchObject({ tool: "proposals.body", missing: ["propose.body"], connectionId: studio.id, connectionLabel: `Studio ${tag}`, capability: "preparare schede e sessioni di THE BODY" });
    expect(list.some((event: Json) => event.type === "proposal")).toBe(false);
    const done = list.find((event: Json) => event.type === "done");
    expect(needs[0].need.messageId).toBe(done.message.id);
    const proposals = await pool.query("select count(*)::int as n from the_plan.ai_proposals where conversation_id=$1", [chat.id]);
    expect(proposals.rows[0].n).toBe(0);
    const audit = await pool.query(`select i.status,i.error_code from the_plan.ai_tool_invocations i join the_plan.ai_agent_runs r on r.id=i.run_id where r.conversation_id=$1`, [chat.id]);
    expect(audit.rows).toEqual([{ status: "denied", error_code: "permission_denied" }]);

    // Dopo la ricarica: stessi dati dall'audit, ancora da concedere.
    const outcomes = await req("GET", `/ai/conversations/${chat.id}/outcomes`);
    expect(outcomes.needs).toEqual([expect.objectContaining({ tool: "proposals.body", missing: ["propose.body"], messageId: done.message.id, connectionId: studio.id, resolved: false })]);

    // Concesso solo per «Studio»: il riquadro lo dice, l'altro account resta negato.
    await grant("propose.body", true, studio.id);
    const after = await req("GET", `/ai/conversations/${chat.id}/outcomes`);
    expect(after.needs[0]).toMatchObject({ resolved: true, missing: ["propose.body"] });

    const other = await conversation();
    mock.script.push(action("proposals.body", {}), "Serve il permesso.");
    const denied = await send(other.id, "Creami una scheda", lavoro);
    expect(denied.find((event: Json) => event.type === "permission_required").need).toMatchObject({ connectionId: lavoro.id, missing: ["propose.body"] });
  });

  it("con il permesso concesso la capacità non è più fra quelle negate e una scheda vuota è un errore di argomenti, non un rifiuto", async () => {
    const chat = await conversation();
    mock.script.push(action("proposals.body", {}), "Mi servono gli esercizi.");
    const before = mock.bodies.length;
    const list = await send(chat.id, "Creami una scheda", studio);
    expect(String(mock.bodies[before]!.instructions)).not.toMatch(/proposals\.body · manca/u);
    expect(list.some((event: Json) => event.type === "permission_required")).toBe(false);
    const outcomes = await req("GET", `/ai/conversations/${chat.id}/outcomes`);
    expect(outcomes.needs).toEqual([]);
  });

  it("gli esiti di una conversazione inesistente o di un id non valido", async () => {
    expect((await req("GET", `/ai/conversations/${randomUUID()}/outcomes`)).needs).toEqual([]);
    await req("GET", "/ai/conversations/non-valido/outcomes", undefined, 400);
  });
});
