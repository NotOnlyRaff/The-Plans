import type {
  OccurrencePatch,
  OccurrenceSessionState,
  OccurrenceStatus,
  OccurrenceStepState,
  RecurrenceKind,
  RecurrenceOccurrence,
  RecurrencePreview,
  RecurrenceRule,
} from "@the-plan/contracts";

const dayMs = 86_400_000;
const rome = "Europe/Rome";
const datePattern = /^\d{4}-\d{2}-\d{2}$/u;
const timePattern = /^(?:[01]\d|2[0-3]):[0-5]\d$/u;
const ruleFields = new Set(["kind", "anchorDate", "interval", "weekdays", "timesPerWeek", "endDate", "maxOccurrences", "time"]);
const patchFields = new Set(["status", "scheduledDate", "scheduledTime", "notes"]);
const offsetFormat = new Intl.DateTimeFormat("en", { timeZone: rome, timeZoneName: "longOffset" });
const todayFormat = new Intl.DateTimeFormat("en-CA", { timeZone: rome, year: "numeric", month: "2-digit", day: "2-digit" });

export class RecurrenceValidationError extends Error {}

function objectInput(input: unknown, fields: ReadonlySet<string>): Record<string, unknown> {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw new RecurrenceValidationError("È richiesto un oggetto JSON.");
  }
  const body = input as Record<string, unknown>;
  if (Object.keys(body).some((key) => !fields.has(key))) {
    throw new RecurrenceValidationError("Il corpo contiene campi non riconosciuti.");
  }
  return body;
}

function dayNumber(date: string): number {
  return Date.parse(date + "T00:00:00Z") / dayMs;
}

function dateKey(day: number): string {
  return new Date(day * dayMs).toISOString().slice(0, 10);
}

function isoDate(value: unknown, field: string): string {
  if (typeof value !== "string" || !datePattern.test(value) || value.startsWith("0000")) {
    throw new RecurrenceValidationError(field + " deve essere una data valida nel formato AAAA-MM-GG.");
  }
  const day = dayNumber(value);
  if (!Number.isFinite(day) || dateKey(day) !== value) {
    throw new RecurrenceValidationError(field + " non è una data valida.");
  }
  return value;
}

function localTime(value: unknown, field: string): string {
  if (typeof value !== "string" || !timePattern.test(value)) {
    throw new RecurrenceValidationError(field + " deve essere un orario valido nel formato HH:mm.");
  }
  return value;
}

function integer(value: unknown, field: string, min: number, max: number): number {
  if (typeof value !== "number" || !Number.isInteger(value) || value < min || value > max) {
    throw new RecurrenceValidationError(`${field} deve essere un intero tra ${min} e ${max}.`);
  }
  return value;
}

function weekday(day: number): number {
  // 1970-01-01 was Thursday. Keep modulo positive for dates before the epoch.
  return (((day + 3) % 7 + 7) % 7) + 1;
}

function weekStart(day: number): number {
  return day - weekday(day) + 1;
}

function recurrenceKind(value: unknown): RecurrenceKind {
  if (value === "once" || value === "daily" || value === "weekly" || value === "monthly" || value === "weekly-target") return value;
  throw new RecurrenceValidationError("Tipo di ricorrenza non riconosciuto.");
}

export function parseRecurrenceRule(input: unknown): RecurrenceRule {
  const body = objectInput(input, ruleFields);
  const kind = recurrenceKind(body.kind);
  const anchorDate = isoDate(body.anchorDate, "anchorDate");
  const interval = body.interval === undefined ? 1 : integer(body.interval, "interval", 1, 365);
  const endDate = body.endDate == null ? null : isoDate(body.endDate, "endDate");
  const maxOccurrences = body.maxOccurrences == null ? null : integer(body.maxOccurrences, "maxOccurrences", 1, 10_000);
  const time = body.time == null ? null : localTime(body.time, "time");
  if (endDate && endDate < anchorDate) throw new RecurrenceValidationError("La data di fine precede l'inizio della serie.");
  if ((kind === "once" || kind === "weekly-target") && interval !== 1) {
    throw new RecurrenceValidationError("La modalità selezionata richiede intervallo pari a 1.");
  }
  if (kind !== "weekly" && body.weekdays !== undefined && !(Array.isArray(body.weekdays) && body.weekdays.length === 0)) {
    throw new RecurrenceValidationError("I giorni fissi richiedono una serie settimanale.");
  }
  if (kind !== "weekly-target" && body.timesPerWeek != null) {
    throw new RecurrenceValidationError("Il numero di sessioni richiede un obiettivo di frequenza settimanale.");
  }
  if (kind === "weekly-target" && time !== null) throw new RecurrenceValidationError("L'obiettivo settimanale non fissa un orario.");

  let weekdays: number[] = [];
  if (kind === "weekly") {
    if (body.weekdays === undefined) weekdays = [weekday(dayNumber(anchorDate))];
    else {
      if (!Array.isArray(body.weekdays) || body.weekdays.length < 1 || body.weekdays.length > 7) {
        throw new RecurrenceValidationError("Seleziona da uno a sette giorni della settimana.");
      }
      weekdays = [...new Set(body.weekdays.map((day) => integer(day, "weekday", 1, 7)))].sort((a, b) => a - b);
    }
  }
  const timesPerWeek = kind === "weekly-target" ? integer(body.timesPerWeek, "timesPerWeek", 1, 21) : null;
  return { kind, anchorDate, interval, weekdays, timesPerWeek, endDate, maxOccurrences, time };
}

export function parseOccurrencePatch(input: unknown): OccurrencePatch {
  const body = objectInput(input, patchFields);
  const patch: OccurrencePatch = {};
  if (Object.hasOwn(body, "status")) {
    if (body.status !== "pending" && body.status !== "completed" && body.status !== "skipped") {
      throw new RecurrenceValidationError("Stato dell'occorrenza non riconosciuto.");
    }
    patch.status = body.status;
  }
  if (Object.hasOwn(body, "scheduledDate")) patch.scheduledDate = body.scheduledDate === null ? null : isoDate(body.scheduledDate, "scheduledDate");
  if (Object.hasOwn(body, "scheduledTime")) patch.scheduledTime = body.scheduledTime === null ? null : localTime(body.scheduledTime, "scheduledTime");
  if (Object.hasOwn(body, "notes")) {
    if (body.notes !== null && (typeof body.notes !== "string" || body.notes.length > 8000)) {
      throw new RecurrenceValidationError("Le note possono contenere fino a 8000 caratteri.");
    }
    patch.notes = body.notes;
  }
  if (!Object.keys(patch).length) throw new RecurrenceValidationError("Specifica almeno un campo dell'occorrenza.");
  return patch;
}

export function recurrenceRange(from: unknown, to: unknown) {
  const start = isoDate(from, "from");
  const end = isoDate(to, "to");
  if (end < start || dayNumber(end) - dayNumber(start) > 365) {
    throw new RecurrenceValidationError("L'intervallo deve contenere da 1 a 366 giorni.");
  }
  return { start, end };
}

function ordinalForDate(rule: RecurrenceRule, anchor: number, day: number): number {
  const elapsed = day - anchor;
  switch (rule.kind) {
    case "once": return elapsed === 0 ? 1 : 0;
    case "daily": return elapsed % rule.interval === 0 ? elapsed / rule.interval + 1 : 0;
    case "weekly": {
      const currentWeekday = weekday(day);
      if (!rule.weekdays.includes(currentWeekday)) return 0;
      const week = (weekStart(day) - weekStart(anchor)) / 7;
      if (week % rule.interval !== 0) return 0;
      const firstWeekday = weekday(anchor);
      const withinWeek = rule.weekdays.filter((entry) => entry <= currentWeekday);
      if (week === 0) return withinWeek.filter((entry) => entry >= firstWeekday).length;
      const firstCount = rule.weekdays.filter((entry) => entry >= firstWeekday).length;
      return firstCount + (week / rule.interval - 1) * rule.weekdays.length + withinWeek.length;
    }
    case "monthly": {
      const start = new Date(anchor * dayMs);
      const current = new Date(day * dayMs);
      const month = (current.getUTCFullYear() - start.getUTCFullYear()) * 12 + current.getUTCMonth() - start.getUTCMonth();
      if (month % rule.interval !== 0) return 0;
      const last = new Date(current);
      last.setUTCMonth(current.getUTCMonth() + 1, 0);
      return current.getUTCDate() === Math.min(start.getUTCDate(), last.getUTCDate()) ? month / rule.interval + 1 : 0;
    }
    case "weekly-target": return 0;
  }
}

type OccurrenceIdentity = Pick<RecurrenceOccurrence, "key" | "kind" | "originalDate" | "windowStart" | "windowEnd" | "slot">;

export interface OccurrenceSeed extends OccurrenceIdentity {
  originalTime: string | null;
}

export interface StepSnapshotItem {
  id: string;
  title: string;
  sortOrder: number;
}

export interface OccurrenceException extends OccurrenceSeed {
  scheduledDate: string | null;
  scheduledTime: string | null;
  timeOverrideSet: boolean;
  status: OccurrenceStatus;
  completedAt: string | null;
  notes: string | null;
  version?: number;
  stepSnapshot?: StepSnapshotItem[] | null;
  rescheduledAt?: string | null;
}

const lastDay = dayNumber("9999-12-31");

export function expandRecurrence(rule: RecurrenceRule, from: string, to: string): OccurrenceSeed[] {
  const range = recurrenceRange(from, to);
  const anchor = dayNumber(rule.anchorDate);
  const start = Math.max(anchor, dayNumber(range.start));
  const ruleEnd = rule.endDate ? dayNumber(rule.endDate) : lastDay;
  const end = Math.min(ruleEnd, dayNumber(range.end));
  if (start > end) return [];
  const result: OccurrenceSeed[] = [];

  if (rule.kind === "weekly-target") {
    const target = rule.timesPerWeek ?? 1;
    for (let week = weekStart(start); week <= end; week += 7) {
      const index = (week - weekStart(anchor)) / 7;
      const windowStart = dateKey(Math.max(week, anchor));
      const windowEnd = dateKey(Math.min(week + 6, ruleEnd));
      for (let slot = 1; slot <= target; slot++) {
        if (rule.maxOccurrences && index * target + slot > rule.maxOccurrences) return result;
        result.push({
          key: `${dateKey(week)}~${slot}`,
          kind: "weekly-target",
          originalDate: null,
          originalTime: null,
          windowStart,
          windowEnd,
          slot,
        });
      }
    }
    return result;
  }

  for (let day = start; day <= end; day++) {
    const ordinal = ordinalForDate(rule, anchor, day);
    if (ordinal === 0) continue;
    if (rule.maxOccurrences && ordinal > rule.maxOccurrences) break;
    const date = dateKey(day);
    result.push({ key: date, kind: "scheduled", originalDate: date, originalTime: rule.time, windowStart: null, windowEnd: null, slot: null });
  }
  return result;
}

/**
 * Sprint 03.4.3 · one rule of a series and the days it governs. A whole-series edit closes the previous rule
 * the day before the edit, so past occurrences keep the rule they were generated by.
 */
export interface RuleSegment {
  rule: RecurrenceRule;
  from: string | null;
  until: string | null;
}

function expandSegment(segment: RuleSegment, from: string, to: string): OccurrenceSeed[] {
  const start = segment.from && segment.from > from ? segment.from : from;
  const end = segment.until && segment.until < to ? segment.until : to;
  if (start > end) return [];
  const rule = segment.until && (!segment.rule.endDate || segment.rule.endDate > segment.until)
    ? { ...segment.rule, endDate: segment.until }
    : segment.rule;
  if (rule.endDate && rule.endDate < rule.anchorDate) return [];
  return expandRecurrence(rule, start, end);
}

/** Expands every rule of a series in order; on the same key the later rule wins, so a day is never listed twice. */
export function expandSeries(segments: readonly RuleSegment[], from: string, to: string): OccurrenceSeed[] {
  recurrenceRange(from, to);
  const seeds = new Map<string, OccurrenceSeed>();
  for (const segment of segments) for (const seed of expandSegment(segment, from, to)) seeds.set(seed.key, seed);
  return [...seeds.values()];
}

export function findSeriesOccurrence(segments: readonly RuleSegment[], key: string): OccurrenceSeed | undefined {
  const [date, slot] = occurrenceKey(key).split("~");
  if (!date) return undefined;
  const to = slot ? dateKey(dayNumber(date) + 6) : date;
  return expandSeries(segments, date, to).find((candidate) => candidate.key === key);
}

/** The day an exception belongs to: its original date, or the end of its weekly window. */
export function exceptionDay(exception: OccurrenceSeed) {
  return exception.originalDate ?? exception.windowEnd ?? "";
}

/** True when an exception carries something the user decided: a new date or time, notes, or a skip. */
export function exceptionHasUserChanges(exception: OccurrenceException) {
  return exception.scheduledDate !== null || exception.timeOverrideSet || !!exception.notes || exception.status === "skipped";
}

export function previousDay(date: string) {
  return dateKey(dayNumber(date) - 1);
}

export function occurrenceKey(value: string) {
  const [date, slot, extra] = value.split("~");
  isoDate(date, "occurrenceKey");
  if (extra !== undefined || (slot !== undefined && !/^(?:[1-9]|1\d|2[01])$/u.test(slot))) {
    throw new RecurrenceValidationError("Identificatore dell'occorrenza non valido.");
  }
  return value;
}

export function findOccurrence(rule: RecurrenceRule, key: string): OccurrenceSeed | undefined {
  const date = occurrenceKey(key).split("~")[0];
  if (!date) return undefined;
  const from = rule.kind === "weekly-target" && date < rule.anchorDate ? rule.anchorDate : date;
  return expandRecurrence(rule, from, from).find((candidate) => candidate.key === key);
}

function offsetAt(instant: number): number {
  const offset = offsetFormat.formatToParts(instant).find((part) => part.type === "timeZoneName")?.value;
  if (offset === "GMT") return 0;
  const matched = /^GMT([+-])(\d{2}):(\d{2})(?::(\d{2}))?$/u.exec(offset ?? "");
  if (!matched) throw new Error("Offset Europe/Rome non disponibile.");
  const seconds = Number(matched[2]) * 3600 + Number(matched[3]) * 60 + Number(matched[4] ?? 0);
  return seconds * 1000 * (matched[1] === "-" ? -1 : 1);
}

export function romeOccurrenceInstant(date: string, time: string): string {
  const wall = Date.parse(date + "T" + time + ":00Z");
  const offsets = new Set([offsetAt(wall - dayMs), offsetAt(wall), offsetAt(wall + dayMs)]);
  const candidates = [...offsets].map((offset) => {
    const instant = wall - offset;
    return { instant, difference: instant + offsetAt(instant) - wall };
  });
  // Repeated wall clocks use the earlier instant. During a gap, preserve minutes and shift forward by the offset change.
  const match = candidates.filter(({ difference }) => difference >= 0)
    .sort((a, b) => a.difference - b.difference || a.instant - b.instant)[0];
  if (!match) throw new Error("Conversione Europe/Rome non disponibile.");
  return new Date(match.instant).toISOString();
}

export function romeDate(at: Date): string {
  const parts = Object.fromEntries(todayFormat.formatToParts(at).map(({ type, value }) => [type, value]));
  return `${parts.year?.padStart(4, "0")}-${parts.month}-${parts.day}`;
}

const weekdayShort = ["", "Lun", "Mar", "Mer", "Gio", "Ven", "Sab", "Dom"];

/** Sprint 09.1 · anteprima deterministica delle date generate da una regola (fino al termine o al limite). */
export function previewRecurrence(rule: RecurrenceRule, maxPreviewDates = 60): RecurrencePreview {
  const anchor = dayNumber(rule.anchorDate);
  const boundedEnd = rule.endDate ? dayNumber(rule.endDate) : null;
  const maxScanEnd = boundedEnd ?? (anchor + 365 * 2);
  const dates: string[] = [];
  let totalCount: number | null = null;
  let lastDate: string | null = null;
  let truncated = false;

  if (rule.kind === "weekly-target") {
    const target = rule.timesPerWeek ?? 1;
    let count = 0;
    for (let week = weekStart(anchor); week <= maxScanEnd; week += 7) {
      const startDay = Math.max(week, anchor);
      const endDay = boundedEnd ? Math.min(week + 6, boundedEnd) : week + 6;
      for (let slot = 1; slot <= target; slot++) {
        if (rule.maxOccurrences && count >= rule.maxOccurrences) {
          totalCount = count;
          break;
        }
        count++;
        const label = dateKey(startDay);
        if (dates.length < maxPreviewDates) dates.push(label);
        else truncated = true;
        lastDate = dateKey(endDay);
      }
      if (totalCount !== null) break;
    }
    if (totalCount === null && boundedEnd !== null) totalCount = count;
    const summary = `${target} ${target === 1 ? "volta" : "volte"} a settimana`;
    return { totalCount, firstDate: dates[0] ?? null, lastDate, dates, truncated, summary };
  }

  let count = 0;
  for (let day = anchor; day <= maxScanEnd; day++) {
    const ordinal = ordinalForDate(rule, anchor, day);
    if (ordinal === 0) continue;
    if (rule.maxOccurrences && ordinal > rule.maxOccurrences) break;
    count++;
    const iso = dateKey(day);
    if (dates.length < maxPreviewDates) dates.push(iso);
    else truncated = true;
    lastDate = iso;
    if (!boundedEnd && !rule.maxOccurrences && dates.length >= maxPreviewDates) {
      truncated = true;
      break;
    }
  }
  if (boundedEnd !== null || rule.maxOccurrences !== null || rule.kind === "once") {
    totalCount = count;
  }

  const summary = rule.kind === "once"
    ? "Una sola volta"
    : rule.kind === "daily"
      ? (rule.interval === 1 ? "Ogni giorno" : `Ogni ${rule.interval} giorni`)
      : rule.kind === "weekly"
        ? `${rule.interval === 1 ? "Ogni settimana" : `Ogni ${rule.interval} settimane`} · ${rule.weekdays.map((d) => weekdayShort[d]).join(", ")}`
        : (rule.interval === 1 ? "Ogni mese" : `Ogni ${rule.interval} mesi`);

  return { totalCount, firstDate: dates[0] ?? null, lastDate: totalCount !== null ? lastDate : null, dates, truncated, summary };
}

export function occurrenceView(
  seed: OccurrenceSeed,
  override?: OccurrenceException,
  now = new Date(),
  stepDetails?: { steps: OccurrenceStepState[]; snapshotLocked: boolean },
): RecurrenceOccurrence {
  // Identity comes from the rule that generates the occurrence today, so a series edit (for example a new time)
  // reaches occurrences that only carry a local change such as notes.
  const { key, kind, originalDate, windowStart, windowEnd, slot, originalTime } = seed;
  const scheduledDate = override?.scheduledDate ?? originalDate;
  const scheduledTime = override?.timeOverrideSet ? override.scheduledTime : originalTime;
  const scheduledAt = scheduledDate && scheduledTime ? romeOccurrenceInstant(scheduledDate, scheduledTime) : null;
  const status = override?.status ?? "pending";
  const compareDate = scheduledDate ?? windowEnd;
  const overdue = status === "pending" && (scheduledAt
    ? Date.parse(scheduledAt) < now.getTime()
    : !!compareDate && compareDate < romeDate(now));
  const steps = stepDetails?.steps;
  const stepCount = steps ? steps.length : undefined;
  const completedStepCount = steps ? steps.filter((step) => step.completed).length : undefined;
  const sessionState: OccurrenceSessionState = status === "completed"
    ? "completed"
    : status === "skipped"
      ? "skipped"
      : (completedStepCount ?? 0) > 0
        ? "partial"
        : overdue
          ? "missed"
          : "planned";
  const isRescheduled = Boolean(originalDate && scheduledDate && scheduledDate !== originalDate);

  return {
    key, kind, originalDate, windowStart, windowEnd, slot, scheduledDate, scheduledTime, scheduledAt, status,
    completedAt: override?.completedAt ?? null,
    notes: override?.notes ?? null,
    overdue,
    version: override?.version ?? 0,
    sessionState,
    isRescheduled,
    rescheduledAt: override?.rescheduledAt ?? null,
    ...(steps !== undefined ? { stepCount, completedStepCount, steps, snapshotLocked: stepDetails?.snapshotLocked ?? false } : {}),
  };
}

export function applyOccurrencePatch(
  seed: OccurrenceSeed,
  patch: OccurrencePatch,
  prior?: OccurrenceException,
  now = new Date(),
  options?: { reschedule?: boolean; stepSnapshot?: StepSnapshotItem[] | null },
): OccurrenceException {
  const status = patch.status ?? prior?.status ?? "pending";
  const changeTime = patch.scheduledTime !== undefined;
  const changeDate = patch.scheduledDate !== undefined;
  const nextScheduledDate = changeDate ? patch.scheduledDate ?? null : prior?.scheduledDate ?? null;
  const movedFromOriginal = Boolean(seed.originalDate && nextScheduledDate && nextScheduledDate !== seed.originalDate);
  const rescheduledAt = changeDate
    ? (movedFromOriginal ? (options?.reschedule ? now.toISOString() : prior?.rescheduledAt ?? now.toISOString()) : null)
    : prior?.rescheduledAt ?? null;
  const occurrence: OccurrenceException = {
    key: seed.key,
    kind: seed.kind,
    originalDate: seed.originalDate,
    originalTime: seed.originalTime,
    windowStart: seed.windowStart,
    windowEnd: seed.windowEnd,
    slot: seed.slot,
    scheduledDate: nextScheduledDate,
    scheduledTime: changeTime ? patch.scheduledTime ?? null : prior?.scheduledTime ?? null,
    timeOverrideSet: changeTime || !!prior?.timeOverrideSet,
    status,
    completedAt: status === "completed" ? prior?.completedAt ?? now.toISOString() : null,
    notes: patch.notes !== undefined ? patch.notes : prior?.notes ?? null,
    version: prior?.version ?? 0,
    stepSnapshot: prior?.stepSnapshot ?? options?.stepSnapshot ?? null,
    rescheduledAt,
  };
  if (seed.kind === "weekly-target" && !occurrence.scheduledDate && occurrence.scheduledTime) {
    throw new RecurrenceValidationError("Per fissare un orario di una sessione serve una data.");
  }
  return occurrence;
}
