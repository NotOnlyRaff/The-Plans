import type { RecurrenceOccurrence, RecurrencePreview, RecurrenceRule } from "@the-plan/contracts";

export const WEEKDAY_SHORT = ["", "Lun", "Mar", "Mer", "Gio", "Ven", "Sab", "Dom"] as const;
export const WEEKDAY_LONG = ["", "lunedì", "martedì", "mercoledì", "giovedì", "venerdì", "sabato", "domenica"] as const;
const MONTHS_SHORT = ["gen", "feb", "mar", "apr", "mag", "giu", "lug", "ago", "set", "ott", "nov", "dic"] as const;
const MONTHS_LONG = [
  "gennaio", "febbraio", "marzo", "aprile", "maggio", "giugno",
  "luglio", "agosto", "settembre", "ottobre", "novembre", "dicembre",
] as const;

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/u;

function parseParts(iso: string): [number, number, number] | null {
  if (!ISO_DATE.test(iso)) return null;
  const [y, m, d] = iso.split("-").map(Number) as [number, number, number];
  const check = new Date(Date.UTC(y, m - 1, d));
  if (check.getUTCFullYear() !== y || check.getUTCMonth() + 1 !== m || check.getUTCDate() !== d) return null;
  return [y, m, d];
}

function pad2(n: number) { return String(n).padStart(2, "0"); }

export function toIsoDay(y: number, m: number, d: number): string {
  const date = new Date(Date.UTC(y, m - 1, d));
  return `${date.getUTCFullYear()}-${pad2(date.getUTCMonth() + 1)}-${pad2(date.getUTCDate())}`;
}

export function addCivilDays(iso: string, delta: number): string {
  const parts = parseParts(iso);
  if (!parts) return iso;
  return toIsoDay(parts[0], parts[1], parts[2] + delta);
}

export function civilWeekday(iso: string): number {
  const parts = parseParts(iso);
  if (!parts) return 1;
  const dow = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2])).getUTCDay();
  return dow === 0 ? 7 : dow;
}

export function formatCivilDate(
  iso: string | null | undefined,
  options: { weekday?: "short" | "long" | false; year?: boolean; longMonth?: boolean } = {},
): string {
  if (!iso) return "";
  const parts = parseParts(iso);
  if (!parts) return iso;
  const [y, m, d] = parts;
  const month = options.longMonth ? MONTHS_LONG[m - 1]! : MONTHS_SHORT[m - 1]!;
  const wd = civilWeekday(iso);
  const prefix = options.weekday === "long"
    ? `${WEEKDAY_LONG[wd]} `
    : options.weekday === "short"
      ? `${WEEKDAY_SHORT[wd]} `
      : "";
  return `${prefix}${d} ${month}${options.year ? ` ${y}` : ""}`;
}

export function describeRuleNatural(rule: Partial<RecurrenceRule> | null | undefined): string {
  if (!rule || !rule.kind) return "";
  const interval = rule.interval && rule.interval > 1 ? rule.interval : 1;
  if (rule.kind === "daily") {
    return interval === 1 ? "Ogni giorno" : `Ogni ${interval} giorni`;
  }
  if (rule.kind === "weekly") {
    const days = (rule.weekdays ?? []).filter((d) => d >= 1 && d <= 7).sort((a, b) => a - b);
    const base = interval === 1 ? "Ogni settimana" : `Ogni ${interval} settimane`;
    return days.length ? `${base} · ${days.map((d) => WEEKDAY_SHORT[d]).join(", ")}` : base;
  }
  if (rule.kind === "monthly") {
    return interval === 1 ? "Ogni mese" : `Ogni ${interval} mesi`;
  }
  return `${rule.timesPerWeek ?? 1} volte a settimana`;
}

function dayNum(iso: string): number {
  const parts = parseParts(iso)!;
  return Math.floor(Date.UTC(parts[0], parts[1] - 1, parts[2]) / 86_400_000);
}

function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/**
 * Pure client-side preview matching the backend recurrence engine (`apps/api/src/mission/recurrence.ts`).
 * Computes exact civil dates in Europe/Rome without timezone drift.
 */
export function computeRecurrencePreview(
  rule: Partial<RecurrenceRule> | null | undefined,
  maxPreviewDates = 24,
): RecurrencePreview | null {
  if (!rule || !rule.kind || !rule.anchorDate || !parseParts(rule.anchorDate)) return null;
  const kind = rule.kind;
  const anchor = rule.anchorDate;
  const interval = Math.max(1, Number(rule.interval) || 1);
  const endDate = rule.endDate && parseParts(rule.endDate) ? rule.endDate : null;
  const maxOcc = typeof rule.maxOccurrences === "number" && rule.maxOccurrences > 0 ? rule.maxOccurrences : null;
  if (endDate && endDate < anchor) return null;

  const summary = describeRuleNatural(rule);
  const bounded = Boolean(endDate || maxOcc);
  const horizonEnd = endDate ?? addCivilDays(anchor, 365);
  const dates: string[] = [];

  if (kind === "daily") {
    let cur = anchor;
    let count = 0;
    while (cur <= horizonEnd && (!maxOcc || count < maxOcc) && count < 4000) {
      dates.push(cur);
      count++;
      cur = addCivilDays(cur, interval);
    }
  } else if (kind === "weekly") {
    const weekdays = (rule.weekdays && rule.weekdays.length ? rule.weekdays : [civilWeekday(anchor)])
      .filter((d) => d >= 1 && d <= 7)
      .sort((a, b) => a - b);
    const anchorDow = civilWeekday(anchor);
    const anchorMonday = addCivilDays(anchor, 1 - anchorDow);
    const anchorMondayNum = dayNum(anchorMonday);
    const endNum = dayNum(horizonEnd);
    let weekOffset = 0;
    while (dates.length < 4000) {
      const weekMonday = addCivilDays(anchorMonday, weekOffset * interval * 7);
      if (dayNum(weekMonday) > endNum) break;
      for (const wd of weekdays) {
        const d = addCivilDays(weekMonday, wd - 1);
        if (d < anchor) continue;
        if (d > horizonEnd) break;
        dates.push(d);
        if (maxOcc && dates.length >= maxOcc) break;
      }
      if (maxOcc && dates.length >= maxOcc) break;
      weekOffset++;
      if ((dayNum(weekMonday) - anchorMondayNum) > 3650) break;
    }
  } else if (kind === "monthly") {
    const [ay, am, ad] = parseParts(anchor)!;
    let step = 0;
    while (dates.length < 4000) {
      const totalMonths = (am - 1) + step * interval;
      const y = ay + Math.floor(totalMonths / 12);
      const m = (totalMonths % 12) + 1;
      const clampedDay = Math.min(ad, daysInMonth(y, m));
      const d = toIsoDay(y, m, clampedDay);
      if (d > horizonEnd) break;
      if (d >= anchor) {
        dates.push(d);
        if (maxOcc && dates.length >= maxOcc) break;
      }
      step++;
    }
  } else if (kind === "weekly-target") {
    const times = Math.max(1, Math.min(7, Number(rule.timesPerWeek) || 1));
    const anchorDow = civilWeekday(anchor);
    let weekMonday = addCivilDays(anchor, 1 - anchorDow);
    let weeks = 0;
    while (weekMonday <= horizonEnd && weeks < 200) {
      for (let slot = 0; slot < times; slot++) {
        dates.push(weekMonday);
        if (maxOcc && dates.length >= maxOcc) break;
      }
      if (maxOcc && dates.length >= maxOcc) break;
      weekMonday = addCivilDays(weekMonday, 7);
      weeks++;
    }
  }

  return {
    totalCount: bounded ? dates.length : null,
    firstDate: dates[0] ?? null,
    lastDate: bounded ? (dates[dates.length - 1] ?? null) : null,
    dates: dates.slice(0, maxPreviewDates),
    truncated: dates.length > maxPreviewDates || !bounded,
    summary,
  };
}

export function describeMoveScope(
  originalDate: string | null | undefined,
  targetDate: string,
  scope: "single" | "following",
): string {
  if (scope === "single") {
    const fromLabel = formatCivilDate(originalDate, { weekday: "long", longMonth: true });
    const toLabel = formatCivilDate(targetDate, { weekday: "long", longMonth: true });
    return `Sposti la seduta di ${fromLabel} a ${toLabel}. Le altre date restano come previste.`;
  }
  const fromLabel = formatCivilDate(targetDate, { weekday: "long", longMonth: true, year: true });
  return `Modifichi la serie a partire da ${fromLabel}. Le sedute precedenti conservano data e storico.`;
}

export function occurrenceOutcomeLabel(occ: RecurrenceOccurrence): string {
  const state = occ.sessionState;
  const count = occ.stepCount ?? 0;
  const done = occ.completedStepCount ?? 0;
  if (state === "completed" || occ.status === "completed") return count > 0 ? `Completata · ${done}/${count}` : "Completata";
  if (state === "skipped" || occ.status === "skipped") return "Saltata";
  if (state === "partial") return `Parziale · ${done}/${count}`;
  if (state === "missed") return "Prevista e non svolta";
  if (occ.isRescheduled) return count > 0 && done > 0 ? `Ripianificata · ${done}/${count}` : "Ripianificata";
  return count > 0 && done > 0 ? `In corso · ${done}/${count}` : "Da iniziare";
}
