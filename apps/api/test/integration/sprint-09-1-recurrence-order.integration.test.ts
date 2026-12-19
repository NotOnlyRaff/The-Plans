import { randomUUID } from "node:crypto";
import type { FastifyInstance } from "fastify";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { AiConnection, AiConversation, RecurrenceOccurrence, TaskDetail, TaskSummary } from "@the-plan/contracts";
import type { AgentProposal, ShownMissionDraft } from "@the-plan/contracts/proposals";
import { createApp } from "../../src/app.js";
import { createMissionProposal } from "../../src/ai/agency/proposals.js";
import { MockProvider } from "../../src/ai/providers/mock.js";
import { createAiRuntime, type AiRuntime } from "../../src/ai/runtime.js";
import { MemoryVault } from "../../src/ai/vault.js";

/**
 * Sprint 09.1 · Missioni ricorrenti, date, storico, ordine delle sottomissioni e bozze ricorrenti di JARVIS.
 * Verifica tutti gli 11 scenari della matrice di collaudo su PostgreSQL `audit` isolato.
 */
const url = process.env.THE_PLAN_TEST_DATABASE_URL;
const key = () => randomUUID().replaceAll("-", "");
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- risposte JSON eterogenee lette dai test
type Json = any;

function events(body: string): Json[] {
  return body
    .split("\n\n")
    .filter((block) => block.includes("data: "))
    .map((block) => JSON.parse(block.split("\n").find((line) => line.startsWith("data: "))!.slice(6)));
}
const shown = (proposal: Pick<AgentProposal, "id" | "revision" | "hash">): ShownMissionDraft => ({
  proposalId: proposal.id,
  revision: proposal.revision,
  hash: proposal.hash,
});

describe.skipIf(!url)("Sprint 09.1 · Ricorrenze per seduta, storico, riordino figlie e JARVIS", () => {
  let pool: pg.Pool;
  let app: FastifyInstance;
  let runtime: AiRuntime;
  let mock: MockProvider;
  let primary: AiConnection;
  const createdTaskIds: string[] = [];

  async function req(method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE", path: string, body?: object, status = 200): Promise<Json> {
    const response = await app.inject({ method, url: path, payload: body });
    expect(response.statusCode, `${method} ${path}: ${response.body}`).toBe(status);
    if (response.statusCode === 204) return null;
    return response.headers["content-type"]?.toString().includes("event-stream") ? events(response.body) : response.json();
  }

  async function createTask(payload: object): Promise<TaskSummary> {
    const task = await req("POST", "/tasks", payload, 201);
    createdTaskIds.push(task.id);
    return task;
  }

  beforeAll(async () => {
    pool = new pg.Pool({ connectionString: url });
    expect((await pool.query("select current_database() as db")).rows[0].db).toMatch(/^audit(?:_[a-z0-9]+)?$/u);
    mock = new MockProvider();
    mock.delayMs = 1;
    runtime = createAiRuntime(pool, { vault: new MemoryVault(), mock, callbackPort: 0 });
    await runtime.ready;
    app = createApp({ pool, checkDatabase: () => pool.query("select 1"), ai: runtime });
    await pool.query("delete from the_plan.ai_agent_permissions where environment='test'");
    const conn = await req("POST", "/ai/connections", { provider: "mock", label: `S091 ${randomUUID().slice(0, 6)}` }, 201);
    primary = await req("PATCH", `/ai/connections/${conn.id}`, { modes: { bilanciata: { model: "mock-bilanciato" } } });
    await req("POST", `/ai/connections/${primary.id}/activate`);
  });

  afterAll(async () => {
    if (app) {
      for (const id of createdTaskIds) {
        await app.inject({ method: "PATCH", url: `/tasks/${id}`, payload: { status: "CANCELLED" } }).catch(() => undefined);
      }
      await app.close();
    }
    await pool?.end();
  });

  it("1. Serie canonica Lun/Mer/Ven 2026-12-21 → 2027-01-10 genera esattamente 9 date (mai il 10 gen) e gestisce cambio anno e ora legale", async () => {
    const parent = await createTask({ title: "Serie canonica 9 date", areaId: "allenamento-fisico", priority: "CRITICAL" });
    const step1 = await createTask({ title: "Passo A", parentId: parent.id, areaId: "allenamento-fisico" });
    const step2 = await createTask({ title: "Passo B", parentId: parent.id, areaId: "allenamento-fisico" });

    const rule = {
      kind: "weekly",
      anchorDate: "2026-12-21",
      interval: 1,
      weekdays: [1, 3, 5],
      endDate: "2027-01-10",
    };

    const preview = await req("POST", `/tasks/${parent.id}/recurrence/preview`, { rule });
    expect(preview.totalCount).toBe(9);
    expect(preview.firstDate).toBe("2026-12-21");
    expect(preview.lastDate).toBe("2027-01-08");
    expect(preview.dates).toEqual([
      "2026-12-21", "2026-12-23", "2026-12-25",
      "2026-12-28", "2026-12-30", "2027-01-01",
      "2027-01-04", "2027-01-06", "2027-01-08",
    ]);

    await req("PUT", `/tasks/${parent.id}/recurrence`, { rule });
    const { occurrences } = await req("GET", `/tasks/${parent.id}/occurrences?from=2026-12-21&to=2027-01-15`);
    expect(occurrences.map((o: RecurrenceOccurrence) => o.scheduledDate)).toEqual(preview.dates);
    expect(occurrences.some((o: RecurrenceOccurrence) => o.scheduledDate === "2027-01-10")).toBe(false);

    // Le figlie non ereditano mai il termine della serie come scadenza automatica
    const detail1: TaskDetail = await req("GET", `/tasks/${step1.id}`);
    const detail2: TaskDetail = await req("GET", `/tasks/${step2.id}`);
    expect(detail1.dueOn).toBeNull();
    expect(detail2.dueOn).toBeNull();

    // Passaggio di ora legale Europe/Rome (28 marzo 2027): le date civili restano esatte
    const dstTask = await createTask({ title: "Serie ora legale", areaId: "allenamento-fisico" });
    await req("PUT", `/tasks/${dstTask.id}/recurrence`, {
      rule: { kind: "daily", anchorDate: "2027-03-27", interval: 1, endDate: "2027-03-30" },
    });
    const dstOcc = await req("GET", `/tasks/${dstTask.id}/occurrences?from=2027-03-27&to=2027-03-30`);
    expect(dstOcc.occurrences.map((o: RecurrenceOccurrence) => o.scheduledDate)).toEqual([
      "2027-03-27", "2027-03-28", "2027-03-29", "2027-03-30",
    ]);
  });

  it("2–5 & 7. Indipendenza tra sedute, parziale 3/7, storico immutabile all'aggiunta dell'8° passo, mancata + Ripianifica, collisione e 100%", async () => {
    const parent = await createTask({ title: "Circuito 7 passi", areaId: "allenamento-fisico", autoCompleteChildren: false });
    const steps: TaskSummary[] = [];
    for (let i = 1; i <= 7; i++) {
      steps.push(await createTask({ title: `Esercizio ${i}`, parentId: parent.id, areaId: "allenamento-fisico" }));
    }
    await req("PUT", `/tasks/${parent.id}/recurrence`, {
      rule: { kind: "weekly", anchorDate: "2026-12-21", interval: 1, weekdays: [1, 3, 5], endDate: "2027-01-10" },
    });

    // Scenario 2: completo tutti i 7 passi di lunedì 21 → al 100% resta pending in attesa della spunta finale (autoCompleteChildren=false)
    for (const step of steps) {
      await req("PATCH", `/tasks/${parent.id}/occurrences/2026-12-21/steps/${step.id}`, { completed: true });
    }
    let list = (await req("GET", `/tasks/${parent.id}/occurrences?from=2026-12-21&to=2026-12-31&asOf=2026-12-21`)).occurrences as RecurrenceOccurrence[];
    let mon = list.find((o) => o.key === "2026-12-21")!;
    let wed = list.find((o) => o.key === "2026-12-23")!;
    expect(mon.completedStepCount).toBe(7);
    expect(mon.stepCount).toBe(7);
    expect(mon.status).toBe("pending");
    expect(wed.completedStepCount).toBe(0);

    // Conferma manuale della seduta di lunedì 21 → mercoledì 23 resta a 0%
    await req("PATCH", `/tasks/${parent.id}/occurrences/2026-12-21`, { status: "completed", expectedVersion: mon.version });

    // Scenario 3: su mercoledì 23 completo solo 3 passi su 7 → Parziale · 3/7; venerdì 25 resta 0/7
    for (const step of steps.slice(0, 3)) {
      await req("PATCH", `/tasks/${parent.id}/occurrences/2026-12-23/steps/${step.id}`, { completed: true });
    }

    // Scenario 7: giovedì 24 aggiungo un 8° passo alla serie → lo storico di mercoledì 23 DEVE restare 3/7!
    await createTask({ title: "Esercizio 8 nuovo", parentId: parent.id, areaId: "allenamento-fisico" });

    list = (await req("GET", `/tasks/${parent.id}/occurrences?from=2026-12-21&to=2026-12-31&asOf=2026-12-26&includeMoved=true`)).occurrences as RecurrenceOccurrence[];
    mon = list.find((o) => o.key === "2026-12-21")!;
    wed = list.find((o) => o.key === "2026-12-23")!;
    const fri = list.find((o) => o.key === "2026-12-25")!;
    const nextMon = list.find((o) => o.key === "2026-12-28")!;

    expect(mon.status).toBe("completed");
    expect(mon.stepCount).toBe(7);
    expect(wed.sessionState).toBe("partial");
    expect(wed.completedStepCount).toBe(3);
    expect(wed.stepCount).toBe(7); // Immutato nonostante l'8° passo aggiunto dopo!
    expect(fri.sessionState).toBe("missed"); // Prevista e non svolta
    expect(fri.completedStepCount).toBe(0);
    expect(nextMon.stepCount).toBe(8); // Le sedute future includono l'8° passo!

    // Scenario 4: Collisione sullo spostamento verso una data già occupata (28 dic) → 409 OCCURRENCE_COLLISION
    const collision = await req("PATCH", `/tasks/${parent.id}/occurrences/2026-12-25`, {
      scheduledDate: "2026-12-28",
      reschedule: true,
    }, 409);
    expect(collision.code).toBe("OCCURRENCE_COLLISION");

    // Fuori periodo della serie con allowOutsideRange=false → 409 OUTSIDE_SERIES
    const outside = await req("PATCH", `/tasks/${parent.id}/occurrences/2026-12-25`, {
      scheduledDate: "2027-01-15",
      allowOutsideRange: false,
    }, 409);
    expect(outside.code).toBe("OUTSIDE_SERIES");

    // Ripianifica deliberata di venerdì 25 al sabato 26 → conserva data originaria e nuova data, poi completa senza duplicati
    const rescheduled = await req("PATCH", `/tasks/${parent.id}/occurrences/2026-12-25`, {
      scheduledDate: "2026-12-26",
      reschedule: true,
    });
    expect(rescheduled.occurrence.originalDate).toBe("2026-12-25");
    expect(rescheduled.occurrence.scheduledDate).toBe("2026-12-26");
    expect(rescheduled.occurrence.isRescheduled).toBe(true);
    expect(rescheduled.occurrence.rescheduledAt).toBeTruthy();

    await req("PATCH", `/tasks/${parent.id}/occurrences/2026-12-25`, { status: "completed", expectedVersion: rescheduled.occurrence.version });
    const afterRecovery = (await req("GET", `/tasks/${parent.id}/occurrences?from=2026-12-21&to=2026-12-31&includeMoved=true`)).occurrences as RecurrenceOccurrence[];
    expect(afterRecovery.filter((o) => o.key === "2026-12-25")).toHaveLength(1);
    expect(afterRecovery.find((o) => o.key === "2026-12-25")!.status).toBe("completed");

    // Scenario 5b: con autoCompleteChildren=true completa automaticamente SOLO la singola seduta al 100%, mai le future né il padre globale
    const autoParent = await createTask({ title: "Serie auto-complete", areaId: "allenamento-fisico", autoCompleteChildren: true });
    const a1 = await createTask({ title: "Auto 1", parentId: autoParent.id });
    const a2 = await createTask({ title: "Auto 2", parentId: autoParent.id });
    await req("PUT", `/tasks/${autoParent.id}/recurrence`, {
      rule: { kind: "weekly", anchorDate: "2026-12-21", interval: 1, weekdays: [1, 3], endDate: "2026-12-30" },
    });
    await req("PATCH", `/tasks/${autoParent.id}/occurrences/2026-12-21/steps/${a1.id}`, { completed: true });
    const autoDone = await req("PATCH", `/tasks/${autoParent.id}/occurrences/2026-12-21/steps/${a2.id}`, { completed: true });
    expect(autoDone.occurrence.status).toBe("completed");
    const autoList = (await req("GET", `/tasks/${autoParent.id}/occurrences?from=2026-12-21&to=2026-12-30`)).occurrences as RecurrenceOccurrence[];
    expect(autoList.find((o) => o.key === "2026-12-23")!.status).toBe("pending");
    const parentAfter: TaskDetail = await req("GET", `/tasks/${autoParent.id}`);
    expect(parentAfter.status).toBe("TODO");
  });

  it("6. Modifica della serie da una data in poi (effectiveFrom) conserva date e completamenti passati", async () => {
    const parent = await createTask({ title: "Serie cambio metà percorso", areaId: "allenamento-fisico" });
    const initial = await req("PUT", `/tasks/${parent.id}/recurrence`, {
      rule: { kind: "weekly", anchorDate: "2026-12-21", interval: 1, weekdays: [1, 3, 5], endDate: "2027-01-10" },
    });
    await req("PATCH", `/tasks/${parent.id}/occurrences/2026-12-21`, { status: "completed" });
    await req("PUT", `/tasks/${parent.id}/recurrence`, {
      rule: { kind: "weekly", anchorDate: "2026-12-21", interval: 1, weekdays: [2, 4], endDate: "2027-01-10" },
      effectiveFrom: "2027-01-04",
      expectedVersion: initial.version,
    });
    const { occurrences } = await req("GET", `/tasks/${parent.id}/occurrences?from=2026-12-21&to=2027-01-10`);
    const dates = occurrences.map((o: RecurrenceOccurrence) => o.scheduledDate);
    expect(dates).toEqual([
      "2026-12-21", "2026-12-23", "2026-12-25", "2026-12-28", "2026-12-30", "2027-01-01",
      "2027-01-05", "2027-01-07",
    ]);
    expect(occurrences.find((o: RecurrenceOccurrence) => o.key === "2026-12-21").status).toBe("completed");
  });

  it("7b. Le sedute passate nate senza passi non ereditano i passi aggiunti dopo e conservano la propria identità", async () => {
    const parent = await createTask({ title: "Serie nata senza passi", areaId: "allenamento-fisico" });
    await req("PUT", `/tasks/${parent.id}/recurrence`, {
      rule: { kind: "weekly", anchorDate: "2026-12-03", interval: 1, weekdays: [4], endDate: "2026-12-31" },
    });
    const path = `/tasks/${parent.id}/occurrences`;
    const read = async () => {
      const { occurrences } = await req("GET", `${path}?from=2026-12-03&to=2026-12-31&asOf=2026-12-19&includeMoved=true`);
      return Object.fromEntries(occurrences.map((o: RecurrenceOccurrence) => [o.key, `${o.completedStepCount}/${o.stepCount}`]));
    };
    await req("PATCH", `${path}/2026-12-03`, { status: "completed" });
    expect(await read()).toEqual({ "2026-12-03": "0/0", "2026-12-10": "0/0", "2026-12-17": "0/0", "2026-12-24": "0/0", "2026-12-31": "0/0" });

    const step = await createTask({ title: "Passo aggiunto oggi 1", parentId: parent.id });
    await createTask({ title: "Passo aggiunto oggi 2", parentId: parent.id });
    expect(await read()).toEqual({ "2026-12-03": "0/0", "2026-12-10": "0/0", "2026-12-17": "0/0", "2026-12-24": "0/2", "2026-12-31": "0/2" });
    await req("PATCH", `${path}/2026-12-10/steps/${step.id}`, { completed: true }, 404);

    // Ripianificata dopo l'aggiunta: stessa chiave, stessa data originaria, ancora senza passi.
    const { occurrence } = await req("PATCH", `${path}/2026-12-17`, { scheduledDate: "2026-12-20", reschedule: true });
    expect(occurrence).toMatchObject({ key: "2026-12-17", originalDate: "2026-12-17", scheduledDate: "2026-12-20", stepCount: 0 });
    expect((await read())["2026-12-17"]).toBe("0/0");
  });

  it("8. Riordino delle sottomissioni: 4° → 2°, figlie completate restano al loro posto, sottoinsieme filtrato e conflitto 409", async () => {
    const parent = await createTask({ title: "Missione 5 passi", areaId: "lavoro" });
    const c1 = await createTask({ title: "Passo 1", parentId: parent.id, areaId: "lavoro", priority: "HIGH", dueOn: "2027-01-20" });
    const c2 = await createTask({ title: "Passo 2", parentId: parent.id, areaId: "lavoro", priority: "LOW" });
    const c3 = await createTask({ title: "Passo 3 (completato)", parentId: parent.id, areaId: "lavoro" });
    const c4 = await createTask({ title: "Passo 4", parentId: parent.id, areaId: "lavoro", priority: "CRITICAL" });
    const c5 = await createTask({ title: "Passo 5", parentId: parent.id, areaId: "lavoro" });

    // Completa il passo 3: deve restare al suo posto dopo il riordino
    await req("PATCH", `/tasks/${c3.id}`, { status: "COMPLETED", version: c3.version });

    const before: TaskDetail = await req("GET", `/tasks/${parent.id}`);
    expect(before.children.map((c) => c.id)).toEqual([c1.id, c2.id, c3.id, c4.id, c5.id]);
    const token1 = before.childrenOrderToken!;
    expect(token1).toBeTruthy();

    // Porta il 4° al 2° posto (prima di c2)
    const moved = await req("PUT", `/tasks/${parent.id}/children/order`, {
      move: { taskId: c4.id, beforeId: c2.id },
      expectedOrderToken: token1,
    });
    expect(moved.children.map((c: TaskSummary) => c.id)).toEqual([c1.id, c4.id, c2.id, c3.id, c5.id]);

    // Conflitto concorrente usando il vecchio token1 → 409 VERSION
    const stale = await req("PUT", `/tasks/${parent.id}/children/order`, {
      move: { taskId: c5.id, direction: "up" },
      expectedOrderToken: token1,
    }, 409);
    expect(stale.code).toBe("VERSION");

    // Sottoinsieme filtrato (es. solo le 4 figlie attive, escludendo c3 completata): c3 resta alla posizione indice 3!
    const partial = await req("PUT", `/tasks/${parent.id}/children/order`, {
      orderedIds: [c5.id, c1.id, c4.id, c2.id],
      expectedOrderToken: moved.childrenOrderToken,
    });
    expect(partial.children.map((c: TaskSummary) => c.id)).toEqual([c5.id, c1.id, c4.id, c3.id, c2.id]);

    // Verifica integrità: ID, parentId, status, priority, dueOn intatti dopo reload
    const after: TaskDetail = await req("GET", `/tasks/${parent.id}`);
    expect(after.children.map((c) => c.id)).toEqual([c5.id, c1.id, c4.id, c3.id, c2.id]);
    const afterC1 = after.children.find((c) => c.id === c1.id)!;
    const afterC3 = after.children.find((c) => c.id === c3.id)!;
    expect(afterC1.priority).toBe("HIGH");
    expect(afterC1.dueOn).toBe("2027-01-20");
    expect(afterC1.parentId).toBe(parent.id);
    expect(afterC3.status).toBe("COMPLETED");
  });

  it("9–10. JARVIS: bozza ricorrente 9 date, revisione Ven→Sab, blocco modifica+conferma, conferma idempotente, modifiche post-creazione e rollback atomico", async () => {
    // Il simulatore cerca «questa missione» e «la seduta» fra tutte quelle aperte: nella suite completa altri file ne lasciano nel database di prova.
    await pool.query("update the_plan.tasks set status='CANCELLED', completed_at=null where status not in ('COMPLETED','CANCELLED')");
    createdTaskIds.length = 0;

    const conv: AiConversation = await req("POST", "/ai/conversations", {}, 201);
    const send = (content: string, shownDrafts: ShownMissionDraft[] = [], idempotencyKey = key()) =>
      req("POST", `/ai/conversations/${conv.id}/messages`, {
        content,
        idempotencyKey,
        connectionId: primary.id,
        shownDrafts,
      });

    // 1. Richiesta principale di Raffaele
    await send("Preparami in THE BODY una missione di priorità massima il lunedì, mercoledì e venerdì dal 21 dicembre 2026 al 10 gennaio 2027. Usa questi tre passi di prova. Voglio completare ogni giornata separatamente.");
    const list1: AgentProposal[] = await req("GET", `/ai/proposals?conversationId=${conv.id}`);
    expect(list1).toHaveLength(1);
    const draft1 = list1[0]!;
    expect(draft1.status).toBe("awaiting_confirmation");
    expect(draft1.preview.some((line) => line.entity === "recurrence" && line.text.includes("9 sedute"))).toBe(true);

    // 2. Modifica + conferma nella stessa frase → aggiorna la STESSA bozza (revision 2) e NON crea nulla!
    await send("Cambia il venerdì in sabato e crea le missioni", [shown(draft1)]);
    const list2: AgentProposal[] = await req("GET", `/ai/proposals?conversationId=${conv.id}`);
    expect(list2).toHaveLength(1);
    const draft2 = list2[0]!;
    expect(draft2.id).toBe(draft1.id);
    expect(draft2.revision).toBe(2);
    expect(draft2.status).toBe("awaiting_confirmation");
    const setRecOp = draft2.operations?.find((op) => op.op === "setRecurrence");
    expect(setRecOp && setRecOp.op === "setRecurrence" ? setRecOp.rule.weekdays : null).toEqual([1, 3, 6]);

    // 3. Conferma esplicita con la revisione 2 vista dall'utente
    const confirmEvents = await send("Crea le missioni", [shown(draft2)]);
    expect(confirmEvents.some((e: Json) => e.type === "done")).toBe(true);
    const applied: AgentProposal = await req("GET", `/ai/proposals/${draft2.id}`);
    expect(applied.status).toBe("applied");
    const rootId = applied.result!.refs.$serie!;
    createdTaskIds.push(rootId);

    // Doppio invio idempotente: nessuna seconda copia!
    await send("Crea le missioni", [shown(draft2)]);
    const dupCheck = await pool.query("select count(*)::int as n from the_plan.tasks where title=$1 and deleted_at is null and status <> 'CANCELLED'", [draft2.title]);
    expect(dupCheck.rows[0].n).toBe(1);

    // Verifica reale su PostgreSQL: regola salvata + 9 occorrenze con Sabato al posto di Venerdì
    const savedRule = await req("GET", `/tasks/${rootId}/recurrence`);
    expect(savedRule.rule.weekdays).toEqual([1, 3, 6]);
    const savedOcc = await req("GET", `/tasks/${rootId}/occurrences?from=2026-12-21&to=2027-01-10`);
    expect(savedOcc.occurrences).toHaveLength(9);
    expect(savedOcc.occurrences[2].scheduledDate).toBe("2026-12-26"); // Sabato!

    // 4. Post-creazione: "Sposta solo la seduta del 26 dicembre al 27" (precedente al 4 gennaio)
    await send("Sposta solo la seduta del 26 dicembre al 27");
    const list3: AgentProposal[] = await req("GET", `/ai/proposals?conversationId=${conv.id}&status=awaiting_confirmation`);
    expect(list3.length).toBeGreaterThanOrEqual(1);
    const moveDraft = list3[0]!;
    expect(moveDraft.operations?.some((op) => op.op === "patchOccurrence")).toBe(true);
    // Sprint 09.4 · E1: prima → dopo della singola seduta, con date leggibili.
    const moveLine = moveDraft.preview.find((line) => line.entity === "occurrence")!;
    expect(moveLine.changes).toEqual([{ field: "scheduledDate", label: "Data", before: "26 dic 2026", after: "27 dic 2026" }]);
    expect(moveLine.text).toContain("seduta del 26 dic 2026: Data: 26 dic 2026 → 27 dic 2026 (solo questa seduta)");
    await req("POST", `/ai/proposals/${moveDraft.id}/confirm`, {
      revision: moveDraft.revision,
      hash: moveDraft.hash,
      confirmationKey: key(),
    });
    const movedOcc = await req("GET", `/tasks/${rootId}/occurrences?from=2026-12-21&to=2026-12-31`);
    expect(movedOcc.occurrences.some((o: RecurrenceOccurrence) => o.key === "2026-12-26" && o.scheduledDate === "2026-12-27")).toBe(true);

    // 5. Post-creazione: "Dal 4 gennaio in poi voglio martedì e giovedì"
    await send("Dal 4 gennaio in poi voglio martedì e giovedì");
    const list4: AgentProposal[] = await req("GET", `/ai/proposals?conversationId=${conv.id}&status=awaiting_confirmation`);
    expect(list4.length).toBeGreaterThanOrEqual(1);
    const midDraft = list4[0]!;
    expect(midDraft.operations?.some((op) => op.op === "setRecurrence" && op.effectiveFrom === "2027-01-04")).toBe(true);
    // Sprint 09.4 · E1: regola vecchia e nuova, e da quale seduta vale.
    const ruleLine = midDraft.preview.find((line) => line.entity === "recurrence")!;
    expect(ruleLine.changes).toEqual([{ field: "rule", label: "Regola", before: "Ogni settimana (Lun, Mer, Sab)", after: "Ogni settimana (Mar, Gio)" }]);
    expect(ruleLine.text).toContain("Ogni settimana (Lun, Mer, Sab) → Ogni settimana (Mar, Gio)");
    expect(ruleLine.text).toContain("vale dalle sedute del 4 gen 2027 in poi; le precedenti restano come sono");
    await req("POST", `/ai/proposals/${midDraft.id}/confirm`, {
      revision: midDraft.revision,
      hash: midDraft.hash,
      confirmationKey: key(),
    });
    const afterMid = await req("GET", `/tasks/${rootId}/occurrences?from=2027-01-04&to=2027-01-10`);
    expect(afterMid.occurrences.map((o: RecurrenceOccurrence) => o.scheduledDate)).toEqual(["2027-01-05", "2027-01-07"]);

    // 6. Distinzione scheduledOn / dueOn e rimozione scadenza mantenendo giorno pianificato
    await pool.query("update the_plan.tasks set status='CANCELLED', completed_at=null where id=$1 or parent_id=$1", [rootId]);
    const single = await createTask({ title: "Consegna report unico", areaId: "lavoro" });
    const conv2: AiConversation = await req("POST", "/ai/conversations", {}, 201);
    await req("POST", `/ai/conversations/${conv2.id}/messages`, {
      content: "Questa missione la faccio venerdì, ma deve essere pronta entro domenica",
      idempotencyKey: key(),
      connectionId: primary.id,
    });
    const dateDrafts: AgentProposal[] = await req("GET", `/ai/proposals?conversationId=${conv2.id}&status=awaiting_confirmation`);
    const dateDraft = dateDrafts[0]!;
    await req("POST", `/ai/proposals/${dateDraft.id}/confirm`, {
      revision: dateDraft.revision,
      hash: dateDraft.hash,
      confirmationKey: key(),
    });
    const afterDates: TaskDetail = await req("GET", `/tasks/${single.id}`);
    expect(afterDates.scheduledOn).toBeTruthy();
    expect(afterDates.dueOn).toBeTruthy();
    expect(afterDates.scheduledOn).not.toBe(afterDates.dueOn);

    await req("POST", `/ai/conversations/${conv2.id}/messages`, {
      content: "Togli la scadenza e mantieni il giorno pianificato",
      idempotencyKey: key(),
      connectionId: primary.id,
    });
    const clearDrafts: AgentProposal[] = await req("GET", `/ai/proposals?conversationId=${conv2.id}&status=awaiting_confirmation`);
    const clearDraft = clearDrafts[0]!;
    // Sprint 09.4 · E1: la scadenza attuale è mostrata prima di toglierla.
    const clearLine = clearDraft.preview.find((line) => line.entity === "task")!;
    const dueChange = clearLine.changes?.find((change) => change.field === "dueOn");
    expect(dueChange?.label).toBe("Scadenza");
    expect(dueChange?.before).toMatch(/^\d{1,2} [a-z]{3} \d{4}$/u);
    expect(dueChange?.after).toBeNull();
    expect(clearLine.text).toMatch(/^Modifica «Consegna report unico» · .*Scadenza: \d{1,2} [a-z]{3} \d{4} → nessuno/u);
    await req("POST", `/ai/proposals/${clearDraft.id}/confirm`, {
      revision: clearDraft.revision,
      hash: clearDraft.hash,
      confirmationKey: key(),
    });
    const afterClear: TaskDetail = await req("GET", `/tasks/${single.id}`);
    expect(afterClear.dueOn).toBeNull();
    expect(afterClear.scheduledOn).toBe(afterDates.scheduledOn);

    // 7. Ambiguità: con due missioni attive, JARVIS chiede quale modificare senza proporre nulla
    await createTask({ title: "Seconda missione attiva", areaId: "lavoro" });
    const ambEvents = await req("POST", `/ai/conversations/${conv2.id}/messages`, {
      content: "Togli la scadenza e mantieni il giorno pianificato",
      idempotencyKey: key(),
      connectionId: primary.id,
    });
    const ambMsg = ambEvents.find((e: Json) => e.type === "done")?.message?.content as string;
    expect(ambMsg).toMatch(/Quale vuoi modificare/iu);

    // 8. Rollback atomico:
    // 8a. Regola invalida rifiutata prima di creare la proposta (nessun padre orfano)
    await expect(createMissionProposal(
      pool,
      { environment: "test", origin: "agent", conversationId: conv2.id, runId: null, connectionId: primary.id },
      {
        title: "Proposta invalida",
        rationale: "Test rollback",
        operations: [
          { op: "create", ref: "$orfano", fields: { title: "Padre mai salvato S091" } },
          { op: "setRecurrence", task: "$orfano", rule: { kind: "weekly", anchorDate: "2026-12-21", weekdays: [1], endDate: "2026-12-01" } },
        ],
      },
    )).rejects.toMatchObject({ httpStatus: 400 });
    const orphanCount = await pool.query("select count(*)::int as n from the_plan.tasks where title='Padre mai salvato S091'");
    expect(orphanCount.rows[0].n).toBe(0);

    // 8b. Guasto reale sul salvataggio della ricorrenza durante la conferma: rollback atomico anche del padre!
    const validRollback = await createMissionProposal(
      pool,
      { environment: "test", origin: "agent", conversationId: conv2.id, runId: null, connectionId: primary.id },
      {
        title: "Proposta rollback conferma",
        rationale: "Test rollback transazionale",
        operations: [
          { op: "create", ref: "$rb", fields: { title: "Padre rollback S091" } },
          { op: "setRecurrence", task: "$rb", rule: { kind: "weekly", anchorDate: "2026-12-21", weekdays: [1], endDate: "2026-12-31" } },
        ],
      },
    );
    await pool.query(`
      create or replace function the_plan.s091_fail_recurrence() returns trigger language plpgsql as $$
      begin raise exception 'simulated recurrence write failure'; end $$;
      drop trigger if exists s091_fail_rec on the_plan.recurrence_rules;
      create trigger s091_fail_rec before insert on the_plan.recurrence_rules for each row execute function the_plan.s091_fail_recurrence();
    `);
    try {
      const failConfirm = await app.inject({
        method: "POST",
        url: `/ai/proposals/${validRollback.proposal.id}/confirm`,
        payload: { revision: validRollback.proposal.revision, hash: validRollback.proposal.hash, confirmationKey: key() },
      });
      expect(failConfirm.statusCode).toBe(503);
      const rbCount = await pool.query("select count(*)::int as n from the_plan.tasks where title='Padre rollback S091'");
      expect(rbCount.rows[0].n).toBe(0);
    } finally {
      await pool.query("drop trigger if exists s091_fail_rec on the_plan.recurrence_rules; drop function if exists the_plan.s091_fail_recurrence();");
    }
  });

  it("11. Compatibilità retroattiva: serie weekly-target e missioni singole restano operative", async () => {
    const wt = await createTask({ title: "Obiettivo 3x settimana", areaId: "allenamento-fisico" });
    await req("PUT", `/tasks/${wt.id}/recurrence`, {
      rule: { kind: "weekly-target", anchorDate: "2026-12-21", interval: 1, timesPerWeek: 3, endDate: "2027-01-03" },
    });
    const { occurrences } = await req("GET", `/tasks/${wt.id}/occurrences?from=2026-12-21&to=2027-01-03`);
    expect(occurrences).toHaveLength(6);
    await req("PATCH", `/tasks/${wt.id}/occurrences/${encodeURIComponent(occurrences[0].key)}`, { status: "completed" });
    const after = await req("GET", `/tasks/${wt.id}/occurrences?from=2026-12-21&to=2027-01-03`);
    expect(after.occurrences[0].status).toBe("completed");
    expect(after.occurrences[1].status).toBe("pending");
  });
});
