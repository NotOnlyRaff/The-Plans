import type { AgentDataCategory, AgentPermissionKey, AgentToolCategory, AgentToolInfo } from "@the-plan/contracts/agent";
import type { AgentProposal, ProposalSourceRef } from "@the-plan/contracts/proposals";
import type { TaskSummary } from "@the-plan/contracts";
import type { Pool, PoolClient } from "pg";
import { freeSlots, occupiedSlots, planContext, plusDay } from "../../mission/planning.js";
import { getRuleState } from "../../mission/recurrenceRoutes.js";
import { listTasks, taskDetail } from "../../mission/taskRead.js";
import { calendarRows } from "../../mission/temporalStore.js";
import { areaStats } from "../../mission/taskRead.js";
import { listAreas, listWorldItems } from "../../mission/worldStore.js";
import { AiError } from "../errors.js";
import type { AiEnvironment } from "../runtime.js";
import { canShare } from "./permissions.js";
import { conversationMissionDrafts, createMissionProposal, createPlanningProposal, missionOperationsSchema, reviseMissionProposal } from "./proposals.js";
import { s, SchemaError, type Schema } from "./schema.js";

/**
 * Sprint 05.3 · Tool Registry: allowlist tipizzata. Nessun SQL arbitrario, nessun comando, nessun file, nessuna configurazione.
 * Le letture girano in una transazione PostgreSQL READ ONLY: anche un errore di programmazione non potrebbe scrivere.
 * Le scritture canoniche non sono strumenti del modello: avvengono solo con la conferma del proprietario (rotta dedicata).
 */

export interface ToolContext {
  pool: Pool;
  environment: AiEnvironment;
  permissions: Set<AgentPermissionKey>;
  conversationId: string | null;
  runId: string | null;
  connectionId: string | null;
  signal: AbortSignal;
}

export interface ToolOutput {
  data: unknown;
  sources: ProposalSourceRef[];
  proposal?: AgentProposal | null;
  /** Sprint 06.5 · extra data categories really present in this result (e.g. economic parts of a dossier). */
  categories?: AgentDataCategory[];
  /** Sprint 08.4 · revisione di una bozza: differenza rispetto alla revisione precedente. */
  change?: import("@the-plan/contracts/proposals").MissionDraftChange | null;
  /** Sprint 09.5.A · la bozza lascia una scelta aperta (es. esercizi ambigui o mancanti): il modello la riceve e lo dice. */
  followUp?: boolean;
  /** Sprint 08.4 · tempo di validazione e anteprima (esecuzione di prova). */
  previewMs?: number;
}

interface ToolDefinition<A> {
  name: string;
  description: string;
  category: AgentToolCategory;
  permissions: AgentPermissionKey[];
  persistentEffects: AgentToolInfo["persistentEffects"];
  requiresConfirmation: boolean;
  modelCallable: boolean;
  maxResults: number | null;
  params: Schema<A>;
  parameters: Record<string, string>;
  run(context: ToolContext, args: A): Promise<ToolOutput>;
}

/** Esegue una lettura in una transazione di sola lettura (rollback finale). */
export async function readOnly<T>(pool: Pool, action: (db: PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query("begin transaction isolation level repeatable read read only");
    return await action(client);
  } finally {
    await client.query("rollback").catch(() => undefined);
    client.release();
  }
}

/** Le letture del Task Engine parallelizzano le query: su un solo client le serializziamo (stessa transazione READ ONLY). */
function serial(client: PoolClient): Pool {
  let chain: Promise<unknown> = Promise.resolve();
  const query = (...args: unknown[]) => {
    const next = chain.then(() => (client.query as (...a: unknown[]) => Promise<unknown>)(...args));
    chain = next.catch(() => undefined);
    return next;
  };
  return { query } as unknown as Pool;
}

const areaIds = ["universita", "lavoro", "musica", "rap", "allenamento-fisico", "lavoro-mentale"] as const;

export function compactTask(task: TaskSummary) {
  return {
    id: task.id, title: task.title, status: task.status, priority: task.priority, importance: task.importance, areaId: task.areaId,
    parentId: task.parentId, projectId: task.projectId, goalId: task.goalId, scheduledOn: task.nextScheduledDate, dueOn: task.dueOn, dueAt: task.dueAt,
    estimatedMinutes: task.estimatedMinutes, version: task.version, childCount: task.childCount, completedChildren: task.completedChildren,
    overdue: task.overdue, nextScheduledDate: task.nextScheduledDate, plannedSessionCount: task.plannedSessionCount,
    hasRecurrence: Boolean(task.hasRecurrence),
  };
}

const taskSource = (task: { id: string; title: string; version?: number }): ProposalSourceRef => ({ kind: "task", id: task.id, revision: task.version === undefined ? null : String(task.version), title: task.title });

function define<A>(tool: ToolDefinition<A>) { return tool as ToolDefinition<unknown>; }

const rangeDays = (from: string, to: string, max: number) => {
  const days = (Date.parse(to + "T00:00:00Z") - Date.parse(from + "T00:00:00Z")) / 86400000;
  if (days < 1 || days > max) throw new AiError("invalid_arguments", `Intervallo da 1 a ${max} giorni (to escluso).`, { httpStatus: 400 });
};

const fmtSlot = (start: number, end: number) => ({ startsAt: new Date(start).toISOString(), endsAt: new Date(end).toISOString(), minutes: Math.round((end - start) / 60000) });

const missionOperationsDoc = "[{op:create, ref:$a, fields:{title, description?, areaId?, priority?, estimatedMinutes?, scheduledOn? (giorno pianificato AAAA-MM-GG), dueOn? (scadenza AAAA-MM-GG), notes?}, parentRef?:$padre|parentId?, checklist?:[testo], areaAssumed?:true} | {op:update, id, expectedVersion, fields:{…, status?, parentId?, scheduledOn?:AAAA-MM-GG|null, dueOn?:AAAA-MM-GG|null}} | {op:addDependency, task:id|$ref, dependsOn:id|$ref} | {op:addChecklist, task:id|$ref, items:[testo]} | {op:setRecurrence, task:id|$ref, rule:{kind:daily|weekly|monthly|weekly-target, anchorDate:AAAA-MM-GG, interval?, weekdays?:[1..7], timesPerWeek?, endDate?:AAAA-MM-GG|null, maxOccurrences?:int|null, time?:HH:MM|null}, effectiveFrom?:AAAA-MM-GG, expectedVersion?:int|null} | {op:patchOccurrence, task:uuid, occurrenceKey:AAAA-MM-GG, patch:{scheduledDate?:AAAA-MM-GG, status?:pending|completed|skipped, time?:HH:MM|null}, expectedVersion?:int, reschedule?:bool}] (max 25)";

/** Sprint 08.4 · due elenchi di operazioni descrivono lo stesso piano se hanno una missione padre con lo stesso titolo. */
function sharesRoot(a: import("@the-plan/contracts/proposals").MissionOperation[], b: import("@the-plan/contracts/proposals").MissionOperation[]) {
  const roots = (list: typeof a) => list.filter((op) => op.op === "create" && !op.parentRef && !op.parentId).map((op) => (op as { fields: { title: string } }).fields.title.trim().toLocaleLowerCase("it-IT"));
  const left = new Set(roots(a));
  return roots(b).some((title) => left.has(title));
}

/** Risultato restituito al modello per una bozza: identità, revisione e cosa è cambiato (mai l'intero albero di nuovo). */
function draftResult(proposal: AgentProposal, change: string | null, note: string) {
  return { draftId: proposal.id, revision: proposal.revision, status: proposal.status, ...(change ? { change } : {}), conflicts: proposal.conflicts, note };
}

const tools: ToolDefinition<unknown>[] = [
  define({
    name: "missions.search",
    description: "Cerca missioni e sottotask con filtri strutturati e paginazione (mai l'intero database).",
    category: "read", permissions: ["read.missions"], persistentEffects: "none", requiresConfirmation: false, modelCallable: true, maxResults: 25,
    params: s.object({
      q: s.optional(s.string({ max: 120 })),
      areaId: s.optional(s.enum(areaIds)),
      status: s.optional(s.enum(["TODO", "IN_PROGRESS", "WAITING", "BLOCKED", "COMPLETED", "CANCELLED"] as const)),
      priority: s.optional(s.enum(["CRITICAL", "HIGH", "MEDIUM", "LOW"] as const)),
      view: s.optional(s.enum(["today", "overdue", "priorities", "planned", "dated", "undated", "recurring", "inbox"] as const)),
      unscheduled: s.optional(s.bool()),
      parentId: s.optional(s.uuid()), projectId: s.optional(s.uuid()), goalId: s.optional(s.uuid()),
      activeOnly: s.optional(s.bool()),
      order: s.optional(s.enum(["importanza", "data", "priorita", "recente"] as const)),
      limit: s.optional(s.int(1, 25)), offset: s.optional(s.int(0, 10000)),
    }),
    parameters: { q: "testo", areaId: areaIds.join("|"), status: "stato", priority: "priorità", view: "today|overdue|priorities|planned|dated|undated|recurring|inbox", unscheduled: "true = attive senza sessioni", parentId: "uuid", projectId: "uuid", goalId: "uuid", activeOnly: "bool", order: "importanza|data|priorita|recente", limit: "1–25", offset: "≥0" },
    async run({ pool }, args: Record<string, unknown> & { limit?: number; offset?: number }) {
      const limit = args.limit ?? 15;
      const filter: Record<string, unknown> = { order: args.order ?? "importanza", limit: limit + 1, offset: args.offset ?? 0 };
      for (const key of ["q", "areaId", "status", "priority", "view", "parentId", "projectId", "goalId"]) if (args[key] !== undefined) filter[key] = args[key];
      if (args.unscheduled) filter.planning = "unscheduled";
      if (args.activeOnly) filter.active = true;
      const rows = await readOnly(pool, (db) => listTasks(db, filter));
      const page = rows.slice(0, limit);
      return { data: { missions: page.map(compactTask), hasMore: rows.length > limit }, sources: page.map(taskSource) };
    },
  }),
  define({
    name: "missions.get",
    description: "Dettaglio di una missione: campi, sottotask (max 25), checklist, dipendenze, risorse; storico solo con l'autorizzazione relativa.",
    category: "read", permissions: ["read.missions"], persistentEffects: "none", requiresConfirmation: false, modelCallable: true, maxResults: 1,
    params: s.object({ id: s.uuid() }),
    parameters: { id: "uuid della missione" },
    async run({ pool, permissions }, args: { id: string }) {
      const { detail, recurrence } = await readOnly(pool, async (db) => {
        const sdb = serial(db);
        const detail = await taskDetail(sdb, args.id);
        const recurrence = await getRuleState(sdb, args.id);
        return { detail, recurrence };
      }).catch((error: unknown) => {
        if (error && typeof error === "object" && "status" in error && error.status === 404) throw new AiError("not_found", "Missione non trovata.", { httpStatus: 404 });
        throw error;
      });
      if (detail.deletedAt) throw new AiError("not_found", "La missione è nel cestino.", { httpStatus: 404 });
      const history = canShare(permissions, "history") ? detail.history.slice(0, 10).map((entry) => ({ action: entry.action, at: entry.createdAt, origin: entry.origin })) : "non autorizzato (read.history)";
      return {
        data: {
          ...compactTask(detail), description: detail.description?.slice(0, 1500) ?? "", notes: detail.notes?.slice(0, 1500) ?? "",
          otherAreaIds: detail.otherAreaIds, tags: detail.tags, recurrence,
          children: detail.children.slice(0, 25).map(compactTask), childrenTruncated: detail.children.length > 25,
          checklist: detail.checklist.slice(0, 30).map((item) => ({ id: item.id, text: item.text, done: Boolean(item.completedAt) })),
          dependsOn: detail.blocking.map((item) => ({ id: item.id, title: item.title, status: item.status })),
          dependents: detail.dependents.map((item) => ({ id: item.id, title: item.title, status: item.status })),
          resources: detail.resources.slice(0, 20), history,
        },
        sources: [taskSource(detail)],
      };
    },
  }),
  define({
    name: "missions.tree",
    description: "Gerarchia sotto una missione fino a 4 livelli (max 60 nodi).",
    category: "read", permissions: ["read.missions"], persistentEffects: "none", requiresConfirmation: false, modelCallable: true, maxResults: 60,
    params: s.object({ rootId: s.uuid(), depth: s.optional(s.int(1, 4)) }),
    parameters: { rootId: "uuid", depth: "1–4" },
    async run({ pool }, args: { rootId: string; depth?: number }) {
      return readOnly(pool, async (db) => {
        const nodes: (ReturnType<typeof compactTask> & { depth: number })[] = [];
        let frontier = [args.rootId];
        for (let depth = 1; depth <= (args.depth ?? 2) && frontier.length && nodes.length < 60; depth++) {
          const next: string[] = [];
          for (const parentId of frontier) {
            const children = await listTasks(db, { parentId, limit: 60 - nodes.length, order: "manual" });
            for (const child of children) { nodes.push({ ...compactTask(child), depth }); next.push(child.id); }
            if (nodes.length >= 60) break;
          }
          frontier = next;
        }
        return { data: { rootId: args.rootId, nodes, truncated: nodes.length >= 60 }, sources: nodes.map(taskSource) };
      });
    },
  }),
  define({
    name: "areas.overview",
    description: "Aree con conteggi; per un'area: obiettivi, progetti e milestone (max 20 ciascuno).",
    category: "read", permissions: ["read.areas"], persistentEffects: "none", requiresConfirmation: false, modelCallable: true, maxResults: 60,
    params: s.object({ areaId: s.optional(s.enum(areaIds)) }),
    parameters: { areaId: areaIds.join("|") + " (facoltativo)" },
    async run({ pool }, args: { areaId?: (typeof areaIds)[number] }) {
      return readOnly(pool, async (db) => {
        if (!args.areaId) return { data: { areas: await listAreas(db), stats: await areaStats(db) }, sources: [] };
        const pick = <T extends { id: string; title: string; archivedAt?: string | null }>(rows: T[]) => rows.filter((row) => !row.archivedAt).slice(0, 20)
          .map((row) => ({ id: row.id, title: row.title, ...(Object.fromEntries(Object.entries(row).filter(([key]) => ["status", "targetDate", "dueOn", "progress", "goalId", "projectId"].includes(key)))) }));
        return {
          data: {
            areaId: args.areaId,
            goals: pick(await listWorldItems(db, args.areaId, "goals")),
            projects: pick(await listWorldItems(db, args.areaId, "projects")),
            milestones: pick(await listWorldItems(db, args.areaId, "milestones")),
          },
          sources: [],
        };
      });
    },
  }),
  define({
    name: "calendar.range",
    description: "Calendario reale fra due date (max 14 giorni, Europe/Rome): sessioni, eventi, scadenze, conflitti, frequenze, minuti occupati.",
    category: "read", permissions: ["read.calendar"], persistentEffects: "none", requiresConfirmation: false, modelCallable: true, maxResults: 80,
    params: s.object({ from: s.date(), to: s.date(), areaId: s.optional(s.enum(areaIds)) }),
    parameters: { from: "AAAA-MM-GG", to: "AAAA-MM-GG (escluso)", areaId: "facoltativo" },
    async run({ pool }, args: { from: string; to: string; areaId?: string }) {
      rangeDays(args.from, args.to, 14);
      const calendar = await readOnly(pool, (db) => calendarRows(db, args.from, args.to, args.areaId ?? null));
      const cut = <T>(rows: T[]) => rows.slice(0, 80);
      return {
        data: {
          from: args.from, to: args.to, timezone: "Europe/Rome",
          sessions: cut(calendar.blocks).map((b) => ({ id: b.id, taskId: b.taskId, title: b.taskTitle, startsAt: b.startsAt, endsAt: b.endsAt, date: b.date, flexibility: b.flexibility, status: b.status, version: b.version, occurrenceKey: b.occurrenceKey })),
          events: cut(calendar.events).map((e) => ({ id: e.id, title: e.title, startsAt: e.startsAt, endsAt: e.endsAt, date: e.date, allDay: e.allDay, occupancy: e.occupancy, flexibility: e.flexibility, version: e.version })),
          deadlines: cut(calendar.deadlines), conflicts: cut(calendar.conflicts), frequencies: cut(calendar.frequencies),
          occupiedMinutes: calendar.occupiedMinutes,
          truncated: [calendar.blocks, calendar.events, calendar.deadlines].some((rows) => rows.length > 80),
        },
        sources: [{ kind: "calendar", id: `${args.from}/${args.to}`, revision: null, title: "Calendario" }],
      };
    },
  }),
  define({
    name: "planning.availability",
    description: "Intervalli liberi SOLO dentro le fasce di disponibilità dichiarate (un periodo vuoto non è libero), al netto di impegni, riposo e sessioni. Max 14 giorni.",
    category: "read", permissions: ["read.calendar"], persistentEffects: "none", requiresConfirmation: false, modelCallable: true, maxResults: 50,
    params: s.object({ from: s.date(), to: s.date() }),
    parameters: { from: "AAAA-MM-GG", to: "AAAA-MM-GG (escluso)" },
    async run({ pool }, args: { from: string; to: string }) {
      rangeDays(args.from, args.to, 14);
      return readOnly(pool, async (db) => {
        const context = await planContext(db, args.from, args.to);
        const available = context.routine.filter((entry) => entry.kind === "AVAILABLE");
        const slots = freeSlots(available, occupiedSlots(context)).filter((slot) => slot.end > Date.now());
        return {
          data: {
            from: args.from, to: args.to, timezone: "Europe/Rome", declaredAvailability: available.length > 0,
            note: available.length ? undefined : "Nessuna disponibilità dichiarata nel periodo: nessun intervallo è considerato libero.",
            free: slots.slice(0, 50).map((slot) => fmtSlot(Math.max(slot.start, Date.now()), slot.end)),
            truncated: slots.length > 50,
            rest: context.routine.filter((entry) => entry.kind === "REST" || entry.kind === "FIXED").slice(0, 30).map((entry) => ({ kind: entry.kind, title: entry.title, start: entry.start, end: entry.end })),
          },
          sources: [{ kind: "calendar", id: `${args.from}/${args.to}`, revision: context.snapshot.slice(0, 16), title: "Disponibilità" }],
        };
      });
    },
  }),
  define({
    name: "proposals.missions",
    description: "Prepara una BOZZA di missioni (missione padre, sotto-missioni con $ref, checklist, dipendenze) o di modifiche a missioni esistenti. Validata con i servizi reali; NON scrive nulla: la bozza appare nella chat e il proprietario la crea. Nessuna eliminazione. Per cambiare una bozza già mostrata usa proposals.missions.revise.",
    category: "propose", permissions: ["propose.missions", "read.missions"], persistentEffects: "proposal-only", requiresConfirmation: true, modelCallable: true, maxResults: 25,
    params: s.object({
      title: s.string({ max: 200, min: 1 }), rationale: s.string({ max: 2000 }), operations: missionOperationsSchema,
      sourceIds: s.optional(s.array(s.uuid(), 20)),
    }),
    parameters: {
      title: "titolo del piano (di solito quello della missione padre)", rationale: "ipotesi esplicite in una frase (può essere vuoto)",
      operations: missionOperationsDoc,
      sourceIds: "uuid di import o missioni usate come fonti (facoltativo)",
    },
    async run(context, args: { title: string; rationale: string; operations: import("@the-plan/contracts/proposals").MissionOperation[]; sourceIds?: string[] }) {
      const sources = await sourceRefs(context.pool, context.environment, args.sourceIds ?? []);
      // Sprint 08.4 · stesso piano (stessa missione padre) di una bozza già aperta in questa chat: nuova revisione, non una seconda scheda.
      const same = context.conversationId ? (await conversationMissionDrafts(context.pool, context.environment, context.conversationId))
        .filter((draft) => draft.status === "awaiting_confirmation" && sharesRoot(draft.operations ?? [], args.operations)) : [];
      if (same.length === 1) {
        const draft = same[0]!;
        const revised = await reviseMissionProposal(context.pool, context.environment, draft.id, { revision: draft.revision, title: args.title, rationale: args.rationale, operations: args.operations }, { conversationId: context.conversationId, runId: context.runId });
        return { data: draftResult(revised.proposal, revised.change?.summary ?? "Nessuna modifica", "Era già aperta una bozza per lo stesso piano: l'ho aggiornata invece di crearne una seconda."), sources, proposal: revised.proposal, change: revised.change, previewMs: revised.previewMs };
      }
      const { proposal, duplicate, previewMs } = await createMissionProposal(context.pool, { environment: context.environment, origin: "agent", conversationId: context.conversationId, runId: context.runId, connectionId: context.connectionId }, { title: args.title, rationale: args.rationale, operations: args.operations, sources });
      return { data: { ...draftResult(proposal, null, "Bozza in attesa: nulla è stato ancora creato. La bozza è visibile nella chat sotto la tua risposta."), duplicate }, sources, proposal, previewMs };
    },
  }),
  define({
    name: "proposals.missions.revise",
    description: "Aggiorna una bozza di missioni già mostrata in questa conversazione (stesso draftId, nuova revisione). Invia TUTTE le operazioni aggiornate, conservando i dettagli non coinvolti. NON scrive nulla.",
    category: "propose", permissions: ["propose.missions", "read.missions"], persistentEffects: "proposal-only", requiresConfirmation: true, modelCallable: true, maxResults: 25,
    params: s.object({
      draftId: s.uuid(), revision: s.int(1, 2147483647),
      title: s.optional(s.string({ max: 200, min: 1 })), rationale: s.optional(s.string({ max: 2000 })), operations: missionOperationsSchema,
    }),
    parameters: { draftId: "uuid della bozza (dall'elenco BOZZE)", revision: "revisione letta nell'elenco BOZZE", title: "facoltativo", rationale: "facoltativo", operations: "elenco completo aggiornato, stesso formato di proposals.missions" },
    async run(context, args: { draftId: string; revision: number; title?: string; rationale?: string; operations: import("@the-plan/contracts/proposals").MissionOperation[] }) {
      if (!context.conversationId) throw new AiError("invalid_arguments", "Nessuna conversazione: non c'è una bozza da aggiornare.", { httpStatus: 400 });
      const revised = await reviseMissionProposal(context.pool, context.environment, args.draftId, { revision: args.revision, title: args.title, rationale: args.rationale, operations: args.operations }, { conversationId: context.conversationId, runId: context.runId });
      return { data: draftResult(revised.proposal, revised.change?.summary ?? "Nessuna modifica: la bozza era già così.", "Bozza aggiornata: nulla è stato ancora creato."), sources: [], proposal: revised.proposal, change: revised.change, previewMs: revised.previewMs };
    },
  }),
  define({
    name: "proposals.planning",
    description: "Prepara una proposta di pianificazione con lo Smart Planning esistente (disponibilità, riposo, impegni fissi, scadenze, dipendenze, frequenze). Per una sessione esistente usa rescheduleBlockId (stesso ID). NON scrive nulla.",
    category: "propose", permissions: ["propose.planning", "read.calendar"], persistentEffects: "proposal-only", requiresConfirmation: true, modelCallable: true, maxResults: 40,
    params: s.object({
      from: s.date(), to: s.date(), taskId: s.optional(s.uuid()), pause: s.optional(s.int(0, 120)), split: s.optional(s.bool()),
      maxDailyMinutes: s.optional(s.int(1, 1440)), rescheduleBlockId: s.optional(s.uuid()), rationale: s.optional(s.string({ max: 2000 })),
    }),
    parameters: { from: "AAAA-MM-GG", to: "AAAA-MM-GG (escluso, max 14 giorni)", taskId: "uuid (facoltativo)", pause: "minuti 0–120", split: "bool", maxDailyMinutes: "1–1440", rescheduleBlockId: "uuid sessione da spostare", rationale: "testo" },
    async run(context, args: { from: string; to: string; taskId?: string; pause?: number; split?: boolean; maxDailyMinutes?: number; rescheduleBlockId?: string; rationale?: string }) {
      rangeDays(args.from, args.to, 14);
      const result = await createPlanningProposal(context.pool, { environment: context.environment, origin: "agent", conversationId: context.conversationId, runId: context.runId, connectionId: context.connectionId },
        { from: args.from, to: args.to, taskId: args.taskId, pause: args.pause, split: args.split, maxDailyMinutes: args.maxDailyMinutes ?? null, rescheduleId: args.rescheduleBlockId, rationale: args.rationale });
      return {
        data: result.proposal
          ? { proposalId: result.proposal.id, status: result.proposal.status, preview: result.proposal.preview.map((line) => line.text), excluded: result.planning.excluded, note: "Proposta in attesa di conferma: nessuna sessione è stata ancora creata." }
          : { proposalId: null, note: "Nessuna sessione proponibile nel periodo.", excluded: result.planning.excluded },
        sources: [{ kind: "calendar", id: `${args.from}/${args.to}`, revision: result.planning.snapshot.slice(0, 16), title: "Smart Planning" }],
        proposal: result.proposal,
      };
    },
  }),
  define({
    name: "proposals.confirm",
    description: "Applicazione di una proposta: riservata al proprietario tramite l'interfaccia (rotta dedicata). Mai disponibile al modello.",
    category: "write", permissions: [], persistentEffects: "canonical-after-confirmation", requiresConfirmation: true, modelCallable: false, maxResults: null,
    params: s.object({}), parameters: {},
    async run() { throw new AiError("not_callable", "Strumento riservato al proprietario.", { httpStatus: 403 }); },
  }),
];

/** Fonti dichiarate dal modello: solo entità esistenti (missioni o elementi importati), mai riferimenti inventati. */
async function sourceRefs(pool: Pool, environment: AiEnvironment, ids: string[]): Promise<ProposalSourceRef[]> {
  if (!ids.length) return [];
  const tasks = await pool.query<{ id: string; title: string; version: number }>("select id,title,version from the_plan.tasks where id=any($1::uuid[])", [ids]);
  const items = await pool.query<{ id: string; title: string; content_hash: string }>("select id,title,content_hash from the_plan.ai_import_items where id=any($1::uuid[]) and environment=$2 and status='imported'", [ids, environment]);
  const found = [...tasks.rows.map((row) => taskSource(row)), ...items.rows.map((row): ProposalSourceRef => ({ kind: "import_item", id: row.id, revision: row.content_hash.slice(0, 16), title: row.title }))];
  const missing = ids.filter((id) => !found.some((ref) => ref.id === id));
  if (missing.length) throw new AiError("invalid_arguments", `Fonti inesistenti: ${missing.join(", ")}.`, { httpStatus: 400 });
  return found;
}

export function registerTool<A>(tool: ToolDefinition<A>) {
  if (tools.some((entry) => entry.name === tool.name)) throw new Error(`Strumento duplicato: ${tool.name}`);
  tools.push(tool as ToolDefinition<unknown>);
}

export function toolByName(name: string) {
  return tools.find((entry) => entry.name === name) ?? null;
}

export function toolCatalog(): AgentToolInfo[] {
  return tools.map((tool) => ({
    name: tool.name, description: tool.description, category: tool.category, permissions: tool.permissions, persistentEffects: tool.persistentEffects,
    requiresConfirmation: tool.requiresConfirmation, modelCallable: tool.modelCallable, maxResults: tool.maxResults, parameters: tool.parameters,
  }));
}

/** Sprint 05.7 · categorie di dati che il risultato di uno strumento contiene (le sue letture `read.*`). */
export function toolCategories(tool: { permissions: AgentPermissionKey[] }): AgentDataCategory[] {
  return tool.permissions.filter((key) => key.startsWith("read.")).map((key) => key.slice(5) as AgentDataCategory);
}

/**
 * Strumenti offerti al modello: solo quelli invocabili, con tutte le autorizzazioni concesse e il cui risultato è condivisibile
 * con la connessione (`share.*` per ogni categoria letta). Così il modello non chiede dati che non potrebbe ricevere.
 */
export function availableTools(permissions: Set<AgentPermissionKey>) {
  return tools.filter((tool) => tool.modelCallable && tool.permissions.every((key) => permissions.has(key))
    && toolCategories(tool).every((category) => canShare(permissions, category)));
}

/**
 * Sprint 09.4 · permessi che mancano perché il modello possa usare uno strumento: le autorizzazioni dichiarate e, per ogni
 * categoria letta, la condivisione con la connessione. Nessun doppione e nessuna condivisione già concessa.
 */
export function missingPermissions(tool: { permissions: AgentPermissionKey[] }, permissions: Set<AgentPermissionKey>): AgentPermissionKey[] {
  const missing = new Set<AgentPermissionKey>(tool.permissions.filter((key) => !permissions.has(key)));
  for (const category of toolCategories(tool)) if (!permissions.has(`share.${category}`)) missing.add(`share.${category}`);
  return [...missing];
}

/** Strumenti che il modello potrebbe chiamare ma che non sono concessi, con i permessi che mancano. */
export function unavailableTools(permissions: Set<AgentPermissionKey>) {
  return tools.filter((tool) => tool.modelCallable).map((tool) => ({ name: tool.name, category: tool.category, missing: missingPermissions(tool, permissions) }))
    .filter((tool) => tool.missing.length > 0);
}

const capabilities: Record<string, string> = {
  "proposals.missions": "preparare bozze di missioni, date e serie",
  "proposals.missions.revise": "preparare bozze di missioni, date e serie",
  "proposals.planning": "preparare proposte di pianificazione",
  "proposals.strategy": "preparare proposte strategiche",
  "proposals.savings": "preparare versamenti e obiettivi di risparmio",
  "proposals.savings.mission": "preparare missioni di risparmio",
  "proposals.body": "preparare schede e sessioni di THE BODY",
  "proposals.body.revise": "preparare schede e sessioni di THE BODY",
  "proposals.academy": "preparare proposte per THE ACADEMY",
  "proposals.briefcase": "preparare missioni di THE BRIEFCASE",
  "proposals.break": "preparare pratica e sessioni di THE BREAK",
  "proposals.cypher": "preparare proposte per THE CYPHER",
  "proposals.mind": "preparare proposte per THE MIND",
};
const readSubjects: Partial<Record<AgentDataCategory, string>> = {
  missions: "le missioni", areas: "aree e obiettivi", calendar: "il calendario", history: "lo storico delle modifiche", imports: "le conversazioni importate",
  memory: "la memoria", conversations: "la cronologia della chat", strategy: "la strategia", economy: "l'economia", body: "gli allenamenti di THE BODY",
  health: "i dati di salute di THE BODY", academy: "THE ACADEMY", briefcase: "THE BRIEFCASE", break: "THE BREAK", cypher: "THE CYPHER", mind: "THE MIND",
};

/** Sprint 09.4 · ciò che uno strumento permette di fare, in parole: per il riquadro «Permesso necessario» della chat. */
export function toolCapability(name: string): string {
  if (capabilities[name]) return capabilities[name];
  const tool = tools.find((entry) => entry.name === name);
  const category = tool ? toolCategories(tool)[0] : undefined;
  return category ? `consultare ${readSubjects[category] ?? category}` : `usare lo strumento ${name}`;
}

export interface ToolResult {
  tool: string;
  /** Sprint 05.7 · categorie dei dati contenuti nel risultato: il risultato va al modello solo se tutte sono condivisibili. */
  categories: AgentDataCategory[];
  category: AgentToolCategory | "unknown";
  status: "completed" | "denied" | "invalid" | "failed";
  errorCode: string | null;
  message: string | null;
  output: ToolOutput | null;
  args: unknown;
}

/** Validazione e invocazione: nome in allowlist, invocabile dal modello, autorizzazioni, parametri chiusi. */
export async function invokeTool(context: ToolContext, name: unknown, rawArgs: unknown): Promise<ToolResult> {
  const result = await invokeToolInner(context, name, rawArgs);
  const tool = tools.find((entry) => entry.name === result.tool);
  // Derived data keeps its nature: a result that includes economic figures is economic data, whatever tool produced it.
  const categories = new Set<AgentDataCategory>([...(tool ? toolCategories(tool) : []), ...(result.output?.categories ?? [])]);
  return { ...result, categories: [...categories] };
}

async function invokeToolInner(context: ToolContext, name: unknown, rawArgs: unknown): Promise<Omit<ToolResult, "categories">> {
  const tool = typeof name === "string" ? tools.find((entry) => entry.name === name) : undefined;
  const label = typeof name === "string" ? name.slice(0, 80) : "?";
  if (!tool) return { tool: label, category: "unknown", status: "invalid", errorCode: "unknown_tool", message: `Strumento inesistente: ${label}.`, output: null, args: null };
  if (!tool.modelCallable) return { tool: tool.name, category: tool.category, status: "denied", errorCode: "not_model_callable", message: "Strumento riservato al proprietario: il modello non può confermare né scrivere.", output: null, args: null };
  // Sprint 05.7 · il risultato di uno strumento invocato dal modello torna al modello: servono lettura e condivisione.
  const missing = missingPermissions(tool, context.permissions);
  if (missing.length) return { tool: tool.name, category: tool.category, status: "denied", errorCode: "permission_denied", message: `Autorizzazione mancante: ${missing.join(", ")}.`, output: null, args: null };
  let args: unknown;
  try { args = tool.params.parse(rawArgs ?? {}, ""); }
  catch (error) {
    return { tool: tool.name, category: tool.category, status: "invalid", errorCode: "invalid_arguments", message: error instanceof SchemaError ? error.message.slice(0, 300) : "Parametri non validi.", output: null, args: null };
  }
  if (context.signal.aborted) return { tool: tool.name, category: tool.category, status: "failed", errorCode: "cancelled", message: "Annullato.", output: null, args };
  try {
    const output = await tool.run(context, args);
    return { tool: tool.name, category: tool.category, status: "completed", errorCode: null, message: null, output, args };
  } catch (error) {
    if (error instanceof AiError) return { tool: tool.name, category: tool.category, status: error.code === "invalid_arguments" || error.code === "invalid_operations" ? "invalid" : "failed", errorCode: error.code, message: error.message.slice(0, 500), output: null, args };
    const status = error && typeof error === "object" && "status" in error ? Number(error.status) : 0;
    if (status >= 400 && status < 500) return { tool: tool.name, category: tool.category, status: "invalid", errorCode: "invalid_arguments", message: (error as Error).message.slice(0, 300), output: null, args };
    return { tool: tool.name, category: tool.category, status: "failed", errorCode: "tool_failed", message: "Lettura locale non riuscita.", output: null, args };
  }
}

export { plusDay };
