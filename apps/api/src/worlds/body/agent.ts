import type { ProposalPreviewLine } from "@the-plan/contracts/proposals";
import { AiError } from "../../ai/errors.js";
import { createWorldProposal } from "../../ai/agency/proposals.js";
import { s } from "../../ai/agency/schema.js";
import { readOnly, registerTool } from "../../ai/agency/tools.js";
import { MissionError } from "../../mission/db.js";
import { registerWorldProposalHandler, type WorldProposalHandler } from "../proposals.js";
import { exerciseDetail, listExercises, structureDetail } from "./catalog.js";
import { structures } from "./content/index.js";
import { listInjuries } from "./health.js";
import { exerciseHistory, overview } from "./performance.js";
import { createProgram, listPrograms, parseProgram, planSession, programDetail } from "./programs.js";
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
const operationSchema = s.tagged<{ op: string; [key: string]: unknown }>("op", {
  createProgram: s.object({ program: programSchema }),
  planSession: s.object({ programId: s.uuid(), path: s.string({ max: 200, min: 3 }), plannedFor: s.optional(s.date()) }),
  createSession: s.object({ session: s.record(20_000) }),
});

const handler: WorldProposalHandler = {
  worldId: "body",
  permission: "propose.body",
  parse(raw) {
    if (!Array.isArray(raw)) throw new AiError("invalid_operations", "Le operazioni devono essere un elenco.", { httpStatus: 400 });
    return raw.map((op, index) => {
      const parsed = operationSchema.parse(op, `operations[${index}]`);
      // Canonical validation now, so an invalid proposal is never stored.
      try {
        if (parsed.op === "createProgram") parseProgram(parsed.program);
      } catch (error) { toolError(error); }
      return parsed;
    });
  },
  async prepare(db, operations) {
    const preview: ProposalPreviewLine[] = [];
    const conflicts: string[] = [];
    for (const op of operations) {
      if (op.op === "createProgram") {
        const p = parseProgram(op.program);
        const missing = (await db.query<{ id: string }>("select id from the_plan.body_exercises where id = any($1)", [p.exerciseIds])).rows;
        const unknown = p.exerciseIds.filter((id) => !missing.some((r) => r.id === id));
        if (unknown.length) conflicts.push(`Esercizi inesistenti: ${unknown.join(", ")}.`);
        const n = sessionPaths(p.structure).length;
        preview.push({ entity: "world", text: `Nuovo programma «${p.title}» (${p.kind}, ${n} sessioni, ${p.exerciseIds.length} esercizi)`, targetId: null, ref: null });
      } else if (op.op === "planSession") {
        const program = (await db.query<{ title: string; current_version: number; status: string }>("select title,current_version,status from the_plan.body_programs where id=$1", [op.programId])).rows[0];
        if (!program || program.status === "archived") { conflicts.push("Il programma indicato non esiste o è archiviato."); continue; }
        const version = (await db.query<{ structure: unknown }>("select structure from the_plan.body_program_versions where program_id=$1 and number=$2", [op.programId, program.current_version])).rows[0];
        if (!sessionPaths(version!.structure as never).some((x) => x.path === op.path)) conflicts.push(`La sessione ${String(op.path)} non esiste nella versione ${program.current_version}.`);
        preview.push({ entity: "world", text: `Pianifica «${program.title}» · ${String(op.path)}${op.plannedFor ? ` il ${String(op.plannedFor)}` : ""}`, targetId: null, ref: null });
      } else if (op.op === "createSession") {
        const title = String((op.session as { title?: unknown }).title ?? "");
        preview.push({ entity: "world", text: `Nuova sessione libera «${title}»`, targetId: null, ref: null });
      }
    }
    return { preview, conflicts, sources: [], categories: ["body"] };
  },
  async apply(db, operations) {
    const records: { op: string; id: string }[] = [];
    try {
      for (const op of operations) {
        if (op.op === "createProgram") records.push({ op: op.op, id: await createProgram(db, parseProgram(op.program), "agent") });
        else if (op.op === "planSession") records.push({ op: op.op, id: await planSession(db, String(op.programId), null, String(op.path), (op.plannedFor as string | undefined) ?? null, "agent", "agent") });
        else if (op.op === "createSession") records.push({ op: op.op, id: await createSession(db, op.session, "agent") });
      }
    } catch (error) { toolError(error); }
    return { records, created: records.map((r) => r.id), updated: [] };
  },
};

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
    name: "proposals.body",
    description: "THE BODY: prepara una proposta (createProgram con la struttura completa Fase→Settimana→Giorno→Sessione→Blocco→Esercizio, planSession da un programma esistente, createSession libera). Usa solo id di esercizi esistenti. NON scrive nulla: conferma il proprietario.",
    category: "propose", permissions: ["propose.body", "read.body"], persistentEffects: "proposal-only", requiresConfirmation: true, modelCallable: true, maxResults: 25,
    params: s.object({ title: s.string({ max: 200, min: 1 }), rationale: s.string({ max: 2000 }), operations: s.array(operationSchema, 10, 1) }),
    parameters: {
      title: "titolo della proposta", rationale: "motivazione basata su dati letti",
      operations: "[{op:createProgram, program:{title, kind:single|weekly|progressive, notes?, structure:{phases:[{key,label,weeks:[{key,label,days:[{key,label,weekday?,sessions:[{key,title,blocks:[{label,kind,exercises:[{exerciseId,prescription:{sets?,repsMin?,repsMax?,loadKg?,restSeconds?,rpe?,rir?,tempo?,notes?}}]}]}]}]}]}]}}} | {op:planSession, programId, path:'fase/settimana/giorno/sessione', plannedFor?} | {op:createSession, session:{title, plannedFor?, exercises:[{exerciseId, prescription?}]}}]",
    },
    async run(context, args: { title: string; rationale: string; operations: unknown[] }) {
      const { proposal, duplicate } = await createWorldProposal(context.pool, { environment: context.environment, origin: "agent", conversationId: context.conversationId, runId: context.runId, connectionId: context.connectionId },
        { worldId: "body", title: args.title, rationale: args.rationale, operations: args.operations });
      return { data: { proposalId: proposal.id, status: proposal.status, duplicate, preview: proposal.preview.map((line) => line.text), note: "Proposta in attesa di conferma del proprietario: nulla è stato ancora creato." }, sources: [], proposal };
    },
  });
}
