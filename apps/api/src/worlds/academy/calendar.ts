import { temporalInput } from "../../mission/temporalValues.js";
import { writeTemporal } from "../../mission/temporalStore.js";
import type { Queryable } from "../../mission/db.js";

/**
 * Sprint 07 · THE ACADEMY never owns a calendar: lessons, exam sittings and planned study sessions are canonical
 * `calendar_events` (origin `academy`, area `universita`), written through Temporal Command's `writeTemporal`
 * (validation, versions, temporal history). Conflicts and protected rest stay those of the canonical calendar.
 */
export interface EventFields {
  title: string; notes?: string; taskId?: string | null;
  date?: string | null; startsAt?: string | null; endsAt?: string | null; allDay?: boolean;
  occupancy?: "BUSY" | "INFO" | "REST"; flexibility?: "FIXED" | "FLEXIBLE"; status?: "PLANNED" | "COMPLETED" | "CANCELLED";
}

interface EventRow {
  id: string; title: string; notes: string; task_id: string | null; project_id: string | null; area_id: string | null; date: string | null; end_date: string | null;
  all_day: boolean; starts_at: string | null; ends_at: string | null; flexibility: "FIXED" | "FLEXIBLE"; status: "PLANNED" | "COMPLETED" | "CANCELLED"; version: number; occupancy: "BUSY" | "INFO" | "REST";
}

async function readEvent(db: Queryable, id: string) {
  return (await db.query<EventRow>(`select id,title,notes,task_id,project_id,area_id,scheduled_date::text as date,end_date::text as end_date,all_day,
    to_json(starts_at)#>>'{}' as starts_at,to_json(ends_at)#>>'{}' as ends_at,flexibility,status,version,occupancy from the_plan.calendar_events where id=$1`, [id])).rows[0];
}

function input(fields: EventFields, version?: number) {
  const timed = Boolean(fields.startsAt);
  return temporalInput({
    title: fields.title.slice(0, 200), notes: (fields.notes ?? "").slice(0, 8000), areaId: "universita", taskId: fields.taskId ?? null,
    date: timed ? null : fields.date ?? null, startsAt: timed ? fields.startsAt : null, endsAt: timed ? fields.endsAt : null,
    allDay: !timed && fields.allDay === true, occupancy: fields.occupancy ?? "BUSY", flexibility: fields.flexibility ?? "FIXED", status: fields.status ?? "PLANNED",
    ...(version === undefined ? {} : { version }),
  }, true);
}

export async function createEvent(db: Queryable, fields: EventFields) {
  return (await writeTemporal(db, true, input(fields), undefined, "academy")).id as string;
}

/** Applies a patch on the current event (its own version, so a concurrent edit in the calendar is never overwritten blindly). */
export async function updateEvent(db: Queryable, id: string, patch: Partial<EventFields>) {
  const row = await readEvent(db, id);
  if (!row) return null;
  const current: EventFields = {
    title: row.title, notes: row.notes, taskId: row.task_id, date: row.date, startsAt: row.starts_at, endsAt: row.ends_at, allDay: row.all_day,
    occupancy: row.occupancy, flexibility: row.flexibility, status: row.status,
  };
  const next = { ...current, ...patch };
  if (patch.date !== undefined && patch.startsAt === undefined) { next.startsAt = null; next.endsAt = null; }
  return (await writeTemporal(db, true, input(next, row.version), id, "academy")).id as string;
}

/** Cancels a planned event (the calendar keeps it as CANCELLED with its temporal history). */
export async function cancelEvent(db: Queryable, id: string | null) {
  if (!id) return;
  const row = await readEvent(db, id);
  if (!row || row.status !== "PLANNED") return;
  await updateEvent(db, id, { status: "CANCELLED" });
}

/** Instant of a civil date and HH:MM in Europe/Rome (canonical DST-aware helper of the recurrence engine). */
export { romeOccurrenceInstant as romeInstant, romeDate } from "../../mission/recurrence.js";
