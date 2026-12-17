import type { ProposalPreviewLine, ProposalRef, StrategyOperation, StrategyProposalPayload } from "@the-plan/contracts/proposals";
import type { Pool, PoolClient } from "pg";
import type { EconomicChange } from "../../../../../packages/contracts/strategy/economic.js";
import type { ImpactChange } from "../../../../../packages/contracts/strategy/strategic-impact.js";
import { createTaskRecord, taskInput } from "../../mission/taskWrite.js";
import { mutateWorldItemWith } from "../../mission/worldStore.js";
import { validateWorldBody, WorldError } from "../../mission/worldValidation.js";
import { entry as economicEntry } from "../../economic/validation.js";
import { writeEconomicWith } from "../../economic/store.js";
import { readIndicator } from "../../life/indicators.js";
import { checkSeasonReferences, readSeason } from "../../life/seasons.js";
import { readReviewPlan } from "../../life/reviews.js";
import { createRelation, writeGoal } from "../../strategic/goals.js";
import { writeRecordWith } from "../../strategic/routes.js";
import { StrategicError } from "../../strategic/validation.js";
import { AiError } from "../errors.js";
import { s } from "./schema.js";

type Db = Pick<PoolClient, "query">;

/**
 * Sprint 06.5 · strategic proposals in the canonical Proposal Engine (kind "strategy").
 * Every operation is applied by the same service the interface uses, inside the confirmation transaction.
 * No deletion, no actual economic movement, no payment, no direct write from a model.
 */

const relationKinds = ["dependency", "synergy", "conflict", "shared-resource", "consequence"] as const;
const goalFields = {
  title: s.optional(s.string({ max: 160, min: 1 })), status: s.optional(s.enum(["PLANNED", "ACTIVE", "PAUSED", "COMPLETED"] as const)),
  targetDate: s.optional(s.nullable(s.date())), horizon: s.optional(s.nullable(s.enum(["SHORT", "MEDIUM", "LONG"] as const))),
  areaIds: s.optional(s.array(s.enum(["universita", "lavoro", "musica", "rap", "allenamento-fisico", "lavoro-mentale"] as const), 6)),
};
const idOrRef = s.union(s.ref(), s.uuid());
export const strategyOperationSchema = s.tagged<StrategyOperation>("op", {
  "goal.create": s.object({ ref: s.ref(), fields: s.object({ ...goalFields, title: s.string({ max: 160, min: 1 }) }) }),
  "goal.update": s.object({ goalId: s.uuid(), expectedRevision: s.optional(s.string({ max: 80 })), fields: s.object(goalFields), reason: s.optional(s.string({ max: 1000 })), direction: s.optional(s.bool()) }),
  "relation.create": s.object({ from: idOrRef, to: idOrRef, kind: s.enum(relationKinds), note: s.optional(s.string({ max: 1000 })) }),
  "indicator.create": s.object({ goal: idOrRef, title: s.string({ max: 160, min: 1 }), data: s.record(6000) }),
  "season.create": s.object({ title: s.string({ max: 160, min: 1 }), data: s.record(20000) }),
  "review-plan.create": s.object({ title: s.string({ max: 160, min: 1 }), data: s.record(3000) }),
  "project.create": s.object({ areaId: s.string({ max: 40, min: 1 }), data: s.record(8000) }),
  "milestone.create": s.object({ areaId: s.string({ max: 40, min: 1 }), data: s.record(8000) }),
  "mission.create": s.object({ ref: s.ref(), fields: s.record(6000), goal: s.optional(idOrRef) }),
  "economic.planned-flow": s.object({ data: s.record(3000) }),
});
export const strategyOperationsSchema = s.array(strategyOperationSchema, 25, 1);

const isRef = (value: string | undefined): value is ProposalRef => typeof value === "string" && value.startsWith("$");
const fail = (message: string, status = 400, code = "invalid_operations") => new AiError(code, message, { httpStatus: status });

/** Maps canonical validation errors to the Proposal Engine's errors, without leaking internals. */
function asProposalError(error: unknown): AiError {
  if (error instanceof AiError) return error;
  if (error instanceof StrategicError) return fail(error.message, error.status, error.status === 409 ? "conflict" : "invalid_operations");
  if (error instanceof WorldError) return fail(error.message, error.status, error.status === 409 ? "conflict" : "invalid_operations");
  if (error && typeof error === "object" && "status" in error && typeof error.status === "number" && error.status < 500) {
    return fail(String((error as unknown as Error).message), error.status, error.status === 409 ? "conflict" : "invalid_operations");
  }
  const code = error && typeof error === "object" && "code" in error ? String(error.code) : "";
  if (code === "23503") return fail("Un collegamento indicato non esiste.");
  if (code === "23514" || code === "22P02") return fail("Valori non validi nelle operazioni.");
  throw error;
}

/** Indexes each operation depends on: the operations that create the $refs it uses. */
export function dependencyGraph(operations: StrategyOperation[]): number[][] {
  const defined = new Map<string, number>();
  return operations.map((op, index) => {
    const uses: (string | undefined)[] = op.op === "relation.create" ? [op.from, op.to] : op.op === "indicator.create" ? [op.goal] : op.op === "mission.create" ? [op.goal] : [];
    const deps = new Set<number>();
    for (const value of uses) if (isRef(value)) {
      const at = defined.get(value);
      if (at === undefined) throw fail(`Operazione ${index + 1}: riferimento ${value} non creato in precedenza nella proposta.`);
      deps.add(at);
    }
    if (op.op === "goal.create" || op.op === "mission.create") {
      if (defined.has(op.ref)) throw fail(`Operazione ${index + 1}: riferimento ${op.ref} duplicato.`);
      defined.set(op.ref, index);
    }
    return [...deps].sort((a, b) => a - b);
  });
}

/** A partial selection must contain every operation its operations depend on. */
export function checkSelection(payload: StrategyProposalPayload, selected: number[] | undefined): number[] {
  const all = payload.operations.map((_, index) => index);
  if (selected === undefined) return all;
  if (!Array.isArray(selected) || !selected.length || selected.some((index) => !Number.isInteger(index) || index < 0 || index >= all.length)) {
    throw fail("Selezione non valida: indica almeno un'operazione esistente.", 400, "invalid_selection");
  }
  const chosen = new Set(selected);
  for (const index of chosen) for (const dep of payload.dependencies[index] ?? []) if (!chosen.has(dep)) {
    throw fail(`L'operazione ${index + 1} dipende dalla ${dep + 1}, che non è selezionata.`, 400, "invalid_selection");
  }
  return [...chosen].sort((a, b) => a - b);
}

interface GoalRow { id: string; title: string; status: string; targetDate: string | null; horizon: string | null; archived: boolean; revision: string; areaIds: string[] }
async function goals(db: Db, ids: string[]) {
  const { rows } = await db.query<GoalRow>(`select g.id,g.title,g.status::text as status,g.target_date::text as "targetDate",g.horizon::text as horizon,
    g.archived_at is not null as archived,g.updated_at::text as revision,
    coalesce((select array_agg(area_id order by area_id) from the_plan.goal_areas where goal_id=g.id),'{}') as "areaIds"
    from the_plan.goals g where g.id=any($1::uuid[])`, [ids]);
  return new Map(rows.map((row) => [row.id, row]));
}

function economicFlow(data: Record<string, unknown>) {
  const value = economicEntry(data);
  // Hypotheses never become actual movements: a strategic proposal can only add planned or estimated flows.
  if (value.state !== "planned" && value.state !== "estimated") throw fail("Un flusso proposto può essere solo previsto o stimato: i movimenti effettivi si registrano a mano.");
  if (value.kind === "observation") throw fail("Una rilevazione di saldo non si propone: è un dato osservato.");
  return value;
}

/**
 * Validates the operations against current data and builds the readable preview (entities, previous values, changes,
 * dependencies, conflicts). Also completes missing expected revisions with the current ones.
 */
export async function prepareStrategy(pool: Pool, raw: StrategyOperation[]) {
  const operations = raw.map((op) => ({ ...op })) as StrategyOperation[];
  const dependencies = dependencyGraph(operations);
  const goalIds = new Set<string>();
  for (const op of operations) {
    if (op.op === "goal.update") goalIds.add(op.goalId);
    if (op.op === "relation.create") for (const value of [op.from, op.to]) if (!isRef(value)) goalIds.add(value);
    if (op.op === "indicator.create" && !isRef(op.goal)) goalIds.add(op.goal);
    if (op.op === "mission.create" && op.goal && !isRef(op.goal)) goalIds.add(op.goal);
  }
  const known = await goals(pool, [...goalIds]);
  for (const id of goalIds) {
    const row = known.get(id);
    if (!row) throw fail(`Obiettivo inesistente: ${id}. Usa solo ID letti con gli strumenti.`);
    if (row.archived) throw fail(`L'obiettivo «${row.title.slice(0, 80)}» è archiviato.`, 409, "conflict");
  }
  const titles = new Map<string, string>();
  const name = (value: string) => `«${isRef(value) ? titles.get(value) ?? value : known.get(value)?.title ?? value}»`;
  const conflicts: string[] = [];
  const preview: ProposalPreviewLine[] = [];
  try {
    for (const [index, op] of operations.entries()) {
      const after = dependencies[index]!.length ? ` · dipende da ${dependencies[index]!.map((dep) => `#${dep + 1}`).join(", ")}` : "";
      if (op.op === "goal.create") {
        titles.set(op.ref, op.fields.title);
        const timing = op.fields.targetDate ?? (op.fields.horizon ? `periodo ${op.fields.horizon}` : "senza scadenza");
        preview.push({ text: `Nuovo obiettivo «${op.fields.title}» · ${op.fields.status ?? "PLANNED"} · ${timing}${op.fields.areaIds?.length ? ` · aree ${op.fields.areaIds.join(", ")}` : " · indipendente"}`, entity: "goal", targetId: null, ref: op.ref, before: null });
      } else if (op.op === "goal.update") {
        const current = known.get(op.goalId)!;
        if (op.expectedRevision === undefined) (op as { expectedRevision: string }).expectedRevision = current.revision;
        else if (op.expectedRevision !== current.revision) conflicts.push(`«${current.title}» è cambiato dopo la lettura: la proposta va rivalutata.`);
        const changes = Object.entries(op.fields).map(([key, value]) => `${key}: ${value === null ? "nessuno" : Array.isArray(value) ? value.join(", ") || "nessuna" : String(value)}`).join(", ");
        if (!changes) throw fail(`Operazione ${index + 1}: nessun campo da modificare.`);
        const before = Object.keys(op.fields).map((key) => `${key}: ${String((current as unknown as Record<string, unknown>)[key] ?? "nessuno")}`).join(", ");
        preview.push({ text: `Modifica l'obiettivo «${current.title}» → ${changes}${op.direction ? " (cambio di direzione)" : ""}`, entity: "goal", targetId: op.goalId, ref: null, before });
      } else if (op.op === "relation.create") {
        preview.push({ text: `Relazione ${op.kind} da ${name(op.from)} a ${name(op.to)}${op.note ? ` · ${op.note}` : ""}${after}`, entity: "relation", targetId: null, ref: null, before: null });
      } else if (op.op === "indicator.create") {
        readIndicator(op.data);
        preview.push({ text: `Nuovo indicatore «${op.title}» per ${name(op.goal)}${after}`, entity: "indicator", targetId: null, ref: null, before: null });
      } else if (op.op === "season.create") {
        const data = readSeason(op.data);
        await checkSeasonReferences(pool, data);
        preview.push({ text: `Nuova stagione «${op.title}» (${data.mode}) ${data.from} → ${data.to}. Attivarla non modifica calendario, missioni o conti.`, entity: "season", targetId: null, ref: null, before: null });
      } else if (op.op === "review-plan.create") {
        const data = readReviewPlan(op.data);
        preview.push({ text: `Nuovo piano di revisione «${op.title}» · ${data.cadence} dal ${data.anchor} · ${data.periodic ? "periodica" : "non periodica"}, ${data.adaptive ? "adattiva" : "non adattiva"}`, entity: "review-plan", targetId: null, ref: null, before: null });
      } else if (op.op === "project.create" || op.op === "milestone.create") {
        const entity = op.op === "project.create" ? "projects" : "milestones";
        validateWorldBody(entity, op.areaId as never, op.data, true);
        preview.push({ text: `Nuovo ${op.op === "project.create" ? "progetto" : "traguardo"} «${String(op.data.title ?? "")}» nell'area ${op.areaId}`, entity: op.op === "project.create" ? "project" : "milestone", targetId: null, ref: null, before: null });
      } else if (op.op === "mission.create") {
        titles.set(op.ref, String(op.fields.title ?? ""));
        preview.push({ text: `Nuova missione «${String(op.fields.title ?? "")}»${op.goal ? ` per ${name(op.goal)}` : ""}${after}`, entity: "task", targetId: null, ref: op.ref, before: null });
      } else {
        const flow = economicFlow(op.data);
        preview.push({ text: `Flusso ${flow.state === "planned" ? "previsto" : "stimato"} «${flow.title}» · ${flow.kind} ${(flow.cents / 100).toFixed(2)} € dal ${flow.day} (${flow.cadence}). Nessun movimento effettivo, nessun pagamento.`, entity: "economic", targetId: null, ref: null, before: null });
      }
    }
  } catch (error) { throw asProposalError(error); }
  return { operations, dependencies, preview, conflicts };
}

/** Applies the selected operations with the canonical services. Must run inside the caller's transaction. */
export async function applyStrategy(db: PoolClient, payload: StrategyProposalPayload, selected: number[]) {
  const refs: Record<string, string> = {};
  const records: { op: string; id: string }[] = [];
  const created: string[] = [], updated: string[] = [];
  const resolve = (value: string) => {
    if (!isRef(value)) return value;
    const found = refs[value];
    if (!found) throw fail(`Riferimento ${value} non disponibile: l'operazione che lo crea non è stata applicata.`, 400, "invalid_selection");
    return found;
  };
  const chosen = new Set(selected);
  try {
    for (const [index, op] of payload.operations.entries()) {
      if (!chosen.has(index)) continue;
      if (op.op === "goal.create") {
        const row = await writeGoal(db, null, { title: op.fields.title, status: op.fields.status ?? "PLANNED", targetDate: op.fields.targetDate ?? null,
          horizon: op.fields.horizon ?? null, areaIds: op.fields.areaIds ?? [], reason: "Proposta strategica di JARVIS confermata" });
        refs[op.ref] = row.id; created.push(row.id); records.push({ op: op.op, id: row.id });
      } else if (op.op === "goal.update") {
        const current = (await goals(db, [op.goalId])).get(op.goalId);
        if (!current || current.archived) throw fail("L'obiettivo non è più disponibile.", 409, "conflict");
        if (current.revision !== op.expectedRevision) throw fail(`«${current.title}» è cambiato dopo la proposta: rivaluta la proposta.`, 409, "conflict");
        await writeGoal(db, op.goalId, { title: op.fields.title ?? current.title, status: op.fields.status ?? current.status,
          targetDate: op.fields.targetDate === undefined ? current.targetDate : op.fields.targetDate,
          ...(op.fields.horizon === undefined ? {} : { horizon: op.fields.horizon }),
          areaIds: op.fields.areaIds ?? current.areaIds, revision: op.expectedRevision, reason: op.reason ?? "Proposta strategica confermata", direction: op.direction === true });
        updated.push(op.goalId); records.push({ op: op.op, id: op.goalId });
      } else if (op.op === "relation.create") {
        const row = await createRelation(db, { from: resolve(op.from), to: resolve(op.to), kind: op.kind, note: op.note ?? "" });
        records.push({ op: op.op, id: `${row.from}:${row.to}:${row.kind}` });
      } else if (op.op === "indicator.create") {
        const row = await writeRecordWith(db, { insert: { kind: "indicator", title: op.title, goalId: resolve(op.goal) }, prepared: { data: readIndicator(op.data), links: [] } });
        created.push(row.id); records.push({ op: op.op, id: row.id });
      } else if (op.op === "season.create") {
        const data = readSeason(op.data);
        await checkSeasonReferences(db as unknown as Pool, data);
        const row = await writeRecordWith(db, { insert: { kind: "season", title: op.title, goalId: null }, prepared: { data, links: [] } });
        created.push(row.id); records.push({ op: op.op, id: row.id });
      } else if (op.op === "review-plan.create") {
        const row = await writeRecordWith(db, { insert: { kind: "review-plan", title: op.title, goalId: null }, prepared: { data: readReviewPlan(op.data), links: [] } });
        created.push(row.id); records.push({ op: op.op, id: row.id });
      } else if (op.op === "project.create" || op.op === "milestone.create") {
        const entity = op.op === "project.create" ? "projects" : "milestones";
        const row = await mutateWorldItemWith(db, op.areaId as never, entity, validateWorldBody(entity, op.areaId as never, op.data, true)) as { id: string };
        created.push(row.id); records.push({ op: op.op, id: row.id });
      } else if (op.op === "mission.create") {
        const input = taskInput({ ...op.fields, ...(op.goal ? { goalId: resolve(op.goal) } : {}), origin: "jarvis" });
        const task = await createTaskRecord(db, input);
        refs[op.ref] = task.id; created.push(task.id); records.push({ op: op.op, id: task.id });
      } else {
        const saved = await writeEconomicWith(db, { entity: "entries", value: economicFlow(op.data) });
        created.push(saved.id); records.push({ op: op.op, id: saved.id });
      }
    }
  } catch (error) { throw asProposalError(error); }
  return { refs, created, updated, records, applied: [...chosen].sort((a, b) => a - b), skipped: payload.operations.map((_, index) => index).filter((index) => !chosen.has(index)) };
}

/**
 * Builds the operations a saved scenario can really apply, and lists explicitly what it cannot.
 * Strategic changes on goals map to goal updates and relations; time hypotheses stay simulations (sessions go through Smart Planning);
 * economic additions become planned flows only on an account chosen by the owner.
 */
export async function scenarioOperations(pool: Pool, scenarioId: string, scenarioVersion: number, options: { accountId?: string | null } = {}) {
  const { rows } = await pool.query<{ kind: string; version: number; title: string; data: Record<string, unknown> }>(
    "select s.kind,r.version,s.title,r.snapshot->'data' as data from the_plan.strategic_revisions r join the_plan.strategic_records s on s.id=r.record_id where r.record_id=$1 and r.version=$2",
    [scenarioId, scenarioVersion]);
  const scenario = rows[0];
  if (!scenario || scenario.kind !== "scenario") throw fail("Versione dello scenario non trovata.", 404, "not_found");
  const operations: StrategyOperation[] = [];
  const unsupported: string[] = [];
  const strategic = scenario.data.strategicAnalysis as { input?: { changes?: ImpactChange[] }; snapshot?: { nodes?: { id: string; kind: string; title: string }[] } } | undefined;
  const nodes = new Map((strategic?.snapshot?.nodes ?? []).map((node) => [node.id, node]));
  const introduced = new Map<string, ProposalRef>();
  const goalUpdates = new Map<string, Extract<StrategyOperation, { op: "goal.update" }>>();
  const goalUpdate = (goalId: string) => {
    let op = goalUpdates.get(goalId);
    if (!op) { op = { op: "goal.update", goalId, expectedRevision: undefined as unknown as string, fields: {}, reason: `Applicazione dello scenario «${scenario.title}» V${scenario.version}` }; goalUpdates.set(goalId, op); operations.push(op); }
    return op;
  };
  for (const change of strategic?.input?.changes ?? []) {
    if (change.kind === "introduce") {
      if (change.entityKind === "goal") {
        const ref = `$g${introduced.size + 1}` as ProposalRef;
        introduced.set(change.id, ref);
        operations.push({ op: "goal.create", ref, fields: { title: change.title, targetDate: change.targetDate, status: "PLANNED" } });
      } else unsupported.push(`Nuovo ${change.entityKind} «${change.title}»: crealo dall'area o dal Mission Architect (serve l'area o il contesto).`);
    } else if (change.kind === "suspend" || change.kind === "reschedule") {
      const node = nodes.get(change.id);
      if (node?.kind !== "goal") { unsupported.push(`${change.kind === "suspend" ? "Sospensione" : "Nuova data"} di «${node?.title ?? change.id}» (${node?.kind ?? "elemento"}): non è un obiettivo, usa la sua scheda.`); continue; }
      const op = goalUpdate(change.id);
      if (change.kind === "suspend") op.fields.status = "PAUSED"; else op.fields.targetDate = change.targetDate;
    } else if (change.kind === "relate") {
      const from = introduced.get(change.from) ?? change.from, to = introduced.get(change.to) ?? change.to;
      const goalLike = (id: string) => introduced.has(id) || nodes.get(id)?.kind === "goal";
      if ((relationKinds as readonly string[]).includes(change.relation) && goalLike(change.from) && goalLike(change.to)) {
        operations.push({ op: "relation.create", from, to, kind: change.relation as typeof relationKinds[number], note: change.detail });
      } else unsupported.push(`Relazione ${change.relation} fra elementi che non sono entrambi obiettivi: non applicabile come relazione strategica.`);
    } else if (change.kind === "unrelate") unsupported.push("Rimozione di una relazione: le proposte non eliminano nulla, rimuovila dal pannello dell'obiettivo.");
    else {
      const id = "id" in change ? change.id : "";
      unsupported.push(`Modifica di ${change.kind} su «${nodes.get(id)?.title ?? id}»: non supportata dal Proposal Engine.`);
    }
  }
  const temporal = scenario.data.temporalAnalysis as { input?: { changes?: unknown[]; allocations?: unknown[] } } | undefined;
  const timeChanges = (temporal?.input?.changes?.length ?? 0) + (temporal?.input?.allocations?.length ?? 0);
  if (timeChanges) unsupported.push(`${timeChanges} ipotesi temporali: restano simulazioni. Per creare sessioni reali usa una proposta di pianificazione dello Smart Planning.`);
  const economic = scenario.data.economicAnalysis as { input?: { changes?: EconomicChange[]; debts?: unknown[] } } | undefined;
  for (const change of economic?.input?.changes ?? []) {
    if (change.kind === "add" && options.accountId) {
      const range = change.amount.low !== change.amount.high;
      operations.push({ op: "economic.planned-flow", data: { title: change.title, kind: change.direction, state: range ? "estimated" : "planned", cadence: change.cadence,
        day: change.day, until: change.cadence === "once" ? null : change.until, cents: Math.round(change.amount.central), category: "scenario", accountId: options.accountId } });
    } else if (change.kind === "add") unsupported.push(`Flusso «${change.title}»: scegli il conto su cui registrarlo come previsto.`);
    else unsupported.push(`Variazione economica (${change.kind}) di un flusso esistente: modificala dall'Economic Center.`);
  }
  if (economic?.input?.debts?.length) unsupported.push("Rimborsi straordinari o estinzioni: nessun pagamento viene eseguito; aggiorna il piano del debito dall'Economic Center.");
  return { operations, unsupported, scenario: { id: scenarioId, version: scenarioVersion, title: scenario.title } };
}
