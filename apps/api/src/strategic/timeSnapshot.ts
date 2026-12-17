
import { safeRelease, safeRollback } from "../db/errors.js";
import { createHash } from "node:crypto";
import type { Pool } from "pg";
import type { TimeEntry, TimeSelection, TimeSnapshot } from "../../../../packages/contracts/strategy/strategic-time.js";
import { calendarRows } from "../mission/temporalStore.js";
import { expandPreferences, plusDay, type TimePreference } from "../mission/planning.js";
import { romeOccurrenceInstant } from "../mission/recurrence.js";
import { invalid } from "./validation.js";

export const midnight = (day: string) => romeOccurrenceInstant(day, "00:00");

function stableJson(value: unknown): string {
  return JSON.stringify(value, (_key, item: unknown) =>
    item !== null && typeof item === "object" && !Array.isArray(item)
      ? Object.fromEntries(Object.entries(item).sort(([a], [b]) => a.localeCompare(b)))
      : item);
}

export async function captureTimeSnapshot(pool: Pool, from: string, to: string, selection: TimeSelection): Promise<TimeSnapshot> {
  const end = plusDay(to, 1);
  const client = await pool.connect();
  let failure: unknown;
  try {
    await client.query("begin isolation level repeatable read read only");
    const calendar = selection.calendar || selection.recurrences ? await calendarRows(client, from, end, null) : null;
    const entries: TimeEntry[] = [];
    if (calendar) {
      const occupied = new Map(calendar.busyIntervals.map((entry) => [entry.id, entry]));
      const frequencyWindows = new Map(calendar.occurrences.filter((entry) => entry.kind === "weekly-target")
        .map((entry) => [entry.taskId + ":" + entry.key, entry.windowStart]));
      if (selection.calendar) {
        for (const [source, rows] of [["session", calendar.blocks], ["calendar", calendar.events]] as const) {
          for (const row of rows) {
            const timed = occupied.get(row.id);
            entries.push({
              id: row.id, title: row.title ?? row.taskTitle, source,
              start: timed ? new Date(timed.startsAt).toISOString() : row.startsAt ? new Date(row.startsAt).toISOString() : row.allDay && row.date ? midnight(row.date) : null,
              end: timed ? new Date(timed.endsAt).toISOString() : row.endsAt ? new Date(row.endsAt).toISOString() : row.allDay && row.date ? midnight(plusDay(row.endDate ?? row.date, 1)) : null,
              date: row.date, effect: row.occupancy === "INFO" ? "info" : row.occupancy === "REST" ? "rest" : "busy",
              fixed: row.flexibility === "FIXED" || row.occupancy === "REST",
              completed: row.status === "COMPLETED", area: row.areaId, category: row.occupancy === "REST" ? "Riposo" : "Impegni",
              revision: row.version, taskId: row.taskId,
              frequencyWindow: source === "session" ? frequencyWindows.get(row.taskId + ":" + row.occurrenceKey) : undefined,
            });
          }
        }
      }
      if (selection.recurrences) {
        const represented = new Map(calendar.blocks.filter((row) => row.occurrenceKey).map((row) => [row.taskId + ":" + row.occurrenceKey, row]));
        for (const row of calendar.occurrences) {
          const key = row.taskId + ":" + row.key;
          const linked = represented.get(key);
          if (row.status === "skipped" || (selection.calendar && linked)) continue;
          const interval = occupied.get(key) ?? (linked && occupied.get(linked.id));
          const start = interval ? new Date(interval.startsAt).toISOString() : row.scheduledAt ?? null;
          const finish = interval ? new Date(interval.endsAt).toISOString()
            : start && row.estimatedMinutes && !linked ? new Date(Date.parse(start) + row.estimatedMinutes * 60000).toISOString() : null;
          if (!start && !row.scheduledDate) continue; // Flexible quotas are captured separately.
          entries.push({ id: key, title: row.taskTitle, source: "recurrence", start, end: finish, date: row.scheduledDate,
            effect: "busy", fixed: linked?.flexibility === "FIXED", completed: row.status === "completed",
            area: row.areaId, category: "Ricorrenze", taskId: row.taskId, frequencyWindow: frequencyWindows.get(key) });
        }
      }
    }
    if (selection.preferences) {
      const { rows } = await client.query<TimePreference>(`select id,date::text,weekday,kind,title,left("start"::text,5) as start,
        left("end"::text,5) as end,version from the_plan.time_preferences order by id`);
      const effects = { AVAILABLE: "available", REST: "rest", UNAVAILABLE: "unavailable", FIXED: "busy" } as const;
      for (const [index, row] of expandPreferences(rows, from, end).entries()) {
        entries.push({ id: "preference:" + index, title: row.title, source: "preference", start: row.start, end: row.end,
          date: row.date, effect: effects[row.kind], fixed: row.kind === "FIXED" || row.kind === "REST",
          completed: false, area: null, category: row.kind === "REST" ? "Riposo" : "Routine" });
      }
    }
    const season = selection.seasonId ? (await client.query<NonNullable<TimeSnapshot["season"]>>(
      "select id,title,version,data from the_plan.strategic_records where kind='season' and id=$1", [selection.seasonId],
    )).rows[0] ?? null : null;
    if (selection.seasonId && !season) invalid("La stagione selezionata non è disponibile.");
    const frequencies = selection.recurrences ? calendar?.frequencies ?? [] : [];
    if (entries.length > 5000 || frequencies.length > 1000) invalid("La fotografia è troppo grande. Riduci il periodo o le fonti selezionate.");
    entries.sort((a, b) => a.id.localeCompare(b.id));
    const content = { version: 1 as const, from, to, selection, entries, frequencies, season };
    const fingerprint = createHash("sha256").update(stableJson(content)).digest("hex");
    await client.query("commit");
    return { ...content, fingerprint, capturedAt: new Date().toISOString() };
  } catch (error) {
    failure = error;
    await safeRollback(client);
    throw error;
  } finally {
    safeRelease(client, failure);
  }
}
