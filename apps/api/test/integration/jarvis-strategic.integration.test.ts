import { randomUUID } from "node:crypto";
import type { FastifyInstance } from "fastify";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { AiConnection, AiConversation } from "@the-plan/contracts";
import type { AgentPermissionKey } from "@the-plan/contracts/agent";
import { createApp } from "../../src/app.js";
import { MockProvider } from "../../src/ai/providers/mock.js";
import { createAiRuntime, type AiRuntime } from "../../src/ai/runtime.js";
import { MemoryVault } from "../../src/ai/vault.js";
import { invokeTool } from "../../src/ai/agency/tools.js";
import { permissionKeys } from "../../src/ai/agency/permissions.js";
import { redactEconomy } from "../../src/ai/agency/strategic.js";

/**
 * Sprint 06.5 · JARVIS Strategic Intelligence on a disposable PostgreSQL (`audit`), simulator only: no real AI, synthetic data.
 * Covers modes, strategic tools, the four permission levels (also on derived economic data), strategic proposals with partial
 * application, stale proposals, revocation, the local Strategic Advisor and the Guided Analysis record.
 */
const url = process.env.THE_PLAN_TEST_DATABASE_URL;
const key = () => randomUUID().replaceAll("-", "");

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- heterogeneous JSON answers
type Json = any;
const events = (body: string): Json[] => body.split("\n\n").filter(Boolean).map((block) => JSON.parse(block.split("\n").find((line) => line.startsWith("data: "))!.slice(6)));

describe.skipIf(!url)("JARVIS Strategic Intelligence · 06.5 (simulatore, nessuna AI reale)", () => {
  let pool: pg.Pool;
  let app: FastifyInstance;
  let runtime: AiRuntime;
  let connection: AiConnection;
  const tag = randomUUID().slice(0, 8);
  const from = "2043-05-04", to = "2043-05-10";

  async function req(method: "GET" | "POST" | "PUT" | "PATCH", path: string, body?: object, status = 200): Promise<Json> {
    const response = await app.inject({ method, url: path, payload: body });
    expect(response.statusCode, `${method} ${path}: ${response.body}`).toBe(status);
    return response.headers["content-type"]?.toString().includes("event-stream") ? events(response.body) : response.json();
  }
  const grant = (permission: AgentPermissionKey, granted: boolean) => req("PUT", "/ai/agent/permissions", { permission, granted });
  const send = async (content: string, strategic?: object) => {
    const conversation: AiConversation = await req("POST", "/ai/conversations", {}, 201);
    const list = await req("POST", `/ai/conversations/${conversation.id}/messages`, { content, idempotencyKey: key(), connectionId: connection.id, ...(strategic ? { strategic } : {}) });
    const runs = await req("GET", `/ai/agent/runs?conversationId=${conversation.id}`);
    return { conversation, events: list as Json[], invocations: runs.flatMap((run: Json) => run.invocations) as Json[] };
  };
  const goal = async (title: string, extra: object = {}) => (await req("POST", "/strategic/goals", { title: `${title} ${tag}`, status: "ACTIVE", targetDate: null, areaIds: [], ...extra }, 201)).id as string;
  const goalRow = async (id: string) => (await pool.query("select status::text as status,title from the_plan.goals where id=$1", [id])).rows[0];
  const confirm = (proposal: Json, extra: object = {}, status = 200) => req("POST", `/ai/proposals/${proposal.id}/confirm`, { revision: proposal.revision, hash: proposal.hash, confirmationKey: key(), ...extra }, status);

  beforeAll(async () => {
    pool = new pg.Pool({ connectionString: url });
    expect((await pool.query("select current_database() as db")).rows[0].db).toMatch(/^audit(?:_[a-z]+)?$/u);
    const mock = new MockProvider();
    mock.delayMs = 0;
    runtime = createAiRuntime(pool, { vault: new MemoryVault(), mock, callbackPort: 0 });
    await runtime.ready;
    expect(runtime.environment).toBe("test");
    app = createApp({ pool, checkDatabase: () => pool.query("select 1"), ai: runtime });
    connection = await req("POST", "/ai/connections", { provider: "mock", label: `Strategic ${tag}` }, 201);
    await req("PATCH", `/ai/connections/${connection.id}`, { modes: { bilanciata: { model: "mock-bilanciato" } } });
    await pool.query("delete from the_plan.ai_agent_permissions where environment='test'");
  });

  afterAll(async () => {
    // synthetic economic rows would change the opening balance seen by other suites
    const accounts = (await pool.query("select id from the_plan.economic_accounts where title like 'Conto sintetico %'")).rows.map((row) => row.id);
    const entries = (await pool.query("select id from the_plan.economic_entries where account_id=any($1::uuid[])", [accounts])).rows.map((row) => row.id);
    await pool.query("delete from the_plan.economic_entries where id=any($1::uuid[])", [entries]);
    await pool.query("delete from the_plan.economic_accounts where id=any($1::uuid[])", [accounts]);
    await pool.query("delete from the_plan.economic_revisions where record_id=any($1::uuid[])", [[...accounts, ...entries]]);
    if (app) {
      await pool.query("delete from the_plan.ai_agent_permissions where environment='test'").catch(() => undefined);
      await app.close();
    }
    runtime?.close();
    await pool?.end();
  });

  it("espone le nuove categorie e l'autorizzazione di proposta strategica, tutte concesse solo nell'ambiente di test", async () => {
    const permissions = await req("GET", "/ai/agent/permissions");
    for (const permission of ["read.strategy", "share.strategy", "read.economy", "share.economy", "propose.strategy"]) {
      expect(permissionKeys).toContain(permission);
      expect(permissions.defaults[permission]).toBe(true);
    }
    const tools = await req("GET", "/ai/agent/tools");
    const names = tools.map((tool: Json) => tool.name);
    for (const name of ["strategy.overview", "strategy.goal", "strategy.guardian", "strategy.time", "strategy.economy", "strategy.dossier", "strategy.record", "strategy.conditions", "proposals.strategy"]) expect(names).toContain(name);
    expect(tools.find((tool: Json) => tool.name === "proposals.strategy")).toMatchObject({ category: "propose", persistentEffects: "proposal-only", requiresConfirmation: true });
  });

  it("modalità: Observer non propone (anche se il modello lo chiede), Architect prepara una proposta che non scrive nulla", async () => {
    const title = `Obiettivo JARVIS ${tag}`;
    const observer = await send(`#mock:strategic-propose ${title}`, { mode: "observer", perspectives: ["red-team", "analyst"] });
    expect(observer.events.filter((event) => event.type === "proposal")).toHaveLength(0);
    expect(observer.invocations.find((entry) => entry.tool === "proposals.strategy")).toMatchObject({ status: "denied", errorCode: "mode_denied" });
    const architect = await send(`#mock:strategic-propose ${title}`, { mode: "architect", perspectives: ["architect", "strategist"] });
    const proposalEvent = architect.events.find((event) => event.type === "proposal");
    expect(proposalEvent?.proposal).toMatchObject({ kind: "strategy", status: "awaiting_confirmation" });
    expect((await pool.query("select count(*)::int as n from the_plan.goals where title=$1", [title])).rows[0].n).toBe(0);
    // invalid modes or perspectives are refused before anything is stored
    const conversation: AiConversation = await req("POST", "/ai/conversations", {}, 201);
    await req("POST", `/ai/conversations/${conversation.id}/messages`, { content: "x", idempotencyKey: key(), connectionId: connection.id, strategic: { mode: "oracle" } }, 400);
    await req("POST", `/ai/conversations/${conversation.id}/messages`, { content: "x", idempotencyKey: key(), connectionId: connection.id, strategic: { mode: "advisor", perspectives: ["seven-calls"] } }, 400);

    // partial confirmation: the relation depends on both goals, so it cannot be chosen alone
    const proposal = await req("GET", `/ai/proposals/${proposalEvent.proposal.id}`);
    expect(proposal.strategy.dependencies).toEqual([[], [], [0, 1]]);
    const refused = await confirm(proposal, { selected: [2] }, 400);
    expect(refused.code ?? refused.error?.code ?? JSON.stringify(refused)).toContain("invalid_selection");
    expect((await req("GET", `/ai/proposals/${proposal.id}`)).status).toBe("awaiting_confirmation");
    const done = await confirm(proposal, { selected: [0] });
    expect(done.proposal.status).toBe("applied");
    expect(done.operation.result.strategy).toMatchObject({ applied: [0], skipped: [1, 2] });
    expect((await pool.query("select count(*)::int as n from the_plan.goals where title=$1", [title])).rows[0].n).toBe(1);
    expect((await pool.query("select count(*)::int as n from the_plan.goals where title=$1", [`${title} · supporto`])).rows[0].n).toBe(0);
    // already applied: no second application
    await confirm(proposal, {}, 409);
  });

  it("una revoca di propose.strategy dopo la proposta ne impedisce l'applicazione", async () => {
    const run = await send(`#mock:strategic-propose Revoca ${tag}`, { mode: "architect" });
    const proposal = await req("GET", `/ai/proposals/${run.events.find((event) => event.type === "proposal").proposal.id}`);
    await grant("propose.strategy", false);
    try {
      const denied = await confirm(proposal, {}, 403);
      expect(JSON.stringify(denied)).toContain("permission_revoked");
      // with the permission revoked the tool is not even offered: the request is denied
      const again = await send(`#mock:strategic-propose Revoca bis ${tag}`, { mode: "architect" });
      expect(again.invocations.find((entry) => entry.tool === "proposals.strategy")?.status).toBe("denied");
    } finally { await grant("propose.strategy", true); }
  });

  it("dati economici derivati: senza share.economy non escono, nemmeno dentro uno scenario o un dossier", async () => {
    const scenario = await req("POST", "/strategic/records", { kind: "scenario", title: `Scenario economico ${tag}`, data: { from, to,
      economicStudy: { mode: "macro", grouping: "day", selection: { ledger: false, positions: false, accountIds: [] }, opening: 100000, reserveCents: 50000,
        changes: [{ kind: "add", title: "Costo ipotetico", direction: "expense", day: from, cadence: "once", amount: 20000 }], debts: [], links: [] } } }, 201);
    const context = (permissions: Set<AgentPermissionKey>) => ({ pool, environment: "test" as const, permissions, conversationId: null, runId: null, connectionId: null, signal: new AbortController().signal });
    const all = new Set(permissionKeys);
    const noShare = new Set(permissionKeys.filter((entry) => entry !== "share.economy"));
    const open = await invokeTool(context(all), "strategy.record", { id: scenario.id });
    expect(open.status).toBe("completed");
    expect(open.categories).toEqual(expect.arrayContaining(["strategy", "economy"]));
    expect(JSON.stringify(open.output?.data)).toContain("Costo ipotetico");
    const closed = await invokeTool(context(noShare), "strategy.record", { id: scenario.id });
    expect(closed.status).toBe("completed");
    expect(closed.categories).not.toContain("economy");
    expect(JSON.stringify(closed.output?.data)).not.toContain("Costo ipotetico");
    expect((closed.output?.data as Json).economicHidden).toBeTruthy();
    const alternative = randomUUID(), criterion = randomUUID(), condition = randomUUID();
    const dossier = await req("POST", "/strategic/records", { kind: "dossier", title: `Dossier sintetico ${tag}`, data: {
      scoring: true, alternatives: [{ id: alternative, title: "Ipotesi", scenario: { id: scenario.id, version: 1 } }],
      criteria: [{ id: criterion, title: "Soglia", kind: "quantitative", metric: "economic-minimum", weight: 1, low: 0, high: 1000, direction: "higher" }],
      conditions: [{ id: condition, title: "Soglia di prova", source: "economic-minimum", alternativeId: alternative, operator: "gte", target: 500 }],
    } }, 201);
    const privateDossier = await invokeTool(context(noShare), "strategy.dossier", { id: dossier.id });
    expect(privateDossier.output?.data).not.toHaveProperty("alternatives");
    expect(privateDossier.output?.data).not.toHaveProperty("conditions");
    const sharedDossier = await invokeTool(context(all), "strategy.dossier", { id: dossier.id });
    expect(sharedDossier.categories).toContain("economy");
    expect(sharedDossier.output?.data).toHaveProperty("alternatives.0.score", 80);
    const economy = await invokeTool(context(noShare), "strategy.economy", { from });
    expect(economy).toMatchObject({ status: "denied", errorCode: "permission_denied" });
    expect(redactEconomy({ title: "x", minimumEur: 3, metric: [{ source: "economic-minimum" }, { source: "date" }] })).toEqual({ title: "x", metric: [{ source: "date" }] });

    // through the runtime: with share.economy revoked the economic tool is denied and nothing economic reaches the model
    await grant("share.economy", false);
    try {
      const run = await send("#mock:economy");
      expect(run.invocations.find((entry) => entry.tool === "strategy.economy")).toMatchObject({ status: "denied" });
    } finally { await grant("share.economy", true); }
  });

  it("proposta dallo scenario: mappatura esplicita, parti non supportate dichiarate, applicazione parziale, nessun movimento effettivo", async () => {
    const paused = await goal("Da sospendere");
    const introduced = randomUUID();
    const scenario = await req("POST", "/strategic/records", { kind: "scenario", title: `Scenario strategico ${tag}`, data: { from, to,
      strategicStudy: { changes: [
        { kind: "suspend", id: paused },
        { kind: "introduce", id: introduced, entityKind: "goal", title: `Nuovo da scenario ${tag}`, targetDate: null },
        { kind: "relate", from: introduced, to: paused, relation: "consequence", detail: "Prova" },
      ], links: [] },
      economicStudy: { mode: "macro", grouping: "day", selection: { ledger: false, positions: false, accountIds: [] }, opening: 100000, reserveCents: 0,
        changes: [{ kind: "add", title: `Entrata prevista ${tag}`, direction: "income", day: from, cadence: "once", amount: 15000 }], debts: [], links: [] } } }, 201);
    const created = await req("POST", "/ai/strategic/proposals", { title: "Applica lo scenario", scenario: { id: scenario.id, version: scenario.version } }, 201);
    const proposal = created.proposal;
    expect(proposal).toMatchObject({ kind: "strategy", origin: "owner", status: "awaiting_confirmation" });
    expect(proposal.strategy.operations.map((op: Json) => op.op)).toEqual(["goal.update", "goal.create", "relation.create"]);
    expect(proposal.strategy.unsupported.join(" ")).toContain("scegli il conto");
    expect(proposal.preview[0].before).toContain("ACTIVE");
    expect(proposal.preview[0].text).toContain("PAUSED");
    const done = await confirm(proposal, { selected: [0] });
    expect(done.operation.result.strategy.skipped).toEqual([1, 2]);
    expect((await goalRow(paused)).status).toBe("PAUSED");
    expect((await pool.query("select count(*)::int as n from the_plan.goals where title=$1", [`Nuovo da scenario ${tag}`])).rows[0].n).toBe(0);

    // with an account chosen by the owner the economic addition becomes a planned flow, never an actual movement
    const account = await req("POST", "/economic/accounts", { title: `Conto sintetico ${tag}`, kind: "account" }, 201);
    const withFlow = (await req("POST", "/ai/strategic/proposals", { title: "Flusso previsto", scenario: { id: scenario.id, version: scenario.version, accountId: account.id } }, 201)).proposal;
    const flowIndex = withFlow.strategy.operations.findIndex((op: Json) => op.op === "economic.planned-flow");
    expect(flowIndex).toBeGreaterThanOrEqual(0);
    await confirm(withFlow, { selected: [flowIndex] });
    const entries = (await pool.query("select state from the_plan.economic_entries where title=$1", [`Entrata prevista ${tag}`])).rows;
    expect(entries.map((row: Json) => row.state)).toEqual(["planned"]);
    // an actual movement can never be proposed
    const actual = await app.inject({ method: "POST", url: "/ai/strategic/proposals", payload: { title: "Movimento", operations: [{ op: "economic.planned-flow",
      data: { title: "Effettivo", kind: "expense", state: "actual", cadence: "once", day: from, until: null, cents: 100, category: "x", accountId: account.id } }] } });
    expect(actual.statusCode).toBe(400);
  });

  it("una proposta derivata da una versione superata dello scenario non si applica: va rivalutata", async () => {
    const target = await goal("Scenario superato");
    const scenario = await req("POST", "/strategic/records", { kind: "scenario", title: `Scenario versione ${tag}`, data: { from, to,
      strategicStudy: { changes: [{ kind: "reschedule", id: target, targetDate: "2044-01-31" }], links: [] } } }, 201);
    const proposal = (await req("POST", "/ai/strategic/proposals", { title: "Da scenario V1", scenario: { id: scenario.id, version: scenario.version } }, 201)).proposal;
    await req("PATCH", `/strategic/records/${scenario.id}`, { version: scenario.version, title: `Scenario versione ${tag} (modificato)` });
    const stale = await confirm(proposal, {}, 409);
    expect(JSON.stringify(stale)).toContain("proposal_stale");
    expect((await req("GET", `/ai/proposals/${proposal.id}`)).status).toBe("failed");
    expect((await pool.query("select target_date from the_plan.goals where id=$1", [target])).rows[0].target_date).toBeNull();
    // a goal changed after the proposal is a conflict, not a silent overwrite
    const fresh = (await req("POST", "/ai/strategic/proposals", { title: "Da scenario V2", scenario: { id: scenario.id, version: scenario.version + 1 } }, 201)).proposal;
    await req("PATCH", `/strategic/goals/${target}`, { title: `Scenario superato ${tag} (rinominato)`, status: "ACTIVE", targetDate: null, areaIds: [], revision: fresh.strategy.operations[0].expectedRevision });
    expect(JSON.stringify(await confirm(fresh, {}, 409))).toContain("conflict");
  });

  it("Strategic Advisor locale: deterministico, rispetta le autorizzazioni locali e distingue fatti, stime e dati mancanti", async () => {
    await goal("Advisor");
    const advice = await req("GET", `/ai/strategic/advisor?mode=advisor&dimensions=strategy,time,economy&from=${from}&to=${to}`);
    expect(advice).toMatchObject({ mode: "advisor", sharedWithProvider: false, denied: [] });
    expect(advice.findings.length).toBeGreaterThan(0);
    for (const finding of advice.findings) expect(["fact", "estimate", "hypothesis", "missing"]).toContain(finding.basis);
    expect(JSON.stringify(advice)).not.toMatch(/\d+\s?%/u);
    await grant("read.economy", false);
    try {
      const limited = await req("GET", `/ai/strategic/advisor?mode=strategic-guardian&dimensions=economy,strategy&from=${from}&to=${to}`);
      expect(limited.denied.join(" ")).toContain("economia");
      expect(limited.findings.some((finding: Json) => finding.source === "Economic Intelligence")).toBe(false);
    } finally { await grant("read.economy", true); }
    await req("GET", "/ai/strategic/advisor?mode=oracle", undefined, 400);
    await req("GET", "/ai/strategic/advisor?dimensions=money", undefined, 400);
  });

  it("Guided Analysis: terzo modo dello Scenario Lab, salvata, messa in pausa e ripresa, con riferimenti versionati e conversazione esistente", async () => {
    const scenario = await req("POST", "/strategic/records", { kind: "scenario", title: `Scenario guidato ${tag}`, data: { from, to,
      economicStudy: { mode: "macro", grouping: "day", selection: { ledger: false, positions: false, accountIds: [] }, opening: 1000, reserveCents: 0, changes: [], debts: [], links: [] } } }, 201);
    const conversation: AiConversation = await req("POST", "/ai/conversations", {}, 201);
    const analysis = await req("POST", "/strategic/records", { kind: "analysis", title: `Analisi guidata ${tag}`, data: {
      question: "Conviene anticipare l'obiettivo?", mode: "advisor", perspectives: ["red-team", "mediator"], conversationId: conversation.id,
      dimensions: { time: true, economy: false, strategy: true },
      alternatives: [{ id: randomUUID(), title: "Anticipare", scenario: { id: scenario.id, version: scenario.version } }],
      information: [{ text: "Esame a giugno", kind: "fact" }, { text: "Carico +20%", kind: "hypothesis" }],
      steps: [{ key: "problem", status: "done", note: "Definito" }] } }, 201);
    expect(analysis.data.steps).toHaveLength(12);
    expect(analysis.data.phase).toBe("open");
    const paused = await req("PATCH", `/strategic/records/${analysis.id}`, { version: analysis.version, data: { ...analysis.data, phase: "paused" } });
    expect(paused.version).toBe(analysis.version + 1);
    const resumed = await req("PATCH", `/strategic/records/${analysis.id}`, { version: paused.version, data: { ...paused.data, phase: "open", steps: [...paused.data.steps.map((step: Json) => step.key === "goals" ? { ...step, status: "done" } : step)] } });
    expect(resumed.data.steps.find((step: Json) => step.key === "goals").status).toBe("done");
    expect(resumed.data.conversationId).toBe(conversation.id);
    // no dimension, missing scenario version or unknown conversation are refused
    await req("POST", "/strategic/records", { kind: "analysis", title: "x", data: { question: "q", dimensions: { time: false, economy: false, strategy: false } } }, 400);
    await req("POST", "/strategic/records", { kind: "analysis", title: "x", data: { question: "q", alternatives: [{ id: randomUUID(), title: "A", scenario: { id: scenario.id, version: 99 } }] } }, 409);
    // the model reads it as a strategic record, never as a second chat history
    const context = { pool, environment: "test" as const, permissions: new Set(permissionKeys), conversationId: null, runId: null, connectionId: null, signal: new AbortController().signal };
    const read = await invokeTool(context, "strategy.record", { id: analysis.id });
    expect((read.output?.data as Json).kind).toBe("analysis");
  });
});
