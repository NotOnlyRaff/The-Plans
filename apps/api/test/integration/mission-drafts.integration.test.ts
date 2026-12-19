import { randomUUID } from "node:crypto";
import type { FastifyInstance } from "fastify";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { AiConnection, AiConversation } from "@the-plan/contracts";
import type { AgentProposal, MissionOperation, ShownMissionDraft } from "@the-plan/contracts/proposals";
import { createApp } from "../../src/app.js";
import { MockProvider } from "../../src/ai/providers/mock.js";
import { createAiRuntime, type AiRuntime } from "../../src/ai/runtime.js";
import { MemoryVault } from "../../src/ai/vault.js";

/**
 * Sprint 08.4 · JARVIS progetta e crea missioni dalla conversazione, attraverso la stessa rotta della chat centrale.
 * Solo simulatore («[Simulatore]», nessuna AI reale) su PostgreSQL `audit` usa e getta.
 */
const url = process.env.THE_PLAN_TEST_DATABASE_URL;
const key = () => randomUUID().replaceAll("-", "");
const action = (tool: string, args: object) => `\n\`\`\`jarvis-action\n${JSON.stringify({ tool, args })}\n\`\`\`\n`;
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- risposte JSON eterogenee lette dai test
type Json = any;

function events(body: string): Json[] {
  return body.split("\n\n").filter((block) => block.includes("data: ")).map((block) => JSON.parse(block.split("\n").find((line) => line.startsWith("data: "))!.slice(6)));
}
const shown = (proposal: Pick<AgentProposal, "id" | "revision" | "hash">): ShownMissionDraft => ({ proposalId: proposal.id, revision: proposal.revision, hash: proposal.hash });
const creates = (proposal: AgentProposal) => (proposal.operations ?? []).filter((op): op is Extract<MissionOperation, { op: "create" }> => op.op === "create");
const portfolio = "Sito portfolio online";

describe.skipIf(!url)("JARVIS · bozze di missioni in conversazione (Sprint 08.4, simulatore)", () => {
  let pool: pg.Pool;
  let app: FastifyInstance;
  let runtime: AiRuntime;
  let mock: MockProvider;
  let primary: AiConnection;
  const tag = randomUUID().slice(0, 8);
  const roots: string[] = [];

  async function req(method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE", path: string, body?: object, status = 200): Promise<Json> {
    const response = await app.inject({ method, url: path, payload: body });
    expect(response.statusCode, `${method} ${path}: ${response.body}`).toBe(status);
    if (response.statusCode === 204) return null;
    return response.headers["content-type"]?.toString().includes("event-stream") ? events(response.body) : response.json();
  }
  async function connection(label: string): Promise<AiConnection> {
    const created = await req("POST", "/ai/connections", { provider: "mock", label }, 201);
    return req("PATCH", `/ai/connections/${created.id}`, { modes: { bilanciata: { model: "mock-bilanciato" } } });
  }
  const conversation = async (): Promise<AiConversation> => req("POST", "/ai/conversations", {}, 201);
  const send = (conversationId: string, content: string, drafts: ShownMissionDraft[] = [], options: { idempotencyKey?: string; connectionId?: string } = {}): Promise<Json[]> =>
    req("POST", `/ai/conversations/${conversationId}/messages`, { content, idempotencyKey: options.idempotencyKey ?? key(), connectionId: options.connectionId ?? primary.id, shownDrafts: drafts });
  const drafts = async (conversationId: string): Promise<AgentProposal[]> => (await req("GET", `/ai/proposals?conversationId=${conversationId}`)).filter((proposal: AgentProposal) => proposal.kind === "missions");
  const count = async (title: string) => (await pool.query("select count(*)::int as n from the_plan.tasks where title=$1 and deleted_at is null and status not in ('COMPLETED','CANCELLED')", [title])).rows[0].n as number;
  const reply = (list: Json[]) => list.find((event) => event.type === "done")?.message as Json;
  const retire = async () => {
    // Le missioni create dal collaudo escono dalle missioni attive (nessun duplicato fra un caso e il successivo).
    await pool.query("update the_plan.tasks set status='CANCELLED' where title=any($1::text[]) and status not in ('COMPLETED','CANCELLED') and deleted_at is null",
      [[portfolio, "Definire contenuti", "Realizzare il sito", "Verificare e pubblicare", "Realizzare il sito e verificare e pubblicare", "Costruire il sito"]]);
  };

  beforeAll(async () => {
    pool = new pg.Pool({ connectionString: url });
    expect((await pool.query("select current_database() as db")).rows[0].db).toMatch(/^audit(?:_[a-z0-9]+)?$/u);
    mock = new MockProvider();
    mock.delayMs = 1;
    runtime = createAiRuntime(pool, { vault: new MemoryVault(), mock, callbackPort: 0 });
    await runtime.ready;
    app = createApp({ pool, checkDatabase: () => pool.query("select 1"), ai: runtime });
    await pool.query("delete from the_plan.ai_agent_permissions where environment='test'");
    primary = await connection(`Bozze ${tag}`);
    await req("POST", `/ai/connections/${primary.id}/activate`);
    await retire();
  });

  afterAll(async () => {
    if (app) {
      for (const id of roots) await app.inject({ method: "PATCH", url: `/tasks/${id}`, payload: { status: "CANCELLED" } }).catch(() => undefined);
      await retire().catch(() => undefined);
      await pool.query("drop trigger if exists mission_drafts_fail on the_plan.tasks").catch(() => undefined);
      await app.close();
    }
    await pool?.end();
  });

  it("conversazione esplorativa: nessuna bozza; richiesta diretta: una bozza leggibile e nessuna missione salvata", async () => {
    const chat = await conversation();
    const explore = await send(chat.id, "Sto cercando di capire come organizzare il mio allenamento");
    expect(explore.filter((event) => event.type === "proposal")).toHaveLength(0);
    expect(reply(explore).content).toMatch(/domanda/iu);

    const before = await count(portfolio);
    const direct = await send(chat.id, "JARVIS, creami un piano per un sito portfolio");
    const [event] = direct.filter((item) => item.type === "proposal");
    expect(event.proposal).toMatchObject({ kind: "missions", status: "awaiting_confirmation", revision: 1 });
    expect(await count(portfolio)).toBe(before);
    const [draft] = await drafts(chat.id);
    expect(draft!.anchorMessageId).toBe(reply(direct).id);
    const tree = creates(draft!);
    expect(tree.map((op) => op.fields.title)).toEqual([portfolio, "Definire contenuti", "Realizzare il sito", "Verificare e pubblicare"]);
    expect(tree[0]).toMatchObject({ areaAssumed: true, fields: { areaId: "lavoro" } });
    // Il controllo minuto vive nella checklist della pubblicazione, non come sotto-missione.
    expect(tree[3]!.checklist).toContain("Controllare il modulo contatti");
    // Le bozze della chat arrivano al modello come dati, insieme alle regole di progettazione.
    expect(String(mock.bodies.at(-1)!.instructions)).toContain("PROGETTARE MISSIONI IN CONVERSAZIONE");
  });

  // Sprint 09.0 · il collaudo browser della Consolle usa una risposta lunga che termina con una vera bozza del planner.
  it("«#mock:long» davanti a una richiesta di piano: risposta lunga leggibile e la stessa bozza, senza blocco d'azione visibile", async () => {
    const chat = await conversation();
    const events = await send(chat.id, "#mock:long Creami un piano per un sito portfolio");
    const [event] = events.filter((item) => item.type === "proposal");
    expect(event.proposal).toMatchObject({ kind: "missions", status: "awaiting_confirmation", revision: 1 });
    const text = String(reply(events).content);
    expect(text.length).toBeGreaterThan(3000);
    expect(text).toContain("- secondo punto da verificare");
    expect(text).not.toContain("jarvis-action");
    expect(creates((await drafts(chat.id))[0]!).map((op) => op.fields.title)).toEqual([portfolio, "Definire contenuti", "Realizzare il sito", "Verificare e pubblicare"]);
    await retire();
  });

  it("due revisioni a parole: una sola bozza confermabile, gli elementi tolti restano esclusi dopo una rilettura", async () => {
    const chat = await conversation();
    await send(chat.id, "creami un piano per un sito portfolio");
    const [first] = await drafts(chat.id);
    const merged = await send(chat.id, "Unisci le ultime due", [shown(first!)]);
    const mergedEvent = merged.find((event) => event.type === "proposal");
    expect(mergedEvent.proposal).toMatchObject({ id: first!.id, revision: 2 });
    expect(mergedEvent.change.summary).toBe("Unite «Realizzare il sito» e «Verificare e pubblicare»");
    // Il modello ha ricevuto la bozza corrente come dati e ha aggiornato quella, non una nuova.
    expect(String(mock.bodies.at(-1)!.instructions)).toContain(`"draftId":"${first!.id}","revision":1`);
    const ready = await send(chat.id, "I contenuti sono già pronti", [shown(mergedEvent.proposal)]);
    expect(ready.find((event) => event.type === "proposal").proposal).toMatchObject({ id: first!.id, revision: 3 });
    // Rilettura come dopo un refresh: una sola bozza, alla revisione 3, senza le parti tolte.
    const list = await drafts(chat.id);
    expect(list.filter((proposal) => proposal.status === "awaiting_confirmation")).toHaveLength(1);
    const current = list[0]!;
    expect(current.revision).toBe(3);
    expect(creates(current).map((op) => op.fields.title)).toEqual([portfolio, "Realizzare il sito e verificare e pubblicare"]);
    // La checklist della parte unita è conservata, la dipendenza verso la parte tolta non resta appesa.
    expect(creates(current)[1]!.checklist).toContain("Controllare il modulo contatti");
    expect((current.operations ?? []).some((op) => op.op === "addDependency")).toBe(false);
    expect(current.anchorMessageId).toBe(reply(ready).id);
    await req("POST", `/ai/proposals/${current.id}/reject`, { revision: current.revision });
  });

  it("negazioni, citazioni, ipotesi, revisione vecchia e «cambia e poi crea» non salvano missioni", async () => {
    const chat = await conversation();
    await send(chat.id, "creami un piano per un sito portfolio");
    let [draft] = await drafts(chat.id);
    const before = await count(portfolio);
    for (const text of ["non creare le missioni", "se ti dicessi crea le missioni?", "«crea le missioni»", "> crea le missioni"]) {
      const result = await send(chat.id, text, [shown(draft!)]);
      expect(result.some((event) => event.type === "proposal" && event.result), text).toBe(false);
      expect(await count(portfolio), text).toBe(before);
    }
    // «cambia la seconda e poi crea tutto»: prima la versione modificata, nessuna creazione.
    const changed = await send(chat.id, "cambia la seconda in Costruire il sito e poi crea tutto", [shown(draft!)]);
    expect(changed.find((event) => event.type === "proposal").proposal.revision).toBe(2);
    expect(reply(changed).content).toMatch(/crea le missioni/u);
    expect(await count(portfolio)).toBe(before);
    // Revisione vecchia (un'altra finestra l'ha aggiornata): nessuna applicazione, si presenta la revisione corrente.
    const stale = await send(chat.id, "crea le missioni", [shown(draft!)]);
    expect(reply(stale).content).toMatch(/revisione 2.*non ho creato nulla/u);
    expect(reply(stale).model).toBeNull();
    expect(await count(portfolio)).toBe(before);
    [draft] = await drafts(chat.id);
    expect(draft!.status).toBe("awaiting_confirmation");
    // Nessuna bozza mostrata (testo importato, ripresa): nessuna applicazione.
    const unseen = await send(chat.id, "crea le missioni");
    expect(reply(unseen).content).toMatch(/guarda la bozza/u);
    expect(await count(portfolio)).toBe(before);
    await req("POST", `/ai/proposals/${draft!.id}/reject`, { revision: draft!.revision });
    // Dopo lo scarto la frase non riporta in vita la bozza: si dice perché, senza modello e senza scritture.
    const discarded = await send(chat.id, "crea le missioni");
    expect(reply(discarded).content).toMatch(/è stata scartata: non ho creato nulla/u);
    expect(reply(discarded).model).toBeNull();
    expect(await count(portfolio)).toBe(before);
    // Un rifiuto lascia libera la conversazione.
    expect(reply(await send(chat.id, "Parliamo d'altro: come sto andando?")).status).toBe("completed");
  });

  it("«crea le missioni» salva esattamente l'ultima versione mostrata; ripetizioni, pulsante e seconda finestra danno lo stesso esito", async () => {
    const chat = await conversation();
    await send(chat.id, "creami un piano per un sito portfolio");
    let [draft] = await drafts(chat.id);
    const ready = await send(chat.id, "i contenuti sono già pronti", [shown(draft!)]);
    [draft] = await drafts(chat.id);
    expect(draft!.revision).toBe(2);
    const idempotencyKey = key();
    const confirmed = await send(chat.id, "Ok, crea le missioni", [shown(draft!)], { idempotencyKey });
    const done = reply(confirmed);
    expect(done.content).toBe(`Creata «${portfolio}» con 2 sotto-missioni in Lavoro.`);
    expect(done.model).toBeNull();
    const event = confirmed.find((item) => item.type === "proposal");
    expect(event.proposal.status).toBe("applied");
    const result = event.result;
    const rootId = result.refs.$sito as string;
    roots.push(rootId);
    // Gerarchia, mondo e proprietà corrette, esattamente come nella revisione 2.
    const rows = (await pool.query("select id,title,parent_id,area_id,priority,estimated_minutes,description from the_plan.tasks where id=any($1::uuid[]) order by created_at", [result.created])).rows;
    expect(rows.map((row) => row.title)).toEqual([portfolio, "Realizzare il sito", "Verificare e pubblicare"]);
    expect(rows.every((row) => row.area_id === "lavoro")).toBe(true);
    expect(rows.slice(1).every((row) => row.parent_id === rootId)).toBe(true);
    expect(rows.find((row) => row.title === "Realizzare il sito")).toMatchObject({ estimated_minutes: 480, priority: "MEDIUM" });
    expect(await count("Definire contenuti")).toBe(0);
    const checklist = (await pool.query("select text from the_plan.task_checklist_items where task_id=$1 order by sort_order", [result.refs.$pubblica])).rows.map((row) => row.text);
    expect(checklist).toEqual(["Controllare il modulo contatti", "Provare il sito su telefono", "Collegare il dominio"]);
    expect((await pool.query("select count(*)::int as n from the_plan.task_dependencies where task_id=$1 and dependency_id=$2", [result.refs.$pubblica, result.refs.$realizza])).rows[0].n).toBe(1);
    // L'albero è quello aperto dal Reattore e dal mondo: stessi ID nel dettaglio e nella lista dell'area.
    const detail = await req("GET", `/tasks/${rootId}`);
    expect(detail.children.map((child: Json) => child.id).sort()).toEqual([result.refs.$realizza, result.refs.$pubblica].sort());
    const area = await req("GET", "/tasks?areaId=lavoro&limit=500");
    expect(area.some((task: Json) => task.id === rootId)).toBe(true);
    // La bozza si ancora alla risposta «Creata».
    const [applied] = await drafts(chat.id);
    expect(applied).toMatchObject({ status: "applied", anchorMessageId: done.id });
    void ready;

    // Stesso invio ripetuto (rete persa dopo il commit): ripresa, nessuna seconda applicazione.
    const again = await send(chat.id, "Ok, crea le missioni", [shown(draft!)], { idempotencyKey });
    expect(again[0]).toMatchObject({ type: "accepted", replayed: true });
    // Seconda finestra con un nuovo messaggio e il pulsante con un'altra chiave: stesso esito, un solo albero.
    const second = await send(chat.id, "crea le missioni", [shown(draft!)]);
    expect(reply(second).content).toMatch(/Era già stata creata/u);
    expect(second.find((item) => item.type === "proposal").result.operationId).toBe(result.operationId);
    // Dopo la creazione la scheda non è più fra le bozze mostrate: la stessa frase ripete l'esito, non crea né chiede un piano.
    const unseen = await send(chat.id, "crea le missioni");
    expect(reply(unseen).content).toMatch(/Era già stata creata/u);
    const button = await req("POST", `/ai/proposals/${draft!.id}/confirm`, { revision: draft!.revision, hash: draft!.hash, confirmationKey: key() }, 409);
    expect(button).toMatchObject({ code: "already_applied", operation: { id: result.operationId } });
    expect(await count(portfolio)).toBe(1);
    // Le chiavi della chat sono riservate: il client non può fingere una conferma scritta.
    expect((await req("POST", `/ai/proposals/${draft!.id}/confirm`, { revision: draft!.revision, hash: draft!.hash, confirmationKey: `chat-${key()}` }, 400)).code).toBe("invalid_confirmation");
    await retire();
  });

  it("pulsante e frase nello stesso istante: un solo albero", async () => {
    const chat = await conversation();
    await send(chat.id, "creami un piano per un sito portfolio");
    const [draft] = await drafts(chat.id);
    const [byButton, byText] = await Promise.all([
      app.inject({ method: "POST", url: `/ai/proposals/${draft!.id}/confirm`, payload: { revision: draft!.revision, hash: draft!.hash, confirmationKey: key() } }),
      app.inject({ method: "POST", url: `/ai/conversations/${chat.id}/messages`, payload: { content: "crea le missioni", idempotencyKey: key(), connectionId: primary.id, shownDrafts: [shown(draft!)] } }),
    ]);
    const textEvents = events(byText.body);
    const textResult = textEvents.find((event) => event.type === "proposal");
    expect(textResult?.result, JSON.stringify(textEvents.find((event) => event.type === "done")?.message?.content) + byButton.body.slice(0, 300)).toBeTruthy();
    const operationId = byButton.statusCode === 200 ? byButton.json().operation.id : byButton.json().operation.id;
    expect([200, 409]).toContain(byButton.statusCode);
    expect(textResult.result.operationId).toBe(operationId);
    expect(await count(portfolio)).toBe(1);
    expect((await req("GET", `/ai/operations?proposalId=${draft!.id}`)).filter((op: Json) => op.status === "applied")).toHaveLength(1);
    await retire();
  });

  it("bozza di un'altra conversazione o di un altro account: nessuna applicazione", async () => {
    const chat = await conversation();
    await send(chat.id, "creami un piano per un sito portfolio");
    const [draft] = await drafts(chat.id);
    const other = await connection(`Altro account ${tag}`);
    await req("POST", `/ai/connections/${other.id}/activate`);
    const elsewhere = await conversation();
    const result = await send(elsewhere.id, "crea le missioni", [shown(draft!)], { connectionId: other.id });
    expect(result.some((event) => event.type === "proposal" && event.result)).toBe(false);
    expect(await count(portfolio)).toBe(0);
    await req("POST", `/ai/connections/${primary.id}/activate`);
    expect((await req("GET", `/ai/proposals/${draft!.id}`)).status).toBe("awaiting_confirmation");
    await req("POST", `/ai/proposals/${draft!.id}/reject`, { revision: draft!.revision });
  });

  it("guasto a metà applicazione: nessun albero parziale, la bozza resta recuperabile", async () => {
    const chat = await conversation();
    const title = `Piano guasto ${tag}`;
    mock.script.push(`Ecco la bozza.${action("proposals.missions", { title, rationale: "", operations: [
      { op: "create", ref: "$p", fields: { title } },
      { op: "create", ref: "$a", parentRef: "$p", fields: { title: `Primo ${tag}` } },
      { op: "create", ref: "$b", parentRef: "$p", fields: { title: `Rompe ${tag}` } },
    ] })}`);
    await send(chat.id, "prepara la bozza");
    const [draft] = await drafts(chat.id);
    // Guasto iniettato solo nel database di collaudo, dopo la bozza: la terza scrittura fallisce.
    await pool.query(`create or replace function the_plan.mission_drafts_fail() returns trigger language plpgsql as $$
      begin if new.title = '${`Rompe ${tag}`}' then raise exception 'guasto iniettato'; end if; return new; end $$`);
    await pool.query("create trigger mission_drafts_fail before insert on the_plan.tasks for each row execute function the_plan.mission_drafts_fail()");
    const failed = await send(chat.id, "crea le missioni", [shown(draft!)]);
    expect(reply(failed).content).toMatch(/^Non ho creato nulla/u);
    expect(await count(title)).toBe(0);
    expect(await count(`Primo ${tag}`)).toBe(0);
    const recoverable: AgentProposal = await req("GET", `/ai/proposals/${draft!.id}`);
    expect(recoverable.status).toBe("awaiting_confirmation");
    expect(recoverable.error?.message).toMatch(/bozza resta disponibile/u);
    await pool.query("drop trigger mission_drafts_fail on the_plan.tasks");
    const retried = await send(chat.id, "crea le missioni", [shown(recoverable)]);
    const result = retried.find((event) => event.type === "proposal").result;
    roots.push(result.refs.$p);
    expect(await count(title)).toBe(1);
    expect(await count(`Rompe ${tag}`)).toBe(1);
  });
});
