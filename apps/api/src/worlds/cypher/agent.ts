import { createWorldProposal } from "../../ai/agency/proposals.js";
import { s } from "../../ai/agency/schema.js";
import { readOnly, registerTool } from "../../ai/agency/tools.js";
import { AiError } from "../../ai/errors.js";
import { createTaskRecord, taskInput } from "../../mission/taskWrite.js";
import { registerWorldProposalHandler, type WorldProposalHandler } from "../proposals.js";
import { cypherArea, cypherLock } from "./common.js";
import { technique, techniques } from "./content.js";
import { createRecord, listRecords } from "./records.js";
import { createAnnotation, getText, listTexts } from "./texts.js";

/**
 * Sprint 07 · JARVIS ARTISTIC & WRITING MENTOR (mode B only). JARVIS reads what the owner authorised (`read.cypher`; the
 * catalog of techniques too, so a revoked permission really blocks the world), never receives audio, never rewrites a text:
 * it prepares proposals (ideas marked as assistant proposals, figure annotations as hypotheses, missions) that the owner
 * confirms. Permissions are checked again at confirmation by the canonical Proposal Engine.
 */
const operation = s.object({
  op: s.enum(["createIdea", "annotate", "createMission"] as const),
  title: s.string({ max: 200, min: 1 }),
  body: s.optional(s.string({ max: 4000 })),
  textId: s.optional(s.uuid()),
  expectedVersion: s.optional(s.int(1, 1_000_000)),
  lineId: s.optional(s.string({ max: 60 })),
  figure: s.optional(s.string({ max: 80 })),
  dueOn: s.optional(s.date()),
});
const operationsSchema = s.array(operation, 8, 1);

function parse(raw: unknown) {
  const operations = operationsSchema.parse(raw, "operations");
  for (const entry of operations) {
    if (entry.op === "annotate" && (!entry.textId || !entry.lineId || entry.expectedVersion === undefined)) {
      throw new AiError("invalid_arguments", "Un'annotazione richiede testo, riga e versione.", { httpStatus: 400 });
    }
  }
  return operations;
}

const handler: WorldProposalHandler = {
  worldId: "cypher",
  permission: "propose.cypher",
  parse,
  async prepare(db, raw) {
    const operations = parse(raw);
    const conflicts: string[] = [];
    const preview = [];
    for (const entry of operations) {
      if (entry.op === "annotate") {
        try {
          const target = await getText(db, entry.textId!);
          if (target.version !== entry.expectedVersion) conflicts.push(`Il testo «${target.title}» è cambiato dopo la proposta.`);
          preview.push({ entity: "task" as const, text: `Ipotesi «${entry.figure ?? entry.title}» sulla riga ${entry.lineId} di «${target.title}» (non modifica il testo)`, targetId: target.id, ref: null });
        } catch { conflicts.push("Il testo indicato non è disponibile."); }
      } else if (entry.op === "createIdea") {
        preview.push({ entity: "task" as const, text: `Nuova idea proposta da JARVIS: «${entry.title}»`, targetId: null, ref: null });
      } else {
        preview.push({ entity: "task" as const, text: `Nuova missione «${entry.title}» nell’area Rap${entry.dueOn ? ` · scadenza ${entry.dueOn}` : ""}`, targetId: null, ref: null });
      }
    }
    return { preview, conflicts, sources: [], categories: ["cypher", ...(operations.some((e) => e.op === "createMission") ? ["missions" as const] : [])] };
  },
  async apply(db, raw) {
    const operations = parse(raw);
    await db.query("select pg_advisory_xact_lock($1)", [cypherLock]);
    const records: { op: string; id: string }[] = [];
    for (const entry of operations) {
      if (entry.op === "annotate") {
        const target = await getText(db, entry.textId!);
        if (target.version !== entry.expectedVersion) throw new AiError("stale_target", "Il testo è cambiato: la proposta non è più valida.", { httpStatus: 409 });
        const annotation = await createAnnotation(db, target.id, { kind: "figura", status: "hypothesis", lineId: entry.lineId, label: entry.figure ?? entry.title, body: entry.body ?? "" }, "agent");
        records.push({ op: entry.op, id: annotation.id });
      } else if (entry.op === "createIdea") {
        const idea = await createRecord(db, "idea", { title: entry.title, body: entry.body ?? "", tags: ["proposta-jarvis"], details: { type: "frammento" } }, "agent");
        records.push({ op: entry.op, id: idea.id });
      } else {
        const task = await createTaskRecord(db, taskInput({ title: entry.title, areaId: cypherArea, origin: "jarvis", ...(entry.dueOn ? { dueOn: entry.dueOn } : {}) }));
        records.push({ op: entry.op, id: task.id });
      }
    }
    return { records, created: records.map(({ id }) => id), updated: [] };
  },
};

let registered = false;

export function registerCypherAgent() {
  if (registered) return;
  registered = true;
  registerWorldProposalHandler(handler);
  registerTool({
    name: "cypher.texts", description: "Cerca testi autorizzati di THE CYPHER o ne legge uno (estratto delle prime righe). Mai l'audio delle registrazioni.",
    category: "read", permissions: ["read.cypher"], persistentEffects: "none", requiresConfirmation: false, modelCallable: true, maxResults: 10,
    params: s.object({ q: s.optional(s.string({ max: 100 })), id: s.optional(s.uuid()) }),
    parameters: { q: "Termine opzionale", id: "ID facoltativo del testo da leggere" },
    async run({ pool }, { q, id }) {
      if (id) {
        const text = await readOnly(pool, (db) => getText(db, id));
        const lines = text.sections.flatMap((section) => section.lines.map((line, index) => ({ lineId: `${section.id}:${index}`, section: section.label || section.kind, line }))).slice(0, 80);
        return { data: { id: text.id, title: text.title, form: text.form, version: text.version, concept: text.concept, lines }, sources: [{ kind: "world_record", id: text.id, title: text.title, revision: String(text.version) }], categories: ["cypher"] };
      }
      const result = await readOnly(pool, (db) => listTexts(db, { q, limit: "10" }));
      return { data: { items: result.items.map(({ id: textId, title, form, excerpt, lines }) => ({ id: textId, title, form, excerpt, lines })), total: result.total }, sources: [], categories: ["cypher"] };
    },
  });
  registerTool({
    name: "cypher.lexicon", description: "Cerca nel Lessico personale autorizzato (definizioni documentate e personali distinte).",
    category: "read", permissions: ["read.cypher"], persistentEffects: "none", requiresConfirmation: false, modelCallable: true, maxResults: 20,
    params: s.object({ q: s.optional(s.string({ max: 100 })) }),
    parameters: { q: "Parola o termine" },
    async run({ pool }, { q }) {
      const result = await readOnly(pool, (db) => listRecords(db, "lexeme", { q, limit: "20" }));
      return { data: { items: result.items.map(({ title, details }) => ({ word: title, meaning: details.meaning ?? null, kind: details.definitionKind ?? null, synonyms: details.synonyms ?? [] })) }, sources: [], categories: ["cypher"] };
    },
  });
  registerTool({
    name: "cypher.techniques", description: "Spiega una tecnica o figura retorica dell'enciclopedia di THE CYPHER (esempi originali, differenze, esercizi).",
    category: "read", permissions: ["read.cypher"], persistentEffects: "none", requiresConfirmation: false, modelCallable: true, maxResults: 50,
    params: s.object({ slug: s.optional(s.string({ max: 80 })) }),
    parameters: { slug: "Identificativo della tecnica, ad esempio metafora; vuoto per l'elenco" },
    async run(_context, { slug }) {
      if (slug) {
        const found = technique(slug);
        return { data: found ?? { error: "Tecnica non presente nell'enciclopedia." }, sources: [], categories: ["cypher"] };
      }
      return { data: { items: techniques.map(({ slug: id, name, category }) => ({ slug: id, name, category })) }, sources: [], categories: ["cypher"] };
    },
  });
  registerTool({
    name: "cypher.progress", description: "Riepiloga attività documentate (sessioni, testi, percorso). Nessun punteggio o giudizio artistico.",
    category: "read", permissions: ["read.cypher"], persistentEffects: "none", requiresConfirmation: false, modelCallable: true, maxResults: 1,
    params: s.object({ days: s.optional(s.int(1, 366)) }),
    parameters: { days: "Giorni da considerare (predefinito 30)" },
    async run({ pool }, { days }) {
      const data = await readOnly(pool, async (db) => {
        const span = days ?? 30;
        const sessions = (await db.query<{ kind: string; n: string }>(`select kind, count(*) as n from the_plan.cypher_sessions where started_at > now() - make_interval(days => $1) group by kind`, [span])).rows;
        const texts = (await db.query<{ n: string }>(`select count(*) as n from the_plan.cypher_texts where updated_at > now() - make_interval(days => $1)`, [span])).rows[0]!;
        const path = (await db.query<{ technique: string; state: string }>("select technique,state from the_plan.cypher_records where kind='path-step'")).rows;
        return { days: span, sessions: Object.fromEntries(sessions.map((r) => [r.kind, Number(r.n)])), textsTouched: Number(texts.n), path };
      });
      return { data, sources: [], categories: ["cypher"] };
    },
  });
  registerTool({
    name: "proposals.cypher", description: "Prepara, previa conferma, idee (marcate come proposte dell'assistente), ipotesi di figure su una riga o missioni dell'area Rap. Non riscrive mai un testo.",
    category: "propose", permissions: ["propose.cypher", "read.cypher"], persistentEffects: "proposal-only", requiresConfirmation: true, modelCallable: true, maxResults: 8,
    params: s.object({ title: s.string({ max: 160, min: 1 }), rationale: s.string({ max: 1500 }), operations: operationsSchema }),
    parameters: { title: "Titolo della proposta", rationale: "Motivo", operations: "Elenco di {op:createIdea|annotate|createMission,title,body?,textId?,expectedVersion?,lineId?,figure?,dueOn?}" },
    async run(context, args) {
      const { proposal, duplicate } = await createWorldProposal(context.pool, {
        environment: context.environment, origin: "agent", conversationId: context.conversationId, runId: context.runId, connectionId: context.connectionId,
      }, { ...args, worldId: "cypher" });
      return { data: { proposalId: proposal.id, status: proposal.status, duplicate }, sources: [], proposal };
    },
  });
}
