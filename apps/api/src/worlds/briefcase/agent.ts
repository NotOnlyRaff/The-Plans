import type { BriefcaseKind } from "@the-plan/contracts/world-briefcase";
import { createWorldProposal } from "../../ai/agency/proposals.js";
import { s } from "../../ai/agency/schema.js";
import { readOnly, registerTool } from "../../ai/agency/tools.js";
import { AiError } from "../../ai/errors.js";
import { createTaskRecord, taskInput } from "../../mission/taskWrite.js";
import { getWorldItem, listWorldItems } from "../../mission/worldStore.js";
import { registerWorldProposalHandler, type WorldProposalHandler } from "../proposals.js";
import { financeTotals } from "./finance.js";
import { briefcaseArea, briefcaseLock, listBriefcase } from "./store.js";

const readable = ["experience", "role", "progress", "skill", "evidence", "knowledge", "phase", "opportunity", "portfolio", "idea"] as const satisfies readonly BriefcaseKind[];
const operation = s.object({
  op: s.enum(["createMission"] as const),
  title: s.string({ max: 160, min: 1 }),
  projectId: s.optional(s.uuid()),
  dueOn: s.optional(s.date()),
});
const operationsSchema = s.array(operation, 10, 1);

const handler: WorldProposalHandler = {
  worldId: "briefcase",
  permission: "propose.briefcase",
  parse: (raw) => operationsSchema.parse(raw, "operations"),
  async prepare(db, raw) {
    const operations = operationsSchema.parse(raw, "operations");
    const conflicts: string[] = [];
    const preview = [];
    for (const entry of operations) {
      let projectTitle = "";
      if (entry.projectId) {
        try {
          const project = await getWorldItem(db, briefcaseArea, "projects", entry.projectId);
          if (project.archivedAt) conflicts.push("Il progetto indicato è archiviato.");
          else projectTitle = project.title;
        } catch { conflicts.push("Il progetto indicato non è disponibile nell’area Lavoro."); }
      }
      preview.push({
        entity: "task" as const, text: `Nuova missione «${entry.title}»${projectTitle ? ` · ${projectTitle}` : ""}${entry.dueOn ? ` · scadenza ${entry.dueOn}` : ""}`,
        targetId: null, ref: null,
      });
    }
    return { preview, conflicts, sources: [], categories: ["briefcase", "missions", ...(operations.some((entry) => entry.projectId) ? ["areas" as const] : [])] };
  },
  async apply(db, raw) {
    const operations = operationsSchema.parse(raw, "operations");
    await db.query("SELECT pg_advisory_xact_lock($1)", [briefcaseLock]);
    const records: { op: string; id: string }[] = [];
    for (const entry of operations) {
      if (entry.projectId) {
        const project = await getWorldItem(db, briefcaseArea, "projects", entry.projectId);
        if (project.archivedAt) throw new AiError("stale_target", "Il progetto è stato archiviato.", { httpStatus: 409 });
      }
      const task = await createTaskRecord(db, taskInput({
        title: entry.title, areaId: briefcaseArea, origin: "jarvis",
        ...(entry.projectId ? { projectId: entry.projectId } : {}),
        ...(entry.dueOn ? { dueOn: entry.dueOn } : {}),
      }));
      records.push({ op: entry.op, id: task.id });
    }
    return { records, created: records.map(({ id }) => id), updated: [] };
  },
};

let registered = false;

export function registerBriefcaseAgent() {
  if (registered) return;
  registered = true;
  registerWorldProposalHandler(handler);
  registerTool({
    name: "briefcase.search", description: "Cerca schede professionali autorizzate: esperienze, progressi, competenze, procedure, fasi e opportunità.",
    category: "read", permissions: ["read.briefcase"], persistentEffects: "none", requiresConfirmation: false, modelCallable: true, maxResults: 12,
    params: s.object({ kind: s.enum(readable), q: s.optional(s.string({ max: 100 })) }),
    parameters: { kind: readable.join("|"), q: "Termine opzionale" },
    async run({ pool }, { kind, q }) {
      const result = await readOnly(pool, (db) => listBriefcase(db, kind, { q, limit: 12 }));
      const items = result.items.map(({ id, title, body, date, state }) => ({ id, title, date, state, excerpt: body.slice(0, 900) }));
      return {
        data: { items, total: result.total },
        sources: result.items.map(({ id, title, version }) => ({ kind: "world_record", id, title, revision: String(version) })),
        categories: ["briefcase"],
      };
    },
  });
  registerTool({
    name: "briefcase.projects", description: "Elenca progetti canonici attivi in Lavoro e i relativi traguardi.",
    category: "read", permissions: ["read.briefcase", "read.areas"], persistentEffects: "none", requiresConfirmation: false, modelCallable: true, maxResults: 12,
    params: s.object({ q: s.optional(s.string({ max: 100 })) }),
    parameters: { q: "Termine opzionale per il titolo del progetto" },
    async run({ pool }, { q }) {
      const { projects, milestones } = await readOnly(pool, async (db) => {
        const all = await listWorldItems(db, briefcaseArea, "projects");
        const selected = all.filter((p) => !p.archivedAt && (!q || p.title.toLowerCase().includes(q.toLowerCase()))).slice(0, 12);
        const ids = new Set(selected.map((p) => p.id));
        const found = (await listWorldItems(db, briefcaseArea, "milestones")).filter((m) => !m.archivedAt && m.projectId && ids.has(m.projectId)).slice(0, 24);
        return { projects: selected.map(({ id, title, status }) => ({ id, title, status })), milestones: found.map(({ id, title, projectId, targetDate, completed }) => ({ id, title, projectId, targetDate, completed })) };
      });
      return { data: { projects, milestones }, sources: [], categories: ["briefcase", "areas"] };
    },
  });
  registerTool({
    name: "briefcase.finance", description: "Legge i totali attribuiti dal registro economico per un periodo. Gli importi sono in centesimi di EUR.",
    category: "read", permissions: ["read.briefcase", "read.economy", "read.areas"], persistentEffects: "none", requiresConfirmation: false, modelCallable: true, maxResults: 1,
    params: s.object({ scope: s.enum(["career", "project"] as const), targetId: s.optional(s.uuid()), from: s.date(), to: s.date() }),
    parameters: { scope: "career|project", targetId: "ID facoltativo di esperienza o progetto", from: "AAAA-MM-GG", to: "AAAA-MM-GG" },
    async run({ pool }, { scope, targetId, from, to }) {
      const data = await readOnly(pool, (db) => financeTotals(db, scope, targetId ?? null, from, to));
      return { data, sources: [], categories: ["briefcase", "economy", "areas"] };
    },
  });
  registerTool({
    name: "proposals.briefcase", description: "Prepara, previa conferma, nuove missioni canoniche per l’area Lavoro.",
    category: "propose", permissions: ["propose.briefcase", "read.briefcase", "read.missions", "read.areas"], persistentEffects: "proposal-only",
    requiresConfirmation: true, modelCallable: true, maxResults: 10,
    params: s.object({ title: s.string({ max: 160, min: 1 }), rationale: s.string({ max: 1500 }), operations: operationsSchema }),
    parameters: { title: "Titolo della proposta", rationale: "Motivo", operations: "Elenco di {op:createMission,title,projectId?,dueOn?}" },
    async run(context, args) {
      const { proposal, duplicate } = await createWorldProposal(context.pool, {
        environment: context.environment, origin: "agent", conversationId: context.conversationId,
        runId: context.runId, connectionId: context.connectionId,
      }, { ...args, worldId: "briefcase" });
      return { data: { proposalId: proposal.id, status: proposal.status, duplicate }, sources: [], proposal };
    },
  });
}
