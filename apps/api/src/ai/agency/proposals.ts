import { createHash } from "node:crypto";
import type {
  AgentOperation, AgentProposal, MissionOperation, PlanningProposalPayload, ProposalApplyResult, ProposalKind, ProposalOrigin,
  ProposalPreviewLine, ProposalRef, ProposalSourceRef, ProposalStatus, StrategyOperation, StrategyProposalPayload, WorldProposalPayload,
} from "@the-plan/contracts/proposals";
import type { Pool, PoolClient } from "pg";
import { MissionError, missionTransaction, type Queryable } from "../../mission/db.js";
import { propose, validateProposal } from "../../mission/planning.js";
import { addChecklistRecord, addDependencyRecord } from "../../mission/taskRoutes.js";
import { createTaskRecord, taskInput, updateTaskRecord } from "../../mission/taskWrite.js";
import { calendarBounds, writeTemporal } from "../../mission/temporalStore.js";
import { temporalInput } from "../../mission/temporalValues.js";
import { AiError } from "../errors.js";
import type { AiEnvironment } from "../runtime.js";
import { canShare, effectivePermissions, localOwner } from "./permissions.js";
import { s, SchemaError } from "./schema.js";
import { worldProposalHandler } from "../../worlds/proposals.js";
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
  }),
  update: s.object({ id: s.uuid(), expectedVersion: s.optional(s.int(1, 2147483647)), fields: updateFields }),
  addDependency: s.object({ task: taskOrRef, dependsOn: taskOrRef }),
  addChecklist: s.object({ task: taskOrRef, items: s.array(s.string({ max: 500, min: 1 }), 20, 1) }),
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
    else if (op.op === "update" && !Object.keys(op.fields).length) throw new AiError("invalid_operations", `${where}: nessun campo da modificare.`, { httpStatus: 400 });
  });
}

const emptyResult = (): Omit<ProposalApplyResult, "operationId" | "appliedAt"> => ({ refs: {}, created: [], updated: [], dependencies: [], checklistItems: [], schedules: [], undo: "not_supported" });

/** Applica le operazioni con i servizi canonici del Task Engine (stesse validazioni dell'interfaccia). */
async function applyMissionOperations(db: Queryable, operations: MissionOperation[]) {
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
    } else {
      const taskId = resolve(op.task);
      for (const text of op.items) result.checklistItems.push((await addChecklistRecord(db, taskId, text, "jarvis")).id);
    }
  }
  return result;
}

interface TaskRef { id: string; title: string; version: number; deleted_at: Date | null; parent_id: string | null; status: string }

/** Completa le versioni attese, verifica che ogni ID esista (nessun riferimento inventato) e costruisce l'anteprima leggibile. */
async function prepareMissionOperations(db: Db, raw: MissionOperation[]) {
  const operations = raw.map((op) => ({ ...op })) as MissionOperation[];
  checkRefs(operations);
  const ids = new Set<string>();
  for (const op of operations) {
    if (op.op === "create" && op.parentId) ids.add(op.parentId);
    if (op.op === "update") { ids.add(op.id); if (op.fields.parentId) ids.add(op.fields.parentId); }
    if (op.op === "addDependency") for (const value of [op.task, op.dependsOn]) if (!value.startsWith("$")) ids.add(value);
    if (op.op === "addChecklist" && !op.task.startsWith("$")) ids.add(op.task);
  }
  const { rows } = await db.query<TaskRef>("select id,title,version,deleted_at,parent_id,status from the_plan.tasks where id=any($1::uuid[])", [[...ids]]);
  const known = new Map(rows.map((row) => [row.id, row]));
  for (const id of ids) {
    const row = known.get(id);
    if (!row) throw new AiError("invalid_operations", `Missione inesistente: ${id}. Usa solo ID letti con gli strumenti.`, { httpStatus: 400 });
    if (row.deleted_at) throw new AiError("invalid_operations", `La missione «${row.title.slice(0, 80)}» è nel cestino.`, { httpStatus: 409 });
  }
  const conflicts: string[] = [];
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
      preview.push({ text: `Crea «${op.fields.title}»${parent ? ` sotto ${name(parent)}` : ""}${op.fields.dueOn ? ` · scadenza ${op.fields.dueOn}` : ""}${op.fields.priority ? ` · priorità ${op.fields.priority}` : ""}${op.checklist?.length ? ` · ${op.checklist.length} voci di checklist` : ""}`, entity: "task", targetId: null, ref: op.ref });
    } else if (op.op === "update") {
      const current = known.get(op.id)!;
      if (op.expectedVersion === undefined) (op as { expectedVersion: number }).expectedVersion = current.version;
      else if (op.expectedVersion !== current.version) conflicts.push(`«${current.title}» è cambiata dopo la lettura (versione ${current.version}, attesa ${op.expectedVersion}).`);
      const changes = Object.entries(op.fields).map(([key, value]) => `${key}: ${value === null ? "nessuno" : key === "parentId" && typeof value === "string" ? name(value) : String(value)}`).join(", ");
      preview.push({ text: `Modifica «${current.title}» → ${changes}`, entity: "task", targetId: op.id, ref: null });
    } else if (op.op === "addDependency") {
      preview.push({ text: `${name(op.task)} dipenderà da ${name(op.dependsOn)}`, entity: "dependency", targetId: op.task.startsWith("$") ? null : op.task, ref: op.task.startsWith("$") ? op.task : null });
    } else {
      preview.push({ text: `Aggiunge a ${name(op.task)} la checklist: ${op.items.map((item) => `«${item}»`).join(", ")}`, entity: "checklist", targetId: op.task.startsWith("$") ? null : op.task, ref: op.task.startsWith("$") ? op.task : null });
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
}

function toProposal(row: ProposalRow): AgentProposal {
  return {
    id: row.id, environment: row.environment, origin: row.origin, kind: row.kind, status: row.status, title: row.title, rationale: row.rationale,
    revision: row.revision, hash: row.hash, operations: row.operations, planning: row.planning, strategy: row.strategy ?? null, world: row.world ?? null, preview: row.preview, sources: row.sources,
    conflicts: row.conflicts, conversationId: row.conversation_id, runId: row.run_id, expiresAt: row.expires_at?.toISOString() ?? null,
    createdAt: row.created_at.toISOString(), updatedAt: row.updated_at.toISOString(), decidedAt: row.decided_at?.toISOString() ?? null,
    result: row.result, error: row.error,
  };
}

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
  const same = await db.query<ProposalRow>("select * from the_plan.ai_proposals where environment=$1 and hash=$2 and status='awaiting_confirmation' limit 1", [context.environment, hash]);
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
  try {
    const title = titleSchema.parse(input.title, "title");
    const rationale = rationaleSchema.parse(input.rationale ?? "", "rationale");
    const parsed = missionOperationsSchema.parse(input.operations, "operations");
    const { operations, preview, conflicts } = await prepareMissionOperations(pool, parsed);
    if (conflicts.some((text) => text.includes("è cambiata dopo la lettura"))) throw new AiError("conflict", conflicts.join(" "), { httpStatus: 409 });
    await dryRun(pool, (db) => applyMissionOperations(db, operations));
    return await insertProposal(pool, context, { kind: "missions", title, rationale, operations, planning: null, preview, sources: input.sources ?? [], conflicts, ttlHours: 24 * 7 });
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
    const operations = handler.parse(input.operations);
    if (!operations.length) throw new AiError("nothing_to_apply", "Nessuna operazione da proporre.", { httpStatus: 422 });
    if (operations.length > 25) throw new AiError("invalid_operations", "Troppe operazioni in una proposta (massimo 25).", { httpStatus: 400 });
    const prepared = await handler.prepare(pool, operations);
    if (prepared.conflicts.length) throw new AiError("conflict", prepared.conflicts.join(" "), { httpStatus: 409 });
    const payload: WorldProposalPayload = { worldId: handler.worldId, operations, unsupported: (input.unsupported ?? []).map(String).slice(0, 30) };
    await dryRun(pool, (db) => handler.apply(db as PoolClient, operations));
    return await insertProposal(pool, context, { kind: "world", title, rationale, operations: null, planning: null, world: payload, preview: prepared.preview, sources: [...(input.sources ?? []), ...prepared.sources], conflicts: [], ttlHours: 24 * 3 });
  } catch (error) { throw asAiError(error); }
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
  const { rows } = await db.query<ProposalRow>("select * from the_plan.ai_proposals where id=$1 and environment=$2", [id, environment]);
  if (!rows[0]) throw new AiError("not_found", "Proposta non trovata.", { httpStatus: 404 });
  return toProposal(rows[0]);
}

export async function listProposals(db: Db, environment: AiEnvironment, filter: { status?: string; conversationId?: string; limit?: number }) {
  await expire(db, environment);
  const statuses: ProposalStatus[] = ["draft", "awaiting_confirmation", "applied", "rejected", "expired", "failed"];
  if (filter.status && !statuses.includes(filter.status as ProposalStatus)) throw new AiError("invalid_filter", "Stato non valido.", { httpStatus: 400 });
  const { rows } = await db.query<ProposalRow>(`select * from the_plan.ai_proposals where environment=$1 and ($2::text is null or status=$2)
    and ($3::uuid is null or conversation_id=$3) order by created_at desc limit $4`, [environment, filter.status ?? null, filter.conversationId ?? null, Math.min(filter.limit ?? 50, 100)]);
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

/**
 * Conferma esplicita del proprietario: rivalidazione transazionale, applicazione con i servizi canonici, registrazione dell'esito.
 * Una conferma ripetuta con la stessa chiave restituisce lo stesso esito; nessuna proposta si applica due volte.
 */
export async function confirmProposal(pool: Pool, environment: AiEnvironment, id: string, body: unknown, signal?: AbortSignal) {
  const confirm = parseConfirm(body);
  const replay = await pool.query<{ id: string }>("select id from the_plan.ai_operations where proposal_id=$1 and confirmation_key=$2", [id, confirm.confirmationKey]);
  if (replay.rows[0]) {
    const operation = (await listOperations(pool, environment, id)).find((entry) => entry.id === replay.rows[0]!.id)!;
    return { proposal: await getProposal(pool, environment, id), operation, replayed: true };
  }
  await expire(pool, environment);
  let row: ProposalRow | undefined;
  try {
    return await missionTransaction(pool, async (db) => {
      row = (await db.query<ProposalRow>("select * from the_plan.ai_proposals where id=$1 for update", [id])).rows[0];
      if (!row || row.environment !== environment) throw new AiError("not_found", "Proposta non trovata in questo ambiente.", { httpStatus: 404 });
      if (row.status === "applied") throw new AiError("already_applied", "Proposta già applicata.", { httpStatus: 409 });
      if (row.status !== "awaiting_confirmation") throw new AiError(`proposal_${row.status}`, `La proposta non è confermabile (stato: ${row.status}).`, { httpStatus: 409 });
      if (row.revision !== confirm.revision || row.hash !== confirm.hash) throw new AiError("proposal_changed", "La proposta è stata modificata: rileggila e conferma la revisione attuale.", { httpStatus: 409 });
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
          const missing = prepared.categories.filter((category) => !granted.has(`read.${category}`));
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
      const updated = (await db.query<ProposalRow>("select * from the_plan.ai_proposals where id=$1", [row.id])).rows[0]!;
      return {
        proposal: toProposal(updated),
        operation: { id: operation.id, proposalId: row.id, proposalRevision: row.revision, proposalHash: row.hash, status: "applied" as const, result, error: null, createdAt: result.appliedAt },
        replayed: false,
      };
    });
  } catch (error) {
    const aiError = error instanceof AiError ? error : (() => { try { return asAiError(error); } catch { return new AiError("apply_failed", "Applicazione non riuscita: nessuna modifica salvata.", { httpStatus: 503 }); } })();
    // La transazione è stata annullata per intero: nulla di parziale. Un conflitto sui dati rende la proposta non più applicabile.
    const terminal = row && row.status === "awaiting_confirmation" && row.revision === confirm.revision && ["conflict", "not_found", "invalid_operations", "apply_failed", "proposal_stale"].includes(aiError.code);
    if (terminal && row) {
      const failure = { code: aiError.code, message: aiError.message };
      await pool.query(`insert into the_plan.ai_operations(proposal_id,proposal_revision,proposal_hash,environment,confirmation_key,status,error)
        values ($1,$2,$3,$4,$5,'failed',$6) on conflict do nothing`, [row.id, row.revision, row.hash, environment, confirm.confirmationKey, JSON.stringify(failure)]).catch(() => undefined);
      await pool.query("update the_plan.ai_proposals set status='failed',error=$2,decided_at=now(),updated_at=now() where id=$1 and status='awaiting_confirmation'", [row.id, JSON.stringify(failure)]).catch(() => undefined);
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
  if (!["draft", "awaiting_confirmation"].includes(current.status)) throw new AiError("not_editable", "Proposta non più modificabile.", { httpStatus: 409 });
  if (current.revision !== value.revision) throw new AiError("proposal_changed", "La proposta è cambiata nel frattempo.", { httpStatus: 409 });
  try {
    const title = value.title === undefined ? current.title : titleSchema.parse(value.title, "title");
    const parsed = value.operations === undefined ? current.operations! : missionOperationsSchema.parse(value.operations, "operations");
    const { operations, preview, conflicts } = await prepareMissionOperations(pool, parsed);
    await dryRun(pool, (db) => applyMissionOperations(db, operations));
    const hash = proposalHash({ kind: "missions", title, rationale: current.rationale, operations, planning: null });
    const { rows } = await pool.query<ProposalRow>(`update the_plan.ai_proposals set title=$3,operations=$4,preview=$5,conflicts=$6,hash=$7,revision=revision+1,
      updated_at=now() where id=$1 and revision=$2 and status in ('draft','awaiting_confirmation') returning *`,
    [id, current.revision, title, JSON.stringify(operations), JSON.stringify(preview), JSON.stringify(conflicts), hash]);
    if (!rows[0]) throw new AiError("proposal_changed", "La proposta è cambiata nel frattempo.", { httpStatus: 409 });
    return toProposal(rows[0]);
  } catch (error) { throw asAiError(error); }
}

export type ProposalRefInput = ProposalRef;
