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
 * Sprint 09.5.A · schede THE BODY create da JARVIS (solo simulatore, database `audit*`).
 * Il server risolve i nomi degli esercizi (trovati, da scegliere, mancanti), la stessa bozza si corregge parlando, la conferma
 * salva scheda, esercizi personali e missione collegata in un'unica transazione, e ogni seduta della missione ha il suo
 * progresso senza toccare la scheda.
 */
const url = process.env.THE_PLAN_TEST_DATABASE_URL;
const key = () => randomUUID().replaceAll("-", "");

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- risposte JSON eterogenee lette dai test
type Json = any;

function events(body: string): Json[] {
  return body.split("\n\n").filter(Boolean).map((block) => JSON.parse(block.split("\n").find((line) => line.startsWith("data: "))!.slice(6)));
}
const action = (tool: string, args: object) => `Preparo la scheda.\n\`\`\`jarvis-action\n${JSON.stringify({ tool, args })}\n\`\`\`\n`;
const day = (key: string, weekday: number, exercises: object[]) => ({ key, label: key, weekday, sessions: [{ key: `${key}-s`, title: "Seduta", blocks: [{ label: "Principale", kind: "main", exercises }] }] });
const program = (title: string, days: object[]) => ({ title, kind: "weekly", structure: { phases: [{ key: "p", label: "Base", weeks: [{ key: "w", label: "Settimana", days }] }] } });

describe.skipIf(!url)("Sprint 09.5.A · schede THE BODY con JARVIS (simulatore)", () => {
  let pool: pg.Pool;
  let app: FastifyInstance;
  let runtime: AiRuntime;
  let mock: MockProvider;
  let account: AiConnection;
  const programs: string[] = [];
  const tasks: string[] = [];
  const exercises: string[] = [];

  async function req(method: "GET" | "POST" | "PATCH" | "PUT", path: string, body?: object, status = 200): Promise<Json> {
    const response = await app.inject({ method, url: path, payload: body });
    expect(response.statusCode, `${method} ${path}: ${response.body}`).toBe(status);
    return response.headers["content-type"]?.toString().includes("event-stream") ? events(response.body) : response.json();
  }
  const send = (conversationId: string, content: string) =>
    req("POST", `/ai/conversations/${conversationId}/messages`, { content, idempotencyKey: key(), connectionId: account.id });
  const drafts = async (conversationId: string): Promise<Json[]> => req("GET", `/ai/proposals?conversationId=${conversationId}`);
  const confirm = (draft: Json, status = 200) => req("POST", `/ai/proposals/${draft.id}/confirm`, { revision: draft.revision, hash: draft.hash, confirmationKey: key() }, status);
  const grant = (permission: string, granted: boolean) => req("PUT", "/ai/agent/permissions", { permission, granted });

  beforeAll(async () => {
    pool = new pg.Pool({ connectionString: url });
    expect((await pool.query("select current_database() as db")).rows[0].db).toMatch(/^audit(?:_[a-z]+)?$/u);
    mock = new MockProvider();
    mock.delayMs = 0;
    runtime = createAiRuntime(pool, { vault: new MemoryVault(), mock, callbackPort: 0 });
    await runtime.ready;
    app = createApp({ pool, checkDatabase: () => pool.query("select 1"), ai: runtime });
    account = await req("POST", "/ai/connections", { provider: "mock", label: `Schede ${randomUUID().slice(0, 8)}` }, 201);
    await req("PATCH", `/ai/connections/${account.id}`, { modes: { bilanciata: { model: "mock-bilanciato" } } });
    await pool.query("delete from the_plan.ai_agent_permissions where environment='test'");
  });

  afterAll(async () => {
    if (pool) {
      await pool.query("delete from the_plan.ai_agent_permissions where environment='test'").catch(() => undefined);
      if (programs.length) {
        await pool.query("delete from the_plan.body_program_version_exercises where program_id = any($1::uuid[])", [programs]).catch(() => undefined);
        await pool.query("delete from the_plan.body_program_versions where program_id = any($1::uuid[])", [programs]).catch(() => undefined);
        await pool.query("delete from the_plan.body_programs where id = any($1::uuid[])", [programs]).catch(() => undefined);
      }
      if (tasks.length) await pool.query("update the_plan.tasks set deleted_at=now() where id = any($1::uuid[]) or parent_id = any($1::uuid[])", [tasks]).catch(() => undefined);
      if (exercises.length) await pool.query("update the_plan.body_exercises set archived_at=now() where id = any($1)", [exercises]).catch(() => undefined);
    }
    await app?.close();
    await pool?.end();
  });

  it("scheda per nome: trovati, da scegliere e mancanti calcolati dal server, giorni e prescrizioni leggibili, nulla salvato", async () => {
    const chat: AiConversation = await req("POST", "/ai/conversations", {}, 201);
    const before = (await pool.query("select count(*)::int as n from the_plan.body_programs where title='Rinforzo arto inferiore'")).rows[0].n;
    const list = await send(chat.id, "#mock:scheda gambe lunedì mercoledì venerdì");
    const done = list.find((event: Json) => event.type === "done");
    expect(done.message.content).toContain("Da scegliere: «affondi» (Affondi in camminata o Affondo indietro)");
    expect(done.message.content).toContain("Non ho trovato nel catalogo: salto con la corda");

    const [draft] = await drafts(chat.id);
    expect(draft).toMatchObject({ kind: "world", status: "awaiting_confirmation", revision: 1 });
    const body = draft.world.body;
    expect(body.requests.map((r: Json) => [r.name, r.status, r.exerciseId])).toEqual([
      ["squat con bilanciere", "found", "back-squat"], ["affondi", "ambiguous", null], ["leg curl seduto", "found", "leg-curl-seated"],
      ["ponte glutei", "found", "glute-bridge"], ["salto con la corda", "missing", null],
    ]);
    expect(body.requests[1].candidates.map((c: Json) => c.nameIt)).toEqual(["Affondi in camminata", "Affondo indietro"]);
    expect(draft.world.unsupported).toEqual(["Esercizio da scegliere: «affondi»: Affondi in camminata, Affondo indietro", "Esercizio non trovato nel catalogo: «salto con la corda»"]);
    const days = body.programs[0].groups[0].days;
    expect(days.map((d: Json) => d.weekdayLabel)).toEqual(["Lunedì", "Mercoledì", "Venerdì"]);
    expect(days[0].sessions[0].blocks[0].exercises).toEqual([
      { exerciseId: "back-squat", name: "Squat con bilanciere", isNew: false, prescription: "3 × 6–8 · rec. 2 min" },
      { exerciseId: "leg-curl-seated", name: "Leg curl seduto", isNew: false, prescription: "3 × 10–12 · rec. 1 min" },
      { exerciseId: "glute-bridge", name: "Ponte glutei", isNew: false, prescription: "3 × 12–15 · rec. 1 min" },
    ]);
    expect(body.programs[0]).toMatchObject({ kindLabel: "Settimanale", sessionCount: 3, exerciseCount: 3, mission: null });
    // Le operazioni salvate contengono solo id: la conferma non ripete la ricerca.
    expect(JSON.stringify(draft.world.operations)).not.toContain("\"name\"");
    expect((await pool.query("select count(*)::int as n from the_plan.body_programs where title='Rinforzo arto inferiore'")).rows[0].n).toBe(before);
  });

  it("correzione in chat: stessa bozza, nuova revisione con le differenze; conferma vecchia rifiutata; scheda e missione salvate insieme", async () => {
    const chat: AiConversation = await req("POST", "/ai/conversations", {}, 201);
    await send(chat.id, "#mock:scheda");
    const [first] = await drafts(chat.id);
    const list = await send(chat.id, "#mock:scheda-rivedi metti 4 serie sullo squat, affondi in camminata, e mettila nelle missioni");
    const event = list.find((item: Json) => item.type === "proposal");
    expect(event.proposal.id).toBe(first.id);
    expect(event.change.summary).toContain("Squat con bilanciere (Gambe)");
    expect(event.change.summary).toContain("3 × 6–8 · rec. 2 min → 4 × 6–8 · rec. 2 min");
    expect(event.change.summary).toContain("Affondi in camminata");
    expect(event.change.summary).toContain("Aggiunta la missione collegata «Rinforzo arto inferiore»");
    const all = await drafts(chat.id);
    expect(all).toHaveLength(1);
    const draft = all[0];
    expect(draft.revision).toBe(2);
    expect(draft.world.body.requests.find((r: Json) => r.name === "affondi in camminata").status).toBe("found");
    const mission = draft.world.body.programs[0].mission;
    expect(mission).toMatchObject({ layout: "single", weekdays: [1, 3, 5], maxOccurrences: 9, title: "Rinforzo arto inferiore" });
    expect(mission.series[0].steps).toEqual(["Squat con bilanciere", "Affondi in camminata", "Leg curl seduto", "Ponte glutei"]);

    // La revisione vista prima non si conferma più.
    const stale = await confirm(first, 409);
    expect(stale.code).toBe("proposal_changed");

    await confirm(draft);
    const applied: Json = await req("GET", `/ai/proposals/${draft.id}`);
    const records = applied.result.world.records as { op: string; id: string }[];
    expect(records.map((r) => r.op)).toEqual(["createProgram", "linkMission"]);
    const programId = records[0]!.id;
    const taskId = records[1]!.id;
    programs.push(programId); tasks.push(taskId);
    const saved = await req("GET", `/world/body/programs/${programId}`);
    expect(saved).toMatchObject({ title: "Rinforzo arto inferiore", kind: "weekly", currentVersion: 1, taskId });
    expect(saved.structure.phases[0].weeks[0].days[0].sessions[0].blocks[0].exercises.map((e: Json) => [e.exerciseId, e.prescription.sets]))
      .toEqual([["back-squat", 4], ["walking-lunge", 3], ["leg-curl-seated", 3], ["glute-bridge", 3]]);

    // Missione: padre ricorrente lun/mer/ven con gli esercizi come passi, nell'ordine della scheda.
    const steps = (await pool.query<{ id: string; title: string }>("select id,title from the_plan.tasks where parent_id=$1 and deleted_at is null order by sort_order, created_at", [taskId])).rows;
    expect(steps.map((s) => s.title)).toEqual(["Squat con bilanciere", "Affondi in camminata", "Leg curl seduto", "Ponte glutei"]);
    const parent = (await pool.query("select title, area_id from the_plan.tasks where id=$1", [taskId])).rows[0];
    expect(parent).toEqual({ title: "Rinforzo arto inferiore", area_id: "allenamento-fisico" });

    // Progresso per seduta: due passi nella prima seduta, la seconda riparte da 0; la scheda non cambia.
    const from = new Date().toISOString().slice(0, 10);
    const to = new Date(Date.now() + 21 * 86400000).toISOString().slice(0, 10);
    const occurrences = (await req("GET", `/tasks/${taskId}/occurrences?from=${from}&to=${to}`)).occurrences as Json[];
    expect(occurrences.length).toBeGreaterThanOrEqual(2);
    for (const o of occurrences) expect([1, 3, 5]).toContain(((new Date(`${o.scheduledDate}T12:00:00Z`).getUTCDay() + 6) % 7) + 1);
    const [firstSession, secondSession] = occurrences;
    for (const step of steps.slice(0, 2)) await req("PATCH", `/tasks/${taskId}/occurrences/${firstSession.key}/steps/${step.id}`, { completed: true });
    const after = (await req("GET", `/tasks/${taskId}/occurrences?from=${from}&to=${to}`)).occurrences as Json[];
    expect(after.find((o) => o.key === firstSession.key)).toMatchObject({ completedStepCount: 2, stepCount: 4 });
    expect(after.find((o) => o.key === secondSession.key)).toMatchObject({ completedStepCount: 0, stepCount: 4 });
    expect((await req("GET", `/world/body/programs/${programId}`)).currentVersion).toBe(1);
  });

  it("esercizi mancanti come esercizi personali: creati con la scheda nella stessa conferma", async () => {
    const chat: AiConversation = await req("POST", "/ai/conversations", {}, 201);
    const ops = [
      { op: "createExercise", ref: "$corda", exercise: { nameIt: "Salto con la corda", pattern: "jump", primary: ["gastrocnemius"], equipment: ["rope"] } },
      { op: "createProgram", program: program("Condizionamento 0955", [day("lun", 1, [{ name: "salto con la corda", prescription: { sets: 5, durationSeconds: 60 } }, { name: "plank", prescription: { sets: 3, durationSeconds: 45 } }])]) },
    ];
    mock.script.push(action("proposals.body", { title: "Condizionamento 0955", rationale: "", operations: ops }));
    await send(chat.id, "aggiungi la corda come esercizio personale");
    const [draft] = await drafts(chat.id);
    expect(draft.world.body.newExercises).toEqual([{ ref: "$corda", nameIt: "Salto con la corda", pattern: "jump" }]);
    expect(draft.world.body.requests.map((r: Json) => [r.name, r.status])).toEqual([["salto con la corda", "new"], ["plank", "found"]]);
    expect(draft.world.body.programs[0].groups[0].days[0].sessions[0].blocks[0].exercises[0]).toMatchObject({ isNew: true, name: "Salto con la corda", prescription: "5 serie · 1 min" });
    expect((await pool.query("select count(*)::int as n from the_plan.body_exercises where name_it='Salto con la corda' and archived_at is null")).rows[0].n).toBe(0);

    await confirm(draft);
    const applied: Json = await req("GET", `/ai/proposals/${draft.id}`);
    const [exercise, saved] = applied.result.world.records as { op: string; id: string }[];
    expect(exercise!.op).toBe("createExercise");
    exercises.push(exercise!.id); programs.push(saved!.id);
    const row = (await pool.query("select origin, name_it from the_plan.body_exercises where id=$1", [exercise!.id])).rows[0];
    expect(row).toEqual({ origin: "personal", name_it: "Salto con la corda" });
    const history = (await pool.query("select actor from the_plan.body_history where entity='exercise' and entity_id=$1", [exercise!.id])).rows[0];
    expect(history.actor).toBe("agent");
    const detail = await req("GET", `/world/body/programs/${saved!.id}`);
    expect(detail.structure.phases[0].weeks[0].days[0].sessions[0].blocks[0].exercises[0].exerciseId).toBe(exercise!.id);
    // Da ora «salto con la corda» si trova per nome.
    mock.script.push(action("body.exercises.match", { names: ["salto corda", "affondi"] }), "Ecco.");
    const matchRun = await send(chat.id, "controlla");
    expect(matchRun.find((e: Json) => e.type === "done")).toBeTruthy();
    // Il risultato dello strumento torna al modello nel turno successivo.
    const turn = JSON.stringify(mock.bodies.at(-1));
    expect(turn).toContain("[body.exercises.match · completed]");
    expect(turn).toContain(exercise!.id);
    expect(turn).toContain("ambiguous");
  });

  it("esercizio archiviato fra bozza e conferma: nulla salvato, messaggio leggibile; doppia conferma una sola scheda", async () => {
    const exercise = await req("POST", "/world/body/exercises", { nameIt: `Personale ${randomUUID().slice(0, 6)}`, pattern: "core", primary: ["rectus-abdominis"] }, 201);
    exercises.push(exercise.id);
    const chat: AiConversation = await req("POST", "/ai/conversations", {}, 201);
    mock.script.push(action("proposals.body", { title: "Core archiviato", rationale: "", operations: [{ op: "createProgram", program: program("Core archiviato", [day("mar", 2, [{ exerciseId: exercise.id }])]) }] }));
    await send(chat.id, "scheda core");
    const [draft] = await drafts(chat.id);
    await req("POST", `/world/body/exercises/${exercise.id}/archive`, {}).catch(() => undefined);
    await pool.query("update the_plan.body_exercises set archived_at=now() where id=$1", [exercise.id]);
    const refused = await confirm(draft, 409);
    expect(refused.message).toContain("archiviati dopo la bozza");
    expect((await pool.query("select count(*)::int as n from the_plan.body_programs where title='Core archiviato'")).rows[0].n).toBe(0);

    const chat2: AiConversation = await req("POST", "/ai/conversations", {}, 201);
    mock.script.push(action("proposals.body", { title: "Doppia 0955", rationale: "", operations: [{ op: "createProgram", program: program("Doppia 0955", [day("gio", 4, [{ name: "plank" }])]) }] }));
    await send(chat2.id, "scheda plank");
    const [single] = await drafts(chat2.id);
    const confirmationKey = key();
    await req("POST", `/ai/proposals/${single.id}/confirm`, { revision: single.revision, hash: single.hash, confirmationKey });
    await req("POST", `/ai/proposals/${single.id}/confirm`, { revision: single.revision, hash: single.hash, confirmationKey }).catch(() => undefined);
    const rows = (await pool.query("select id from the_plan.body_programs where title='Doppia 0955'")).rows;
    expect(rows).toHaveLength(1);
    programs.push(rows[0].id);
  });

  it("missione collegata senza il permesso delle missioni: nessuna bozza, il motivo è detto", async () => {
    await grant("propose.missions", false);
    try {
      const chat: AiConversation = await req("POST", "/ai/conversations", {}, 201);
      await send(chat.id, "#mock:scheda missione");
      expect(await drafts(chat.id)).toEqual([]);
      expect(JSON.stringify(mock.bodies.at(-1))).toContain("preparare bozze di missioni");
    } finally {
      await pool.query("delete from the_plan.ai_agent_permissions where environment='test'");
    }
  });
});
