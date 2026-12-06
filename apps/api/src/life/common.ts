import { createHash } from "node:crypto";
import type { PoolClient } from "pg";
import type { Pool } from "pg";
import { plusDay } from "../mission/planning.js";
import { romeDate } from "../mission/recurrence.js";

export const today = () => romeDate(new Date());

/** Last calendar day of a month, to add months without drifting (31 January + 1 month = 28/29 February). */
export function addMonths(day: string, months: number): string {
  const date = new Date(day + "T12:00:00Z");
  const original = date.getUTCDate();
  date.setUTCDate(1);
  date.setUTCMonth(date.getUTCMonth() + months);
  const last = new Date(date);
  last.setUTCMonth(last.getUTCMonth() + 1, 0);
  date.setUTCDate(Math.min(original, last.getUTCDate()));
  return date.toISOString().slice(0, 10);
}

export const cadenceMonths = { Mensile: 1, Trimestrale: 3, Semestrale: 6, Annuale: 12 } as const;
/** The day after `from` on which the next periodic review is due. Custom cadences use the configured interval in days. */
export function nextDue(cadence: string, from: string, intervalDays: number | null): string | null {
  if (cadence === "Settimanale") return plusDay(from, 7);
  if (cadence in cadenceMonths) return addMonths(from, cadenceMonths[cadence as keyof typeof cadenceMonths]);
  if (cadence === "Personalizzata" && intervalDays) return plusDay(from, intervalDays);
  return null;
}

export function evidenceHash(value: unknown): string {
  return createHash("sha256").update(JSON.stringify(value, (_key, entry: unknown) =>
    entry && typeof entry === "object" && !Array.isArray(entry)
      ? Object.fromEntries(Object.entries(entry).sort(([a], [b]) => a.localeCompare(b))) : entry)).digest("hex").slice(0, 32);
}

type Db = Pick<PoolClient, "query"> | Pool;
/** Append-only trace of goal and relation changes. */
export function recordEvent(db: Db, subjectKind: "goal" | "relation", subjectId: string, action: string, detail: Record<string, unknown>) {
  return db.query("insert into the_plan.strategic_events(subject_kind,subject_id,action,detail) values ($1,$2,$3,$4)",
    [subjectKind, subjectId, action, JSON.stringify(detail)]);
}
