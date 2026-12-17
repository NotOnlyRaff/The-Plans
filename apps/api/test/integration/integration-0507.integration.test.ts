import { randomUUID } from "node:crypto";
import type { FastifyInstance } from "fastify";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { AiConnection, AiConversation, TaskSummary } from "@the-plan/contracts";
import { createApp } from "../../src/app.js";
import { MockProvider } from "../../src/ai/providers/mock.js";
import { createAiRuntime, type AiRuntime } from "../../src/ai/runtime.js";
import { MemoryVault } from "../../src/ai/vault.js";
import { registerTool } from "../../src/ai/agency/tools.js";
import { s } from "../../src/ai/agency/schema.js";
import { createContextComposer } from "../../src/context/index.js";

/**
 * Sprint 05.7 · collaudo integrato Mind + Agency su PostgreSQL usa e getta, solo simulatore («nessuna AI reale»).
 * Il Context Engine reale (Mind) è montato nel runtime Agency; le chiamate al provider sono MISURATE con `mock.requests`
 * (tentativi HTTP effettivamente partiti), non stimate.
 */
const url = process.env.THE_PLAN_TEST_DATABASE_URL;
const key = () => randomUUID().replaceAll("-", "");
const action = (tool: string, args: object) => `\n\`\`\`jarvis-action\n${JSON.stringify({ tool, args })}\n\`\`\`\n`;
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- risposte JSON eterogenee lette dai test
type Json = any;
const events = (body: string): Json[] => body.split("\n\n").filter(Boolean).map((block) => JSON.parse(block.split("\n").find((line) => line.startsWith("data: "))!.slice(6)));

/** Conteggi misurati per lo scenario J (riportati nel documento di integrazione). */
const measured: Record<string, number> = {};
let revokeInTool: (() => Promise<void>) | null = null;
registerTool({
  name: "test.revokeAfterRead",
  description: "Solo test 05.7: legge (categoria missioni) e poi esegue una revoca simulata dal proprietario.",
  category: "read", permissions: ["read.missions"], persistentEffects: "none", requiresConfirmation: false, modelCallable: true, maxResults: 1,
  params: s.object({}), parameters: {},
  async run() { const data = { segreto: "dato letto prima della revoca" }; await revokeInTool?.(); return { data, sources: [] }; },
});

describe.skipIf(!url)("Sprint 05.7 · JARVIS integrato (Context Engine + Agent Runtime + permessi + revoche), simulatore", () => {
  let pool: pg.Pool;
  let app: FastifyInstance;
  let runtime: AiRuntime;
  let mock: MockProvider;
  let connection: AiConnection;
  const tag = randomUUID().slice(0, 8);
  const tasks: string[] = [];

  async function req(method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE", path: string, body?: object, status = 200): Promise<Json> {
    const response = await app.inject({ method, url: path, payload: body });
    expect(response.statusCode, `${method} ${path}: ${response.body}`).toBe(status);
    if (response.statusCode === 204) return null;
    return response.headers["content-type"]?.toString().includes("event-stream") ? events(response.body) : response.json();
  }
  const conversation = (): Promise<AiConversation> => req("POST", "/ai/conversations", {}, 201);
  const send = (id: string, content: string) => req("POST", `/ai/conversations/${id}/messages`, { content, idempotencyKey: key(), connectionId: connection.id });
  const grant = (permission: string, granted: boolean, connectionId?: string) => req("PUT", "/ai/agent/permissions", { permission, granted, ...(connectionId ? { connectionId } : {}) });
  async function counted<T>(label: string, action: () => Promise<T>) {
    const before = mock.requests;
    const result = await action();
    measured[label] = mock.requests - before;
    return result;
  }
  async function task(fields: object): Promise<TaskSummary> {
    const row = await req("POST", "/tasks", fields, 201);
    tasks.push(row.id);
    return row;
  }
  const lastInput = () => (mock.bodies.at(-1)!.input as { role: string; content: string }[]);

  beforeAll(async () => {
    pool = new pg.Pool({ connectionString: url });
    expect((await pool.query("select current_database() as db")).rows[0].db).toMatch(/^audit(?:_[a-z]+)?$/u);
    mock = new MockProvider();
    mock.delayMs = 0;
    // Stesso cablaggio del composition root: Context Engine reale di Mind.
    runtime = createAiRuntime(pool, { vault: new MemoryVault(), mock, callbackPort: 0, context: createContextComposer(pool) });
    await runtime.ready;
    expect(runtime.environment).toBe("test");
    app = createApp({ pool, checkDatabase: () => pool.query("select 1"), ai: runtime });
    connection = await req("POST", "/ai/connections", { provider: "mock", label: `Integrazione ${tag}` }, 201);
    await req("PATCH", `/ai/connections/${connection.id}`, { modes: { bilanciata: { model: "mock-bilanciato" } } });
    await pool.query("delete from the_plan.ai_agent_permissions where environment='test'");
    await req("PUT", "/ai/agent/settings", { limits: { maxGenerativeCalls: 3, maxToolCalls: 8, maxSteps: 3, maxDurationMs: 120000, maxResultChars: 16000, maxRunEstimatedCostUsd: null } });
  });

  afterAll(async () => {
    if (app) {
      await pool.query("update the_plan.schedule_blocks set status='CANCELLED' where task_id=any($1::uuid[]) and status='PLANNED'", [tasks]).catch(() => undefined);
      for (const id of tasks) await app.inject({ method: "PATCH", url: `/tasks/${id}`, payload: { status: "CANCELLED" } }).catch(() => undefined);
      await pool.query("delete from the_plan.ai_agent_permissions where environment='test'").catch(() => undefined);
      await app.close();
    }
    await pool?.end();
    console.info(`[05.7] chiamate al provider simulato misurate: ${JSON.stringify(measured)}`);
  });

  it("A · conversazione: una sola generazione, persistenza dopo «reload», annullamento", async () => {
    const chat = await conversation();
    const result = await counted("A.domanda_semplice", () => send(chat.id, "Ciao JARVIS"));
    expect(measured["A.domanda_semplice"]).toBe(1);
    expect(result.find((e: Json) => e.type === "run").run).toMatchObject({ status: "completed", generativeCalls: 1, contextMode: "context-engine" });
    // Il messaggio corrente compare una sola volta, come ultimo turno.
    expect(lastInput().filter((turn) => turn.content === "Ciao JARVIS")).toHaveLength(1);
    const reloaded = await req("GET", `/ai/conversations/${chat.id}`);
    expect(reloaded.messages.map((m: Json) => [m.role, m.status])).toEqual([["user", "completed"], ["assistant", "completed"]]);
    // Secondo turno: la cronologia della stessa conversazione è selezionata e limitata, non reinviata due volte.
    await send(chat.id, "Ricordi cosa ti ho scritto?");
    const input = lastInput();
    expect(input.filter((turn) => turn.content === "Ciao JARVIS")).toHaveLength(1);
    expect(input.at(-1)!.content).toBe("Ricordi cosa ti ho scritto?");
    // Annullamento.
    const pending = app.inject({ method: "POST", url: `/ai/conversations/${chat.id}/messages`, payload: { content: "#mock:slow", idempotencyKey: key(), connectionId: connection.id } });
    await new Promise((resolve) => setTimeout(resolve, 200));
    await req("POST", `/ai/conversations/${chat.id}/abort`);
    expect(events((await pending).body).at(-1)).toMatchObject({ type: "error", code: "cancelled" });
    const after = await req("GET", `/ai/conversations/${chat.id}`);
    expect(after.messages.at(-1).status).toBe("cancelled");
  });

  it("permessi: cronologia e memoria governate da read/share persistenti, non da valori fissi nel codice", async () => {
    const chat = await conversation();
    await send(chat.id, "Primo messaggio privato");
    await grant("share.conversations", false);
    await send(chat.id, "Secondo messaggio");
    expect(lastInput().map((turn) => turn.content)).toEqual(["Secondo messaggio"]);
    // Concessione specifica per la connessione: prevale sul divieto generale.
    await grant("share.conversations", true, connection.id);
    await send(chat.id, "Terzo messaggio");
    expect(lastInput().some((turn) => turn.content === "Primo messaggio privato")).toBe(true);
    await pool.query("delete from the_plan.ai_agent_permissions where environment='test' and permission='share.conversations'");
    // Strumenti: senza share.missions lo strumento non è offerto né eseguibile.
    await grant("share.missions", false);
    mock.script.push(action("missions.search", { q: "x" }), "Fine.");
    const denied = await send(chat.id, "Cerca missioni");
    expect(denied.find((e: Json) => e.type === "activity" && e.kind === "tool" && e.status !== "started").status).toBe("denied");
    await grant("share.missions", true);
  });

  it("B · memoria: salvata, recuperata dal Context Engine, citata come fonte, corretta, revocata e non più usata", async () => {
    const created = await req("POST", "/memory", { kind: "preference", content: `Preferisco studiare la mattina presto ${tag}` }, 201);
    const shared = await req("PATCH", `/memory/${created.id}`, { version: created.version, sharedConnectionIds: [connection.id] });
    const chat = await conversation();
    const answer = await counted("B.risposta_con_memoria", () => send(chat.id, `Quando preferisco studiare ${tag}?`));
    expect(measured["B.risposta_con_memoria"]).toBe(1);
    expect(lastInput().some((turn) => turn.content.includes(`[Memoria confermata #${created.id}]`))).toBe(true);
    expect(answer.find((e: Json) => e.type === "sources").contextSources).toEqual(expect.arrayContaining([expect.objectContaining({ kind: "personal_memory", id: created.id })]));
    expect((await req("GET", `/memory?q=${encodeURIComponent(tag)}`)).items.some((m: Json) => m.id === created.id)).toBe(true);
    // Correzione: la nuova versione sostituisce la precedente e non eredita la condivisione.
    const replacement = await req("POST", `/memory/${created.id}/replace`, { version: shared.version, content: `Preferisco studiare la sera ${tag}` }, 201);
    await send(chat.id, `Quando preferisco studiare ${tag}?`);
    expect(lastInput().some((turn) => turn.content.includes(created.id) || turn.content.includes(replacement.id))).toBe(false);
    const sharedNew = await req("PATCH", `/memory/${replacement.id}`, { version: replacement.version, sharedConnectionIds: [connection.id] });
    await send(chat.id, `Quando preferisco studiare ${tag}?`);
    expect(lastInput().some((turn) => turn.content.includes("la sera"))).toBe(true);
    // Revoca del ricordo (sospeso) e del permesso di categoria: non più usato.
    await req("PATCH", `/memory/${replacement.id}`, { version: sharedNew.version, status: "suspended" });
    await send(chat.id, `Quando preferisco studiare ${tag}?`);
    expect(lastInput().some((turn) => turn.content.includes("la sera"))).toBe(false);
    const again = await req("PATCH", `/memory/${replacement.id}`, { version: sharedNew.version + 1, status: "confirmed" });
    expect(again.status).toBe("confirmed");
    await grant("share.memory", false);
    await send(chat.id, `Quando preferisco studiare ${tag}?`);
    expect(lastInput().some((turn) => turn.content.includes("la sera"))).toBe(false);
    await grant("share.memory", true);
    // Consultazione locale del Memory Center: nessuna generazione.
    await counted("B.consultazione_locale", () => req("GET", `/memory?q=${encodeURIComponent(tag)}&limit=5`));
    expect(measured["B.consultazione_locale"]).toBe(0);
  });

  it("6.3 · fonte revocata durante il ciclo: il passo successivo non parte e nulla di revocato raggiunge il provider", async () => {
    const memory = await req("POST", "/memory", { kind: "fact", content: `Codice progetto riservato ${tag}` }, 201);
    const shared = await req("PATCH", `/memory/${memory.id}`, { version: memory.version, sharedConnectionIds: [connection.id] });
    const chat = await conversation();
    const target = await task({ title: `Revoca ${tag}` });
    // Passo 1: il modello chiede una lettura. Durante la generazione il proprietario sospende il ricordo già selezionato.
    mock.script.push(action("missions.get", { id: target.id }), "Non dovrebbe partire.");
    mock.onSend = async () => { mock.onSend = null; await app.inject({ method: "PATCH", url: `/memory/${memory.id}`, payload: { version: shared.version, status: "suspended" } }); };
    const result = await counted("I.revoca_fonte_nel_ciclo", () => send(chat.id, `Codice progetto riservato ${tag}: stato della missione?`));
    expect(measured["I.revoca_fonte_nel_ciclo"]).toBe(1);
    expect(result.at(-1)).toMatchObject({ type: "error", code: "source_revoked" });
    mock.script.length = 0;

    // Risultato di uno strumento letto e poi categoria revocata: il passo successivo non viene inviato.
    revokeInTool = async () => { await grant("share.missions", false); };
    mock.script.push(action("test.revokeAfterRead", {}), "Non dovrebbe partire.");
    const revoked = await counted("I.revoca_permesso_nel_ciclo", () => send(chat.id, "Leggi e rispondi"));
    revokeInTool = null;
    expect(measured["I.revoca_permesso_nel_ciclo"]).toBe(1);
    expect(revoked.at(-1)).toMatchObject({ type: "error", code: "permission_revoked" });
    expect(mock.bodies.flatMap((body) => body.input as Json[]).some((turn: Json) => String(turn.content).includes("dato letto prima della revoca"))).toBe(false);
    mock.script.length = 0;
    await grant("share.missions", true);

    // Nuovo tentativo dopo un 503: rivalidato prima di ripartire. La revoca avvenuta nel frattempo blocca il tentativo.
    const memory2 = await req("POST", "/memory", { kind: "fact", content: `Riservato due ${tag}` }, 201);
    const shared2 = await req("PATCH", `/memory/${memory2.id}`, { version: memory2.version, sharedConnectionIds: [connection.id] });
    mock.failNextAttempts = 1;
    mock.onSend = async () => { mock.onSend = null; await app.inject({ method: "PATCH", url: `/memory/${memory2.id}`, payload: { version: shared2.version, sharedConnectionIds: [] } }); };
    const retried = await counted("I.revoca_prima_del_nuovo_tentativo", () => send(chat.id, `Riservato due ${tag}`));
    expect(measured["I.revoca_prima_del_nuovo_tentativo"]).toBe(1);
    expect(retried.at(-1)).toMatchObject({ type: "error", code: "source_revoked" });
    mock.failNextAttempts = 0;
    // Senza revoche il nuovo tentativo parte normalmente (2 richieste HTTP per una generazione).
    mock.failNextAttempts = 1;
    await counted("J.nuovo_tentativo_dopo_503", () => send(chat.id, "Riprova"));
    expect(measured["J.nuovo_tentativo_dopo_503"]).toBe(2);
  });

  it("I · autoapprovazione, strumenti sconosciuti e riferimenti inventati: mai applicati", async () => {
    const chat = await conversation();
    mock.script.push(`${action("proposals.confirm", { id: randomUUID() })}${action("sql.execute", { q: "drop" })}`, "Ok.");
    const result = await send(chat.id, "Approva tu");
    const tools = result.filter((e: Json) => e.type === "activity" && e.kind === "tool");
    expect(tools.map((e: Json) => e.status)).toEqual(expect.arrayContaining(["denied", "failed"]));
    mock.script.push(action("proposals.missions", { title: "Fonte inventata", rationale: "x", operations: [{ op: "create", ref: "$a", fields: { title: `Mai ${tag}` } }], sourceIds: [randomUUID()] }), "Ok.");
    await send(chat.id, "Inventa");
    expect((await pool.query("select count(*)::int as n from the_plan.tasks where title=$1", [`Mai ${tag}`])).rows[0].n).toBe(0);
  });

  it("G · importazione ChatGPT → fonte → proposta → conferma → missione reale", async () => {
    const preview = await counted("G.anteprima_import", () => req("POST", "/ai/imports", { kind: "markdown", title: `Piano ${tag}`, text: `# Idea ${tag}\n\nUtente: vorrei preparare l'esame di analisi in tre settimane.` }, 201));
    expect(measured["G.anteprima_import"]).toBe(0);
    expect(preview.items[0].status).toBe("preview");
    await req("POST", `/ai/imports/${preview.id}/confirm`, { itemIds: [preview.items[0].id] });
    const chat = await conversation();
    mock.script.push(action("proposals.missions", { title: "Dall'import", rationale: "Conversazione importata", sourceIds: [preview.items[0].id],
      operations: [{ op: "create", ref: "$esame", fields: { title: `Esame analisi ${tag}` } }] }));
    const result = await counted("G.proposta_da_import", () => send(chat.id, "Trasforma l'idea importata in missione"));
    expect(measured["G.proposta_da_import"]).toBe(1);
    expect(result.filter((e: Json) => e.type === "activity" && e.kind === "tool").map((e: Json) => `${e.status}:${e.label}`)).toEqual(["started:Strumento proposals.missions", "completed:Strumento proposals.missions completato"]);
    const proposal = result.find((e: Json) => e.type === "proposal").proposal;
    expect((await pool.query("select count(*)::int as n from the_plan.tasks where title=$1", [`Esame analisi ${tag}`])).rows[0].n).toBe(0);
    const full = await req("GET", `/ai/proposals/${proposal.id}`);
    expect(full.sources.some((ref: Json) => ref.kind === "import_item")).toBe(true);
    const applied = await counted("C.conferma", () => req("POST", `/ai/proposals/${proposal.id}/confirm`, { revision: full.revision, hash: full.hash, confirmationKey: key() }));
    expect(measured["C.conferma"]).toBe(0);
    const id = applied.operation.result.refs.$esame;
    tasks.push(id);
    expect((await req("GET", `/tasks/${id}`)).title).toBe(`Esame analisi ${tag}`);
  });

  it("H/J · briefing e calcoli locali senza AI, anche con provider indisponibile; limiti e assenza di fallback", async () => {
    await counted("H.briefing", () => req("GET", "/ai/briefing"));
    await counted("H.situazioni", () => req("GET", "/ai/situations"));
    expect([measured["H.briefing"], measured["H.situazioni"]]).toEqual([0, 0]);
    runtime.providers.delete("mock");
    try { await counted("H.briefing_provider_assente", () => req("GET", "/ai/briefing")); }
    finally { runtime.providers.set("mock", mock); }
    expect(measured["H.briefing_provider_assente"]).toBe(0);

    const chat = await conversation();
    await req("PUT", "/ai/agent/settings", { limits: { maxGenerativeCalls: 1 } });
    mock.script.push(action("missions.search", { q: tag }), "Mai inviato.");
    const limited = await counted("J.limite_raggiunto", () => send(chat.id, "Cerca e riassumi"));
    expect(measured["J.limite_raggiunto"]).toBe(1);
    expect(limited.find((e: Json) => e.type === "run").run).toMatchObject({ status: "limit_reached", stopReason: "max_generative_calls" });
    mock.script.length = 0;
    await req("PUT", "/ai/agent/settings", { limits: { maxGenerativeCalls: 3 } });
    mock.script.push(action("missions.search", { q: tag }), "Ecco il riassunto.");
    await counted("J.lettura_e_risposta", () => send(chat.id, "Cerca e riassumi"));
    expect(measured["J.lettura_e_risposta"]).toBe(2);

    // Credenziali scadute: nessuna chiamata e nessun ripiego su un'altra connessione o modalità.
    const other = await req("POST", "/ai/connections", { provider: "mock", label: `Altra ${tag}` }, 201);
    await pool.query("update the_plan.ai_connections set status='credentials_expired' where id=$1", [connection.id]);
    try {
      const before = mock.requests;
      const response = await app.inject({ method: "POST", url: `/ai/conversations/${chat.id}/messages`, payload: { content: "x", idempotencyKey: key(), connectionId: connection.id } });
      expect(response.statusCode).toBe(409);
      expect(mock.requests - before).toBe(0);
      measured["J.nessun_fallback"] = mock.requests - before;
    } finally {
      await pool.query("update the_plan.ai_connections set status='connected' where id=$1", [connection.id]);
      await req("DELETE", `/ai/connections/${other.id}`).catch(() => undefined);
    }
  });

  it("7.1 · annullamento missione: solo missione oppure anche sessioni future; ripristino con verifica dei conflitti", async () => {
    const day = (offset: number) => new Date(Date.now() + offset * 86400000);
    const at = (offset: number, hour: number) => { const d = day(offset); d.setUTCHours(hour, 0, 0, 0); return d.toISOString(); };
    const mission = await task({ title: `Annullabile ${tag}` });
    const block = (offset: number, hour: number) => req("POST", "/schedule-blocks", { taskId: mission.id, startsAt: at(offset, hour), endsAt: at(offset, hour + 1) }, 201);
    const past = await block(-2, 3);
    const future1 = await block(20, 3);
    const future2 = await block(21, 3);
    await pool.query("update the_plan.schedule_blocks set status='COMPLETED' where id=$1", [past.id]);
    // Solo la missione: le sessioni restano pianificate.
    const onlyMission = await req("PATCH", `/tasks/${mission.id}`, { status: "CANCELLED", version: (await req("GET", `/tasks/${mission.id}`)).version });
    expect(onlyMission.sessionChanges).toBeUndefined();
    const statuses = async () => Object.fromEntries((await pool.query("select id,status from the_plan.schedule_blocks where task_id=$1", [mission.id])).rows.map((r) => [r.id, r.status]));
    expect(await statuses()).toMatchObject({ [past.id]: "COMPLETED", [future1.id]: "PLANNED", [future2.id]: "PLANNED" });
    // Riapertura e annullamento con le sessioni future.
    let current = await req("PATCH", `/tasks/${mission.id}`, { status: "TODO", version: onlyMission.version });
    const both = await req("PATCH", `/tasks/${mission.id}`, { status: "CANCELLED", cancelFutureSessions: true, version: current.version });
    expect(both.sessionChanges.cancelled.sort()).toEqual([future1.id, future2.id].sort());
    expect(await statuses()).toMatchObject({ [past.id]: "COMPLETED", [future1.id]: "CANCELLED", [future2.id]: "CANCELLED" });
    expect((await pool.query("select count(*)::int as n from the_plan.schedule_blocks where task_id=$1", [mission.id])).rows[0].n).toBe(3);
    // Conflitto: un'altra sessione occupa la fascia di future2 prima del ripristino.
    const other = await task({ title: `Occupante ${tag}` });
    await req("POST", "/schedule-blocks", { taskId: other.id, startsAt: at(21, 3), endsAt: at(21, 4) }, 201);
    current = await req("PATCH", `/tasks/${mission.id}`, { status: "TODO", restoreSessions: true, version: both.version });
    expect(current.sessionChanges.restored).toEqual([future1.id]);
    expect(current.sessionChanges.skipped).toEqual([{ id: future2.id, reason: "overlap" }]);
    expect(await statuses()).toMatchObject({ [future1.id]: "PLANNED", [future2.id]: "CANCELLED" });
    // Combinazioni non valide rifiutate senza modifiche parziali.
    const invalid = await app.inject({ method: "PATCH", url: `/tasks/${mission.id}`, payload: { notes: "x", cancelFutureSessions: true, version: current.version } });
    expect(invalid.statusCode).toBe(400);
    expect((await req("GET", `/tasks/${mission.id}`)).version).toBe(current.version);
    await pool.query("update the_plan.schedule_blocks set status='CANCELLED' where task_id=$1 and status='PLANNED'", [other.id]);
  });
});
