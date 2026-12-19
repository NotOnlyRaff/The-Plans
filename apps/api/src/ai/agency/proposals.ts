import { createHash } from "node:crypto";
import type {
  AgentOperation, AgentProposal, MissionDraftChange, MissionOperation, PlanningProposalPayload, ProposalApplyResult, ProposalKind, ProposalOrigin,
  ProposalPreviewLine, ProposalRef, ProposalSourceRef, ProposalStatus, StrategyOperation, StrategyProposalPayload, WorldProposalPayload,
} from "@the-plan/contracts/proposals";
import type { Pool, PoolClient } from "pg";
import { MissionError, missionTransaction, type Queryable } from "../../mission/db.js";
import { propose, validateProposal } from "../../mission/planning.js";
import {
  RecurrenceValidationError, occurrenceKey as parseOccurrenceKey, parseOccurrencePatch, parseRecurrenceRule, previewRecurrence,
} from "../../mission/recurrence.js";
import { MissingRecord, getException, getRuleState, patchOccurrence, saveRecurrenceRule } from "../../mission/recurrenceRoutes.js";
import { addChecklistRecord, addDependencyRecord } from "../../mission/taskRoutes.js";
import { createTaskRecord, taskInput, updateTaskRecord } from "../../mission/taskWrite.js";
import { calendarBounds, writeTemporal } from "../../mission/temporalStore.js";
import { temporalInput } from "../../mission/temporalValues.js";
import { StrategicError } from "../../strategic/validation.js";
import { AiError } from "../errors.js";
import type { AiEnvironment } from "../runtime.js";
import { canShare, effectivePermissions, localOwner } from "./permissions.js";
import { describeChanges, italianDate, missionChanges, occurrenceStatusLabel, type TaskSnapshot } from "./previewChanges.js";
import { s, SchemaError } from "./schema.js";
import { worldProposalHandler, type WorldProposalHandler } from "../../worlds/proposals.js";
import { applyStrategy, checkSelection, prepareStrategy, scenarioOperations, strategyOperationsSchema } from "./strategicProposals.js";

type Db = Pick<Pool | PoolClient, "query">;

/* ---------- schemi delle operazioni (chiusi: nessun campo imprevisto, nessuna eliminazione) ---------- */

const fieldsShape = {
  title: s.optional(s.string({ max: 200, min: 1 })),
  description: s.optional(s.string({ max: 4000 })),
  notes: s.optional(s.string({ max: 8000 })),
  areaId: s.optional(s.nullable(s.enum(["universita", "lavoro", "musica", "rap", "allenamento-fisico", "lavoro-mentale"] as const))),
  projectId: s.optional(s.nullable(s.uuid())),
  goalId: s.optional(s.nullable(s.uuid())),
  priority: s.optional(s.enum(["CRITICAL", "HIGH", "MEDIUM", "LOW"] as const)),
  importance: s.optional(s.nullable(s.int(1, 5))),
  scheduledOn: s.optional(s.nullable(s.date())),
  dueOn: s.optional(s.nullable(s.date())),
  estimatedMinutes: s.optional(s.nullable(s.int(0, 525600))),
};

const createFields = s.object({ ...fieldsShape, title: s.string({ max: 200, min: 1 }), status: s.optional(s.enum(["TODO", "IN_PROGRESS", "WAITING"] as const)) });
const updateFields = s.object({
  ...fieldsShape,
  status: s.optional(s.enum(["TODO", "IN_PROGRESS", "WAITING", "BLOCKED", "COMPLETED", "CANCELLED"] as const)),
  parentId: s.optional(s.nullable(s.uuid())),
});
const taskOrRef = s.union(s.uuid(), s.ref());

export const missionOperationSchema = s.tagged<MissionOperation>("op", {
  create: s.object({
    ref: s.ref(), fields: createFields,
    parentId: s.optional(s.nullable(s.uuid())), parentRef: s.optional(s.ref()),
    checklist: s.optional(s.array(s.string({ max: 500, min: 1 }), 20)),
    // Sprint 08.4 · mondo ipotizzato da JARVIS: solo presentazione (mostrato come ipotesi), mai salvato sulla missione.
    areaAssumed: s.optional(s.bool()),
  }),
  update: s.object({ id: s.uuid(), expectedVersion: s.optional(s.int(1, 2147483647)), fields: updateFields }),
  addDependency: s.object({ task: taskOrRef, dependsOn: taskOrRef }),
  addChecklist: s.object({ task: taskOrRef, items: s.array(s.string({ max: 500, min: 1 }), 20, 1) }),
  setRecurrence: s.object({
    task: taskOrRef,
    rule: s.record(2000),
    effectiveFrom: s.optional(s.nullable(s.date())),
    expectedVersion: s.optional(s.nullable(s.int(1, 2147483647))),
  }),
  patchOccurrence: s.object({
    task: s.uuid(),
    occurrenceKey: s.string({ max: 64, min: 4 }),
    patch: s.record(2000),
    expectedVersion: s.optional(s.int(0, 2147483647)),
    reschedule: s.optional(s.bool()),
  }),
});
export const missionOperationsSchema = s.array(missionOperationSchema, 25, 1);

/* ---------- utilità ---------- */

function stable(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stable).join(",")}]`;
  if (value && typeof value === "object") return `{${Object.keys(value).sort().filter((key) => (value as Record<string, unknown>)[key] !== undefined).map((key) => `${JSON.stringify(key)}:${stable((value as Record<string, unknown>)[key])}`).join(",")}}`;
  return JSON.stringify(value);
}

export function proposalHash(content: { kind: ProposalKind; title: string; rationale: string; operations: MissionOperation[] | null; planning: PlanningProposalPayload | null; strategy?: StrategyProposalPayload | null; world?: WorldProposalPayload | null }) {
  // The strategic payload enters the hash only for strategic proposals: hashes of earlier proposals stay identical.
  // Sprint 07 · same rule for world payloads.
  const { strategy, world, ...rest } = content;
  return createHash("sha256").update(stable(content.kind === "strategy" ? { ...rest, strategy } : content.kind === "world" ? { ...rest, world } : rest)).digest("hex");
}

/** Esecuzione di prova: stessa transazione e stessi servizi canonici dell'applicazione reale, poi rollback. */
class DryRun<T> extends Error { constructor(readonly value: T) { super("dry-run"); } }
async function dryRun<T>(pool: Pool, action: (db: PoolClient) => Promise<T>): Promise<T> {
  try {
    await missionTransaction(pool, async (db) => { throw new DryRun(await action(db)); });
  } catch (error) {
    if (error instanceof DryRun) return error.value as T;
    throw error;
  }
  throw new Error("unreachable");
}

function asAiError(error: unknown): AiError {
  if (error instanceof AiError) return error;
  if (error instanceof SchemaError) return new AiError("invalid_operations", error.message, { httpStatus: 400 });
  if (error instanceof RecurrenceValidationError) return new AiError("invalid_operations", error.message, { httpStatus: 400 });
  if (error instanceof StrategicError) return new AiError(error.status === 409 ? "conflict" : error.status === 404 ? "not_found" : "invalid_operations", error.message, { httpStatus: error.status });
  if (error instanceof MissingRecord) return new AiError("not_found", error.message, { httpStatus: 404 });
  if (error instanceof MissionError) return new AiError(error.status === 409 ? "conflict" : error.status === 404 ? "not_found" : "invalid_operations", error.message, { httpStatus: error.status });
  const code = error && typeof error === "object" && "code" in error ? String(error.code) : "";
  if (code === "23503") return new AiError("invalid_operations", "Un collegamento indicato non esiste.", { httpStatus: 400 });
  if (code === "23514" || code === "22P02") return new AiError("invalid_operations", "Valori non validi nelle operazioni.", { httpStatus: 400 });
  if (code === "23505") return new AiError("conflict", "Il collegamento esiste già.", { httpStatus: 409 });
  throw error;
}

/** Riferimenti temporanei: definiti una volta, usati solo dopo la loro creazione. */
function checkRefs(operations: MissionOperation[]) {
  const defined = new Set<string>();
  const use = (value: string | null | undefined, where: string) => {
    if (value && value.startsWith("$") && !defined.has(value)) throw new AiError("invalid_operations", `${where}: riferimento ${value} non creato in precedenza nella proposta.`, { httpStatus: 400 });
  };
  operations.forEach((op, index) => {
    const where = `Operazione ${index + 1}`;
    if (op.op === "create") {
      if (op.parentId && op.parentRef) throw new AiError("invalid_operations", `${where}: indica parentId oppure parentRef, non entrambi.`, { httpStatus: 400 });
      use(op.parentRef, where);
      if (defined.has(op.ref)) throw new AiError("invalid_operations", `${where}: riferimento ${op.ref} duplicato.`, { httpStatus: 400 });
      defined.add(op.ref);
    } else if (op.op === "addDependency") {
      use(op.task, where); use(op.dependsOn, where);
      if (op.task === op.dependsOn) throw new AiError("invalid_operations", `${where}: una missione non può dipendere da sé stessa.`, { httpStatus: 400 });
    } else if (op.op === "addChecklist") use(op.task, where);
    else if (op.op === "setRecurrence") {
      use(op.task, where);
      parseRecurrenceRule(op.rule);
    } else if (op.op === "patchOccurrence") {
      parseOccurrenceKey(op.occurrenceKey);
      parseOccurrencePatch(op.patch);
    } else if (op.op === "update" && !Object.keys(op.fields).length) throw new AiError("invalid_operations", `${where}: nessun campo da modificare.`, { httpStatus: 400 });
  });
}

const weekdayShort = ["", "Lun", "Mar", "Mer", "Gio", "Ven", "Sab", "Dom"] as const;
function describeRecurrenceRule(rule: ReturnType<typeof parseRecurrenceRule>) {
  if (rule.kind === "daily") return rule.interval === 1 ? "Ogni giorno" : `Ogni ${rule.interval} giorni`;
  if (rule.kind === "weekly") {
    const days = (rule.weekdays ?? []).map((d) => weekdayShort[d] ?? String(d)).join(", ");
    const base = rule.interval === 1 ? "Ogni settimana" : `Ogni ${rule.interval} settimane`;
    return days ? `${base} (${days})` : base;
  }
  if (rule.kind === "monthly") return rule.interval === 1 ? "Ogni mese" : `Ogni ${rule.interval} mesi`;
  return `${rule.timesPerWeek ?? 1} volte a settimana`;
}

const emptyResult = (): Omit<ProposalApplyResult, "operationId" | "appliedAt"> => ({ refs: {}, created: [], updated: [], dependencies: [], checklistItems: [], schedules: [], undo: "not_supported" });

/** Applica le operazioni con i servizi canonici del Task Engine (stesse validazioni dell'interfaccia). */
export async function applyMissionOperations(db: Queryable, operations: MissionOperation[]) {
  const result = emptyResult();
  const resolve = (value: string) => value.startsWith("$") ? result.refs[value]! : value;
  for (const op of operations) {
    if (op.op === "create") {
      const parentId = op.parentRef ? resolve(op.parentRef) : op.parentId ?? null;
      const input = taskInput({ ...op.fields, ...(parentId ? { parentId } : {}), origin: "jarvis" });
      const task = await createTaskRecord(db, input);
      result.refs[op.ref] = task.id;
      result.created.push(task.id);
      for (const text of op.checklist ?? []) result.checklistItems.push((await addChecklistRecord(db, task.id, text, "jarvis")).id);
    } else if (op.op === "update") {
      const input = taskInput({ ...op.fields, version: op.expectedVersion, origin: "jarvis" });
      await updateTaskRecord(db, op.id, input);
      result.updated.push(op.id);
    } else if (op.op === "addDependency") {
      const taskId = resolve(op.task); const dependsOn = resolve(op.dependsOn);
      await addDependencyRecord(db, taskId, dependsOn, {}, "jarvis");
      result.dependencies.push({ taskId, dependsOn });
    } else if (op.op === "addChecklist") {
      const taskId = resolve(op.task);
      for (const text of op.items) result.checklistItems.push((await addChecklistRecord(db, taskId, text, "jarvis")).id);
    } else if (op.op === "setRecurrence") {
      const taskId = resolve(op.task);
      const parsedRule = parseRecurrenceRule(op.rule);
      await saveRecurrenceRule(db, taskId, parsedRule, {
        expectedVersion: op.expectedVersion,
        effectiveFrom: op.effectiveFrom,
        origin: "jarvis",
      });
      if (!result.created.includes(taskId) && !result.updated.includes(taskId)) result.updated.push(taskId);
    } else if (op.op === "patchOccurrence") {
      const key = parseOccurrenceKey(op.occurrenceKey);
      const parsedPatch = parseOccurrencePatch(op.patch);
      await patchOccurrence(db, op.task, key, parsedPatch, op.expectedVersion, true, {
        reschedule: op.reschedule,
        origin: "jarvis",
      });
      if (!result.updated.includes(op.task)) result.updated.push(op.task);
    }
  }
  return result;
}

interface TaskRef extends TaskSnapshot { id: string; version: number; deleted_at: Date | null }

/** Sprint 09.4 · nomi leggibili di mondi, progetti, obiettivi e missioni citati dalle modifiche (prima e dopo). */
async function changeNames(db: Db, operations: MissionOperation[], current: TaskRef[]) {
  const names = new Map<string, string>();
  const areas = new Set<string>(); const projects = new Set<string>(); const goals = new Set<string>(); const tasks = new Set<string>();
  const byId = new Map(current.map((row) => [row.id, row]));
  for (const op of operations) {
    if (op.op !== "update") continue;
    const before = byId.get(op.id);
    const add = (set: Set<string>, value: unknown) => { if (typeof value === "string" && value && !value.startsWith("$")) set.add(value); };
    if ("areaId" in op.fields) { add(areas, op.fields.areaId); add(areas, before?.area_id); }
    if ("projectId" in op.fields) { add(projects, op.fields.projectId); add(projects, before?.project_id); }
    if ("goalId" in op.fields) { add(goals, op.fields.goalId); add(goals, before?.goal_id); }
    if ("parentId" in op.fields) { add(tasks, op.fields.parentId); add(tasks, before?.parent_id); }
  }
  const uuid = /^[0-9a-f-]{36}$/i;
  const load = async (table: string, ids: Set<string>, cast: string) => {
    const list = [...ids].filter((id) => cast === "text" || uuid.test(id));
    if (!list.length) return;
    const { rows } = await db.query<{ id: string; title: string }>(`select id::text as id, title from the_plan.${table} where id::text = any($1::text[])`, [list]);
    for (const row of rows) names.set(row.id, `«${row.title}»`);
  };
  await load("areas", areas, "text");
  await load("projects", projects, "uuid");
  await load("goals", goals, "uuid");
  await load("tasks", tasks, "uuid");
  return names;
}

/** Completa le versioni attese, verifica che ogni ID esista (nessun riferimento inventato) e costruisce l'anteprima leggibile. */
export async function prepareMissionOperations(db: Db, raw: MissionOperation[]) {
  const operations = raw.map((op) => ({ ...op })) as MissionOperation[];
  checkRefs(operations);
  const ids = new Set<string>();
  for (const op of operations) {
    if (op.op === "create" && op.parentId) ids.add(op.parentId);
    if (op.op === "update") { ids.add(op.id); if (op.fields.parentId) ids.add(op.fields.parentId); }
    if (op.op === "addDependency") for (const value of [op.task, op.dependsOn]) if (!value.startsWith("$")) ids.add(value);
    if (op.op === "addChecklist" && !op.task.startsWith("$")) ids.add(op.task);
    if (op.op === "setRecurrence" && !op.task.startsWith("$")) ids.add(op.task);
    if (op.op === "patchOccurrence") ids.add(op.task);
  }
  const { rows } = await db.query<TaskRef>(`select id,title,version,deleted_at,parent_id,status,description,notes,area_id,project_id,goal_id,priority,importance,
      due_on::text as due_on,scheduled_on::text as scheduled_on,estimated_minutes from the_plan.tasks where id=any($1::uuid[])`, [[...ids]]);
  const known = new Map(rows.map((row) => [row.id, row]));
  for (const id of ids) {
    const row = known.get(id);
    if (!row) throw new AiError("invalid_operations", `Missione inesistente: ${id}. Usa solo ID letti con gli strumenti.`, { httpStatus: 400 });
    if (row.deleted_at) throw new AiError("invalid_operations", `La missione «${row.title.slice(0, 80)}» è nel cestino.`, { httpStatus: 409 });
  }
  const conflicts: string[] = [];
  const names = await changeNames(db, operations, rows);
  const titles = new Map<string, string>();
  const name = (value: string) => value.startsWith("$") ? `«${titles.get(value) ?? value}»` : `«${known.get(value)?.title ?? value}»`;
  const preview: ProposalPreviewLine[] = [];
  const siblings = new Set<string>();
  for (const op of operations) {
    if (op.op === "create") {
      titles.set(op.ref, op.fields.title);
      const parent = op.parentRef ?? op.parentId ?? null;
      const key = `${parent ?? "root"}|${op.fields.title.toLocaleLowerCase("it-IT")}`;
      if (siblings.has(key)) throw new AiError("invalid_operations", `Titolo duplicato nella proposta: «${op.fields.title}».`, { httpStatus: 400 });
      siblings.add(key);
      if (!parent || !parent.startsWith("$")) {
        const same = await db.query<{ id: string }>(`select id from the_plan.tasks where deleted_at is null and status not in ('COMPLETED','CANCELLED')
          and lower(title)=lower($1) and parent_id is not distinct from $2::uuid limit 1`, [op.fields.title, parent]);
        if (same.rows[0]) conflicts.push(`Esiste già una missione attiva «${op.fields.title}» nello stesso punto (${same.rows[0].id}): verifica che non sia un duplicato.`);
      }
      preview.push({ text: `Crea «${op.fields.title}»${parent ? ` sotto ${name(parent)}` : ""}${op.fields.scheduledOn ? ` · pianificata per ${op.fields.scheduledOn}` : ""}${op.fields.dueOn ? ` · scadenza ${op.fields.dueOn}` : ""}${op.fields.priority ? ` · priorità ${op.fields.priority}` : ""}${op.checklist?.length ? ` · ${op.checklist.length} voci di checklist` : ""}`, entity: "task", targetId: null, ref: op.ref });
    } else if (op.op === "update") {
      const current = known.get(op.id)!;
      if (op.expectedVersion === undefined) (op as { expectedVersion: number }).expectedVersion = current.version;
      else if (op.expectedVersion !== current.version) conflicts.push(`«${current.title}» è cambiata dopo la lettura (versione ${current.version}, attesa ${op.expectedVersion}).`);
      const changes = missionChanges(current, op.fields, names);
      preview.push({ text: `Modifica «${current.title}» · ${describeChanges(changes)}`, entity: "task", changes, targetId: op.id, ref: null });
    } else if (op.op === "addDependency") {
      preview.push({ text: `${name(op.task)} dipenderà da ${name(op.dependsOn)}`, entity: "dependency", targetId: op.task.startsWith("$") ? null : op.task, ref: op.task.startsWith("$") ? op.task : null });
    } else if (op.op === "addChecklist") {
      preview.push({ text: `Aggiunge a ${name(op.task)} la checklist: ${op.items.map((item) => `«${item}»`).join(", ")}`, entity: "checklist", targetId: op.task.startsWith("$") ? null : op.task, ref: op.task.startsWith("$") ? op.task : null });
    } else if (op.op === "setRecurrence") {
      const rule = parseRecurrenceRule(op.rule);
      const info = previewRecurrence(rule, 16);
      let previous: string | null = null;
      if (!op.task.startsWith("$")) {
        const state = await getRuleState(db, op.task);
        previous = state.rule ? describeRecurrenceRule(parseRecurrenceRule(state.rule)) : null;
        if (op.expectedVersion === undefined) (op as { expectedVersion: number | null }).expectedVersion = state.version;
        else if (op.expectedVersion !== state.version) conflicts.push(`La ricorrenza di ${name(op.task)} è cambiata dopo la lettura (versione ${state.version ?? "nessuna"}, attesa ${op.expectedVersion ?? "nessuna"}).`);
      }
      const span = info.totalCount !== null && info.firstDate && info.lastDate
        ? `${info.totalCount} sedute (${italianDate(info.firstDate)} → ${italianDate(info.lastDate)})`
        : `dal ${italianDate(rule.anchorDate)}${rule.endDate ? ` al ${italianDate(rule.endDate)}` : ""}`;
      const next = describeRecurrenceRule(rule);
      const scope = op.effectiveFrom
        ? `vale dalle sedute del ${italianDate(op.effectiveFrom)} in poi; le precedenti restano come sono`
        : previous ? "vale per tutta la serie" : null;
      const changes = [{ field: "rule", label: "Regola", before: previous, after: next }];
      preview.push({
        text: `Ricorrenza ${name(op.task)}: ${previous ? `${previous} → ${next}` : next} · ${span}${scope ? ` · ${scope}` : ""}`,
        entity: "recurrence",
        changes,
        targetId: op.task.startsWith("$") ? null : op.task,
        ref: op.task.startsWith("$") ? op.task : null,
      });
    } else if (op.op === "patchOccurrence") {
      const key = parseOccurrenceKey(op.occurrenceKey);
      const parsedPatch = parseOccurrencePatch(op.patch);
      const prior = await getException(db, op.task, key);
      const currentVersion = prior?.version ?? 0;
      if (op.expectedVersion === undefined) (op as { expectedVersion: number }).expectedVersion = currentVersion;
      else if (op.expectedVersion !== currentVersion) conflicts.push(`La seduta ${key} di ${name(op.task)} è cambiata dopo la lettura (versione ${currentVersion}, attesa ${op.expectedVersion}).`);
      const day = key.split("~")[0]!;
      const changes = [];
      if (parsedPatch.scheduledDate !== undefined) changes.push({ field: "scheduledDate", label: "Data", before: italianDate(prior?.scheduledDate ?? day), after: italianDate(parsedPatch.scheduledDate ?? day) });
      if (parsedPatch.scheduledTime !== undefined) changes.push({ field: "scheduledTime", label: "Ora", before: prior?.scheduledTime ?? null, after: parsedPatch.scheduledTime ?? null });
      if (parsedPatch.status !== undefined) changes.push({ field: "status", label: "Stato", before: occurrenceStatusLabel(prior?.status ?? "pending"), after: occurrenceStatusLabel(parsedPatch.status) });
      if (parsedPatch.notes !== undefined) changes.push({ field: "notes", label: "Note", before: prior?.notes || null, after: parsedPatch.notes || null });
      preview.push({
        text: `${name(op.task)} · seduta del ${italianDate(day)}: ${changes.length ? describeChanges(changes) : "nessuna modifica"} (solo questa seduta)`,
        entity: "occurrence",
        changes,
        targetId: op.task,
        ref: null,
      });
    }
  }
  return { operations, preview, conflicts };
}

/* ---------- persistenza ---------- */

interface ProposalRow {
  id: string; environment: AiEnvironment; owner: string; origin: ProposalOrigin; kind: ProposalKind; status: ProposalStatus; title: string; rationale: string;
  revision: number; hash: string; operations: MissionOperation[] | null; planning: PlanningProposalPayload | null; strategy: StrategyProposalPayload | null; world: WorldProposalPayload | null; preview: ProposalPreviewLine[];
  sources: ProposalSourceRef[]; conflicts: string[]; conversation_id: string | null; run_id: string | null; connection_id: string | null;
  expires_at: Date | null; created_at: Date; updated_at: Date; decided_at: Date | null; result: ProposalApplyResult | null; error: { code: string; message: string } | null;
  /** Sprint 08.4 · derivato (non una colonna): risposta accanto a cui mostrare la bozza. */
  anchor_message_id?: string | null;
}

function toProposal(row: ProposalRow): AgentProposal {
  return {
    id: row.id, environment: row.environment, origin: row.origin, kind: row.kind, status: row.status, title: row.title, rationale: row.rationale,
    revision: row.revision, hash: row.hash, operations: row.operations, planning: row.planning, strategy: row.strategy ?? null, world: row.world ?? null, preview: row.preview, sources: row.sources,
    conflicts: row.conflicts, conversationId: row.conversation_id, runId: row.run_id, expiresAt: row.expires_at?.toISOString() ?? null,
    createdAt: row.created_at.toISOString(), updatedAt: row.updated_at.toISOString(), decidedAt: row.decided_at?.toISOString() ?? null,
    result: row.result, error: row.error,
    ...(row.anchor_message_id !== undefined ? { anchorMessageId: row.anchor_message_id } : {}),
  };
}

/**
 * Sprint 08.4 · lettura delle proposte con la risposta a cui ancorarle: la conferma scritta («crea le missioni», chiave
 * `chat-<messaggio>`) se c'è, altrimenti la risposta dell'esecuzione che ha prodotto la revisione corrente.
 */
const proposalSelect = `select p.*, coalesce(
    (select a.id from the_plan.ai_operations o join the_plan.ai_messages a on a.reply_to::text = substring(o.confirmation_key from 6)
      where o.proposal_id = p.id and o.status = 'applied' and o.confirmation_key like 'chat-%' limit 1),
    (select r.message_id from the_plan.ai_agent_runs r where r.id = p.run_id)) as anchor_message_id
  from the_plan.ai_proposals p`;

export interface ProposalContext {
  environment: AiEnvironment;
  origin: ProposalOrigin;
  conversationId: string | null;
  runId: string | null;
  connectionId: string | null;
}

async function expire(db: Db, environment: AiEnvironment) {
  await db.query(`update the_plan.ai_proposals set status='expired',updated_at=now(),decided_at=now()
    where environment=$1 and status in ('draft','awaiting_confirmation') and expires_at is not null and expires_at<=now()`, [environment]);
}

async function insertProposal(db: Db, context: ProposalContext, values: {
  kind: ProposalKind; title: string; rationale: string; operations: MissionOperation[] | null; planning: PlanningProposalPayload | null;
  strategy?: StrategyProposalPayload | null; world?: WorldProposalPayload | null; preview: ProposalPreviewLine[]; sources: ProposalSourceRef[]; conflicts: string[]; ttlHours: number;
}) {
  const hash = proposalHash({ kind: values.kind, title: values.title, rationale: values.rationale, operations: values.operations, planning: values.planning, strategy: values.strategy ?? null, world: values.world ?? null });
  // Stesso contenuto già in attesa (nuovo tentativo, doppio invio): nessuna proposta duplicata.
  // Sprint 08.4 · solo nella stessa conversazione: una bozza non passa a un'altra chat (o a un altro account) perché le somiglia.
  const same = await db.query<ProposalRow>("select * from the_plan.ai_proposals where environment=$1 and hash=$2 and status='awaiting_confirmation' and conversation_id is not distinct from $3 limit 1", [context.environment, hash, context.conversationId]);
  if (same.rows[0]) return { proposal: toProposal(same.rows[0]), duplicate: true };
  const { rows } = await db.query<ProposalRow>(`insert into the_plan.ai_proposals
    (environment,owner,origin,kind,status,title,rationale,hash,operations,planning,preview,sources,conflicts,conversation_id,run_id,connection_id,expires_at,strategy,world)
    values ($1,$2,$3,$4,'awaiting_confirmation',$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,now() + make_interval(hours => $16),$17,$18) returning *`,
  [context.environment, localOwner, context.origin, values.kind, values.title, values.rationale, hash,
    values.operations ? JSON.stringify(values.operations) : null, values.planning ? JSON.stringify(values.planning) : null,
    JSON.stringify(values.preview), JSON.stringify(values.sources), JSON.stringify(values.conflicts),
    context.conversationId, context.runId, context.connectionId, values.ttlHours, values.strategy ? JSON.stringify(values.strategy) : null, values.world ? JSON.stringify(values.world) : null]);
  return { proposal: toProposal(rows[0]!), duplicate: false };
}

const titleSchema = s.string({ max: 200, min: 1 });
const rationaleSchema = s.string({ max: 2000 });

/** Costruisce una proposta di missioni: validazione completa con esecuzione di prova (rollback), nessuna scrittura canonica. */
export async function createMissionProposal(pool: Pool, context: ProposalContext, input: { title: string; rationale: string; operations: MissionOperation[]; sources?: ProposalSourceRef[] }) {
  const started = performance.now();
  try {
    const title = titleSchema.parse(input.title, "title");
    const rationale = rationaleSchema.parse(input.rationale ?? "", "rationale");
    const parsed = missionOperationsSchema.parse(input.operations, "operations");
    const { operations, preview, conflicts } = await prepareMissionOperations(pool, parsed);
    if (conflicts.some((text) => text.includes("è cambiata dopo la lettura"))) throw new AiError("conflict", conflicts.join(" "), { httpStatus: 409 });
    await dryRun(pool, (db) => applyMissionOperations(db, operations));
    const created = await insertProposal(pool, context, { kind: "missions", title, rationale, operations, planning: null, preview, sources: input.sources ?? [], conflicts, ttlHours: 24 * 7 });
    return { ...created, previewMs: Math.round(performance.now() - started) };
  } catch (error) { throw asAiError(error); }
}

/** Proposta di pianificazione dallo Smart Planning dello Sprint 04 (stesso algoritmo, stessa conferma transazionale). */
export async function createPlanningProposal(pool: Pool, context: ProposalContext, input: {
  from: string; to: string; taskId?: string; pause?: number; split?: boolean; maxDailyMinutes?: number | null; rescheduleId?: string; rationale?: string; sources?: ProposalSourceRef[];
}) {
  try {
    const { start, end } = calendarBounds(input.from, input.to);
    const from = start.slice(0, 10); const to = end.slice(0, 10);
    const plan = await dryRun(pool, (db) => propose(db, from, to, input.taskId, input.pause ?? 15, input.split === true, input.maxDailyMinutes ?? null, input.rescheduleId));
    const payload: PlanningProposalPayload = {
      from, to, pause: plan.pause, maxDailyMinutes: plan.maxDailyMinutes, rescheduleId: plan.rescheduleId ?? null, snapshot: plan.snapshot,
      items: plan.suggestions.map((item) => ({ taskId: item.taskId, title: item.title, startsAt: item.startsAt!, endsAt: item.endsAt!, ...(item.occurrenceKey ? { occurrenceKey: item.occurrenceKey } : {}), ...(item.blockId ? { blockId: item.blockId, version: item.version } : {}), reason: item.reason })),
      excluded: plan.excluded,
    };
    if (!payload.items.length) return { proposal: null, planning: payload, duplicate: false };
    const fmt = (value: string) => new Intl.DateTimeFormat("it-IT", { weekday: "short", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Rome" }).format(new Date(value));
    const preview: ProposalPreviewLine[] = payload.items.map((item) => ({
      text: `${item.blockId ? "Sposta la sessione di" : "Pianifica"} «${item.title}»: ${fmt(item.startsAt)} → ${fmt(item.endsAt).split(" ").at(-1)}`,
      entity: "schedule", targetId: item.blockId ?? item.taskId, ref: null,
    }));
    const title = input.rescheduleId ? "Alternativa per una sessione" : `Pianificazione ${from} → ${to}`;
    const rationale = input.rationale ?? "Smart Planning: disponibilità dichiarate, impegni fissi, scadenze, dipendenze e frequenze rispettati.";
    const result = await insertProposal(pool, context, { kind: "planning", title, rationale, operations: null, planning: payload, preview, sources: input.sources ?? [], conflicts: [], ttlHours: 24 });
    return { ...result, planning: payload };
  } catch (error) { throw asAiError(error); }
}

/**
 * Sprint 06.5 · strategic proposal: explicit operations (JARVIS Architect) or the applicable part of a saved scenario.
 * Validated against current data and executed once in a rolled-back transaction; nothing canonical is written here.
 */
export async function createStrategyProposal(pool: Pool, context: ProposalContext, input: {
  title: string; rationale: string; operations?: StrategyOperation[]; scenario?: { id: string; version: number; accountId?: string | null } | null;
  analysisId?: string | null; unsupported?: string[]; sources?: ProposalSourceRef[];
}) {
  try {
    const title = titleSchema.parse(input.title, "title");
    const rationale = rationaleSchema.parse(input.rationale ?? "", "rationale");
    const raw: StrategyOperation[] = [];
    const unsupported = [...(input.unsupported ?? [])].map(String).slice(0, 30);
    if (input.scenario) {
      const mapped = await scenarioOperations(pool, input.scenario.id, input.scenario.version, { accountId: input.scenario.accountId ?? null });
      raw.push(...mapped.operations); unsupported.push(...mapped.unsupported);
    }
    if (input.operations !== undefined) raw.push(...strategyOperationsSchema.parse(input.operations, "operations"));
    if (!raw.length) {
      throw new AiError("nothing_to_apply", unsupported.length ? `Nessuna parte applicabile. Non supportato: ${unsupported.join(" ")}` : "Nessuna operazione da proporre.", { httpStatus: 422 });
    }
    if (raw.length > 25) throw new AiError("invalid_operations", "Troppe operazioni in una proposta (massimo 25).", { httpStatus: 400 });
    const prepared = await prepareStrategy(pool, raw);
    if (prepared.conflicts.length) throw new AiError("conflict", prepared.conflicts.join(" "), { httpStatus: 409 });
    const payload: StrategyProposalPayload = {
      operations: prepared.operations, dependencies: prepared.dependencies, unsupported,
      scenario: input.scenario ? { id: input.scenario.id, version: input.scenario.version } : null, analysisId: input.analysisId ?? null,
    };
    await dryRun(pool, (db) => applyStrategy(db, payload, payload.operations.map((_, index) => index)));
    const sources = [...(input.sources ?? [])];
    if (input.scenario) sources.push({ kind: "strategic_record", id: input.scenario.id, revision: String(input.scenario.version), title: "Scenario" });
    if (input.analysisId) sources.push({ kind: "strategic_record", id: input.analysisId, revision: null, title: "Analisi guidata" });
    return await insertProposal(pool, context, { kind: "strategy", title, rationale, operations: null, planning: null, strategy: payload, preview: prepared.preview, sources, conflicts: [], ttlHours: 24 * 3 });
  } catch (error) { throw asAiError(error); }
}

/**
 * Sprint 07 · Personal World proposal: the world's handler validates and previews, then the operations run once
 * in a rolled-back transaction. Nothing canonical is written here.
 */
export async function createWorldProposal(pool: Pool, context: ProposalContext, input: {
  worldId: string; title: string; rationale: string; operations: unknown; unsupported?: string[]; sources?: ProposalSourceRef[];
}) {
  try {
    const handler = worldProposalHandler(input.worldId);
    if (!handler) throw new AiError("invalid_operations", "Mondo sconosciuto.", { httpStatus: 400 });
    const title = titleSchema.parse(input.title, "title");
    const rationale = rationaleSchema.parse(input.rationale ?? "", "rationale");
    const built = await buildWorldPayload(pool, handler, input.operations, input.unsupported ?? []);
    return await insertProposal(pool, context, { kind: "world", title, rationale, operations: null, planning: null, world: built.payload, preview: built.preview, sources: [...(input.sources ?? []), ...built.sources], conflicts: [], ttlHours: 24 * 3 });
  } catch (error) { throw asAiError(error); }
}

/**
 * Sprint 09.5.A · payload di un mondo: risoluzione (es. nomi degli esercizi → id), validazione chiusa, anteprima, esecuzione di
 * prova annullata e descrizione leggibile. Nulla di canonico è scritto qui.
 */
async function buildWorldPayload(pool: Pool, handler: WorldProposalHandler, raw: unknown, unsupported: string[]) {
  const resolved = handler.resolve ? await handler.resolve(pool, raw, unsupported) : { operations: raw, unsupported, detail: undefined };
  const operations = handler.parse(resolved.operations);
  if (!operations.length) throw new AiError("nothing_to_apply", "Nessuna operazione da proporre.", { httpStatus: 422 });
  if (operations.length > 25) throw new AiError("invalid_operations", "Troppe operazioni in una proposta (massimo 25).", { httpStatus: 400 });
  const prepared = await handler.prepare(pool, operations);
  if (prepared.conflicts.length) throw new AiError("conflict", prepared.conflicts.join(" "), { httpStatus: 409 });
  const extra = handler.describe ? await handler.describe(pool, operations, resolved.detail) : {};
  const payload: WorldProposalPayload = { worldId: handler.worldId, operations, unsupported: resolved.unsupported.map(String).slice(0, 30), ...extra };
  await dryRun(pool, (db) => handler.apply(db as PoolClient, operations));
  return { payload, preview: prepared.preview, sources: prepared.sources };
}

/**
 * Sprint 09.5.A · nuova revisione di una bozza di un mondo (stessa scheda nella chat, mai una seconda). Stesso controllo di
 * versione delle missioni: una revisione vecchia è rifiutata, una conferma su una revisione superata pure.
 */
export async function reviseWorldProposal(pool: Pool, environment: AiEnvironment, id: string,
  input: { revision: number; title?: unknown; rationale?: unknown; operations: unknown; unsupported?: string[] },
  scope: { conversationId?: string | null; runId?: string | null } = {}): Promise<{ proposal: AgentProposal; change: MissionDraftChange | null; unchanged: boolean }> {
  const current = await getProposal(pool, environment, id);
  if (current.kind !== "world" || !current.world) throw new AiError("not_editable", "Solo le bozze dei mondi si modificano così.", { httpStatus: 409 });
  if (scope.conversationId !== undefined && current.conversationId !== scope.conversationId) throw new AiError("invalid_arguments", "Bozza non trovata in questa conversazione.", { httpStatus: 404 });
  if (!["draft", "awaiting_confirmation"].includes(current.status)) throw new AiError("not_editable", `Bozza non più modificabile (stato: ${current.status}).`, { httpStatus: 409 });
  if (current.revision !== input.revision) throw new AiError("proposal_changed", `La bozza è cambiata nel frattempo: ora è alla revisione ${current.revision}.`, { httpStatus: 409, details: { currentRevision: current.revision } });
  try {
    const handler = worldProposalHandler(current.world.worldId);
    if (!handler) throw new AiError("invalid_operations", "Mondo sconosciuto.", { httpStatus: 400 });
    const title = input.title === undefined ? current.title : titleSchema.parse(input.title, "title");
    const rationale = input.rationale === undefined ? current.rationale : rationaleSchema.parse(input.rationale, "rationale");
    const built = await buildWorldPayload(pool, handler, input.operations, input.unsupported ?? []);
    const hash = proposalHash({ kind: "world", title, rationale, operations: null, planning: null, world: built.payload });
    if (hash === current.hash) return { proposal: current, change: null, unchanged: true };
    const { rows } = await pool.query<ProposalRow>(`update the_plan.ai_proposals set title=$3,rationale=$4,world=$5,preview=$6,conflicts='[]'::jsonb,hash=$7,revision=revision+1,
      error=null,run_id=coalesce($8::uuid,run_id),expires_at=greatest(expires_at, now() + interval '1 day'),updated_at=now() where id=$1 and revision=$2 and status in ('draft','awaiting_confirmation') returning id`,
    [id, current.revision, title, rationale, JSON.stringify(built.payload), JSON.stringify(built.preview), hash, scope.runId ?? null]);
    if (!rows[0]) throw new AiError("proposal_changed", "La bozza è cambiata nel frattempo.", { httpStatus: 409 });
    const proposal = await getProposal(pool, environment, id);
    const diff = handler.diff ? handler.diff(current.world, built.payload) : null;
    return { proposal, change: diff ? { ...diff, fromRevision: current.revision, toRevision: proposal.revision } : null, unchanged: false };
  } catch (error) { throw asAiError(error); }
}

/** Sprint 09.5.A · bozze di un mondo in questa conversazione (le confermabili e quelle chiuse da poco), la più recente per prima. */
export async function conversationWorldDrafts(db: Db, environment: AiEnvironment, conversationId: string, worldId: string) {
  await expire(db, environment);
  const { rows } = await db.query<ProposalRow>(`${proposalSelect} where p.environment=$1 and p.conversation_id=$2 and p.kind='world' and p.world->>'worldId'=$3
    and (p.status='awaiting_confirmation' or (p.status in ('failed','applied','rejected') and p.updated_at > now() - interval '1 day'))
    order by (p.status='awaiting_confirmation') desc, p.updated_at desc limit 3`, [environment, conversationId, worldId]);
  return rows.map(toProposal);
}

/** A strategic proposal whose scenario has a newer version, or whose goals changed, is stale: re-evaluate instead of applying. */
async function checkStrategyFreshness(db: Db, payload: StrategyProposalPayload) {
  if (payload.scenario) {
    const { rows } = await db.query<{ version: number; status: string }>("select version,status from the_plan.strategic_records where id=$1", [payload.scenario.id]);
    if (!rows[0] || rows[0].status === "archived") throw new AiError("proposal_stale", "Lo scenario di origine non è più disponibile: rivaluta la proposta.", { httpStatus: 409 });
    if (rows[0].version !== payload.scenario.version) throw new AiError("proposal_stale", `Lo scenario è passato alla versione ${rows[0].version}: la proposta deriva dalla V${payload.scenario.version}. Rivalutala.`, { httpStatus: 409 });
  }
}

export async function getProposal(db: Db, environment: AiEnvironment, id: string) {
  await expire(db, environment);
  const { rows } = await db.query<ProposalRow>(`${proposalSelect} where p.id=$1 and p.environment=$2`, [id, environment]);
  if (!rows[0]) throw new AiError("not_found", "Proposta non trovata.", { httpStatus: 404 });
  return toProposal(rows[0]);
}

export async function listProposals(db: Db, environment: AiEnvironment, filter: { status?: string; conversationId?: string; limit?: number }) {
  await expire(db, environment);
  const statuses: ProposalStatus[] = ["draft", "awaiting_confirmation", "applied", "rejected", "expired", "failed"];
  if (filter.status && !statuses.includes(filter.status as ProposalStatus)) throw new AiError("invalid_filter", "Stato non valido.", { httpStatus: 400 });
  const { rows } = await db.query<ProposalRow>(`${proposalSelect} where p.environment=$1 and ($2::text is null or p.status=$2)
    and ($3::uuid is null or p.conversation_id=$3) order by p.created_at desc limit $4`, [environment, filter.status ?? null, filter.conversationId ?? null, Math.min(filter.limit ?? 50, 100)]);
  return rows.map(toProposal);
}

export async function listOperations(db: Db, environment: AiEnvironment, proposalId?: string): Promise<AgentOperation[]> {
  const { rows } = await db.query<{ id: string; proposal_id: string; proposal_revision: number; proposal_hash: string; status: "applied" | "failed"; result: ProposalApplyResult | null; error: { code: string; message: string } | null; created_at: Date }>(
    "select * from the_plan.ai_operations where environment=$1 and ($2::uuid is null or proposal_id=$2) order by created_at desc limit 100", [environment, proposalId ?? null]);
  return rows.map((row) => ({ id: row.id, proposalId: row.proposal_id, proposalRevision: row.proposal_revision, proposalHash: row.proposal_hash, status: row.status, result: row.result, error: row.error, createdAt: row.created_at.toISOString() }));
}

const confirmationPattern = /^[A-Za-z0-9_-]{8,100}$/u;

function parseConfirm(body: unknown) {
  const value = body as { revision?: unknown; hash?: unknown; confirmationKey?: unknown; selected?: unknown } | null;
  if (!value || typeof value !== "object" || typeof value.revision !== "number" || !Number.isInteger(value.revision) || typeof value.hash !== "string" || !/^[0-9a-f]{64}$/u.test(value.hash)
    || typeof value.confirmationKey !== "string" || !confirmationPattern.test(value.confirmationKey)) {
    throw new AiError("invalid_confirmation", "Conferma non valida: servono revisione, impronta e chiave di conferma.", { httpStatus: 400 });
  }
  if (value.selected !== undefined && (!Array.isArray(value.selected) || value.selected.length > 25 || value.selected.some((entry) => !Number.isInteger(entry)))) {
    throw new AiError("invalid_selection", "Selezione non valida.", { httpStatus: 400 });
  }
  return { revision: value.revision, hash: value.hash, confirmationKey: value.confirmationKey, selected: value.selected as number[] | undefined };
}

const kindPermission = { missions: "propose.missions", planning: "propose.planning", strategy: "propose.strategy" } as const;
const permissionFor = (row: { kind: ProposalKind; world: WorldProposalPayload | null }) => row.kind === "world"
  ? worldProposalHandler(row.world?.worldId ?? "")?.permission ?? null : kindPermission[row.kind];

/** Sprint 08.4 · chiavi riservate alla conferma scritta nella chat (derivate dal messaggio dell'utente, mai dal client). */
export const chatConfirmationPrefix = "chat-";

export interface ConfirmOutcome {
  proposal: AgentProposal;
  operation: AgentOperation;
  replayed: boolean;
}

export interface ConfirmHooks {
  /** La proposta deve appartenere a questa conversazione e a questa connessione (conferma scritta nella chat). */
  expect?: { conversationId: string; connectionId: string };
  /** Scritture da rendere atomiche con l'applicazione (per esempio la risposta «Creata» nella chat). */
  within?: (db: PoolClient, outcome: ConfirmOutcome) => Promise<void>;
}

class Replay { constructor(readonly operationId: string) {} }

/**
 * Conferma esplicita del proprietario: rivalidazione transazionale, applicazione con i servizi canonici, registrazione dell'esito.
 * Una conferma ripetuta con la stessa chiave restituisce lo stesso esito; nessuna proposta si applica due volte.
 * Sprint 08.4 · due conferme simultanee con chiavi diverse (pulsante e «crea le missioni») restano una sola applicazione: la
 * seconda riceve `already_applied` con l'esito registrato (`operation`, `proposal`) se riguardava la stessa revisione.
 */
export async function confirmProposal(pool: Pool, environment: AiEnvironment, id: string, body: unknown, signal?: AbortSignal, hooks: ConfirmHooks = {}): Promise<ConfirmOutcome> {
  const confirm = parseConfirm(body);
  const replayOf = async (operationId: string): Promise<ConfirmOutcome> => {
    const operation = (await listOperations(pool, environment, id)).find((entry) => entry.id === operationId)!;
    return { proposal: await getProposal(pool, environment, id), operation, replayed: true };
  };
  const replay = await pool.query<{ id: string }>("select id from the_plan.ai_operations where proposal_id=$1 and confirmation_key=$2", [id, confirm.confirmationKey]);
  if (replay.rows[0]) return replayOf(replay.rows[0].id);
  await expire(pool, environment);
  let row: ProposalRow | undefined;
  try {
    return await missionTransaction(pool, async (db) => {
      row = (await db.query<ProposalRow>("select * from the_plan.ai_proposals where id=$1 for update", [id])).rows[0];
      if (!row || row.environment !== environment) throw new AiError("not_found", "Proposta non trovata in questo ambiente.", { httpStatus: 404 });
      // Stessa chiave arrivata mentre la prima conferma era in corso: dopo il lock l'esito è registrato, si restituisce quello.
      const raced = await db.query<{ id: string }>("select id from the_plan.ai_operations where proposal_id=$1 and confirmation_key=$2", [id, confirm.confirmationKey]);
      if (raced.rows[0]) throw new Replay(raced.rows[0].id);
      if (hooks.expect && (row.conversation_id !== hooks.expect.conversationId || row.connection_id !== hooks.expect.connectionId)) {
        throw new AiError("draft_not_in_conversation", "Questa bozza appartiene a un'altra conversazione o a un altro account: non viene applicata.", { httpStatus: 409 });
      }
      if (row.status === "applied") {
        const applied = (await db.query<{ id: string; proposal_revision: number; proposal_hash: string; result: ProposalApplyResult | null; created_at: Date }>(
          "select id,proposal_revision,proposal_hash,result,created_at from the_plan.ai_operations where proposal_id=$1 and status='applied'", [id])).rows[0];
        const same = applied && applied.proposal_revision === confirm.revision && applied.proposal_hash === confirm.hash;
        throw new AiError("already_applied", same ? "Proposta già applicata con questa revisione: nessuna seconda applicazione." : "Proposta già applicata.", {
          httpStatus: 409,
          details: same ? {
            proposal: toProposal(row),
            operation: { id: applied.id, proposalId: id, proposalRevision: applied.proposal_revision, proposalHash: applied.proposal_hash, status: "applied", result: applied.result, error: null, createdAt: applied.created_at.toISOString() } satisfies AgentOperation,
          } : {},
        });
      }
      if (row.status !== "awaiting_confirmation") throw new AiError(`proposal_${row.status}`, `La proposta non è confermabile (stato: ${row.status}).`, { httpStatus: 409 });
      if (row.revision !== confirm.revision || row.hash !== confirm.hash) {
        throw new AiError("proposal_changed", "La proposta è stata modificata: rileggila e conferma la revisione attuale.", { httpStatus: 409, details: { currentRevision: row.revision } });
      }
      const recomputed = proposalHash({ kind: row.kind, title: row.title, rationale: row.rationale, operations: row.operations, planning: row.planning, strategy: row.strategy, world: row.world });
      if (recomputed !== row.hash) throw new AiError("proposal_integrity", "Il contenuto registrato non corrisponde all'impronta: la proposta non viene applicata.", { httpStatus: 409 });
      if (row.origin === "agent") {
        const granted = await effectivePermissions(db, environment, row.connection_id);
        const needed = permissionFor(row);
        if (!needed || !granted.has(needed)) throw new AiError("permission_revoked", "Autorizzazione revocata: questa proposta non può essere applicata.", { httpStatus: 403 });
      }
      if (signal?.aborted) throw new AiError("cancelled", "Conferma annullata prima dell'applicazione.", { httpStatus: 409 });
      let applied: Omit<ProposalApplyResult, "operationId" | "appliedAt">;
      if (confirm.selected !== undefined && row.kind !== "strategy") throw new AiError("invalid_selection", "L'applicazione parziale vale solo per le proposte strategiche.", { httpStatus: 400 });
      if (row.kind === "strategy") {
        const payload = row.strategy!;
        const selected = checkSelection(payload, confirm.selected);
        if (row.origin === "agent" && selected.some((index) => payload.operations[index]?.op === "economic.planned-flow")
          && !canShare(await effectivePermissions(db, environment, row.connection_id), "economy")) {
          throw new AiError("permission_revoked", "Autorizzazione economia revocata.", { httpStatus: 403 });
        }
        await checkStrategyFreshness(db, payload);
        const done = await applyStrategy(db, payload, selected);
        applied = { ...emptyResult(), refs: done.refs, created: done.created, updated: done.updated, strategy: { applied: done.applied, skipped: done.skipped, records: done.records } };
      } else if (row.kind === "world") {
        const handler = worldProposalHandler(row.world!.worldId);
        if (!handler) throw new AiError("apply_failed", "Il mondo di questa proposta non è disponibile.", { httpStatus: 409 });
        // Re-check at confirmation: current data and every data category the operations touch (e.g. `health` for limitations).
        const prepared = await handler.prepare(db, row.world!.operations);
        if (prepared.conflicts.length) throw new AiError("conflict", prepared.conflicts.join(" "), { httpStatus: 409 });
        if (row.origin === "agent") {
          const granted = await effectivePermissions(db, environment, row.connection_id);
          const missing: string[] = [...(handler.permissionsFor?.(row.world!.operations) ?? []).filter((key) => !granted.has(key)),
            ...prepared.categories.filter((category) => !granted.has(`read.${category}`))];
          if (missing.length) throw new AiError("permission_revoked", `Autorizzazione revocata: ${missing.join(", ")}.`, { httpStatus: 403 });
        }
        const done = await handler.apply(db as PoolClient, row.world!.operations);
        applied = { ...emptyResult(), created: done.created, updated: done.updated, world: { worldId: handler.worldId, records: done.records } };
      } else if (row.kind === "missions") {
        // Ricontrollo delle entità e delle versioni attese al momento della conferma.
        await prepareMissionOperations(db, row.operations!);
        applied = await applyMissionOperations(db, row.operations!);
      } else {
        const plan = row.planning!;
        const changes = plan.items.map((item) => ({ id: item.blockId, value: temporalInput({ taskId: item.taskId, startsAt: item.startsAt, endsAt: item.endsAt, ...(item.occurrenceKey ? { occurrenceKey: item.occurrenceKey } : {}), ...(item.version !== undefined ? { version: item.version } : {}) }, false) }));
        await validateProposal(db, { from: plan.from, to: plan.to, snapshot: plan.snapshot, rescheduleId: plan.rescheduleId ?? undefined, maxDailyMinutes: plan.maxDailyMinutes, items: changes.map((change) => change.value) });
        applied = emptyResult();
        for (const change of changes) applied.schedules.push(await writeTemporal(db, false, change.value, change.id, "jarvis"));
      }
      const operation = (await db.query<{ id: string; created_at: Date }>(`insert into the_plan.ai_operations(proposal_id,proposal_revision,proposal_hash,environment,confirmation_key,status,result)
        values ($1,$2,$3,$4,$5,'applied','{}'::jsonb) returning id,created_at`, [row.id, row.revision, row.hash, environment, confirm.confirmationKey])).rows[0]!;
      const result: ProposalApplyResult = { ...applied, operationId: operation.id, appliedAt: operation.created_at.toISOString() };
      await db.query("update the_plan.ai_operations set result=$2 where id=$1", [operation.id, JSON.stringify(result)]);
      await db.query("update the_plan.ai_proposals set status='applied',result=$2,error=null,decided_at=now(),updated_at=now() where id=$1", [row.id, JSON.stringify(result)]);
      const updated = (await db.query<ProposalRow>(`${proposalSelect} where p.id=$1`, [row.id])).rows[0]!;
      const outcome: ConfirmOutcome = {
        proposal: toProposal(updated),
        operation: { id: operation.id, proposalId: row.id, proposalRevision: row.revision, proposalHash: row.hash, status: "applied" as const, result, error: null, createdAt: result.appliedAt },
        replayed: false,
      };
      await hooks.within?.(db as PoolClient, outcome);
      return outcome;
    });
  } catch (error) {
    if (error instanceof Replay) return replayOf(error.operationId);
    const aiError = error instanceof AiError ? error : (() => { try { return asAiError(error); } catch { return new AiError("apply_failed", "Applicazione non riuscita: nessuna modifica salvata.", { httpStatus: 503 }); } })();
    // La transazione è stata annullata per intero: nulla di parziale. Un conflitto sui dati rende la proposta non più applicabile.
    const sameRevision = row && row.status === "awaiting_confirmation" && row.revision === confirm.revision;
    // Sprint 08.4 · un guasto durante l'applicazione di una bozza di missioni non la consuma: resta confermabile (bozza recuperabile).
    const recoverable = row?.kind === "missions" && aiError.code === "apply_failed";
    const terminal = sameRevision && !recoverable && ["conflict", "not_found", "invalid_operations", "apply_failed", "proposal_stale"].includes(aiError.code);
    if (sameRevision && row && (terminal || recoverable)) {
      const failure = { code: aiError.code, message: recoverable ? "Applicazione non riuscita: nessuna missione salvata. La bozza resta disponibile: puoi riprovare." : aiError.message };
      await pool.query(`insert into the_plan.ai_operations(proposal_id,proposal_revision,proposal_hash,environment,confirmation_key,status,error)
        values ($1,$2,$3,$4,$5,'failed',$6) on conflict do nothing`, [row.id, row.revision, row.hash, environment, confirm.confirmationKey, JSON.stringify(failure)]).catch(() => undefined);
      await pool.query(`update the_plan.ai_proposals set ${terminal ? "status='failed',decided_at=now()," : ""}error=$2,updated_at=now() where id=$1 and status='awaiting_confirmation'`, [row.id, JSON.stringify(failure)]).catch(() => undefined);
      if (recoverable) throw new AiError("apply_failed", failure.message, { httpStatus: 503 });
    }
    throw aiError;
  }
}

export async function rejectProposal(pool: Pool, environment: AiEnvironment, id: string, body: unknown) {
  const revision = (body as { revision?: unknown } | null)?.revision;
  if (typeof revision !== "number" || !Number.isInteger(revision)) throw new AiError("invalid_revision", "Indica la revisione da rifiutare.", { httpStatus: 400 });
  const { rows } = await pool.query<ProposalRow>(`update the_plan.ai_proposals set status='rejected',decided_at=now(),updated_at=now()
    where id=$1 and environment=$2 and revision=$3 and status in ('draft','awaiting_confirmation') returning *`, [id, environment, revision]);
  if (!rows[0]) {
    const current = await getProposal(pool, environment, id);
    throw new AiError("proposal_not_rejectable", `Proposta non rifiutabile (stato ${current.status}, revisione ${current.revision}).`, { httpStatus: 409 });
  }
  return toProposal(rows[0]);
}

/** Modifica del proprietario: nuova revisione e nuova impronta; nessuna conferma precedente è riutilizzabile. */
export async function editProposal(pool: Pool, environment: AiEnvironment, id: string, body: unknown) {
  const value = body as { revision?: unknown; title?: unknown; operations?: unknown } | null;
  if (!value || typeof value.revision !== "number") throw new AiError("invalid_revision", "Indica la revisione che stai modificando.", { httpStatus: 400 });
  const current = await getProposal(pool, environment, id);
  if (current.kind !== "missions") throw new AiError("not_editable", "Le proposte di pianificazione si rigenerano, non si modificano.", { httpStatus: 409 });
  return (await reviseMissionProposal(pool, environment, id, { revision: value.revision, title: value.title, operations: value.operations })).proposal;
}

/**
 * Sprint 08.4 · nuova revisione di una bozza di missioni (stesso ID): dal proprietario o da JARVIS in conversazione
 * («unisci le ultime due»). Stesse garanzie della creazione: validazione, esecuzione di prova, impronta, revisione +1.
 * La bozza deve essere ancora confermabile e alla revisione indicata; con `conversationId` deve appartenere a quella chat.
 * Un contenuto identico non crea una nuova revisione.
 */
export async function reviseMissionProposal(pool: Pool, environment: AiEnvironment, id: string,
  input: { revision: number; title?: unknown; rationale?: unknown; operations?: unknown },
  scope: { conversationId?: string | null; runId?: string | null } = {}): Promise<{ proposal: AgentProposal; change: MissionDraftChange | null; unchanged: boolean; previewMs: number }> {
  const current = await getProposal(pool, environment, id);
  if (current.kind !== "missions") throw new AiError("not_editable", "Solo le bozze di missioni si modificano così.", { httpStatus: 409 });
  if (scope.conversationId !== undefined && current.conversationId !== scope.conversationId) throw new AiError("invalid_arguments", "Bozza non trovata in questa conversazione.", { httpStatus: 404 });
  if (!["draft", "awaiting_confirmation"].includes(current.status)) throw new AiError("not_editable", `Bozza non più modificabile (stato: ${current.status}).`, { httpStatus: 409 });
  if (current.revision !== input.revision) throw new AiError("proposal_changed", `La bozza è cambiata nel frattempo: ora è alla revisione ${current.revision}.`, { httpStatus: 409, details: { currentRevision: current.revision } });
  const started = performance.now();
  try {
    const title = input.title === undefined ? current.title : titleSchema.parse(input.title, "title");
    const rationale = input.rationale === undefined ? current.rationale : rationaleSchema.parse(input.rationale, "rationale");
    const parsed = input.operations === undefined ? current.operations! : missionOperationsSchema.parse(input.operations, "operations");
    const { operations, preview, conflicts } = await prepareMissionOperations(pool, parsed);
    const hash = proposalHash({ kind: "missions", title, rationale, operations, planning: null });
    if (hash === current.hash) return { proposal: current, change: null, unchanged: true, previewMs: Math.round(performance.now() - started) };
    await dryRun(pool, (db) => applyMissionOperations(db, operations));
    const { rows } = await pool.query<ProposalRow>(`update the_plan.ai_proposals set title=$3,rationale=$4,operations=$5,preview=$6,conflicts=$7,hash=$8,revision=revision+1,
      error=null,run_id=coalesce($9::uuid,run_id),updated_at=now() where id=$1 and revision=$2 and status in ('draft','awaiting_confirmation') returning id`,
    [id, current.revision, title, rationale, JSON.stringify(operations), JSON.stringify(preview), JSON.stringify(conflicts), hash, scope.runId ?? null]);
    if (!rows[0]) throw new AiError("proposal_changed", "La bozza è cambiata nel frattempo.", { httpStatus: 409 });
    const proposal = await getProposal(pool, environment, id);
    return { proposal, change: { ...diffMissionOperations(current.operations ?? [], operations), fromRevision: current.revision, toRevision: proposal.revision }, unchanged: false, previewMs: Math.round(performance.now() - started) };
  } catch (error) { throw asAiError(error); }
}

type CreateOperation = Extract<MissionOperation, { op: "create" }>;
const sameText = (a: string, b: string) => a.localeCompare(b, "it-IT", { sensitivity: "base" }) === 0;

/**
 * Sprint 08.4 · differenza leggibile fra due revisioni: missioni aggiunte, tolte, rinominate o modificate (campi, checklist,
 * posizione, dipendenze). Le missioni si riconoscono per riferimento `$ref` e, se il riferimento cambia, per titolo.
 */
const folded = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").toLocaleLowerCase("it-IT");
/** `to` riunisce `from` e `other` (per esempio «Realizzare il sito e verificare e pubblicare»). */
export function mergedTitle(entry: { from: string; to: string }, other: string) {
  const to = folded(entry.to);
  return to.includes(folded(entry.from)) && to.includes(folded(other));
}

export function diffMissionOperations(previous: MissionOperation[], next: MissionOperation[]): Omit<MissionDraftChange, "fromRevision" | "toRevision"> {
  const creates = (list: MissionOperation[]) => list.filter((op): op is CreateOperation => op.op === "create");
  const before = creates(previous);
  const after = creates(next);
  const pairs: [CreateOperation, CreateOperation][] = [];
  const left = new Set(before);
  const right = new Set(after);
  for (const op of after) {
    const match = before.find((old) => left.has(old) && old.ref === op.ref) ?? null;
    if (match) { pairs.push([match, op]); left.delete(match); right.delete(op); }
  }
  for (const op of [...right]) {
    const match = [...left].find((old) => sameText(old.fields.title, op.fields.title));
    if (match) { pairs.push([match, op]); left.delete(match); right.delete(op); }
  }
  const titleOf = (list: CreateOperation[], ref: string | undefined | null) => ref ? list.find((op) => op.ref === ref)?.fields.title ?? ref : null;
  const extras = (list: MissionOperation[], all: CreateOperation[], ref: string) => {
    const lines: string[] = [];
    for (const op of list) {
      if (op.op === "addDependency" && op.task === ref) lines.push(`dipende da ${titleOf(all, op.dependsOn) ?? op.dependsOn}`);
      if (op.op === "addChecklist" && op.task === ref) lines.push(...op.items);
    }
    return lines.sort().join("|");
  };
  const renamed: { from: string; to: string }[] = [];
  const changed: string[] = [];
  for (const [old, op] of pairs) {
    if (old.fields.title !== op.fields.title) renamed.push({ from: old.fields.title, to: op.fields.title });
    const { title: _a, ...oldFields } = old.fields; const { title: _b, ...newFields } = op.fields;
    void _a; void _b;
    const parentBefore = old.parentRef ? titleOf(before, old.parentRef) : old.parentId ?? null;
    const parentAfter = op.parentRef ? titleOf(after, op.parentRef) : op.parentId ?? null;
    const differs = stable(oldFields) !== stable(newFields) || stable(old.checklist ?? []) !== stable(op.checklist ?? [])
      || parentBefore !== parentAfter || Boolean(old.areaAssumed) !== Boolean(op.areaAssumed)
      || extras(previous, before, old.ref) !== extras(next, after, op.ref);
    if (differs) changed.push(op.fields.title);
  }
  const added = [...right].map((op) => op.fields.title);
  const removed = [...left].map((op) => op.fields.title);
  const quote = (list: string[]) => list.map((title) => `«${title}»`).join(", ");
  // Una sotto-missione rinominata che contiene il titolo di una rimossa è un'unione: si dice così, in una frase.
  const merges = renamed.map((entry) => ({ entry, with: removed.filter((title) => mergedTitle(entry, title)) })).filter((merge) => merge.with.length);
  const mergedAway = new Set(merges.flatMap((merge) => merge.with));
  const mergedInto = new Set(merges.map((merge) => merge.entry.to));
  const left2 = removed.filter((title) => !mergedAway.has(title));
  const renames = renamed.filter((entry) => !mergedInto.has(entry.to));
  const changes = changed.filter((title) => !mergedInto.has(title) && !renames.some((entry) => entry.to === title));
  const parts = [
    ...merges.map((merge) => `Unite ${[merge.entry.from, ...merge.with].map((title) => `«${title}»`).join(" e ")}`),
    left2.length ? `${left2.length === 1 ? "Rimossa" : "Rimosse"} ${quote(left2)}` : "",
    added.length ? `${added.length === 1 ? "Aggiunta" : "Aggiunte"} ${quote(added)}` : "",
    ...renames.map((entry) => `«${entry.from}» → «${entry.to}»${changed.includes(entry.to) ? ", con nuovi dettagli" : ""}`),
    changes.length ? `${changes.length === 1 ? "Modificata" : "Modificate"} ${quote(changes)}` : "",
  ].filter(Boolean);
  const prevRecurrence = previous.filter((op) => op.op === "setRecurrence");
  const nextRecurrence = next.filter((op) => op.op === "setRecurrence");
  if (stable(prevRecurrence) !== stable(nextRecurrence)) {
    const desc = nextRecurrence.map((op) => {
      try { return describeRecurrenceRule(parseRecurrenceRule(op.rule)); } catch { return "ricorrenza"; }
    }).join(", ");
    parts.push(nextRecurrence.length ? `Aggiornata ricorrenza: ${desc}` : "Rimossa ricorrenza dalla bozza");
  }
  const prevOcc = previous.filter((op) => op.op === "patchOccurrence");
  const nextOcc = next.filter((op) => op.op === "patchOccurrence");
  if (stable(prevOcc) !== stable(nextOcc)) {
    parts.push("Aggiornata modifica della singola seduta");
  }
  if (!parts.length && stable(previous) !== stable(next)) parts.push("Modificati collegamenti o dettagli della bozza");
  return { added, removed, renamed, changed, summary: parts.join(" · ") || "Nessuna modifica alle missioni" };
}

/**
 * Sprint 08.4 · bozze di missioni di una conversazione da passare al modello (dati, non istruzioni): le confermabili e
 * l'ultima non applicabile, per poterla rifare. Mai le bozze di altre conversazioni.
 */
export async function conversationMissionDrafts(db: Db, environment: AiEnvironment, conversationId: string) {
  await expire(db, environment);
  // Le bozze confermabili più quelle chiuse da poco (create col pulsante, scartate, non applicate): il modello sa che cosa
  // esiste già e non ripropone un piano appena creato o scartato.
  const { rows } = await db.query<ProposalRow>(`${proposalSelect} where p.environment=$1 and p.conversation_id=$2 and p.kind='missions'
    and (p.status='awaiting_confirmation' or (p.status in ('failed','applied','rejected') and p.updated_at > now() - interval '1 day'))
    order by (p.status='awaiting_confirmation') desc, p.updated_at desc limit 4`, [environment, conversationId]);
  return rows.map(toProposal);
}

export type ProposalRefInput = ProposalRef;
