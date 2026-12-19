import { randomUUID } from "node:crypto";
import type { FastifyInstance } from "fastify";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { AiConnection, AiConversation } from "@the-plan/contracts";
import { createApp } from "../../src/app.js";
import { MockProvider } from "../../src/ai/providers/mock.js";
import { createAiRuntime, type AiRuntime } from "../../src/ai/runtime.js";
import { MemoryVault } from "../../src/ai/vault.js";
import { romeDate } from "../../src/mission/recurrence.js";

/**
 * Sprint 09.5.B · prova di accettazione 7: versamenti raccontati a JARVIS (solo simulatore, database `audit*`).
 * Nessuna scrittura prima della conferma, una sola riga anche con doppio invio, permessi e versione ricontrollati.
 */
const url = process.env.THE_PLAN_TEST_DATABASE_URL;
const key = () => randomUUID().replaceAll("-", "");

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- risposte JSON eterogenee lette dai test
type Json = any;

function events(body: string): Json[] {
  return body.split("\n\n").filter(Boolean).map((block) => JSON.parse(block.split("\n").find((line) => line.startsWith("data: "))!.slice(6)));
}
const action = (tool: string, args: object) => `Preparo.\n\`\`\`jarvis-action\n${JSON.stringify({ tool, args })}\n\`\`\`\n`;

describe.skipIf(!url)("Sprint 09.5.B · JARVIS e le missioni di risparmio (simulatore)", () => {
  let pool: pg.Pool;
  let app: FastifyInstance;
  let runtime: AiRuntime;
  let mock: MockProvider;
  let account: AiConnection;
  const tasks: string[] = [];
  const mark = randomUUID().slice(0, 6);

  async function req(method: "GET" | "POST" | "PATCH" | "PUT", path: string, body?: object, status = 200): Promise<Json> {
    const response = await app.inject({ method, url: path, payload: body });
    expect(response.statusCode, `${method} ${path}: ${response.body}`).toBe(status);
    return response.headers["content-type"]?.toString().includes("event-stream") ? events(response.body) : response.json();
  }
  const conversation = async (): Promise<AiConversation> => req("POST", "/ai/conversations", {}, 201);
  const send = (id: string, content: string) => req("POST", `/ai/conversations/${id}/messages`, { content, idempotencyKey: key(), connectionId: account.id });
  const drafts = (id: string): Promise<Json[]> => req("GET", `/ai/proposals?conversationId=${id}`);
  const confirm = (draft: Json, status = 200, confirmationKey = key()) => req("POST", `/ai/proposals/${draft.id}/confirm`, { revision: draft.revision, hash: draft.hash, confirmationKey }, status);
  const grant = (permission: string, granted: boolean) => req("PUT", "/ai/agent/permissions", { permission, granted });
  const rows = async (positionId: string) => (await pool.query("select kind,cents::int,state from the_plan.savings_contributions where position_id=$1 order by created_at", [positionId])).rows;
  const savingsOf = async (taskId: string) => (await req("GET", `/savings/mission/${taskId}`)).savings;
  async function saving(title: string, targetCents = 80_000) {
    const task = await req("POST", "/tasks", { title }, 201);
    tasks.push(task.id);
    return req("POST", `/savings/mission/${task.id}`, { targetCents }, 201);
  }

  beforeAll(async () => {
    pool = new pg.Pool({ connectionString: url });
    expect((await pool.query("select current_database() as db")).rows[0].db).toMatch(/^audit(?:_[a-z]+)?$/u);
    mock = new MockProvider();
    mock.delayMs = 0;
    runtime = createAiRuntime(pool, { vault: new MemoryVault(), mock, callbackPort: 0 });
    await runtime.ready;
    app = createApp({ pool, checkDatabase: () => pool.query("select 1"), ai: runtime });
    account = await req("POST", "/ai/connections", { provider: "mock", label: `Risparmi ${mark}` }, 201);
    await req("PATCH", `/ai/connections/${account.id}`, { modes: { bilanciata: { model: "mock-bilanciato" } } });
    await pool.query("delete from the_plan.ai_agent_permissions where environment='test'");
  });

  afterAll(async () => {
    if (pool) {
      await pool.query("delete from the_plan.ai_agent_permissions where environment='test'").catch(() => undefined);
      const own = (await pool.query("select id from the_plan.economic_positions where task_id=any($1::uuid[])", [tasks])).rows.map((row) => row.id);
      await pool.query("delete from the_plan.savings_contributions where position_id=any($1::uuid[])", [own]);
      await pool.query("delete from the_plan.economic_positions where id=any($1::uuid[])", [own]);
      await pool.query("delete from the_plan.economic_revisions where record_id=any($1::uuid[])", [own]);
      await pool.query("update the_plan.tasks set deleted_at=now() where id=any($1::uuid[])", [tasks]);
    }
    await app?.close();
    await pool?.end();
  });

  it("«ho messo da parte 100 €»: la bozza mostra prima e dopo, scrive solo alla conferma e una volta sola", async () => {
    const created = await saving(`Portatile ${mark}`);
    const chat = await conversation();
    const list = await send(chat.id, `Ho messo da parte 100 € per il portatile ${mark}`);
    expect(list.find((event: Json) => event.type === "done").message.content).toContain("nulla è salvato finché non la confermi");
    const [draft] = await drafts(chat.id);
    expect(draft).toMatchObject({ kind: "world", status: "awaiting_confirmation", world: { worldId: "savings", savings: { items: [
      { op: "deposit", title: `Portatile ${mark}`, cents: 10_000, day: romeDate(new Date()), beforeCents: 0, afterCents: 10_000, targetCents: 80_000, percent: 12 },
    ] } } });
    expect(draft.preview[0].text).toMatch(/^Versamento di 100\s€ · «Portatile .+» · .+ · 0\s€ → 100\s€ di 800\s€ \(12%\)$/u);
    expect(await rows(created.positionId)).toEqual([]);
    expect((await savingsOf(created.mission.id)).savedCents).toBe(0);

    const same = key();
    const [first, second] = await Promise.all([confirm(draft, 200, same), confirm(draft, 200, same)]);
    expect(first.operation.id).toBe(second.operation.id);
    await confirm(draft, 409);
    expect(await rows(created.positionId)).toEqual([{ kind: "deposit", cents: 10_000, state: "active" }]);
    const contribution = (await req("GET", `/savings/${created.positionId}/contributions`)).items[0];
    expect(first.operation.result.world).toEqual({ worldId: "savings", records: [{ op: "deposit", id: contribution.id }, { op: "mission", id: created.mission.id }] });
  });

  it("prelievo e correzione dell'ultimo versamento, con lo storico letto prima", async () => {
    const created = await saving(`Bicicletta ${mark}`);
    const deposit = await req("POST", `/savings/${created.positionId}/contributions`, { version: created.version, kind: "deposit", cents: 10_000 }, 201);
    const chat = await conversation();
    await send(chat.id, `Correggi l'ultimo versamento per la bicicletta ${mark} a 120 €`);
    const [fix] = await drafts(chat.id);
    expect(fix.world.savings.items[0]).toMatchObject({ op: "correct", previousCents: 10_000, cents: 12_000, beforeCents: 10_000, afterCents: 12_000 });
    await confirm(fix);
    const history = await req("GET", `/savings/${created.positionId}/contributions`);
    expect((await req("GET", `/ai/conversations/${chat.id}`)).messages.at(-1)).toMatchObject({ status: "completed" });
    expect(history).toMatchObject({ savings: { savedCents: 12_000 }, total: 1, items: [{ corrections: [{ fromCents: 10_000, toCents: 12_000 }] }] });
    expect(history.items[0].id).not.toBe(deposit.id);

    const other = await conversation();
    await send(other.id, `Ho ripreso 30,50 € dalla bicicletta ${mark}`);
    const [back] = await drafts(other.id);
    expect(back.world.savings.items[0]).toMatchObject({ op: "withdraw", cents: 3_050, afterCents: 8_950 });
    await confirm(back);
    expect((await savingsOf(created.mission.id)).savedCents).toBe(8_950);
  });

  it("saldo cambiato dopo la bozza, prelievo eccessivo, data futura: nessuna scrittura", async () => {
    const created = await saving(`Chitarra ${mark}`);
    const chat = await conversation();
    await send(chat.id, `Ho messo da parte 50 € per la chitarra ${mark}`);
    const [draft] = await drafts(chat.id);
    await req("POST", `/savings/${created.positionId}/contributions`, { version: created.version, kind: "deposit", cents: 1_000 }, 201);
    expect(JSON.stringify(await confirm(draft, 409))).toContain("è cambiato dopo la bozza");
    expect(await rows(created.positionId)).toHaveLength(1);

    for (const operation of [{ op: "withdraw", positionId: created.positionId, cents: 5_000 }, { op: "deposit", positionId: created.positionId, cents: 5_000, day: "2999-01-01" }, { op: "deposit", positionId: randomUUID(), cents: 5_000 }]) {
      const refused = await conversation();
      mock.script.push(action("proposals.savings", { title: "Non valida", operations: [operation] }), "Non ho potuto preparare la bozza.");
      await send(refused.id, "Prepara la bozza");
      expect(await drafts(refused.id)).toEqual([]);
    }
    expect(await rows(created.positionId)).toHaveLength(1);
  });

  it("«crea una missione per accumulare 1.000 € entro marzo»: missione e risparmio nascono insieme", async () => {
    const chat = await conversation();
    await send(chat.id, "Crea una missione per accumulare 1.000 € entro marzo");
    const [draft] = await drafts(chat.id);
    const today = romeDate(new Date());
    const year = Number(today.slice(0, 4)) + (today.slice(5, 7) > "03" ? 1 : 0);
    expect(draft.world.savings.items[0]).toMatchObject({ op: "createMission", title: "Accumulare 1.000 €", targetCents: 100_000, due: `${year}-03-31`, percent: 0 });
    // La revoca di uno solo dei due permessi ferma la conferma.
    await grant("propose.missions", false);
    expect(JSON.stringify(await confirm(draft, 403))).toContain("propose.missions");
    await grant("propose.missions", true);
    await send(chat.id, "Crea una missione per accumulare 1.000 € entro marzo");
    const open = (await drafts(chat.id)).find((entry) => entry.status === "awaiting_confirmation");
    const done = await confirm(open);
    const taskId = done.operation.result.created[0];
    tasks.push(taskId);
    expect(done.operation.result.world.records).toEqual([{ op: "createMission", id: taskId }, { op: "mission", id: taskId }]);
    expect(await savingsOf(taskId)).toMatchObject({ targetCents: 100_000, savedCents: 0, due: `${year}-03-31`, dueFromMission: true, mission: { title: "Accumulare 1.000 €", status: "TODO" } });
  });

  it("cifre a quattro o più cifre con il punto delle migliaia e i decimali solo se servono", async () => {
    const created = await saving(`Moto ${mark}`, 1_234_550);
    const chat = await conversation();
    mock.script.push(action("proposals.savings", { title: "Versamento", operations: [{ op: "deposit", positionId: created.positionId, cents: 123_450 }] }));
    await send(chat.id, "Prepara");
    expect((await drafts(chat.id))[0].preview[0].text).toContain("Versamento di 1.234,50\u00a0€");
    expect((await drafts(chat.id))[0].preview[0].text).toContain("di 12.345,50\u00a0€ (9%)");
  });

  it("permesso mancante o revocato: la chat dice quale, e nulla si scrive", async () => {
    const created = await saving(`Corso ${mark}`);
    const chat = await conversation();
    await send(chat.id, `Ho messo da parte 10 € per il corso ${mark}`);
    const [draft] = await drafts(chat.id);
    await grant("propose.economy", false);
    await confirm(draft, 403);
    const denied = await conversation();
    const list = await send(denied.id, `Ho messo da parte 10 € per il corso ${mark}`);
    expect(list.find((event: Json) => event.type === "permission_required").need).toMatchObject({ missing: ["propose.economy"] });
    const both = await conversation();
    await grant("propose.missions", false);
    const mission = await send(both.id, "Crea una missione per accumulare 500 €");
    expect(mission.find((event: Json) => event.type === "permission_required").need.missing.sort()).toEqual(["propose.economy", "propose.missions"]);
    await grant("propose.missions", true);
    await grant("propose.economy", true);
    expect(await drafts(denied.id)).toEqual([]);
    expect(await rows(created.positionId)).toEqual([]);
    // Senza condivisione dell'economia il modello non riceve le cifre.
    await grant("share.economy", false);
    const hidden = await conversation();
    const before = mock.bodies.length;
    await send(hidden.id, `Ho messo da parte 10 € per il corso ${mark}`);
    expect(JSON.stringify(mock.bodies.slice(before))).not.toContain("savedCents");
    await grant("share.economy", true);
  });

  it("JARVIS non scrive movimenti economici: campi e operazioni estranei sono rifiutati", async () => {
    const before = (await pool.query("select count(*)::int as n from the_plan.economic_entries")).rows[0].n;
    for (const operation of [{ op: "expense", cents: 100 }, { op: "deposit", positionId: randomUUID(), cents: 100, sourceEntryId: randomUUID() }, { op: "createMission", title: "Aggira il permesso", targetCents: 100 }]) {
      const chat = await conversation();
      mock.script.push(action("proposals.savings", { title: "Estranea", operations: [operation] }), "Non si può.");
      await send(chat.id, "Prepara");
      expect(await drafts(chat.id)).toEqual([]);
    }
    expect((await pool.query("select count(*)::int as n from the_plan.economic_entries")).rows[0].n).toBe(before);
  });
});
