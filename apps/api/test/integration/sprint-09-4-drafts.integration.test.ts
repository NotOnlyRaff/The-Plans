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
 * Sprint 09.4 · E3/E5 · bozze verificabili nella chat (solo simulatore). Una sessione di THE BODY dice quali esercizi del
 * catalogo userà e quali non ha trovato, si salva solo con la conferma e collega il record creato. Una risposta che dichiara
 * una modifica senza alcuna azione non produce nulla: la chat lo deve poter dire.
 */
const url = process.env.THE_PLAN_TEST_DATABASE_URL;
const key = () => randomUUID().replaceAll("-", "");

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- risposte JSON eterogenee lette dai test
type Json = any;

function events(body: string): Json[] {
  return body.split("\n\n").filter(Boolean).map((block) => JSON.parse(block.split("\n").find((line) => line.startsWith("data: "))!.slice(6)));
}

describe.skipIf(!url)("Sprint 09.4 · bozze dei mondi ed esito delle risposte (simulatore)", () => {
  let pool: pg.Pool;
  let app: FastifyInstance;
  let runtime: AiRuntime;
  let mock: MockProvider;
  let account: AiConnection;
  const created: string[] = [];

  async function req(method: "GET" | "POST" | "PATCH", path: string, body?: object, status = 200): Promise<Json> {
    const response = await app.inject({ method, url: path, payload: body });
    expect(response.statusCode, `${method} ${path}: ${response.body}`).toBe(status);
    return response.headers["content-type"]?.toString().includes("event-stream") ? events(response.body) : response.json();
  }
  const send = (conversationId: string, content: string) =>
    req("POST", `/ai/conversations/${conversationId}/messages`, { content, idempotencyKey: key(), connectionId: account.id });

  beforeAll(async () => {
    pool = new pg.Pool({ connectionString: url });
    expect((await pool.query("select current_database() as db")).rows[0].db).toMatch(/^audit(?:_[a-z]+)?$/u);
    mock = new MockProvider();
    mock.delayMs = 0;
    runtime = createAiRuntime(pool, { vault: new MemoryVault(), mock, callbackPort: 0 });
    await runtime.ready;
    app = createApp({ pool, checkDatabase: () => pool.query("select 1"), ai: runtime });
    account = await req("POST", "/ai/connections", { provider: "mock", label: `Bozze ${randomUUID().slice(0, 8)}` }, 201);
    await req("PATCH", `/ai/connections/${account.id}`, { modes: { bilanciata: { model: "mock-bilanciato" } } });
    // Ambiente di test: permessi predefiniti (proposte dei mondi concesse).
    await pool.query("delete from the_plan.ai_agent_permissions where environment='test'");
  });

  afterAll(async () => {
    if (pool && created.length) {
      await pool.query("delete from the_plan.body_session_exercises where session_id = any($1::uuid[])", [created]).catch(() => undefined);
      await pool.query("delete from the_plan.body_sessions where id = any($1::uuid[])", [created]).catch(() => undefined);
    }
    await app?.close();
    await pool?.end();
  });

  it("sessione THE BODY: nomi degli esercizi, non trovati fuori dalla bozza, conferma esplicita e record collegato", async () => {
    const chat: AiConversation = await req("POST", "/ai/conversations", {}, 201);
    const list = await send(chat.id, "#mock:body Forza parte alta");
    const done = list.find((event: Json) => event.type === "done");
    expect(done.message.content).toContain("nulla verrà scritto senza la tua conferma");
    expect(list.some((event: Json) => event.type === "permission_required")).toBe(false);

    const proposals: Json[] = await req("GET", `/ai/proposals?conversationId=${chat.id}`);
    expect(proposals).toHaveLength(1);
    const draft = proposals[0];
    expect(draft).toMatchObject({ kind: "world", status: "awaiting_confirmation", anchorMessageId: done.message.id });
    expect(draft.world.worldId).toBe("body");
    expect(draft.preview[0].text).toBe("Nuova sessione libera «Forza parte alta»: Panca piana, Squat con bilanciere, Rematore con bilanciere");
    expect(draft.world.unsupported).toEqual(["Esercizio non trovato nel catalogo: «Hip thrust con elastico»"]);
    // Nulla è scritto prima della conferma.
    const before = await pool.query("select count(*)::int as n from the_plan.body_sessions where title=$1", ["Forza parte alta"]);

    const confirmed = await req("POST", `/ai/proposals/${draft.id}/confirm`, { revision: draft.revision, hash: draft.hash, confirmationKey: key() });
    const records = confirmed.result?.world?.records ?? confirmed.operation?.result?.world?.records;
    const applied: Json = await req("GET", `/ai/proposals/${draft.id}`);
    expect(applied.status).toBe("applied");
    expect(applied.result.world.records).toEqual([{ op: "createSession", id: expect.any(String) }]);
    if (records) expect(records).toEqual(applied.result.world.records);
    const sessionId = applied.result.world.records[0].id as string;
    created.push(sessionId);
    const after = await pool.query("select count(*)::int as n from the_plan.body_sessions where title=$1", ["Forza parte alta"]);
    expect(after.rows[0].n).toBe(before.rows[0].n + 1);
    const exercises = await pool.query("select exercise_id from the_plan.body_session_exercises where session_id=$1 order by position", [sessionId]);
    expect(exercises.rows.map((row: Json) => row.exercise_id)).toEqual(["bench-press", "back-squat", "barbell-row"]);
  });

  it("una sessione con un esercizio inventato non diventa una bozza", async () => {
    const chat: AiConversation = await req("POST", "/ai/conversations", {}, 201);
    mock.script.push(`Preparo la sessione.\n\`\`\`jarvis-action\n${JSON.stringify({ tool: "proposals.body", args: { title: "Inventata", rationale: "", operations: [{ op: "createSession", session: { title: "Inventata", exercises: [{ exerciseId: "esercizio-che-non-esiste" }] } }] } })}\n\`\`\`\n`, "Non sono riuscito a preparare la sessione.");
    await send(chat.id, "Preparami una sessione");
    const proposals: Json[] = await req("GET", `/ai/proposals?conversationId=${chat.id}`);
    expect(proposals).toEqual([]);
  });

  it("una risposta che dichiara una modifica senza azione non produce proposte né rifiuti", async () => {
    const chat: AiConversation = await req("POST", "/ai/conversations", {}, 201);
    const list = await send(chat.id, "#mock:fake-done sposta la scadenza");
    const done = list.find((event: Json) => event.type === "done");
    expect(done.message.content).toMatch(/Ho aggiornato la missione/u);
    expect(list.some((event: Json) => event.type === "proposal" || event.type === "permission_required")).toBe(false);
    expect(await req("GET", `/ai/proposals?conversationId=${chat.id}`)).toEqual([]);
    expect((await req("GET", `/ai/conversations/${chat.id}/outcomes`)).needs).toEqual([]);
  });
});
