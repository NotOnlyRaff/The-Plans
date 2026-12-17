import { AiError } from "../../ai/errors.js";
import { createWorldProposal } from "../../ai/agency/proposals.js";
import { s } from "../../ai/agency/schema.js";
import { readOnly, registerTool } from "../../ai/agency/tools.js";
import { createTaskRecord, taskInput } from "../../mission/taskWrite.js";
import { registerWorldProposalHandler, type WorldProposalHandler } from "../proposals.js";
import { legacyCatalog } from "./data/legacy-catalog.js";
import { breakOverview, listBreak } from "./store.js";

const sourceKinds = ["practice", "activity", "journal", "production", "analysis"] as const;
const operation = s.object({
  op: s.enum(["practiceMission"] as const),
  title: s.string({ min: 1, max: 180 }),
  instructions: s.optional(s.string({ max: 1200 })),
  minutes: s.optional(s.int(1, 600)),
  day: s.optional(s.date()),
});
const operationList = s.array(operation, 8, 1);

const proposalHandler: WorldProposalHandler = {
  worldId: "break",
  permission: "propose.break",
  parse: (raw) => operationList.parse(raw, "operations"),
  async prepare(_db, raw) {
    const operations = operationList.parse(raw, "operations");
    return { preview: operations.map((entry) => ({
      entity: "task" as const, targetId: null, ref: null,
      text: `Nuova pratica «${entry.title}»${entry.day ? ` · ${entry.day}` : ""}${entry.minutes ? ` · ${entry.minutes} min previsti` : ""}`,
    })), conflicts: [], sources: [], categories: ["break", "missions", ...(operations.some((entry) => entry.day) ? ["calendar" as const] : [])] };
  },
  async apply(db, raw) {
    const records: { op: string; id: string }[] = [];
    for (const entry of operationList.parse(raw, "operations")) {
      if (!entry.title.trim()) throw new AiError("invalid_arguments", "Indica il titolo della pratica.", { httpStatus: 400 });
      const task = await createTaskRecord(db, taskInput({
        title: entry.title, areaId: "musica", origin: "jarvis",
        ...(entry.instructions ? { description: entry.instructions } : {}),
        ...(entry.minutes ? { estimatedMinutes: entry.minutes } : {}),
        ...(entry.day ? { scheduledOn: entry.day } : {}),
      }));
      records.push({ id: task.id, op: entry.op });
    }
    return { records, created: records.map(({ id }) => id), updated: [] };
  },
};

let registered = false;

export function registerBreakAgent() {
  if (registered) return;
  registered = true;
  registerWorldProposalHandler(proposalHandler);
  registerTool({
    name: "break.curriculum", description: "Consulta il percorso originale di THE BREAK e il glossario. Collega i concetti a esempi ed esercizi, senza giudizi sul talento.",
    category: "read", permissions: ["read.break"], persistentEffects: "none", requiresConfirmation: false, modelCallable: true, maxResults: 18,
    params: s.object({ q: s.string({ min: 1, max: 100 }) }), parameters: { q: "Termine musicale, settimana o modulo" },
    async run(_context, { q }) {
      const phrase = q.toLocaleLowerCase("it");
      const matches = (entry: string) => entry.toLocaleLowerCase("it").includes(phrase);
      const glossary = legacyCatalog.glossary.filter((entry) => matches(entry.term)).slice(0, 6);
      const lessons = legacyCatalog.modules.flatMap((module) => module.weeks.flatMap((week) => matches(module.title + " " + week.title + " " + week.goal)
        ? [{ module: module.title, week: week.title, id: week.id, goal: week.goal, tasks: week.tasks.slice(0, 8) }] : [])).slice(0, 12);
      return { data: { glossary, lessons }, sources: [], categories: ["break"] };
    },
  });
  registerTool({
    name: "break.practice", description: "Legge progressi musicali, durata effettiva e, se richieste, schede autorizzate. Nessun accesso al file audio.",
    category: "read", permissions: ["read.break"], persistentEffects: "none", requiresConfirmation: false, modelCallable: true, maxResults: 12,
    params: s.object({ kind: s.optional(s.enum(sourceKinds)), q: s.optional(s.string({ max: 120 })) }),
    parameters: { kind: "practice|activity|journal|production|analysis, omesso per un riepilogo", q: "Termine opzionale" },
    async run({ pool }, { kind, q }) {
      return readOnly(pool, async (db) => {
        if (!kind) {
          const { completed, actualMinutes, practice } = await breakOverview(db);
          return { data: { completed, actualMinutes, practice }, sources: [], categories: ["break"] };
        }
        const { items, total } = await listBreak(db, kind, { q, limit: 12 });
        return { data: { items: items.map(({ id, title, body, date, state }) => ({ id, title, date, state, excerpt: body.slice(0, 700) })), total },
          sources: items.map(({ id, title, version }) => ({ kind: "world_record", id, title, revision: String(version) })), categories: ["break"] };
      });
    },
  });
  registerTool({
    name: "proposals.break", description: "Prepara esercizi e sessioni da confermare nel sistema missioni e calendario. Formulali come pratica musicale concreta.",
    category: "propose", permissions: ["propose.break", "read.break", "read.missions", "read.calendar"], persistentEffects: "proposal-only",
    requiresConfirmation: true, modelCallable: true, maxResults: 8,
    params: s.object({ title: s.string({ min: 1, max: 160 }), rationale: s.string({ max: 1000 }), operations: operationList }),
    parameters: { title: "Titolo della proposta", rationale: "Obiettivo musicale", operations: "Elenco di {op:practiceMission,title,instructions?,minutes?,day?}" },
    async run(context, args) {
      const { proposal, duplicate } = await createWorldProposal(context.pool, { origin: "agent", environment: context.environment,
        conversationId: context.conversationId, connectionId: context.connectionId, runId: context.runId }, { ...args, worldId: "break" });
      return { data: { proposalId: proposal.id, status: proposal.status, duplicate }, sources: [], proposal };
    },
  });
}
