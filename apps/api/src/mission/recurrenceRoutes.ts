import type {
  OccurrenceResolution,
  OccurrenceStepState,
  RecurrenceOccurrence,
  RecurrenceRule,
  RecurrenceRuleState,
} from "@the-plan/contracts";
import type { FastifyInstance, FastifyReply } from "fastify";
import type { Pool, PoolClient } from "pg";
import { dbTransaction } from "../db/database.js";
import { MissionError, missionFailure, writeAudit } from "./db.js";
import {
  RecurrenceValidationError, applyOccurrencePatch, exceptionDay, exceptionHasUserChanges, expandSeries, findSeriesOccurrence,
  occurrenceKey, occurrenceView, parseOccurrencePatch, parseRecurrenceRule, previewRecurrence, previousDay, recurrenceRange, romeDate,
  type OccurrenceException, type OccurrenceSeed, type RuleSegment, type StepSnapshotItem,
} from "./recurrence.js";

type Queryable = Pick<Pool, "query">;
type TaskParams = { id: string };
type OccurrenceParams = TaskParams & { key: string };
type OccurrenceStepParams = OccurrenceParams & { stepId: string };
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/iu;
const isoDatePattern = /^\d{4}-\d{2}-\d{2}$/u;

const ruleColumns = `kind, anchor_date::text AS "anchorDate", "interval", weekdays,
  times_per_week AS "timesPerWeek", end_date::text AS "endDate", max_occurrences AS "maxOccurrences",
  left(local_time::text, 5) AS "time"`;

const exceptionColumns = `occurrence_key AS key, kind, original_date::text AS "originalDate",
  left(original_time::text, 5) AS "originalTime", window_start::text AS "windowStart",
  window_end::text AS "windowEnd", slot, scheduled_date::text AS "scheduledDate",
  left(scheduled_time::text, 5) AS "scheduledTime", time_override_set AS "timeOverrideSet",
  status, completed_at AS "completedAt", notes, version,
  step_snapshot AS "stepSnapshot", rescheduled_at AS "rescheduledAt"`;

type ExceptionRow = Omit<OccurrenceException, "completedAt" | "rescheduledAt"> & {
  completedAt: Date | null;
  rescheduledAt: Date | null;
};

export interface ActiveChildStep {
  id: string;
  title: string;
  sortOrder: number;
  createdDate: string;
}

export interface StoredOccurrenceStepRow {
  occurrenceKey: string;
  stepTaskId: string;
  stepTitle: string;
  sortOrder: number;
  completed: boolean;
  completedAt: Date | null;
}

export class MissingRecord extends Error {}

function exceptionFromRow(row: ExceptionRow): OccurrenceException {
  return {
    ...row,
    completedAt: row.completedAt?.toISOString() ?? null,
    rescheduledAt: row.rescheduledAt?.toISOString() ?? null,
    stepSnapshot: Array.isArray(row.stepSnapshot) ? (row.stepSnapshot as StepSnapshotItem[]) : null,
  };
}

function visibleInRange(occurrence: RecurrenceOccurrence, start: string, end: string, includeMoved = false) {
  const { scheduledDate, originalDate, windowStart, windowEnd, completedAt } = occurrence;
  const lower = scheduledDate ?? windowStart;
  const upper = scheduledDate ?? windowEnd;
  if (lower && upper && lower <= end && upper >= start) return true;
  if (includeMoved && originalDate && originalDate >= start && originalDate <= end) return true;
  const completedOn = occurrence.kind === "weekly-target" && completedAt ? romeDate(new Date(completedAt)) : null;
  return !!completedOn && completedOn >= start && completedOn <= end;
}

function transaction<T>(pool: Pool, action: (client: PoolClient) => Promise<T>, read = false): Promise<T> {
  return dbTransaction(pool, action, { lockKey: read ? undefined : 84782703, readOnly: read });
}

async function taskExists(db: Queryable, id: string, lock = false): Promise<{ id: string; autoCompleteChildren: boolean }> {
  if (!uuid.test(id)) throw new RecurrenceValidationError("ID del task non valido.");
  const result = await db.query<{ id: string; autoCompleteChildren: boolean }>(
    lock
      ? `SELECT id, auto_complete_children AS "autoCompleteChildren" FROM the_plan.tasks WHERE id = $1 AND deleted_at IS NULL FOR UPDATE`
      : `SELECT id, auto_complete_children AS "autoCompleteChildren" FROM the_plan.tasks WHERE id = $1 AND deleted_at IS NULL`,
    [id],
  );
  if (!result.rows.length) throw new MissingRecord("Task non trovato.");
  return result.rows[0]!;
}

const ruleFieldNames = ["kind", "anchorDate", "interval", "weekdays", "timesPerWeek", "endDate", "maxOccurrences", "time"] as const;

function onlyRule(row: RecurrenceRule): RecurrenceRule {
  return Object.fromEntries(ruleFieldNames.map((field) => [field, row[field]])) as unknown as RecurrenceRule;
}

function asOfNow(asOf: unknown): Date {
  if (asOf === undefined || asOf === null || asOf === "") return new Date();
  if (typeof asOf !== "string" || !isoDatePattern.test(asOf)) {
    throw new RecurrenceValidationError("asOf deve essere una data valida nel formato AAAA-MM-GG.");
  }
  const parsed = Date.parse(`${asOf}T12:00:00Z`);
  if (!Number.isFinite(parsed)) throw new RecurrenceValidationError("Data asOf non valida.");
  return new Date(parsed);
}

/** Active rule of the series with its version (null when the task has no active rule). */
export async function getRuleState(db: Queryable, taskId: string): Promise<RecurrenceRuleState> {
  const result = await db.query<RecurrenceRule & { version: number; effectiveFrom: string | null }>(
    `SELECT ${ruleColumns}, version, effective_from::text AS "effectiveFrom" FROM the_plan.recurrence_rules WHERE task_id = $1 AND active`,
    [taskId],
  );
  const row = result.rows[0];
  return row ? { rule: onlyRule(row), version: row.version, effectiveFrom: row.effectiveFrom } : { rule: null, version: null, effectiveFrom: null };
}

/** Earlier rules (closed by whole-series edits) followed by the current one. */
export async function getSegments(db: Queryable, taskId: string, state: RecurrenceRuleState): Promise<RuleSegment[]> {
  const { rows } = await db.query<RecurrenceRule & { from: string | null; until: string }>(
    `SELECT ${ruleColumns}, valid_from::text AS "from", valid_until::text AS "until" FROM the_plan.recurrence_rule_segments
      WHERE task_id = $1 AND active ORDER BY valid_until, created_at`,
    [taskId],
  );
  const segments: RuleSegment[] = rows.map((row) => ({ rule: onlyRule(row), from: row.from, until: row.until }));
  if (state.rule) segments.push({ rule: state.rule, from: state.effectiveFrom, until: null });
  return segments;
}

async function writeRule(db: Queryable, taskId: string, rule: RecurrenceRule, effectiveFrom: string | null) {
  const { rows } = await db.query<{ version: number }>(
    `INSERT INTO the_plan.recurrence_rules
      (task_id, kind, anchor_date, "interval", weekdays, times_per_week, end_date, max_occurrences, local_time, effective_from)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
      ON CONFLICT (task_id) DO UPDATE SET kind = excluded.kind, anchor_date = excluded.anchor_date,
        "interval" = excluded."interval", weekdays = excluded.weekdays, times_per_week = excluded.times_per_week,
        end_date = excluded.end_date, max_occurrences = excluded.max_occurrences, local_time = excluded.local_time,
        effective_from = excluded.effective_from, active = true, updated_at = now(),
        version = the_plan.recurrence_rules.version + 1
      RETURNING version`,
    [taskId, rule.kind, rule.anchorDate, rule.interval, rule.weekdays, rule.timesPerWeek, rule.endDate, rule.maxOccurrences, rule.time, effectiveFrom],
  );
  return rows[0]!.version;
}

/** The rule that governed the days before a whole-series edit keeps governing them. */
async function closeRule(db: Queryable, taskId: string, state: RecurrenceRuleState, until: string) {
  const rule = state.rule;
  if (!rule || (state.effectiveFrom && state.effectiveFrom > until) || rule.anchorDate > until) return;
  await db.query(
    `INSERT INTO the_plan.recurrence_rule_segments
      (task_id, valid_from, valid_until, kind, anchor_date, "interval", weekdays, times_per_week, end_date, max_occurrences, local_time)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
    [taskId, state.effectiveFrom, until, rule.kind, rule.anchorDate, rule.interval, rule.weekdays, rule.timesPerWeek, rule.endDate, rule.maxOccurrences, rule.time],
  );
}

function expectedVersion(value: unknown, allowNull: boolean) {
  if (value === undefined || (allowNull && value === null)) return value as number | null | undefined;
  if (typeof value !== "number" || !Number.isInteger(value) || value < 0) throw new RecurrenceValidationError("Versione attesa non valida.");
  return value;
}

function resolutionsInput(value: unknown) {
  if (value === undefined) return {} as Record<string, OccurrenceResolution>;
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new RecurrenceValidationError("Le scelte sulle occorrenze non sono valide.");
  return Object.fromEntries(Object.entries(value).map(([key, choice]) => {
    if (choice !== "keep" && choice !== "retire") throw new RecurrenceValidationError("Scegli se conservare o ritirare ogni occorrenza.");
    return [occurrenceKey(key), choice];
  })) as Record<string, OccurrenceResolution>;
}

function effectiveFromInput(value: unknown): string | null | undefined {
  if (value === undefined) return undefined;
  if (value === null || value === "") return null;
  if (typeof value !== "string" || !isoDatePattern.test(value)) {
    throw new RecurrenceValidationError("effectiveFrom deve essere una data valida nel formato AAAA-MM-GG.");
  }
  return value;
}

export async function listExceptions(db: Queryable, taskId: string, from: string, to: string) {
  const result = await db.query<ExceptionRow>(
    `SELECT ${exceptionColumns} FROM the_plan.recurrence_exceptions
      WHERE task_id = $1 AND (original_date BETWEEN $2 AND $3 OR scheduled_date BETWEEN $2 AND $3
        OR (window_start <= $3 AND window_end >= $2)
        OR (kind = 'weekly-target' AND (completed_at AT TIME ZONE 'Europe/Rome')::date BETWEEN $2 AND $3))`,
    [taskId, from, to],
  );
  return result.rows.map(exceptionFromRow);
}

export async function getException(db: Queryable, taskId: string, key: string) {
  const { rows } = await db.query<ExceptionRow>(
    `SELECT ${exceptionColumns} FROM the_plan.recurrence_exceptions WHERE task_id = $1 AND occurrence_key = $2`,
    [taskId, key],
  );
  return rows[0] ? exceptionFromRow(rows[0]) : undefined;
}

async function writeException(db: Queryable, taskId: string, item: OccurrenceException) {
  const { rows } = await db.query<{ version: number }>(
    `INSERT INTO the_plan.recurrence_exceptions (task_id, occurrence_key, kind, original_date, original_time,
       window_start, window_end, slot, scheduled_date, scheduled_time, time_override_set, status, completed_at, notes,
       step_snapshot, rescheduled_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16)
       ON CONFLICT (task_id, occurrence_key) DO UPDATE SET scheduled_date = excluded.scheduled_date,
         scheduled_time = excluded.scheduled_time, time_override_set = excluded.time_override_set,
         status = excluded.status, completed_at = excluded.completed_at, notes = excluded.notes,
         step_snapshot = coalesce(the_plan.recurrence_exceptions.step_snapshot, excluded.step_snapshot),
         rescheduled_at = excluded.rescheduled_at,
         updated_at = now(),
         version = the_plan.recurrence_exceptions.version + 1
       RETURNING version`,
    [
      taskId, item.key, item.kind, item.originalDate, item.originalTime, item.windowStart,
      item.windowEnd, item.slot, item.scheduledDate, item.scheduledTime, item.timeOverrideSet,
      item.status, item.completedAt, item.notes,
      item.stepSnapshot ? JSON.stringify(item.stepSnapshot) : null,
      item.rescheduledAt ?? null,
    ],
  );
  return rows[0]!.version;
}

export async function listActiveChildSteps(db: Queryable, taskId: string): Promise<ActiveChildStep[]> {
  const { rows } = await db.query<ActiveChildStep>(
    `SELECT id, title, sort_order AS "sortOrder", (created_at AT TIME ZONE 'Europe/Rome')::date::text AS "createdDate"
      FROM the_plan.tasks
      WHERE parent_id = $1 AND deleted_at IS NULL AND status <> 'CANCELLED'
      ORDER BY sort_order, created_at, id`,
    [taskId],
  );
  return rows;
}

export async function listStoredStepsForKeys(db: Queryable, taskId: string, keys: readonly string[]) {
  if (!keys.length) return new Map<string, StoredOccurrenceStepRow[]>();
  const { rows } = await db.query<StoredOccurrenceStepRow>(
    `SELECT occurrence_key AS "occurrenceKey", step_task_id AS "stepTaskId", step_title AS "stepTitle",
        sort_order AS "sortOrder", completed, completed_at AS "completedAt"
      FROM the_plan.recurrence_occurrence_steps
      WHERE task_id = $1 AND occurrence_key = ANY($2::text[])
      ORDER BY sort_order, step_task_id`,
    [taskId, keys],
  );
  const byKey = new Map<string, StoredOccurrenceStepRow[]>();
  for (const row of rows) {
    const list = byKey.get(row.occurrenceKey) ?? [];
    list.push(row);
    byKey.set(row.occurrenceKey, list);
  }
  return byKey;
}

function buildStepsForOccurrence(params: {
  seed: OccurrenceSeed;
  override?: OccurrenceException;
  liveChildren: readonly ActiveChildStep[];
  storedSteps: readonly StoredOccurrenceStepRow[];
  today: string;
}): { steps: OccurrenceStepState[]; snapshotLocked: boolean } {
  const { seed, override, liveChildren, storedSteps, today } = params;
  const storedByStep = new Map(storedSteps.map((row) => [row.stepTaskId, row]));
  const liveById = new Map(liveChildren.map((child) => [child.id, child]));

  // Un'istantanea vuota è valida: la seduta è stata fissata quando non aveva passi.
  if (override?.stepSnapshot) {
    const steps: OccurrenceStepState[] = [...override.stepSnapshot]
      .sort((a, b) => a.sortOrder - b.sortOrder || a.id.localeCompare(b.id))
      .map((snap) => {
        const stored = storedByStep.get(snap.id);
        return {
          id: snap.id,
          title: stored?.stepTitle ?? snap.title,
          sortOrder: stored?.sortOrder ?? snap.sortOrder,
          completed: stored?.completed ?? false,
          completedAt: stored?.completedAt?.toISOString() ?? null,
        };
      });
    return { steps, snapshotLocked: true };
  }

  if (storedSteps.length > 0) {
    return {
      steps: storedSteps.map((row) => ({
        id: row.stepTaskId,
        title: row.stepTitle,
        sortOrder: row.sortOrder,
        completed: row.completed,
        completedAt: row.completedAt?.toISOString() ?? null,
      })),
      snapshotLocked: true,
    };
  }

  // Seduta mai toccata: se è passata valgono solo i passi che esistevano a quella data, anche quando erano zero.
  const occDate = override?.scheduledDate ?? seed.originalDate ?? seed.windowEnd;
  let relevant = liveChildren;
  if (occDate && occDate < today) relevant = liveChildren.filter((child) => child.createdDate <= occDate);

  const steps: OccurrenceStepState[] = relevant.map((child) => ({
    id: child.id,
    title: liveById.get(child.id)?.title ?? child.title,
    sortOrder: child.sortOrder,
    completed: false,
    completedAt: null,
  }));
  return { steps, snapshotLocked: false };
}

async function audit(db: Queryable, taskId: string, action: string, changes: Record<string, unknown>, origin?: string) {
  await db.query("UPDATE the_plan.tasks SET updated_at = now() WHERE id = $1", [taskId]);
  await writeAudit(db, taskId, action, changes, origin);
}

async function handle<T>(reply: FastifyReply, action: () => Promise<T>) {
  try {
    const result = await action();
    return result === undefined ? reply.code(204).send() : reply.send(result);
  } catch (error) {
    if (error instanceof RecurrenceValidationError) return reply.code(400).send({ message: error.message });
    if (error instanceof MissingRecord) return reply.code(404).send({ message: error.message });
    return missionFailure(reply, error);
  }
}

export function listOccurrences(
  segments: readonly RuleSegment[],
  exceptions: OccurrenceException[],
  start: string,
  end: string,
  now = new Date(),
  hydration?: { liveChildren: readonly ActiveChildStep[]; storedStepsByKey: Map<string, StoredOccurrenceStepRow[]>; includeMoved?: boolean },
) {
  const seeds = new Map<string, OccurrenceSeed>(expandSeries(segments, start, end).map((seed) => [seed.key, seed]));
  const changes = new Map(exceptions.map((exception) => [exception.key, exception]));
  // An exception the rules no longer generate stays visible on its own (completed history, or kept by choice).
  for (const exception of exceptions) if (!seeds.has(exception.key)) seeds.set(exception.key, exception);
  const today = romeDate(now);
  return [...seeds.values()].map((seed) => {
    const override = changes.get(seed.key);
    const stepDetails = hydration
      ? buildStepsForOccurrence({
        seed,
        override,
        liveChildren: hydration.liveChildren,
        storedSteps: hydration.storedStepsByKey.get(seed.key) ?? [],
        today,
      })
      : undefined;
    return occurrenceView(seed, override, now, stepDetails);
  })
    .filter((occurrence) => visibleInRange(occurrence, start, end, Boolean(hydration?.includeMoved)))
    .sort((a, b) => (a.scheduledDate ?? a.windowStart ?? "").localeCompare(b.scheduledDate ?? b.windowStart ?? "")
      || (a.scheduledTime ?? "").localeCompare(b.scheduledTime ?? "")
      || (a.slot ?? 0) - (b.slot ?? 0) || a.key.localeCompare(b.key));
}

async function assertNoDateCollision(
  db: Queryable,
  taskId: string,
  segments: readonly RuleSegment[],
  movingKey: string,
  targetDate: string,
  targetTime: string | null,
) {
  const around = await listExceptions(db, taskId, targetDate, targetDate);
  const occs = listOccurrences(segments, around, targetDate, targetDate);
  const conflict = occs.find((occ) => occ.key !== movingKey && occ.status !== "skipped" && occ.scheduledDate === targetDate
    && (!targetTime || !occ.scheduledTime || occ.scheduledTime === targetTime));
  if (conflict) {
    throw new MissionError(
      409,
      `Esiste già un'altra seduta prevista per il ${targetDate} (${conflict.key}). Scegli un'altra data o sposta prima quella seduta.`,
      { code: "OCCURRENCE_COLLISION", conflictingKey: conflict.key, conflictingDate: targetDate },
    );
  }
}

/**
 * Sprint 09.1 · salvataggio canonico della regola di ricorrenza dentro una transazione già aperta
 * (riusato sia da PUT /tasks/:id/recurrence sia dal Proposal Engine di JARVIS).
 */
export async function saveRecurrenceRule(
  db: Queryable,
  id: string,
  rule: RecurrenceRule,
  options: {
    expectedVersion?: number | null;
    effectiveFrom?: string | null;
    resolutions?: Record<string, OccurrenceResolution>;
    origin?: string;
    now?: Date;
  } = {},
): Promise<RecurrenceRuleState> {
  await taskExists(db, id, true);
  const state = await getRuleState(db, id);
  if (options.expectedVersion !== undefined && options.expectedVersion !== state.version) {
    throw new MissionError(409, "La regola della serie è stata modificata altrove. La tua regola non è stata salvata.", { code: "VERSION", current: state });
  }
  const before = state.rule;
  const changes = ruleFieldNames.filter((key) => JSON.stringify(rule[key]) !== JSON.stringify(before?.[key]));
  if (!changes.length && (options.effectiveFrom === undefined || options.effectiveFrom === state.effectiveFrom)) return state;
  const now = options.now ?? new Date();
  const today = romeDate(now);
  const retiredRule = !before && (await db.query("SELECT 1 FROM the_plan.recurrence_rules WHERE task_id = $1 AND NOT active", [id])).rowCount;
  let effectiveFrom: string | null = retiredRule ? (options.effectiveFrom ?? today) : (options.effectiveFrom ?? null);
  const resolutions = options.resolutions ?? {};

  if (before) {
    effectiveFrom = options.effectiveFrom ?? today;
    if (rule.endDate && effectiveFrom > rule.endDate) {
      throw new RecurrenceValidationError("La data da cui applicare la modifica supera il termine della serie.");
    }
    const next: RuleSegment[] = [{ rule, from: effectiveFrom, until: null }];
    const stored = await db.query<ExceptionRow>(
      `SELECT ${exceptionColumns} FROM the_plan.recurrence_exceptions WHERE task_id = $1 AND status <> 'completed' AND kept_at IS NULL ORDER BY occurrence_key`,
      [id],
    );
    const incompatible = stored.rows.map(exceptionFromRow)
      .filter((item) => exceptionDay(item) >= effectiveFrom! && !findSeriesOccurrence(next, item.key));
    const needChoice = incompatible.filter(exceptionHasUserChanges);
    if (needChoice.some((item) => !resolutions[item.key])) {
      throw new MissionError(409, "Alcune occorrenze future modificate a mano non sono compatibili con la nuova regola. Scegli per ciascuna se conservarla o ritirarla.", {
        code: "OCCURRENCE_CHOICE",
        occurrences: needChoice.map((item) => occurrenceView(item, item, now)),
      });
    }
    for (const item of incompatible) {
      const choice = exceptionHasUserChanges(item) ? resolutions[item.key] : "retire";
      if (choice === "retire") {
        await db.query("DELETE FROM the_plan.recurrence_exceptions WHERE task_id = $1 AND occurrence_key = $2", [id, item.key]);
        await db.query("update the_plan.schedule_blocks set status='CANCELLED',version=version+1,updated_at=now() where task_id=$1 and occurrence_key=$2 and status<>'CANCELLED'", [id, item.key]);
        await writeAudit(db, id, "occurrence.retired", { occurrence: item.key, reason: "series-edit", snapshot: item }, options.origin);
      } else {
        await db.query("UPDATE the_plan.recurrence_exceptions SET kept_at = now() WHERE task_id = $1 AND occurrence_key = $2", [id, item.key]);
        await writeAudit(db, id, "occurrence.kept", { occurrence: item.key, reason: "series-edit" }, options.origin);
      }
    }
    await closeRule(db, id, state, previousDay(effectiveFrom));
  }
  const version = await writeRule(db, id, rule, effectiveFrom);
  await audit(db, id, before ? "recurrence.updated" : "recurrence.created", { fields: changes, effectiveFrom }, options.origin);
  return { rule, version, effectiveFrom } satisfies RecurrenceRuleState;
}

export async function patchOccurrence(
  db: Queryable,
  id: string,
  key: string,
  patch: ReturnType<typeof parseOccurrencePatch>,
  expected?: number,
  syncBlocks = true,
  options: { reschedule?: boolean; allowOutsideRange?: boolean; origin?: string; now?: Date } = {},
) {
  await taskExists(db, id, true);
  const now = options.now ?? new Date();
  const prior = await getException(db, id, key);
  const state = await getRuleState(db, id);
  const segments = await getSegments(db, id, state);
  const seed = (segments.length ? findSeriesOccurrence(segments, key) : undefined) ?? prior;
  if (!seed) throw new MissingRecord("Occorrenza non trovata.");
  const liveChildren = await listActiveChildSteps(db, id);
  const storedByKey = await listStoredStepsForKeys(db, id, [key]);
  const today = romeDate(now);
  if (expected !== undefined && expected !== (prior?.version ?? 0)) {
    const stepDetails = buildStepsForOccurrence({ seed, override: prior, liveChildren, storedSteps: storedByKey.get(key) ?? [], today });
    throw new MissionError(409, "L'occorrenza è stata modificata altrove. La tua modifica non è stata salvata.", {
      code: "VERSION", occurrence: occurrenceView(seed, prior, now, stepDetails),
    });
  }

  // Guard collision & out-of-range when moving a fixed-date session
  if (patch.scheduledDate && seed.kind === "scheduled") {
    const currentEffective = prior?.scheduledDate ?? seed.originalDate;
    const effectiveTime = patch.scheduledTime !== undefined ? patch.scheduledTime : (prior?.scheduledTime ?? seed.originalTime);
    if (patch.scheduledDate !== currentEffective) {
      await assertNoDateCollision(db, id, segments, key, patch.scheduledDate, effectiveTime ?? null);
    }
    if (options.allowOutsideRange === false && state.rule) {
      if (patch.scheduledDate < state.rule.anchorDate || (state.rule.endDate && patch.scheduledDate > state.rule.endDate)) {
        throw new MissionError(
          409,
          `La data ${patch.scheduledDate} è fuori dal periodo della serie (${state.rule.anchorDate} – ${state.rule.endDate ?? "senza termine"}). Conferma per spostare comunque.`,
          { code: "OUTSIDE_SERIES", conflictingDate: patch.scheduledDate },
        );
      }
    }
  }

  // Freeze step snapshot on completion, skip, or explicit reschedule so historical counts remain immutable.
  let snapshotToFreeze: StepSnapshotItem[] | null = prior?.stepSnapshot ?? null;
  // Una seduta futura ancora senza passi, se spostata, resta aperta ai passi che verranno aggiunti alla serie.
  const closing = patch.status === "completed" || patch.status === "skipped";
  const pastSession = (prior?.scheduledDate ?? seed.originalDate ?? seed.windowEnd ?? today) < today;
  if (!snapshotToFreeze && (closing || (options.reschedule && (liveChildren.length > 0 || pastSession)))) {
    const built = buildStepsForOccurrence({ seed, override: prior, liveChildren, storedSteps: storedByKey.get(key) ?? [], today });
    snapshotToFreeze = built.steps.map(({ id: stepId, title, sortOrder }) => ({ id: stepId, title, sortOrder }));
  }

  const next = applyOccurrencePatch(seed, patch, prior, now, {
    reschedule: options.reschedule,
    stepSnapshot: snapshotToFreeze,
  });

  if (!prior || JSON.stringify({ ...prior, version: 0 }) !== JSON.stringify({ ...next, version: 0 })) {
    next.version = await writeException(db, id, next);
    const action = options.reschedule
      ? "occurrence.rescheduled"
      : next.status !== (prior?.status ?? "pending")
        ? `occurrence.${next.status}`
        : "occurrence.updated";
    await audit(db, id, action, { occurrence: key, fields: Object.keys(patch), scheduledDate: next.scheduledDate }, options.origin);
  }

  const stepDetails = buildStepsForOccurrence({
    seed,
    override: next,
    liveChildren,
    storedSteps: storedByKey.get(key) ?? [],
    today,
  });

  if (syncBlocks) {
    const view = occurrenceView(seed, next, now, stepDetails);
    const linked = await db.query("select * from the_plan.schedule_blocks where task_id=$1 and occurrence_key=$2 and status<>'CANCELLED' for update", [id, key]);
    for (const b of linked.rows) {
      const start = view.scheduledAt;
      const end = start && b.starts_at && b.ends_at ? new Date(Date.parse(start) + (+new Date(b.ends_at) - +new Date(b.starts_at))).toISOString() : null;
      const status = view.status === "skipped" ? "CANCELLED" : view.status === "completed" ? "COMPLETED" : "PLANNED";
      if (view.scheduledDate) await db.query("update the_plan.schedule_blocks set scheduled_date=$2,starts_at=$3,ends_at=$4,status=$5,version=version+1,updated_at=now() where id=$1", [b.id, start ? null : view.scheduledDate, start, end, status]);
      else await db.query("update the_plan.schedule_blocks set status='CANCELLED',version=version+1,updated_at=now() where id=$1", [b.id]);
      await db.query("insert into the_plan.temporal_history(target_id,kind,action,before,after) values($1,'schedule_blocks','OCCURRENCE_UPDATED',$2,$3)", [b.id, b, { scheduledDate: view.scheduledDate, startsAt: start, endsAt: end, status }]);
    }
    if (linked.rowCount) await db.query("update the_plan.tasks set version=version+1 where id=$1", [id]);
  }
  return { occurrence: occurrenceView(seed, next, now, stepDetails) };
}

export async function toggleOccurrenceStep(
  db: Queryable,
  taskId: string,
  key: string,
  stepId: string,
  completed: boolean,
  expected?: number,
  now = new Date(),
) {
  if (!uuid.test(stepId)) throw new RecurrenceValidationError("ID del passo non valido.");
  const parent = await taskExists(db, taskId, true);
  const prior = await getException(db, taskId, key);
  const state = await getRuleState(db, taskId);
  const segments = await getSegments(db, taskId, state);
  const seed = (segments.length ? findSeriesOccurrence(segments, key) : undefined) ?? prior;
  if (!seed) throw new MissingRecord("Occorrenza non trovata.");

  const liveChildren = await listActiveChildSteps(db, taskId);
  const storedByKey = await listStoredStepsForKeys(db, taskId, [key]);
  const today = romeDate(now);
  const currentSteps = buildStepsForOccurrence({
    seed,
    override: prior,
    liveChildren,
    storedSteps: storedByKey.get(key) ?? [],
    today,
  });

  if (expected !== undefined && expected !== (prior?.version ?? 0)) {
    throw new MissionError(409, "La seduta è stata modificata altrove. La tua modifica non è stata salvata.", {
      code: "VERSION",
      occurrence: occurrenceView(seed, prior, now, currentSteps),
    });
  }

  const targetStep = currentSteps.steps.find((step) => step.id === stepId);
  if (!targetStep) throw new MissingRecord("Passo non presente in questa seduta.");

  const snapshot: StepSnapshotItem[] = prior?.stepSnapshot && prior.stepSnapshot.length > 0
    ? prior.stepSnapshot
    : currentSteps.steps.map(({ id, title, sortOrder }) => ({ id, title, sortOrder }));

  // Ensure every step in the session snapshot has a row in recurrence_occurrence_steps (single batch).
  for (const item of snapshot) {
    const existing = currentSteps.steps.find((step) => step.id === item.id);
    const nextCompleted = item.id === stepId ? completed : Boolean(existing?.completed);
    const nextCompletedAt = nextCompleted ? (item.id === stepId ? now.toISOString() : existing?.completedAt ?? now.toISOString()) : null;
    await db.query(
      `INSERT INTO the_plan.recurrence_occurrence_steps (task_id, occurrence_key, step_task_id, step_title, sort_order, completed, completed_at)
        VALUES ($1, $2, $3, $4, $5, $6, $7)
        ON CONFLICT (task_id, occurrence_key, step_task_id) DO UPDATE SET
          completed = excluded.completed,
          completed_at = excluded.completed_at,
          updated_at = now()`,
      [taskId, key, item.id, item.title, item.sortOrder, nextCompleted, nextCompletedAt],
    );
  }

  const updatedSteps: OccurrenceStepState[] = currentSteps.steps.map((step) =>
    step.id === stepId
      ? { ...step, completed, completedAt: completed ? now.toISOString() : null }
      : step,
  );
  const allCompleted = updatedSteps.length > 0 && updatedSteps.every((step) => step.completed);

  // Decision 5: at 100%, parent session stays pending awaiting manual completion unless autoCompleteChildren is enabled.
  let nextStatus = prior?.status ?? "pending";
  if (allCompleted && parent.autoCompleteChildren && nextStatus !== "completed") {
    nextStatus = "completed";
  } else if (!completed && nextStatus === "completed") {
    nextStatus = "pending";
  }

  const nextException = applyOccurrencePatch(seed, { status: nextStatus }, prior, now, { stepSnapshot: snapshot });
  nextException.version = await writeException(db, taskId, nextException);
  await audit(db, taskId, completed ? "occurrence.step_completed" : "occurrence.step_reopened", {
    occurrence: key,
    stepId,
    completedStepCount: updatedSteps.filter((s) => s.completed).length,
    stepCount: updatedSteps.length,
    autoCompletedOccurrence: allCompleted && parent.autoCompleteChildren,
  });

  return {
    occurrence: occurrenceView(seed, nextException, now, { steps: updatedSteps, snapshotLocked: true }),
  };
}

export function registerRecurrenceRoutes(app: FastifyInstance, pool: Pool) {
  app.get<{ Params: TaskParams }>("/tasks/:id/recurrence", (request, reply) => handle(reply, () => transaction(pool, async (db) => {
    await taskExists(db, request.params.id);
    return getRuleState(db, request.params.id);
  }, true)));

  app.post<{ Params: TaskParams }>("/tasks/:id/recurrence/preview", (request, reply) => handle(reply, async () => {
    const raw = request.body && typeof request.body === "object" && !Array.isArray(request.body)
      ? (request.body as Record<string, unknown>)
      : null;
    const source = raw && raw.rule && typeof raw.rule === "object" && !Array.isArray(raw.rule) ? raw.rule : request.body;
    const rule = parseRecurrenceRule(source);
    return previewRecurrence(rule);
  }));

  // Whole-series edit. Days before effectiveFrom (default today) keep the previous rule; from effectiveFrom the new rule applies.
  app.put<{ Params: TaskParams }>("/tasks/:id/recurrence", (request, reply) => handle(reply, async () => {
    const body = request.body && typeof request.body === "object" && !Array.isArray(request.body) ? { ...request.body as Record<string, unknown> } : request.body;
    let expected: number | null | undefined;
    let effectiveFrom: string | null | undefined;
    let resolutions: Record<string, OccurrenceResolution> = {};
    let ruleSource: unknown = body;
    if (body && typeof body === "object") {
      const fields = body as Record<string, unknown>;
      expected = expectedVersion(fields.expectedVersion, true);
      effectiveFrom = effectiveFromInput(fields.effectiveFrom);
      resolutions = resolutionsInput(fields.resolutions);
      if (fields.rule && typeof fields.rule === "object" && !Array.isArray(fields.rule)) {
        ruleSource = fields.rule;
      } else {
        delete fields.expectedVersion;
        delete fields.effectiveFrom;
        delete fields.resolutions;
      }
    }
    const rule = parseRecurrenceRule(ruleSource);
    const { id } = request.params;
    return transaction(pool, (db) => saveRecurrenceRule(db, id, rule, {
      expectedVersion: expected,
      effectiveFrom,
      resolutions,
    }));
  }));

  app.delete<{ Params: TaskParams; Querystring: { version?: string } }>("/tasks/:id/recurrence", (request, reply) => handle(reply, () => transaction(pool, async (db) => {
    const { id } = request.params;
    const expected = request.query.version === undefined ? undefined : expectedVersion(Number(request.query.version), false);
    await taskExists(db, id, true);
    const state = await getRuleState(db, id);
    if (expected !== undefined && expected !== state.version) {
      throw new MissionError(409, "La regola della serie è stata modificata altrove. Non è stata rimossa.", { code: "VERSION", current: state });
    }
    await closeRule(db, id, state, previousDay(romeDate(new Date())));
    const changed = await db.query("UPDATE the_plan.recurrence_rules SET active = false, updated_at = now(), version = version + 1 WHERE task_id = $1 AND active", [id]);
    if (changed.rowCount) await audit(db, id, "recurrence.removed", {});
  })));

  app.get<{ Params: TaskParams; Querystring: { from?: string; to?: string; asOf?: string; includeMoved?: string } }>("/tasks/:id/occurrences", (request, reply) => handle(reply, async () => {
    const { start, end } = recurrenceRange(request.query.from, request.query.to);
    const now = asOfNow(request.query.asOf);
    const includeMoved = request.query.includeMoved === "true" || request.query.includeMoved === "1";
    return transaction(pool, async (db) => {
      const { id } = request.params;
      await taskExists(db, id);
      const state = await getRuleState(db, id);
      const segments = await getSegments(db, id, state);
      const exceptions = await listExceptions(db, id, start, end);
      const seeds = expandSeries(segments, start, end);
      const allKeys = [...new Set([...seeds.map((s) => s.key), ...exceptions.map((e) => e.key)])];
      const [liveChildren, storedStepsByKey] = await Promise.all([
        listActiveChildSteps(db, id),
        listStoredStepsForKeys(db, id, allKeys),
      ]);
      return {
        occurrences: listOccurrences(segments, exceptions, start, end, now, { liveChildren, storedStepsByKey, includeMoved }),
      };
    }, true);
  }));

  // Single-occurrence edit: never changes the rule of the series.
  app.patch<{ Params: OccurrenceParams }>("/tasks/:id/occurrences/:key", (request, reply) => handle(reply, async () => {
    let expected: number | undefined;
    let reschedule = false;
    let allowOutsideRange = true;
    const body = request.body && typeof request.body === "object" && !Array.isArray(request.body) ? { ...request.body as Record<string, unknown> } : request.body;
    if (body && typeof body === "object") {
      const fields = body as Record<string, unknown>;
      expected = expectedVersion(fields.expectedVersion, false) ?? undefined;
      if (fields.reschedule !== undefined) {
        if (typeof fields.reschedule !== "boolean") throw new RecurrenceValidationError("reschedule deve essere booleano.");
        reschedule = fields.reschedule;
      }
      if (fields.allowOutsideRange !== undefined) {
        if (typeof fields.allowOutsideRange !== "boolean") throw new RecurrenceValidationError("allowOutsideRange deve essere booleano.");
        allowOutsideRange = fields.allowOutsideRange;
      }
      delete fields.expectedVersion;
      delete fields.reschedule;
      delete fields.allowOutsideRange;
    }
    const patch = parseOccurrencePatch(body);
    const { id } = request.params;
    const key = occurrenceKey(request.params.key);
    return transaction(pool, (db) => patchOccurrence(db, id, key, patch, expected, true, { reschedule, allowOutsideRange }));
  }));

  // Sprint 09.1 · per-session step toggle (independent per occurrence date, preserves history snapshot).
  app.patch<{ Params: OccurrenceStepParams }>("/tasks/:id/occurrences/:key/steps/:stepId", (request, reply) => handle(reply, async () => {
    const body = request.body && typeof request.body === "object" && !Array.isArray(request.body)
      ? request.body as Record<string, unknown>
      : null;
    if (!body || typeof body.completed !== "boolean") {
      throw new RecurrenceValidationError("Specifica completed (booleano).");
    }
    const expected = expectedVersion(body.expectedVersion, false) ?? undefined;
    const { id, stepId } = request.params;
    const key = occurrenceKey(request.params.key);
    return transaction(pool, (db) => toggleOccurrenceStep(db, id, key, stepId, body.completed as boolean, expected));
  }));
}
