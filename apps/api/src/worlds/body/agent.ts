import type { ProposalPreviewLine } from "@the-plan/contracts/proposals";
import { AiError } from "../../ai/errors.js";
import type { AgentProposal } from "@the-plan/contracts/proposals";
import { conversationWorldDrafts, createWorldProposal, reviseWorldProposal } from "../../ai/agency/proposals.js";
import { s } from "../../ai/agency/schema.js";
import { readOnly, registerTool } from "../../ai/agency/tools.js";
import { MissionError } from "../../mission/db.js";
import { registerWorldProposalHandler, type WorldProposalHandler } from "../proposals.js";
import { ensureCatalog, exerciseDetail, listExercises, matchableExercises, structureDetail } from "./catalog.js";
import { foldText, matchExerciseNames } from "./match.js";
import { structures } from "./content/index.js";
import { listInjuries } from "./health.js";
import { exerciseHistory, overview } from "./performance.js";
import { createProgram, history, listPrograms, parseProgram, planSession, programDetail } from "./programs.js";
import { createExercise, parseExercise } from "./exercises.js";
import { describeBody, diffBodyViews, missionPlan, resolveBodyOperations, unmatchedPrefix, type MissionLinkInput } from "./draft.js";
import { applyMissionOperations, prepareMissionOperations } from "../../ai/agency/proposals.js";
import type { BodyDraftRequest } from "@the-plan/contracts/world-body";
import { createSession, listSessions, sessionDetail } from "./sessions.js";
import { sessionPaths } from "./validate.js";

/**
 * Sprint 07 · JARVIS Body Assistant, mode B: the existing engine, tool registry, permissions and Proposal Engine.
 * Reads are READ ONLY transactions; writes are proposals the owner confirms. JARVIS never writes health data,
 * never diagnoses, never prescribes and never advances a recovery phase. Results that contain health data are tagged `health`.
 */
const toolError = (error: unknown): never => {
  if (error instanceof MissionError) throw new AiError("invalid_arguments", error.message, { httpStatus: error.status });
  throw error;
};

const programSchema = s.record(60_000);
const missionLinkSchema = s.object({ title: s.optional(s.string({ max: 200, min: 1 })), startsOn: s.date(), endsOn: s.optional(s.date()), maxOccurrences: s.optional(s.int(1, 400)) });
export const operationSchema = s.tagged<{ op: string; [key: string]: unknown }>("op", {
  createExercise: s.object({ ref: s.string({ max: 41, min: 2 }), exercise: s.record(8_000) }),
  createProgram: s.object({ program: programSchema, mission: s.optional(missionLinkSchema) }),
  planSession: s.object({ programId: s.uuid(), path: s.string({ max: 200, min: 3 }), plannedFor: s.optional(s.date()) }),
  createSession: s.object({ session: s.record(20_000) }),
});

const isRef = (value: unknown): value is string => typeof value === "string" && value.startsWith("$");

/** Sostituisce i riferimenti `$x` agli esercizi creati nella bozza con gli id reali. */
function withIds<T>(value: T, ids: Map<string, string>): T {
  if (!ids.size) return value;
  return JSON.parse(JSON.stringify(value), (key, item) => (key === "exerciseId" && isRef(item) && ids.has(item) ? ids.get(item) : item)) as T;
}

const handler: WorldProposalHandler = {
  worldId: "body",
  permission: "propose.body",
  async resolve(db, raw, unsupported) {
    // Sprint 09.5.A · i nomi degli esercizi si risolvono qui: trovati, da scegliere e mancanti non dipendono dal modello.
    const plain = unsupported.filter((item) => !item.startsWith(unmatchedPrefix)).slice(0, 10);
    const modelUnmatched = unsupported.filter((item) => item.startsWith(unmatchedPrefix)).map((item) => item.slice(unmatchedPrefix.length).replace(/^«|»$/gu, ""));
    try {
      const resolved = await resolveBodyOperations(db, raw, modelUnmatched);
      return { operations: resolved.operations, unsupported: [...resolved.unsupported, ...plain], detail: resolved.requests };
    } catch (error) { return toolError(error); }
  },
  parse(raw) {
    if (!Array.isArray(raw)) throw new AiError("invalid_operations", "Le operazioni devono essere un elenco.", { httpStatus: 400 });
    const refs = new Set<string>();
    return raw.map((op, index) => {
      const parsed = operationSchema.parse(op, `operations[${index}]`);
      // Canonical validation now, so an invalid proposal is never stored.
      try {
        if (parsed.op === "createExercise") {
          if (!/^\$[A-Za-z0-9_-]{1,40}$/u.test(String(parsed.ref))) throw new AiError("invalid_operations", `operations[${index}].ref: usa un riferimento come $nuovo.`, { httpStatus: 400 });
          if (refs.has(String(parsed.ref))) throw new AiError("invalid_operations", `Riferimento ${String(parsed.ref)} ripetuto.`, { httpStatus: 400 });
          refs.add(String(parsed.ref));
          parseExercise(parsed.exercise);
        }
        if (parsed.op === "createProgram") {
          const program = parseProgram(parsed.program);
          const unknownRef = program.exerciseIds.find((id) => isRef(id) && !refs.has(id));
          if (unknownRef) throw new AiError("invalid_operations", `Il riferimento ${unknownRef} va creato con createExercise prima della scheda.`, { httpStatus: 400 });
          const mission = parsed.mission as MissionLinkInput | undefined;
          if (mission) {
            if (mission.endsOn && mission.endsOn < mission.startsOn) throw new AiError("invalid_operations", "La missione collegata finisce prima di iniziare.", { httpStatus: 400 });
            missionPlan(program, mission, new Map());
          }
        }
        if (parsed.op === "createSession") {
          const unknownRef = sessionExerciseIds(parsed.session).find((id) => isRef(id) && !refs.has(id));
          if (unknownRef) throw new AiError("invalid_operations", `Il riferimento ${unknownRef} va creato con createExercise prima della sessione.`, { httpStatus: 400 });
        }
      } catch (error) { toolError(error); }
      return parsed;
    });
  },
  async prepare(db, operations) {
    const preview: ProposalPreviewLine[] = [];
    const conflicts: string[] = [];
    // Sprint 09.4 · E3: nomi degli esercizi dal catalogo, così la bozza dice che cosa si farà, non solo quanti esercizi.
    const { names, archived } = await exerciseNames(db, operations);
    const created = new Map(operations.filter((op) => op.op === "createExercise").map((op) => [String(op.ref), String((op.exercise as { nameIt?: unknown }).nameIt ?? "")]));
    for (const [ref, name] of created) names.set(ref, name);
    const unknownIn = (ids: string[]) => ids.filter((id) => !names.has(id));
    const archivedIn = (ids: string[]) => [...new Set(ids.filter((id) => archived.has(id)).map((id) => names.get(id) ?? id))];
    let mission = false;
    for (const op of operations) {
      if (op.op === "createExercise") {
        preview.push({ entity: "world", text: `Nuovo esercizio personale «${created.get(String(op.ref))}»`, targetId: null, ref: String(op.ref) });
      } else if (op.op === "createProgram") {
        const p = parseProgram(op.program);
        const unknown = unknownIn(p.exerciseIds);
        if (unknown.length) conflicts.push(`Esercizi inesistenti: ${unknown.join(", ")}.`);
        const gone = archivedIn(p.exerciseIds);
        if (gone.length) conflicts.push(`Esercizi archiviati dopo la bozza: ${gone.join(", ")}. Chiedi a JARVIS di rifare la scheda.`);
        const sessions = programSessions(p.structure);
        preview.push({ entity: "world", text: `Nuovo programma «${p.title}» (${kindText[p.kind] ?? p.kind}, ${sessions.length === 1 ? "1 sessione" : `${sessions.length} sessioni`}, ${p.exerciseIds.length === 1 ? "1 esercizio" : `${p.exerciseIds.length} esercizi`})`, targetId: null, ref: null });
        for (const session of sessions.slice(0, 12)) {
          preview.push({ entity: "world", text: `Sessione «${session.title}»${session.where ? ` · ${session.where}` : ""}: ${listNames(session.exerciseIds, names)}`, targetId: null, ref: null });
        }
        if (sessions.length > 12) preview.push({ entity: "world", text: `… e altre ${sessions.length - 12} sessioni`, targetId: null, ref: null });
        if (op.mission) {
          mission = true;
          const plan = missionPlan(p, op.mission as MissionLinkInput, names);
          // Stessa validazione delle bozze di missioni (riferimenti, regola della serie).
          try { await prepareMissionOperations(db as never, plan.operations); } catch (error) { conflicts.push(error instanceof Error ? error.message : "Missione collegata non valida."); }
          preview.push({ entity: "task", text: `Missione collegata «${plan.view.title}»: ${plan.view.schedule}, progresso separato per ogni seduta`, targetId: null, ref: "$scheda" });
        }
      } else if (op.op === "planSession") {
        const program = (await db.query<{ title: string; current_version: number; status: string }>("select title,current_version,status from the_plan.body_programs where id=$1", [op.programId])).rows[0];
        if (!program || program.status === "archived") { conflicts.push("Il programma indicato non esiste o è archiviato."); continue; }
        const version = (await db.query<{ structure: unknown }>("select structure from the_plan.body_program_versions where program_id=$1 and number=$2", [op.programId, program.current_version])).rows[0];
        if (!sessionPaths(version!.structure as never).some((x) => x.path === op.path)) conflicts.push(`La sessione ${String(op.path)} non esiste nella versione ${program.current_version}.`);
        preview.push({ entity: "world", text: `Pianifica «${program.title}» · ${String(op.path)}${op.plannedFor ? ` il ${String(op.plannedFor)}` : ""}`, targetId: null, ref: null });
      } else if (op.op === "createSession") {
        const session = op.session as { title?: unknown; plannedFor?: unknown };
        const ids = sessionExerciseIds(op.session);
        const unknown = unknownIn(ids);
        if (unknown.length) conflicts.push(`Esercizi inesistenti: ${unknown.join(", ")}.`);
        const gone = archivedIn(ids);
        if (gone.length) conflicts.push(`Esercizi archiviati dopo la bozza: ${gone.join(", ")}. Chiedi a JARVIS di rifare la sessione.`);
        const when = typeof session.plannedFor === "string" ? ` · il ${session.plannedFor}` : "";
        preview.push({ entity: "world", text: `Nuova sessione libera «${String(session.title ?? "")}»${when}${ids.length ? `: ${listNames(ids, names)}` : ""}`, targetId: null, ref: null });
      }
    }
    return { preview, conflicts, sources: [], categories: mission ? ["body", "missions"] : ["body"] };
  },
  async describe(db, operations, detail) {
    const { names } = await exerciseNames(db, operations);
    const body = describeBody(operations, names, (detail as BodyDraftRequest[] | undefined) ?? []);
    for (const op of operations) {
      if (op.op !== "planSession") continue;
      const program = (await db.query<{ title: string }>("select title from the_plan.body_programs where id=$1", [op.programId])).rows[0];
      body.plans.push({ programTitle: program?.title ?? "Programma", path: String(op.path), plannedFor: (op.plannedFor as string | undefined) ?? null });
    }
    return { body };
  },
  diff(before, after) {
    return before.body && after.body ? diffBodyViews(before.body, after.body) : null;
  },
  async apply(db, operations) {
    const records: { op: string; id: string }[] = [];
    const exerciseIds = new Map<string, string>();
    try {
      for (const raw of operations) {
        const op = withIds(raw, exerciseIds);
        if (op.op === "createExercise") {
          const id = await createExercise(db, op.exercise, "personal", undefined, "agent");
          exerciseIds.set(String(op.ref), id);
          records.push({ op: op.op, id });
        } else if (op.op === "createProgram") {
          const program = parseProgram(op.program);
          const programId = await createProgram(db, program, "agent");
          records.push({ op: op.op, id: programId });
          if (op.mission) {
            // F6 · scheda e missione nella stessa transazione: o nascono entrambe o nessuna.
            const { names } = await exerciseNames(db, [op]);
            const plan = missionPlan(program, op.mission as MissionLinkInput, names);
            const done = await applyMissionOperations(db, plan.operations);
            const taskId = done.refs["$scheda"]!;
            await db.query("update the_plan.body_programs set task_id=$2 where id=$1", [programId, taskId]);
            await history(db, "program", programId, "MISSION_LINKED", "agent", null, { taskId });
            records.push({ op: "linkMission", id: taskId });
          }
        } else if (op.op === "planSession") records.push({ op: op.op, id: await planSession(db, String(op.programId), null, String(op.path), (op.plannedFor as string | undefined) ?? null, "agent", "agent") });
        else if (op.op === "createSession") records.push({ op: op.op, id: await createSession(db, op.session, "agent") });
      }
    } catch (error) { toolError(error); }
    return { records, created: records.map((r) => r.id), updated: [] };
  },
};

/** Sprint 09.4 · voce di `unsupported` per un esercizio non trovato: la scheda la mostra fra «Non trovati nel catalogo». */
export { unmatchedPrefix };

const kindText: Record<string, string> = { single: "singola", weekly: "settimanale", progressive: "progressiva" };

interface LooseStructure { phases?: { label?: string; weeks?: { label?: string; days?: { label?: string; sessions?: { title?: string; blocks?: { exercises?: { exerciseId?: string }[] }[] }[] }[] }[] }[] }

/** Sessioni di un programma con i loro esercizi, nell'ordine della struttura. */
function programSessions(structure: unknown) {
  const out: { title: string; where: string; exerciseIds: string[] }[] = [];
  const phases = (structure as LooseStructure).phases ?? [];
  for (const phase of phases) for (const week of phase.weeks ?? []) for (const day of week.days ?? []) for (const session of day.sessions ?? []) {
    const where = [phases.length > 1 ? phase.label : null, (phase.weeks?.length ?? 0) > 1 ? week.label : null, day.label].filter(Boolean).join(" · ");
    out.push({ title: session.title ?? "Sessione", where, exerciseIds: (session.blocks ?? []).flatMap((block) => (block.exercises ?? []).map((item) => item.exerciseId ?? "")).filter(Boolean) });
  }
  return out;
}

function sessionExerciseIds(session: unknown) {
  const items = (session as { exercises?: { exerciseId?: unknown }[] }).exercises;
  return Array.isArray(items) ? items.map((item) => (typeof item?.exerciseId === "string" ? item.exerciseId : "")).filter(Boolean) : [];
}

/** Nomi dal catalogo per gli id usati e, a parte, quelli archiviati (una scheda nuova non li usa). */
async function exerciseNames(db: { query: WorldDbQuery }, operations: { op: string; [key: string]: unknown }[]) {
  const ids = new Set<string>();
  for (const op of operations) {
    if (op.op === "createProgram") for (const session of programSessions((op.program as { structure?: unknown }).structure)) session.exerciseIds.forEach((id) => ids.add(id));
    if (op.op === "createSession") sessionExerciseIds(op.session).forEach((id) => ids.add(id));
  }
  const real = [...ids].filter((id) => !isRef(id));
  if (!real.length) return { names: new Map<string, string>(), archived: new Set<string>() };
  const { rows } = await db.query<{ id: string; name_it: string; archived: boolean }>("select id, name_it, archived_at is not null as archived from the_plan.body_exercises where id = any($1)", [real]);
  return { names: new Map(rows.map((row) => [row.id, row.name_it])), archived: new Set(rows.filter((row) => row.archived).map((row) => row.id)) };
}

type WorldDbQuery = Parameters<WorldProposalHandler["prepare"]>[0]["query"];

function listNames(ids: string[], names: Map<string, string>) {
  const unique = [...new Set(ids)];
  const shown = unique.slice(0, 8).map((id) => names.get(id) ?? id);
  return `${shown.join(", ")}${unique.length > 8 ? ` e altri ${unique.length - 8}` : ""}`;
}

let registered = false;

/** Idempotent: tools and handler are process-wide, while routes are registered per app instance. */
export function registerBodyAgent() {
  if (registered) return;
  registered = true;
  registerWorldProposalHandler(handler);
  registerTool({
    name: "body.anatomy",
    description: "THE BODY: cerca strutture anatomiche (muscoli, articolazioni, legamenti) per nome e restituisce la scheda con gli esercizi collegati. Contenuto educativo del catalogo.",
    category: "read", permissions: ["read.body"], persistentEffects: "none", requiresConfirmation: false, modelCallable: true, maxResults: 10,
    params: s.object({ q: s.string({ max: 80, min: 2 }) }),
    parameters: { q: "nome italiano o inglese, es. «medio gluteo», «ACL»" },
    async run({ pool }, args: { q: string }) {
      await ensureCatalog(pool); // Sprint 09.5.A · catalogo presente anche se THE BODY non è mai stato aperto.
      const q = args.q.toLocaleLowerCase("it");
      const hits = structures.filter((x) => [x.id, x.nameIt, x.nameEn, ...(x.synonyms ?? [])].some((n) => n.toLocaleLowerCase("it").includes(q))).slice(0, 10);
      const details = await readOnly(pool, async (db) => Promise.all(hits.slice(0, 3).map((h) => structureDetail(db, h.id, false))));
      return {
        data: { matches: hits.map((h) => ({ id: h.id, kind: h.kind, nameIt: h.nameIt, nameEn: h.nameEn })), details: details.map((d) => ({ ...d.structure, exercises: d.exercises.slice(0, 12) })), note: "Contenuto educativo: non è una valutazione clinica." },
        sources: [{ kind: "world_record", id: "body-catalog", revision: "catalog", title: "Catalogo anatomico THE BODY" }],
      };
    },
  });
  registerTool({
    name: "body.exercises",
    description: "THE BODY: cerca esercizi nel catalogo e negli esercizi personali (filtri per struttura, schema, attrezzatura, finalità, livello) o restituisce la scheda di un esercizio con alternative.",
    category: "read", permissions: ["read.body"], persistentEffects: "none", requiresConfirmation: false, modelCallable: true, maxResults: 25,
    params: s.object({ id: s.optional(s.string({ max: 80 })), q: s.optional(s.string({ max: 80 })), structure: s.optional(s.string({ max: 80 })), pattern: s.optional(s.string({ max: 40 })), equipment: s.optional(s.string({ max: 40 })), purpose: s.optional(s.string({ max: 40 })), level: s.optional(s.enum(["base", "intermedio", "avanzato"] as const)) }),
    parameters: { id: "id esercizio (scheda completa)", q: "testo", structure: "id struttura, es. quadriceps", pattern: "squat|hinge|lunge|push-horizontal|…", equipment: "barbell|dumbbell|…", purpose: "strength|hypertrophy|…", level: "base|intermedio|avanzato" },
    async run({ pool }, args: Record<string, string | undefined>) {
      await ensureCatalog(pool); // Sprint 09.5.A · catalogo presente anche se THE BODY non è mai stato aperto.
      if (args.id) {
        const detail = await readOnly(pool, (db) => exerciseDetail(db, args.id!)).catch(toolError);
        const rest = { ...detail, personalNotes: undefined, media: undefined };
        return { data: { exercise: rest, note: "Le note personali e i file non sono inclusi." }, sources: [{ kind: "world_record", id: `exercise:${detail.id}`, revision: String(detail.version), title: detail.nameIt }] };
      }
      const list = await readOnly(pool, (db) => listExercises(db, args));
      return { data: { exercises: list.slice(0, 25).map(({ id, nameIt, pattern, level, equipment, primary }) => ({ id, nameIt, pattern, level, equipment, primary })), total: list.length }, sources: [] };
    },
  });
  registerTool({
    name: "body.training",
    description: "THE BODY: programmi, sessioni recenti o pianificate, panoramica degli ultimi allenamenti e storico reale di un esercizio (valori registrati; le stime sono etichettate). Nessun dato sanitario.",
    category: "read", permissions: ["read.body"], persistentEffects: "none", requiresConfirmation: false, modelCallable: true, maxResults: 30,
    params: s.object({ view: s.enum(["overview", "programs", "program", "sessions", "session", "exercise-history"] as const), id: s.optional(s.string({ max: 80 })), from: s.optional(s.date()), to: s.optional(s.date()) }),
    parameters: { view: "overview|programs|program|sessions|session|exercise-history", id: "uuid programma/sessione o id esercizio", from: "AAAA-MM-GG", to: "AAAA-MM-GG" },
    async run({ pool }, args: { view: string; id?: string; from?: string; to?: string }) {
      await ensureCatalog(pool); // Sprint 09.5.A · catalogo presente anche se THE BODY non è mai stato aperto.
      const data = await readOnly(pool, async (db) => {
        if (args.view === "overview") { const o = await overview(db); return { ...o, activeInjuries: undefined, activeRestrictions: undefined }; }
        if (args.view === "programs") return { programs: await listPrograms(db, false) };
        if (args.view === "program") return { program: await programDetail(db, args.id ?? "") };
        if (args.view === "sessions") return { sessions: (await listSessions(db, args.from ?? null, args.to ?? null, null)).slice(0, 30) };
        if (args.view === "session") return { session: { ...(await sessionDetail(db, args.id ?? "")), restrictions: undefined } };
        return { history: await exerciseHistory(db, args.id ?? "") };
      }).catch(toolError);
      return { data: { ...data, note: "Dati reali registrati; i valori mancanti non sono zero." }, sources: [] };
    },
  });
  registerTool({
    name: "body.health",
    description: "THE BODY: archivio infortuni e percorsi di recupero del proprietario (eventi, fasi, restrizioni indicate dai professionisti). Dato sanitario: solo con autorizzazione. JARVIS non diagnostica, non prescrive e non decide progressioni o rientri.",
    category: "read", permissions: ["read.health", "read.body"], persistentEffects: "none", requiresConfirmation: false, modelCallable: true, maxResults: 20,
    params: s.object({}),
    parameters: {},
    async run({ pool }) {
      await ensureCatalog(pool); // Sprint 09.5.A · catalogo presente anche se THE BODY non è mai stato aperto.
      const injuries = await readOnly(pool, (db) => listInjuries(db, false));
      const restrictions = await readOnly(pool, async (db) => (await db.query(`select r.description,r.limit_text as "limitText",r.source,r.valid_to::text as "validTo" from the_plan.body_restrictions r
        join the_plan.body_recovery_journeys j on j.id=r.journey_id where r.lifted_at is null and j.status in ('active','paused')`)).rows);
      return {
        data: { injuries, restrictions, note: "Dati sanitari del proprietario: non valutare idoneità, non suggerire diagnosi o terapie; rimanda sempre al professionista che lo segue." },
        sources: injuries.map((i) => ({ kind: "world_record" as const, id: `injury:${i.id}`, revision: String(i.version), title: i.title })),
        categories: ["health"],
      };
    },
  });
  registerTool({
    name: "body.exercises.match",
    description: "THE BODY: confronta i nomi degli esercizi chiesti dall'utente (fino a 20) con il catalogo e gli esercizi personali. Per ciascuno: found (id e nome), ambiguous (fino a 3 candidati: chiedi quale) o missing. Usalo prima di preparare una scheda.",
    category: "read", permissions: ["read.body"], persistentEffects: "none", requiresConfirmation: false, modelCallable: true, maxResults: 20,
    params: s.object({ names: s.array(s.string({ max: 120, min: 1 }), 20, 1) }),
    parameters: { names: "nomi come li ha detti l'utente, es. [\"panca piana\", \"affondi\", \"leg curl\"]" },
    async run({ pool }, args: { names: string[] }) {
      await ensureCatalog(pool); // Sprint 09.5.A · catalogo presente anche se THE BODY non è mai stato aperto.
      const matches = await readOnly(pool, async (db) => matchExerciseNames(args.names, await matchableExercises(db)));
      return {
        data: { matches: matches.map((m) => ({ name: m.name, status: m.status, exercise: m.exercise ? { id: m.exercise.id, nameIt: m.exercise.nameIt } : null, candidates: m.candidates.map(({ id, nameIt }) => ({ id, nameIt })) })),
          note: "Nella scheda puoi indicare gli esercizi anche per nome ({name}): il server ripete questo confronto. Gli ambigui restano fuori finché l'utente non sceglie." },
        sources: [],
      };
    },
  });
  const proposalParams = {
    title: "titolo della bozza (di solito il nome della scheda)", rationale: "motivazione basata su dati letti, in una frase",
    unmatched: "facoltativo: nomi chiesti che sai già mancare (il server li verifica comunque)",
    operations: bodyOperationsDoc,
  };
  registerTool({
    name: "proposals.body",
    description: "THE BODY: prepara la BOZZA di una scheda di allenamento (createProgram con giorni, sessioni, esercizi e prescrizioni; facoltativa la missione collegata), di un esercizio personale (createExercise), di una sessione libera (createSession) o di una sessione pianificata da una scheda esistente (planSession). Gli esercizi si indicano per nome ({name}), per id letto ({exerciseId}) o per riferimento a un createExercise ({exerciseRef:$x}): il server risolve i nomi e mette da parte gli ambigui e i mancanti. Se nella chat c'è già una bozza THE BODY con lo stesso titolo, la aggiorna. NON scrive nulla: conferma il proprietario.",
    category: "propose", permissions: ["propose.body", "read.body"], persistentEffects: "proposal-only", requiresConfirmation: true, modelCallable: true, maxResults: 25,
    params: s.object({ title: s.string({ max: 200, min: 1 }), rationale: s.string({ max: 2000 }), operations: s.array(operationSchema, 10, 1), unmatched: s.optional(s.array(s.string({ max: 120, min: 1 }), 20)), newDraft: s.optional(s.bool()) }),
    parameters: { ...proposalParams, newDraft: "facoltativo: true per una seconda scheda distinta invece di aggiornare quella aperta" },
    async run(context, args: { title: string; rationale: string; operations: unknown[]; unmatched?: string[]; newDraft?: boolean }) {
      await ensureCatalog(context.pool); // Sprint 09.5.A · catalogo presente anche se THE BODY non è mai stato aperto.
      assertMissionPermission(context, args.operations);
      const unsupported = [...new Set((args.unmatched ?? []).map((name) => name.trim()).filter(Boolean))].map((name) => `${unmatchedPrefix}«${name}»`);
      // Sprint 09.5.A · stessa scheda già aperta in questa chat (stesso titolo, o l'unica aperta): nuova revisione, non una seconda bozza.
      if (context.conversationId && !args.newDraft) {
        const open = (await conversationWorldDrafts(context.pool, context.environment, context.conversationId, "body")).filter((draft) => draft.status === "awaiting_confirmation");
        const same = open.filter((draft) => foldText(draft.title) === foldText(args.title));
        const target = same.length === 1 ? same[0] : open.length === 1 ? open[0] : undefined;
        if (target) {
          const revised = await reviseWorldProposal(context.pool, context.environment, target.id, { revision: target.revision, title: args.title, rationale: args.rationale, operations: args.operations, unsupported }, { conversationId: context.conversationId, runId: context.runId });
          return { data: bodyResult(revised.proposal, revised.change?.summary ?? "Nessuna modifica: la bozza era già così.", "Era già aperta una bozza THE BODY in questa chat: l'ho aggiornata invece di crearne una seconda. Nulla è stato ancora salvato."), sources: [], proposal: revised.proposal, change: revised.change, followUp: hasOpenChoices(revised.proposal) };
        }
      }
      const { proposal, duplicate } = await createWorldProposal(context.pool, { environment: context.environment, origin: "agent", conversationId: context.conversationId, runId: context.runId, connectionId: context.connectionId },
        { worldId: "body", title: args.title, rationale: args.rationale, operations: args.operations, unsupported });
      return { data: { ...bodyResult(proposal, null, "Bozza in attesa di conferma del proprietario: nulla è stato ancora creato. Dì quali esercizi sono rimasti fuori (da scegliere o mancanti)."), duplicate }, sources: [], proposal, followUp: hasOpenChoices(proposal) };
    },
  });
  registerTool({
    name: "proposals.body.revise",
    description: "THE BODY: aggiorna una bozza già mostrata in questa chat (stesso draftId, nuova revisione), per esempio dopo «metti 4 serie sullo squat» o dopo che l'utente ha scelto fra esercizi ambigui. Invia TUTTE le operazioni aggiornate. NON scrive nulla.",
    category: "propose", permissions: ["propose.body", "read.body"], persistentEffects: "proposal-only", requiresConfirmation: true, modelCallable: true, maxResults: 25,
    params: s.object({ draftId: s.uuid(), revision: s.int(1, 2147483647), title: s.optional(s.string({ max: 200, min: 1 })), rationale: s.optional(s.string({ max: 2000 })), operations: s.array(operationSchema, 10, 1), unmatched: s.optional(s.array(s.string({ max: 120, min: 1 }), 20)) }),
    parameters: { draftId: "uuid della bozza (elenco BOZZE THE BODY)", revision: "revisione letta nell'elenco", title: "facoltativo", rationale: "facoltativo", operations: "elenco completo aggiornato, stesso formato di proposals.body", unmatched: proposalParams.unmatched },
    async run(context, args: { draftId: string; revision: number; title?: string; rationale?: string; operations: unknown[]; unmatched?: string[] }) {
      await ensureCatalog(context.pool); // Sprint 09.5.A · catalogo presente anche se THE BODY non è mai stato aperto.
      assertMissionPermission(context, args.operations);
      const unsupported = [...new Set((args.unmatched ?? []).map((name) => name.trim()).filter(Boolean))].map((name) => `${unmatchedPrefix}«${name}»`);
      const revised = await reviseWorldProposal(context.pool, context.environment, args.draftId, { revision: args.revision, title: args.title, rationale: args.rationale, operations: args.operations, unsupported }, { conversationId: context.conversationId, runId: context.runId });
      return { data: bodyResult(revised.proposal, revised.change?.summary ?? "Nessuna modifica: la bozza era già così.", "Bozza aggiornata: nulla è stato ancora salvato."), sources: [], proposal: revised.proposal, change: revised.change, followUp: hasOpenChoices(revised.proposal) };
    },
  });
}

const bodyOperationsDoc = "[{op:createProgram, program:{title, kind:single|weekly|progressive, notes?, structure:{phases:[{key,label,weeks:[{key,label,days:[{key,label,weekday:1..7 (1=lunedì),sessions:[{key,title,blocks:[{label,kind:warmup|main|accessory|conditioning|cooldown|superset|circuit,exercises:[{name:'come detto dall utente'|exerciseId|exerciseRef:$x, prescription:{sets?,repsMin?,repsMax?,loadKg?,loadNote?,durationSeconds?,restSeconds?,rpe?,rir?,tempo?,notes?}}]}]}]}]}]}]}}, mission?:{title?, startsOn:AAAA-MM-GG, endsOn?:AAAA-MM-GG, maxOccurrences?}} | {op:createExercise, ref:$x, exercise:{nameIt, pattern:squat|hinge|lunge|push-horizontal|push-vertical|pull-horizontal|pull-vertical|carry|core|rotation|isolation|jump|locomotion|mobility|balance|unclassified, primary:[id struttura da body.anatomy], equipment?:[...], laterality?:bilateral|unilateral|alternating, level?:base|intermedio|avanzato}} (solo se l'utente chiede di aggiungere esercizi mancanti) | {op:planSession, programId, path:'fase/settimana/giorno/sessione', plannedFor?} | {op:createSession, session:{title, plannedFor?, exercises:[{name|exerciseId|exerciseRef, prescription?}]}}] (chiavi: minuscole, cifre e trattini)";

/** La missione collegata è una bozza di missioni: serve anche quel permesso. */
function assertMissionPermission(context: { permissions: Set<string> }, operations: unknown[]) {
  const wantsMission = operations.some((op) => Boolean(op && typeof op === "object" && (op as { mission?: unknown }).mission));
  if (wantsMission && !context.permissions.has("propose.missions")) {
    throw new AiError("permission_denied", "Per collegare una missione alla scheda serve anche il permesso «preparare bozze di missioni». Prepara la scheda senza missione o chiedi al proprietario di concederlo in Autorizzazioni.", { httpStatus: 403 });
  }
}

/** Esercizi da scegliere o mancanti: JARVIS riceve l'esito e chiede, invece di chiudere la risposta in silenzio. */
function hasOpenChoices(proposal: AgentProposal) {
  return (proposal.world?.body?.requests ?? []).some((request) => request.status === "ambiguous" || request.status === "missing");
}

/** Risultato per il modello: identità della bozza, revisione, esiti dei nomi e cosa è cambiato (mai l'intera scheda di nuovo). */
function bodyResult(proposal: AgentProposal, change: string | null, note: string) {
  const requests = proposal.world?.body?.requests ?? [];
  return {
    draftId: proposal.id, revision: proposal.revision, status: proposal.status, ...(change ? { change } : {}),
    found: requests.filter((r) => r.status === "found").map((r) => ({ name: r.name, exercise: r.exerciseName })),
    ambiguous: requests.filter((r) => r.status === "ambiguous").map((r) => ({ name: r.name, candidates: r.candidates.map((c) => c.nameIt) })),
    missing: requests.filter((r) => r.status === "missing").map((r) => r.name),
    newExercises: requests.filter((r) => r.status === "new").map((r) => r.exerciseName),
    preview: proposal.preview.map((line) => line.text), note,
  };
}
