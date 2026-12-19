import type { SavingsContribution, SavingsDraftItem, SavingsMission } from "@the-plan/contracts/savings";
import type { PoolClient } from "pg";
import { createWorldProposal } from "../ai/agency/proposals.js";
import { s } from "../ai/agency/schema.js";
import { readOnly, registerTool } from "../ai/agency/tools.js";
import { italianDate } from "../ai/agency/previewChanges.js";
import { maxCents } from "../economic/validation.js";
import { foldFocusText } from "../mission/focus.js";
import type { Queryable } from "../mission/db.js";
import { romeDate } from "../mission/recurrence.js";
import { createTaskRecord, taskInput } from "../mission/taskWrite.js";
import { registerWorldProposalHandler, type WorldProposalHandler } from "../worlds/proposals.js";
import { savingsPercent } from "./math.js";
import { contribute, correctContribution, createMissionSavings, missionSavings, readContribution, readSavings, SavingsError, savingsHistory, savingsOverview } from "./store.js";

/**
 * Sprint 09.5.B · JARVIS e le missioni di risparmio.
 * Eccezione limitata alla regola del 06.5 («solo flussi previsti o stimati»): versamenti, prelievi e correzioni di un
 * accantonamento, già avvenuti e dichiarati dal proprietario. Mai pagamenti, entrate, spese o saldi dei conti: questo modulo
 * non scrive economic_entries. Ogni bozza si applica solo con la conferma nella chat.
 */
const cents = () => s.int(1, maxCents);
const day = () => s.optional(s.date());
const noteText = () => s.optional(s.string({ max: 500 }));

const deposit = s.object({ positionId: s.uuid(), cents: cents(), day: day(), note: noteText() });
const correct = s.object({ contributionId: s.uuid(), cents: s.optional(cents()), day: day(), note: noteText() });
const create = s.object({ taskId: s.uuid(), targetCents: cents(), due: day(), openingCents: s.optional(s.int(0, maxCents)) });
type Draft = { day?: string; positionId?: string; contributionId?: string };
const draftSchema = s.array(s.tagged<Draft & { op: string }>("op", { deposit, withdraw: deposit, correct, create }), 5, 1);

/** Forma salvata: data sempre esplicita e versione del risparmio letta quando la bozza è nata. */
const stampedMove = s.object({ positionId: s.uuid(), expectedVersion: s.int(1, 2147483647), cents: cents(), day: s.date(), note: noteText() });
const operationsSchema = s.array(s.tagged<SavingsOperation>("op", {
  deposit: stampedMove, withdraw: stampedMove,
  correct: s.object({ contributionId: s.uuid(), expectedVersion: s.int(1, 2147483647), cents: s.optional(cents()), day: day(), note: noteText() }),
  create,
  createMission: s.object({ title: s.string({ max: 160, min: 1 }), areaId: s.optional(s.string({ max: 40, min: 1 })), targetCents: cents(), due: day(), openingCents: s.optional(s.int(0, maxCents)) }),
}), 5, 1);
type Move = { positionId: string; expectedVersion: number; cents: number; day: string; note?: string };
type SavingsOperation =
  | { op: "deposit" } & Move | { op: "withdraw" } & Move
  | { op: "correct"; contributionId: string; expectedVersion: number; cents?: number; day?: string; note?: string }
  | { op: "create"; taskId: string; targetCents: number; due?: string; openingCents?: number }
  | { op: "createMission"; title: string; areaId?: string; targetCents: number; due?: string; openingCents?: number };

/** «1.000 €» come nell'interfaccia: il raggruppamento italiano predefinito inizia solo da cinque cifre. */
const euro = (value: number) => `${(Math.abs(value) % 100 ? (value / 100).toFixed(2) : String(value / 100)).replace(".", ",").replace(/\B(?=(?:\d{3})+(?!\d))/gu, ".")}\u00a0€`;

const titleOf = (savings: SavingsMission) => savings.mission?.title ?? savings.title;

/** Saldo prima e dopo ogni operazione: la stessa lettura produce anteprima, scheda e conflitti. */
async function plan(db: Queryable, operations: SavingsOperation[]) {
  const items: SavingsDraftItem[] = [];
  const conflicts: string[] = [];
  const balances = new Map<string, number>();
  const move = (savings: SavingsMission, delta: number, expected: number, item: Pick<SavingsDraftItem, "op" | "cents" | "previousCents" | "day" | "previousDay" | "note">) => {
    if (savings.version !== expected) conflicts.push(`Il risparmio «${titleOf(savings)}» è cambiato dopo la bozza: ora contiene ${euro(savings.savedCents)}. Chiedi una bozza aggiornata.`);
    const before = balances.get(savings.positionId) ?? savings.savedCents;
    const after = before + delta;
    balances.set(savings.positionId, after);
    if (after < 0) conflicts.push(`Il risparmio «${titleOf(savings)}» contiene ${euro(before)}: non può andare sotto zero.`);
    items.push({ ...item, title: titleOf(savings), taskId: savings.mission?.id ?? null, beforeCents: before, afterCents: after, targetCents: savings.targetCents,
      percent: savingsPercent(Math.max(0, after), savings.targetCents), due: savings.due });
  };
  for (const entry of operations) {
    if (entry.op === "deposit" || entry.op === "withdraw") {
      const sign = entry.op === "deposit" ? 1 : -1;
      move(await readSavings(db, entry.positionId), sign * entry.cents, entry.expectedVersion,
        { op: entry.op, cents: entry.cents, previousCents: null, day: entry.day, previousDay: null, note: entry.note ?? "" });
    } else if (entry.op === "correct") {
      const stored = await readContribution(db, entry.contributionId);
      if (stored.state !== "active") conflicts.push("Il versamento da correggere è già stato corretto o stornato.");
      const next = entry.cents ?? stored.cents;
      move(await readSavings(db, stored.positionId), (stored.kind === "deposit" ? 1 : -1) * (next - stored.cents), entry.expectedVersion,
        { op: "correct", cents: next, previousCents: stored.cents, day: entry.day ?? stored.day, previousDay: stored.day, note: entry.note ?? stored.note });
    } else {
      let title = entry.op === "createMission" ? entry.title : "";
      if (entry.op === "create") {
        const { rows } = await db.query<{ title: string; status: string }>("select title,status from the_plan.tasks where id=$1 and deleted_at is null", [entry.taskId]);
        if (!rows[0] || rows[0].status === "CANCELLED") throw new SavingsError(404, "La missione indicata non è disponibile.");
        title = rows[0].title;
        if (await missionSavings(db, entry.taskId)) conflicts.push(`La missione «${title}» ha già un obiettivo economico.`);
      }
      const opening = entry.openingCents ?? 0;
      items.push({ op: entry.op, title, taskId: entry.op === "create" ? entry.taskId : null, cents: null, previousCents: null, day: null, previousDay: null, note: "",
        beforeCents: opening, afterCents: opening, targetCents: entry.targetCents, percent: savingsPercent(opening, entry.targetCents), due: entry.due ?? null });
    }
  }
  return { items, conflicts };
}

function line(item: SavingsDraftItem) {
  const balance = `${euro(item.beforeCents)} → ${euro(item.afterCents)}${item.targetCents ? ` di ${euro(item.targetCents)} (${item.percent}%)` : ""}`;
  if (item.op === "createMission" || item.op === "create") {
    return `${item.op === "createMission" ? "Nuova missione" : "Obiettivo economico per"} «${item.title}» · ${euro(item.targetCents!)}${item.due ? ` entro il ${italianDate(item.due)}` : ""}${item.beforeCents ? ` · già messi da parte ${euro(item.beforeCents)}` : ""}`;
  }
  if (item.op === "correct") return `Correzione in «${item.title}»: da ${euro(item.previousCents!)} a ${euro(item.cents!)} · ${italianDate(item.day!)} · ${balance}`;
  return `${item.op === "deposit" ? "Versamento" : "Prelievo"} di ${euro(item.cents!)} · «${item.title}» · ${italianDate(item.day!)} · ${balance}`;
}

const parse = (raw: unknown) => operationsSchema.parse(raw, "operations");

const handler: WorldProposalHandler = {
  worldId: "savings",
  permission: "propose.economy",
  /** Creare la missione resta una proposta di missione: servono entrambi i permessi, anche alla conferma. */
  permissionsFor: (raw) => parse(raw).some((entry) => entry.op === "createMission") ? ["propose.missions"] : [],
  parse,
  /** Le bozze del modello non portano la versione: la legge il server, così la conferma si accorge di ogni cambiamento. */
  async resolve(db, raw, unsupported) {
    if (Array.isArray(raw) && raw.some((entry) => (entry as { op?: unknown } | null)?.op === "createMission")) return { operations: raw, unsupported };
    const operations = [];
    for (const entry of draftSchema.parse(raw, "operations")) {
      if (entry.positionId) operations.push({ ...entry, day: entry.day ?? romeDate(new Date()), expectedVersion: (await readSavings(db, entry.positionId)).version });
      else if (entry.contributionId) operations.push({ ...entry, expectedVersion: (await readSavings(db, (await readContribution(db, entry.contributionId)).positionId)).version });
      else operations.push(entry);
    }
    return { operations, unsupported };
  },
  async prepare(db, raw) {
    const { items, conflicts } = await plan(db, parse(raw));
    return { preview: items.map((item) => ({ text: line(item), entity: "economic" as const, targetId: item.taskId, ref: null })), conflicts, sources: [], categories: ["economy", "missions"] };
  },
  async describe(db, raw) {
    return { savings: { items: (await plan(db, parse(raw))).items } };
  },
  async apply(db: PoolClient, raw) {
    const versions = new Map<string, number>();
    const records: { op: string; id: string }[] = [];
    const created: string[] = [];
    const missions = new Set<string>();
    const done = (op: string, id: string, savings: SavingsMission) => {
      records.push({ op, id });
      versions.set(savings.positionId, savings.version);
      if (savings.mission) missions.add(savings.mission.id);
    };
    for (const entry of parse(raw)) {
      if (entry.op === "createMission") {
        const task = await createTaskRecord(db, taskInput({ title: entry.title, origin: "jarvis", ...(entry.areaId ? { areaId: entry.areaId } : {}), ...(entry.due ? { dueOn: entry.due } : {}) }));
        created.push(task.id);
        done(entry.op, task.id, await createMissionSavings(db, task.id, { targetCents: entry.targetCents, due: null, openingCents: entry.openingCents ?? 0 }));
      } else if (entry.op === "create") {
        const savings = await createMissionSavings(db, entry.taskId, { targetCents: entry.targetCents, due: entry.due ?? null, openingCents: entry.openingCents ?? 0 });
        done(entry.op, savings.positionId, savings);
      } else if (entry.op === "correct") {
        const { positionId } = await readContribution(db, entry.contributionId);
        const { contributionId, expectedVersion, op, ...change } = entry;
        const result = await correctContribution(db, contributionId, versions.get(positionId) ?? expectedVersion, change);
        done(op, result.id, result.savings);
      } else {
        const result = await contribute(db, entry.positionId, versions.get(entry.positionId) ?? entry.expectedVersion,
          { kind: entry.op === "deposit" ? "deposit" : "withdrawal", cents: entry.cents, day: entry.day, note: entry.note ?? "", sourceEntryId: null });
        done(entry.op, result.id, result.savings);
      }
    }
    return { records: [...records, ...[...missions].map((id) => ({ op: "mission", id }))], created, updated: [] };
  },
};

const forModel = (savings: SavingsMission) => ({
  positionId: savings.positionId, title: titleOf(savings), taskId: savings.mission?.id ?? null, missionStatus: savings.mission?.status ?? null,
  savedCents: savings.savedCents, targetCents: savings.targetCents, remainingCents: savings.remainingCents, percent: savings.percent,
  reached: savings.reached, due: savings.due, pace: savings.pace,
});

const contributionForModel = ({ id, kind, cents, day, note, state, corrections }: SavingsContribution) => ({ contributionId: id, kind, cents, day, note, state, corrections: corrections.length });

let registered = false;

export function registerSavingsAgent() {
  if (registered) return;
  registered = true;
  registerWorldProposalHandler(handler);
  const read = { category: "read", permissions: ["read.economy", "read.missions"], persistentEffects: "none", requiresConfirmation: false, modelCallable: true } as const;
  registerTool({
    ...read, permissions: [...read.permissions], maxResults: 20,
    name: "savings.list", description: "Elenca i risparmi: cifra raccolta, obiettivo, scadenza, ritmo necessario e missione collegata. Importi in centesimi di EUR.",
    params: s.object({ q: s.optional(s.string({ max: 100 })) }),
    parameters: { q: "Parte facoltativa del titolo della missione o del risparmio" },
    async run({ pool }, { q }) {
      const overview = await readOnly(pool, savingsOverview);
      const phrase = foldFocusText(q ?? "");
      const found = [...overview.items, ...overview.unlinked].filter((item) => !phrase || foldFocusText(`${titleOf(item)} ${item.title}`).includes(phrase));
      // Pochi risultati: anche le ultime righe, così una correzione non richiede un'altra lettura.
      const items = await readOnly(pool, async (db) => {
        const list = [];
        for (const item of found.slice(0, 20)) list.push(found.length > 3 ? forModel(item) : { ...forModel(item), recent: (await savingsHistory(db, item.positionId, 5, 0)).items.map(contributionForModel) });
        return list;
      });
      return { data: { items, total: found.length }, sources: [], categories: ["economy", "missions"] };
    },
  });
  registerTool({
    ...read, permissions: [...read.permissions], maxResults: 20,
    name: "savings.history", description: "Versamenti, prelievi e correzioni di un risparmio, dal più recente. Importi in centesimi di EUR.",
    params: s.object({ positionId: s.uuid() }), parameters: { positionId: "positionId letto con savings.list" },
    async run({ pool }, { positionId }) {
      const history = await readOnly(pool, (db) => savingsHistory(db, positionId, 20, 0));
      return {
        data: { ...forModel(history.savings), total: history.total, contributions: history.items.map(contributionForModel) },
        sources: [], categories: ["economy", "missions"],
      };
    },
  });
  const propose = { category: "propose", persistentEffects: "proposal-only", requiresConfirmation: true, modelCallable: true } as const;
  registerTool({
    ...propose, permissions: ["propose.economy", "read.economy", "read.missions"], maxResults: 5,
    name: "proposals.savings",
    description: "Prepara la bozza di un versamento, un prelievo o una correzione già avvenuti su un risparmio, oppure aggiunge una cifra obiettivo a una missione esistente. Mai pagamenti, entrate o spese.",
    params: s.object({ title: s.string({ max: 160, min: 1 }), rationale: s.optional(s.string({ max: 1500 })), operations: draftSchema }),
    parameters: {
      title: "Titolo della bozza", rationale: "Motivo (facoltativo)",
      operations: "Elenco (max 5) di {op:deposit|withdraw,positionId,cents,day?,note?} | {op:correct,contributionId,cents?,day?,note?} | {op:create,taskId,targetCents,due?,openingCents?}. Importi in centesimi; day è oggi se non detto, mai futuro",
    },
    async run(context, args) {
      const { proposal, duplicate } = await createWorldProposal(context.pool, {
        environment: context.environment, origin: "agent", conversationId: context.conversationId, runId: context.runId, connectionId: context.connectionId,
      }, { title: args.title, rationale: args.rationale ?? "", operations: args.operations, worldId: "savings" });
      return { data: { proposalId: proposal.id, status: proposal.status, duplicate, preview: proposal.preview.map(({ text }) => text) }, sources: [], categories: ["economy", "missions"], proposal };
    },
  });
  registerTool({
    ...propose, permissions: ["propose.missions", "propose.economy", "read.economy", "read.missions"], maxResults: 1,
    name: "proposals.savings.mission", description: "Prepara la bozza di una nuova missione con una cifra da raccogliere (missione e risparmio insieme).",
    params: s.object({ title: s.string({ max: 160, min: 1 }), targetCents: cents(), due: day(), areaId: s.optional(s.string({ max: 40, min: 1 })), openingCents: s.optional(s.int(0, maxCents)), rationale: s.optional(s.string({ max: 1500 })) }),
    parameters: { title: "Titolo della missione", targetCents: "Cifra obiettivo in centesimi", due: "AAAA-MM-GG facoltativa", areaId: "area facoltativa, solo se detta dall'utente", openingCents: "già messi da parte, facoltativo", rationale: "Motivo (facoltativo)" },
    async run(context, { rationale, ...mission }) {
      const { proposal, duplicate } = await createWorldProposal(context.pool, {
        environment: context.environment, origin: "agent", conversationId: context.conversationId, runId: context.runId, connectionId: context.connectionId,
      }, { title: mission.title, rationale: rationale ?? "", operations: [{ op: "createMission", ...mission }], worldId: "savings" });
      return { data: { proposalId: proposal.id, status: proposal.status, duplicate, preview: proposal.preview.map(({ text }) => text) }, sources: [], categories: ["economy", "missions"], proposal };
    },
  });
}
