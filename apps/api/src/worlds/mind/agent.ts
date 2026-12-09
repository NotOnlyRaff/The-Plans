import type { MindCompanionResponse, MindEntry } from "@the-plan/contracts/world-mind";
import type { Pool } from "pg";
import { effectivePermissions } from "../../ai/agency/permissions.js";
import { createWorldProposal } from "../../ai/agency/proposals.js";
import { s } from "../../ai/agency/schema.js";
import { readOnly, registerTool } from "../../ai/agency/tools.js";
import { AiError } from "../../ai/errors.js";
import type { AiEnvironment } from "../../ai/runtime.js";
import { createTaskRecord, taskInput } from "../../mission/taskWrite.js";
import { registerWorldProposalHandler, type WorldProposalHandler } from "../proposals.js";
import {
  detectCrisisLanguage,
  invalid,
  MIND_COMPANION_MODES,
  MIND_LINK_RELATIONS,
  mindArea,
  mindLock,
  MissionError,
  objectValue,
  oneOf,
  text,
  uuidValue,
} from "./common.js";
import { createEntry, ENTRY_COLUMNS, getEntry } from "./entries.js";
import { summarizeCheckins } from "./observatory.js";
import { createLink } from "./universe.js";

/**
 * Sprint 07.F · JARVIS REFLECTIVE COMPANION (integrated into the single canonical JARVIS).
 * - Never creates a second agent.
 * - Strictly respects `read.mind`, `share.mind`, `propose.mind` AND per-entry `share_with_jarvis = true`.
 * - Intervenes ONLY on explicit user request; never scans the journal automatically; never diagnoses or therapizes.
 * - Four reflective modes: `listen`, `reflect`, `organize`, `explore`.
 * - Deterministic crisis safety response if severe harm is expressed.
 */
const operation = s.object({
  op: s.enum(["createThought", "createLink", "createMission"] as const),
  title: s.optional(s.string({ max: 200 })),
  body: s.optional(s.string({ max: 4000 })),
  tags: s.optional(s.array(s.string({ max: 40 }), 12, 0)),
  sourceEntryId: s.optional(s.uuid()),
  targetEntryId: s.optional(s.uuid()),
  relation: s.optional(s.enum(["relates", "echoes", "contrasts", "inspires", "grounds", "questions", "links"] as const)),
  note: s.optional(s.string({ max: 300 })),
  dueOn: s.optional(s.date()),
});

const operationsSchema = s.array(operation, 6, 1);

function parse(raw: unknown) {
  const operations = operationsSchema.parse(raw, "operations");
  for (const item of operations) {
    if (item.op === "createThought" && !item.title && !item.body) {
      throw new AiError("invalid_arguments", "Un pensiero proposto richiede un titolo o un testo.", { httpStatus: 400 });
    }
    if (item.op === "createLink" && (!item.sourceEntryId || !item.targetEntryId)) {
      throw new AiError("invalid_arguments", "Un collegamento richiede sia l'elemento sorgente sia la destinazione.", { httpStatus: 400 });
    }
    if (item.op === "createMission" && !item.title) {
      throw new AiError("invalid_arguments", "Una missione proposta richiede un titolo.", { httpStatus: 400 });
    }
  }
  return operations;
}

const handler: WorldProposalHandler = {
  worldId: "mind",
  permission: "propose.mind",
  parse,
  async prepare(db, raw) {
    const operations = parse(raw);
    const conflicts: string[] = [];
    const preview = [];
    for (const item of operations) {
      if (item.op === "createThought") {
        preview.push({
          entity: "task" as const,
          text: `Nuova stella nel Thought Universe (privata di default): «${item.title || item.body?.slice(0, 60)}»`,
          targetId: null,
          ref: null,
        });
      } else if (item.op === "createLink") {
        try {
          const src = await getEntry(db, item.sourceEntryId!);
          const dst = await getEntry(db, item.targetEntryId!);
          preview.push({
            entity: "task" as const,
            text: `Collegamento (${item.relation ?? "relates"}) tra «${src.title || "Senza titolo"}» e «${dst.title || "Senza titolo"}»`,
            targetId: src.id,
            ref: null,
          });
        } catch {
          conflicts.push("Una delle annotazioni indicate per il collegamento non è disponibile.");
        }
      } else {
        preview.push({
          entity: "task" as const,
          text: `Nuova missione esplicita nell'area Lavoro Mentale: «${item.title}»${item.dueOn ? ` · scadenza ${item.dueOn}` : ""}`,
          targetId: null,
          ref: null,
        });
      }
    }
    return {
      preview,
      conflicts,
      sources: [],
      categories: ["mind", ...(operations.some((item) => item.op === "createMission") ? ["missions" as const] : [])],
    };
  },
  async apply(db, raw) {
    const operations = parse(raw);
    await db.query("select pg_advisory_xact_lock($1)", [mindLock]);
    const records: { op: string; id: string }[] = [];
    for (const item of operations) {
      if (item.op === "createThought") {
        const entry = await createEntry(db, {
          room: "thought",
          kind: "star",
          title: item.title ?? "",
          body: item.body ?? "",
          tags: item.tags ?? [],
          inUniverse: true,
          privateOnly: true,
          shareWithJarvis: false,
        }, "agent");
        records.push({ op: item.op, id: entry.id });
      } else if (item.op === "createLink") {
        const link = await createLink(db, {
          sourceEntryId: item.sourceEntryId,
          targetKind: "entry",
          targetEntryId: item.targetEntryId,
          relation: item.relation ?? "relates",
          note: item.note ?? "",
        });
        records.push({ op: item.op, id: link.id });
      } else {
        const task = await createTaskRecord(db, taskInput({
          title: item.title!,
          areaId: mindArea,
          origin: "jarvis",
          ...(item.dueOn ? { dueOn: item.dueOn } : {}),
        }));
        records.push({ op: item.op, id: task.id });
      }
    }
    return { records, created: records.map((r) => r.id), updated: [] };
  },
};

let registered = false;

export function registerMindAgent() {
  if (registered) return;
  registered = true;
  registerWorldProposalHandler(handler);

  registerTool({
    name: "mind.entries",
    description: "Cerca o legge SOLO le annotazioni di THE MIND esplicitamente contrassegnate come condivisibili con JARVIS (le voci private non vengono mai restituite).",
    category: "read",
    permissions: ["read.mind"],
    persistentEffects: "none",
    requiresConfirmation: false,
    modelCallable: true,
    maxResults: 15,
    params: s.object({
      q: s.optional(s.string({ max: 100 })),
      room: s.optional(s.enum(["journal", "mirror", "thought", "philosophy", "memory", "connection", "quiet"] as const)),
      id: s.optional(s.uuid()),
    }),
    parameters: { q: "Termine opzionale", room: "Stanza opzionale", id: "ID voce condivisa opzionale" },
    async run({ pool }, { q, room, id }) {
      const data = await readOnly(pool, async (db) => {
        if (id) {
          const { rows } = await db.query<MindEntry>(
            `select ${ENTRY_COLUMNS} from the_plan.mind_entries
             where id=$1 and deleted_at is null and archived_at is null and share_with_jarvis = true`,
            [id],
          );
          if (!rows[0]) return { deniedOrMissing: true, message: "Voce non trovata o contrassegnata come privata." };
          const e = rows[0];
          return {
            entry: {
              id: e.id, room: e.room, kind: e.kind, title: e.title,
              body: e.body.slice(0, 2000), tags: e.tags, occurredAt: e.occurredAt,
              sourceKind: e.sourceKind, sourceAttribution: e.sourceAttribution, version: e.version,
            },
          };
        }

        const values: unknown[] = [];
        const where = ["deleted_at is null", "archived_at is null", "share_with_jarvis = true"];
        if (room) where.push(`room = $${values.push(room)}`);
        if (q && q.trim()) {
          const like = `%${q.trim()}%`;
          const p = `$${values.push(like)}`;
          where.push(`(title ilike ${p} or body ilike ${p})`);
        }
        const { rows } = await db.query<MindEntry>(
          `select ${ENTRY_COLUMNS} from the_plan.mind_entries where ${where.join(" and ")} order by updated_at desc limit 15`,
          values,
        );
        return {
          items: rows.map((e) => ({
            id: e.id, room: e.room, kind: e.kind, title: e.title,
            excerpt: e.body.slice(0, 240), tags: e.tags, occurredAt: e.occurredAt,
          })),
          note: "Sono incluse solo le annotazioni esplicitamente condivise con JARVIS; tutte le altre restano private.",
        };
      });
      return { data, sources: [], categories: ["mind"] };
    },
  });

  registerTool({
    name: "mind.observatory",
    description: "Restituisce un riepilogo descrittivo SOLO dei check-in di THE MIND esplicitamente condivisi con JARVIS. Nessun punteggio né diagnosi.",
    category: "read",
    permissions: ["read.mind"],
    persistentEffects: "none",
    requiresConfirmation: false,
    modelCallable: true,
    maxResults: 1,
    params: s.object({ days: s.optional(s.int(1, 180)) }),
    parameters: { days: "Periodo in giorni (predefinito 30)" },
    async run({ pool }, { days }) {
      const span = days ?? 30;
      const data = await readOnly(pool, async (db) => {
        const { rows } = await db.query(
          `select c.id, c.recorded_at as "recordedAt", c.emotions, c.energy, c.stress, c.sleep_quality as "sleepQuality",
            c.focus, c.rest, c.mental_load as "mentalLoad", c.motivation, c.context_note as "contextNote",
            c.entry_id as "entryId", null::text as "entryTitle", c.share_with_jarvis as "shareWithJarvis",
            c.version, c.created_at as "createdAt", c.updated_at as "updatedAt"
           from the_plan.mind_checkins c
           where c.share_with_jarvis = true and c.recorded_at >= now() - make_interval(days => $1)
           order by c.recorded_at desc limit 100`,
          [span],
        );
        const summary = summarizeCheckins(rows as never[], span);
        return {
          days: span,
          sharedCheckins: summary.totalCheckins,
          metrics: summary.metrics,
          emotionDistribution: summary.emotionDistribution,
          recurrences: summary.recurrences,
          note: summary.note,
        };
      });
      return { data, sources: [], categories: ["mind"] };
    },
  });

  registerTool({
    name: "proposals.mind",
    description: "Prepara, previa conferma esplicita del proprietario, un nuovo pensiero nel Thought Universe, un collegamento tra pensieri o una missione esplicita nell'area Lavoro Mentale.",
    category: "propose",
    permissions: ["propose.mind", "read.mind"],
    persistentEffects: "proposal-only",
    requiresConfirmation: true,
    modelCallable: true,
    maxResults: 6,
    params: s.object({
      title: s.string({ max: 160, min: 1 }),
      rationale: s.string({ max: 1500 }),
      operations: operationsSchema,
    }),
    parameters: {
      title: "Titolo della proposta",
      rationale: "Motivazione",
      operations: "Elenco di {op:createThought|createLink|createMission, ...}",
    },
    async run(context, args) {
      const { proposal, duplicate } = await createWorldProposal(context.pool, {
        environment: context.environment,
        origin: "agent",
        conversationId: context.conversationId,
        runId: context.runId,
        connectionId: context.connectionId,
      }, { ...args, worldId: "mind" });
      return { data: { proposalId: proposal.id, status: proposal.status, duplicate }, sources: [], proposal };
    },
  });
}

/** Deterministic local Reflective Companion endpoint (no external paid provider required; respects `read.mind` + per-entry consent). */
export async function runReflectiveCompanion(pool: Pool, environment: AiEnvironment, raw: unknown): Promise<MindCompanionResponse> {
  const body = objectValue(raw);
  const mode = oneOf(body.mode, MIND_COMPANION_MODES, "modalità Reflective Companion", "listen");
  const prompt = text(body.prompt, "messaggio", 4000).trim();
  const requestedIds = Array.isArray(body.entryIds) ? body.entryIds.slice(0, 8).map((id) => uuidValue(id)) : [];
  const includeObservatory = body.includeObservatory === true;

  if (!prompt && requestedIds.length === 0) {
    invalid("Scrivi un pensiero o seleziona una voce condivisa su cui riflettere.");
  }

  // Crisis safeguard takes precedence over everything, even before reading data.
  if (detectCrisisLanguage(prompt)) {
    return {
      mode,
      safetyNotice: true,
      response: "Leggo parole che segnalano un momento di grave difficoltà o pericolo. Non sono un medico né uno psicologo, ma la tua sicurezza viene prima di tutto: non restare solo in questo momento. Contatta subito una persona di fiducia, un professionista sanitario oppure un servizio di supporto immediato: in Italia il 112 (emergenze) o Telefono Amico Italia al 02 2327 2327 (tutti i giorni 10–24).",
      questions: [],
      suggestedLinks: [],
      consultedEntryIds: [],
      providerMode: "local-reflective",
      disclaimer: "JARVIS Reflective Companion non è un terapeuta né un servizio di emergenza.",
    };
  }

  // Permission enforcement: reading any Mind entries or observatory data requires `read.mind`.
  let consulted: MindEntry[] = [];
  if (requestedIds.length > 0 || includeObservatory) {
    const perms = await effectivePermissions(pool, environment, null);
    if (!perms.has("read.mind")) {
      throw new MissionError(403, "L'autorizzazione locale «read.mind» è disattivata o revocata. Attivala nelle autorizzazioni di JARVIS per consultare voci condivise di THE MIND.");
    }

    if (requestedIds.length > 0) {
      const { rows } = await pool.query<MindEntry>(
        `select ${ENTRY_COLUMNS} from the_plan.mind_entries
         where id = any($1::uuid[]) and deleted_at is null and archived_at is null and share_with_jarvis = true`,
        [requestedIds],
      );
      if (rows.length === 0) {
        throw new MissionError(403, "Le annotazioni selezionate sono private. Contrassegna esplicitamente una voce come condivisibile con JARVIS prima di includerla nella riflessione.");
      }
      consulted = rows;
    }
  }

  const combinedText = [prompt, ...consulted.map((e) => `${e.title} ${e.body}`)].join("\n");
  if (detectCrisisLanguage(combinedText)) {
    return {
      mode,
      safetyNotice: true,
      response: "Nei testi condivisi emergono segnali di grave pericolo o sofferenza acuta. Ti invito con cura a parlarne con una persona fidata, un professionista o i servizi di emergenza (112 / Telefono Amico 02 2327 2327). Qui non effettuo diagnosi né interventi clinici.",
      questions: [],
      suggestedLinks: [],
      consultedEntryIds: consulted.map((e) => e.id),
      providerMode: "local-reflective",
      disclaimer: "JARVIS Reflective Companion non sostituisce il supporto umano o clinico.",
    };
  }

  // Suggest links purely based on shared tags/keywords among explicitly shared entries (deterministic, transparent).
  const suggestedLinks: MindCompanionResponse["suggestedLinks"] = [];
  if (mode === "organize" && consulted.length >= 2) {
    for (let i = 0; i < consulted.length; i += 1) {
      for (let j = i + 1; j < consulted.length; j += 1) {
        const a = consulted[i]!;
        const b = consulted[j]!;
        const sharedTags = a.tags.filter((t) => b.tags.some((bt) => bt.toLowerCase() === t.toLowerCase()));
        if (sharedTags.length > 0) {
          suggestedLinks.push({
            sourceId: a.id,
            targetId: b.id,
            reason: `Condividono i tag: ${sharedTags.map((t) => `#${t}`).join(", ")}.`,
          });
        } else if (a.room !== b.room) {
          suggestedLinks.push({
            sourceId: a.id,
            targetId: b.id,
            reason: `Collegamento trasversale tra ${a.room} e ${b.room} da valutare manualmente.`,
          });
        }
      }
    }
  }

  const titles = consulted.map((e) => e.title || "(senza titolo)");
  const contextLine = titles.length > 0 ? `Ho letto solo le voci che hai autorizzato (${titles.join(", ")}). ` : "";

  let response: string;
  let questions: string[];

  if (mode === "listen") {
    response = `${contextLine}Ti ascolto senza fretta e senza cercare subito una soluzione. Quello che hai scritto merita spazio così com'è: non devi trasformarlo in un compito o migliorarlo adesso.`;
    questions = [
      "Qual è la parte di questo pensiero che senti più viva in questo momento?",
      "C'è qualcosa che desideri semplicemente nominare, senza doverlo risolvere oggi?",
    ];
  } else if (mode === "reflect") {
    response = `${contextLine}Possiamo osservare questo tema con calma, partendo dalle tue parole e lasciando aperte le risposte.`;
    questions = [
      "Che cosa ti ha fatto soffermare proprio su questo dettaglio?",
      "Se rileggessi questa pagina tra sei mesi, quale sfumatura vorresti ricordare?",
      "C'è una tensione tra ciò che desideri e ciò che senti di dover fare?",
    ];
  } else if (mode === "organize") {
    const tagPool = [...new Set(consulted.flatMap((e) => e.tags))];
    response = `${contextLine}Per mettere ordine senza irrigidire i pensieri, puoi raggruppare i frammenti in una Costellazione (se già collegati) oppure in una Nebulosa (se il tema è ancora aperto).${tagPool.length ? ` Tag ricorrenti nelle voci condivise: ${tagPool.join(", ")}.` : ""}`;
    questions = [
      "Quale filo comune unisce questi pensieri?",
      "Preferisci tenerli come pura riflessione oppure collegare uno di essi a una decisione o missione esistente?",
    ];
  } else {
    // explore
    response = `${contextLine}Ecco alcune prospettive possibili — nessuna è una verità psicologica, sono solo angolazioni diverse da provare a indossare e poi scartare se non ti rispecchiano.`;
    questions = [
      "Come apparirebbe questa situazione osservata con curiosità invece che con giudizio?",
      "Quale ipotesi implicita stai dando per scontata, e cosa succederebbe se fosse soltanto parziale?",
      "Quale valore della tua Philosophy Room dialoga con ciò che stai vivendo?",
    ];
  }

  void MIND_LINK_RELATIONS;

  return {
    mode,
    safetyNotice: false,
    response,
    questions,
    suggestedLinks: suggestedLinks.slice(0, 5),
    consultedEntryIds: consulted.map((e) => e.id),
    providerMode: "local-reflective",
    disclaimer: "Modalità Reflective Companion locale: nessuna diagnosi, nessuna memorizzazione automatica nella memoria globale, nessun invio a provider esterni.",
  };
}
