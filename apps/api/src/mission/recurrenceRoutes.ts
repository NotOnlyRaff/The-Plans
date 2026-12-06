import type { OccurrenceResolution, RecurrenceOccurrence, RecurrenceRule, RecurrenceRuleState } from "@the-plan/contracts";
import type { FastifyInstance, FastifyReply } from "fastify";
import type { Pool, PoolClient } from "pg";
import { MissionError, missionFailure, writeAudit } from "./db.js";
import {
  RecurrenceValidationError, applyOccurrencePatch, exceptionDay, exceptionHasUserChanges, expandSeries, findSeriesOccurrence,
  occurrenceKey, occurrenceView, parseOccurrencePatch, parseRecurrenceRule, previousDay, recurrenceRange, romeDate,
  type OccurrenceException, type OccurrenceSeed, type RuleSegment,
} from "./recurrence.js";

type Queryable = Pick<Pool, "query">;
type TaskParams = { id: string };
type OccurrenceParams = TaskParams & { key: string };
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/iu;

const ruleColumns = `kind, anchor_date::text AS "anchorDate", "interval", weekdays,
  times_per_week AS "timesPerWeek", end_date::text AS "endDate", max_occurrences AS "maxOccurrences",
  left(local_time::text, 5) AS "time"`;

const exceptionColumns = `occurrence_key AS key, kind, original_date::text AS "originalDate",
  left(original_time::text, 5) AS "originalTime", window_start::text AS "windowStart",
  window_end::text AS "windowEnd", slot, scheduled_date::text AS "scheduledDate",
  left(scheduled_time::text, 5) AS "scheduledTime", time_override_set AS "timeOverrideSet",
  status, completed_at AS "completedAt", notes, version`;

type ExceptionRow = Omit<OccurrenceException, "completedAt"> & { completedAt: Date | null };

class MissingRecord extends Error {}

function exceptionFromRow(row: ExceptionRow): OccurrenceException {
  return { ...row, completedAt: row.completedAt?.toISOString() ?? null };
}

function visibleInRange(occurrence: RecurrenceOccurrence, start: string, end: string) {
  const { scheduledDate, windowStart, windowEnd, completedAt } = occurrence;
  const lower = scheduledDate ?? windowStart;
  const upper = scheduledDate ?? windowEnd;
  if (lower && upper && lower <= end && upper >= start) return true;
  const completedOn = occurrence.kind === "weekly-target" && completedAt ? romeDate(new Date(completedAt)) : null;
  return !!completedOn && completedOn >= start && completedOn <= end;
}

async function transaction<T>(pool: Pool, action: (client: PoolClient) => Promise<T>, read = false): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query(read ? "BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY" : "BEGIN");
    if (!read) await client.query("select pg_advisory_xact_lock(84782703)");
    const result = await action(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

async function taskExists(db: Queryable, id: string, lock = false) {
  if (!uuid.test(id)) throw new RecurrenceValidationError("ID del task non valido.");
  const result = await db.query(
    lock
      ? "SELECT id FROM the_plan.tasks WHERE id = $1 AND deleted_at IS NULL FOR UPDATE"
      : "SELECT id FROM the_plan.tasks WHERE id = $1 AND deleted_at IS NULL",
    [id],
  );
  if (!result.rows.length) throw new MissingRecord("Task non trovato.");
}

const ruleFieldNames = ["kind", "anchorDate", "interval", "weekdays", "timesPerWeek", "endDate", "maxOccurrences", "time"] as const;

function onlyRule(row: RecurrenceRule): RecurrenceRule {
  return Object.fromEntries(ruleFieldNames.map((field) => [field, row[field]])) as unknown as RecurrenceRule;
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

async function getException(db: Queryable, taskId: string, key: string) {
  const { rows } = await db.query<ExceptionRow>(
    `SELECT ${exceptionColumns} FROM the_plan.recurrence_exceptions WHERE task_id = $1 AND occurrence_key = $2`,
    [taskId, key],
  );
  return rows[0] ? exceptionFromRow(rows[0]) : undefined;
}

async function writeException(db: Queryable, taskId: string, item: OccurrenceException) {
  const { rows } = await db.query<{ version: number }>(
    `INSERT INTO the_plan.recurrence_exceptions (task_id, occurrence_key, kind, original_date, original_time,
       window_start, window_end, slot, scheduled_date, scheduled_time, time_override_set, status, completed_at, notes)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)
       ON CONFLICT (task_id, occurrence_key) DO UPDATE SET scheduled_date = excluded.scheduled_date,
         scheduled_time = excluded.scheduled_time, time_override_set = excluded.time_override_set,
         status = excluded.status, completed_at = excluded.completed_at, notes = excluded.notes, updated_at = now(),
         version = the_plan.recurrence_exceptions.version + 1
       RETURNING version`,
    [
      taskId, item.key, item.kind, item.originalDate, item.originalTime, item.windowStart,
      item.windowEnd, item.slot, item.scheduledDate, item.scheduledTime, item.timeOverrideSet,
      item.status, item.completedAt, item.notes,
    ],
  );
  return rows[0]!.version;
}

async function audit(db: Queryable, taskId: string, action: string, changes: Record<string, unknown>) {
  await db.query("UPDATE the_plan.tasks SET updated_at = now() WHERE id = $1", [taskId]);
  await writeAudit(db, taskId, action, changes);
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

export function listOccurrences(segments: readonly RuleSegment[], exceptions: OccurrenceException[], start: string, end: string) {
  const seeds = new Map<string, OccurrenceSeed>(expandSeries(segments, start, end).map((seed) => [seed.key, seed]));
  const changes = new Map(exceptions.map((exception) => [exception.key, exception]));
  // An exception the rules no longer generate stays visible on its own (completed history, or kept by choice).
  for (const exception of exceptions) if (!seeds.has(exception.key)) seeds.set(exception.key, exception);
  const now = new Date();
  return [...seeds.values()].map((seed) => occurrenceView(seed, changes.get(seed.key), now))
    .filter((occurrence) => visibleInRange(occurrence, start, end))
    .sort((a, b) => (a.scheduledDate ?? a.windowStart ?? "").localeCompare(b.scheduledDate ?? b.windowStart ?? "")
      || (a.scheduledTime ?? "").localeCompare(b.scheduledTime ?? "")
      || (a.slot ?? 0) - (b.slot ?? 0) || a.key.localeCompare(b.key));
}

export async function patchOccurrence(db: Queryable, id: string, key: string, patch: ReturnType<typeof parseOccurrencePatch>, expected?: number, syncBlocks = true) {
      await taskExists(db, id, true);
      const prior = await getException(db, id, key);
      const segments = await getSegments(db, id, await getRuleState(db, id));
      const seed = (segments.length ? findSeriesOccurrence(segments, key) : undefined) ?? prior;
      if (!seed) throw new MissingRecord("Occorrenza non trovata.");
      if (expected !== undefined && expected !== (prior?.version ?? 0)) {
        throw new MissionError(409, "L'occorrenza è stata modificata altrove. La tua modifica non è stata salvata.", {
          code: "VERSION", occurrence: occurrenceView(seed, prior),
        });
      }
      const next = applyOccurrencePatch(seed, patch, prior);
      if (!prior || JSON.stringify({ ...prior, version: 0 }) !== JSON.stringify({ ...next, version: 0 })) {
        next.version = await writeException(db, id, next);
        const action = next.status !== (prior?.status ?? "pending") ? `occurrence.${next.status}` : "occurrence.updated";
        await audit(db, id, action, { occurrence: key, fields: Object.keys(patch) });
      }
      if(syncBlocks) {
        const view=occurrenceView(seed,next);
        const linked=await db.query("select * from the_plan.schedule_blocks where task_id=$1 and occurrence_key=$2 and status<>'CANCELLED' for update",[id,key]);
        for(const b of linked.rows) {
          const start=view.scheduledAt;
          const end=start&&b.starts_at&&b.ends_at?new Date(Date.parse(start)+(+new Date(b.ends_at)-+new Date(b.starts_at))).toISOString():null;
          const status=view.status==="skipped"?"CANCELLED":view.status==="completed"?"COMPLETED":"PLANNED";
          // A weekly target can be unscheduled; fixed occurrences keep their rule date.
          if(view.scheduledDate) await db.query("update the_plan.schedule_blocks set scheduled_date=$2,starts_at=$3,ends_at=$4,status=$5,version=version+1,updated_at=now() where id=$1",[b.id,start?null:view.scheduledDate,start,end,status]);
          else await db.query("update the_plan.schedule_blocks set status='CANCELLED',version=version+1,updated_at=now() where id=$1",[b.id]);
          await db.query("insert into the_plan.temporal_history(target_id,kind,action,before,after) values($1,'schedule_blocks','OCCURRENCE_UPDATED',$2,$3)",[b.id,b,{scheduledDate:view.scheduledDate,startsAt:start,endsAt:end,status}]);
        }
        if(linked.rowCount)await db.query("update the_plan.tasks set version=version+1 where id=$1",[id]);
      }
      return { occurrence: occurrenceView(seed, next) };
}

export function registerRecurrenceRoutes(app: FastifyInstance, pool: Pool) {
  app.get<{ Params: TaskParams }>("/tasks/:id/recurrence", (request, reply) => handle(reply, () => transaction(pool, async (db) => {
    await taskExists(db, request.params.id);
    return getRuleState(db, request.params.id);
  }, true)));

  // Whole-series edit. Days before today keep the previous rule; from today the new rule applies.
  app.put<{ Params: TaskParams }>("/tasks/:id/recurrence", (request, reply) => handle(reply, async () => {
    const body = request.body && typeof request.body === "object" && !Array.isArray(request.body) ? { ...request.body as Record<string, unknown> } : request.body;
    let expected: number | null | undefined;
    let resolutions: Record<string, OccurrenceResolution> = {};
    if (body && typeof body === "object") {
      const fields = body as Record<string, unknown>;
      expected = expectedVersion(fields.expectedVersion, true);
      resolutions = resolutionsInput(fields.resolutions);
      delete fields.expectedVersion;
      delete fields.resolutions;
    }
    const rule = parseRecurrenceRule(body);
    const { id } = request.params;
    return transaction(pool, async (db) => {
      await taskExists(db, id, true);
      const state = await getRuleState(db, id);
      if (expected !== undefined && expected !== state.version) {
        throw new MissionError(409, "La regola della serie è stata modificata altrove. La tua regola non è stata salvata.", { code: "VERSION", current: state });
      }
      const before = state.rule;
      const changes = ruleFieldNames.filter((key) => JSON.stringify(rule[key]) !== JSON.stringify(before?.[key]));
      if (!changes.length) return state;
      const retiredRule = !before && (await db.query("SELECT 1 FROM the_plan.recurrence_rules WHERE task_id = $1 AND NOT active", [id])).rowCount;
      let effectiveFrom: string | null = retiredRule ? romeDate(new Date()) : null;
      if (before) {
        const today = romeDate(new Date());
        effectiveFrom = today;
        const next: RuleSegment[] = [{ rule, from: today, until: null }];
        const stored = await db.query<ExceptionRow>(
          `SELECT ${exceptionColumns} FROM the_plan.recurrence_exceptions WHERE task_id = $1 AND status <> 'completed' AND kept_at IS NULL ORDER BY occurrence_key`,
          [id],
        );
        // Completed occurrences are history and never touched, and one the user already chose to keep is not asked again.
        // Future ones the new rule no longer generates are retired only when they carry nothing; a hand-made change
        // waits for the user's explicit choice.
        const incompatible = stored.rows.map(exceptionFromRow)
          .filter((item) => exceptionDay(item) >= today && !findSeriesOccurrence(next, item.key));
        const needChoice = incompatible.filter(exceptionHasUserChanges);
        if (needChoice.some((item) => !resolutions[item.key])) {
          throw new MissionError(409, "Alcune occorrenze future modificate a mano non sono compatibili con la nuova regola. Scegli per ciascuna se conservarla o ritirarla.", {
            code: "OCCURRENCE_CHOICE",
            occurrences: needChoice.map((item) => occurrenceView(item, item)),
          });
        }
        for (const item of incompatible) {
          const choice = exceptionHasUserChanges(item) ? resolutions[item.key] : "retire";
          if (choice === "retire") {
            await db.query("DELETE FROM the_plan.recurrence_exceptions WHERE task_id = $1 AND occurrence_key = $2", [id, item.key]);
            await db.query("update the_plan.schedule_blocks set status='CANCELLED',version=version+1,updated_at=now() where task_id=$1 and occurrence_key=$2 and status<>'CANCELLED'",[id,item.key]);
            // The retired change stays readable in the history of the task.
            await writeAudit(db, id, "occurrence.retired", { occurrence: item.key, reason: "series-edit", snapshot: item });
          } else {
            await db.query("UPDATE the_plan.recurrence_exceptions SET kept_at = now() WHERE task_id = $1 AND occurrence_key = $2", [id, item.key]);
            await writeAudit(db, id, "occurrence.kept", { occurrence: item.key, reason: "series-edit" });
          }
        }
        await closeRule(db, id, state, previousDay(today));
      }
      const version = await writeRule(db, id, rule, effectiveFrom);
      await audit(db, id, before ? "recurrence.updated" : "recurrence.created", { fields: changes, effectiveFrom });
      return { rule, version, effectiveFrom } satisfies RecurrenceRuleState;
    });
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

  app.get<{ Params: TaskParams; Querystring: { from?: string; to?: string } }>("/tasks/:id/occurrences", (request, reply) => handle(reply, async () => {
    const { start, end } = recurrenceRange(request.query.from, request.query.to);
    return transaction(pool, async (db) => {
      const { id } = request.params;
      await taskExists(db, id);
      const segments = await getSegments(db, id, await getRuleState(db, id));
      return { occurrences: listOccurrences(segments, await listExceptions(db, id, start, end), start, end) };
    }, true);
  }));

  // Single-occurrence edit: never changes the rule of the series.
  app.patch<{ Params: OccurrenceParams }>("/tasks/:id/occurrences/:key", (request, reply) => handle(reply, async () => {
    let expected: number | undefined;
    const body = request.body && typeof request.body === "object" && !Array.isArray(request.body) ? { ...request.body as Record<string, unknown> } : request.body;
    if (body && typeof body === "object") {
      expected = expectedVersion((body as Record<string, unknown>).expectedVersion, false) ?? undefined;
      delete (body as Record<string, unknown>).expectedVersion;
    }
    const patch = parseOccurrencePatch(body);
    const { id } = request.params;
    const key = occurrenceKey(request.params.key);
    return transaction(pool, async (db) => {
      return patchOccurrence(db,id,key,patch,expected);
    });
  }));
}
