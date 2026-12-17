
import type { TimeAllocation, TimeAnalysis, TimeChange, TimeConstraint, TimeEntry, TimeHypotheses, TimeMetrics, TimePeriodResult, TimeSelection, TimeSnapshot } from "../../../../packages/contracts/strategy/strategic-time.js";
import { freeSlots, plusDay } from "../mission/planning.js";
import { romeDate, romeOccurrenceInstant } from "../mission/recurrence.js";
import { midnight } from "./timeSnapshot.js";
import { choice, date, id, invalid, object, text } from "./validation.js";

const minute = 60000;
const dayMs = 86400000;
function integer(value: unknown, min: number, max: number) {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < min || value > max) invalid("Valore temporale fuori intervallo.");
  return value;
}
function list(value: unknown, max: number) {
  if (!Array.isArray(value) || value.length > max) invalid("Numero di ipotesi o vincoli non valido.");
  return value;
}
function clock(value: unknown) {
  const hour = text(value, 5, true);
  if (!/^(?:[01]\d|2[0-3]):[0-5]\d$/u.test(hour)) invalid("Orario non valido.");
  return hour;
}
function instant(value: unknown) {
  const timestamp = text(value, 40, true);
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2})$/u.test(timestamp) || !Number.isFinite(Date.parse(timestamp))) invalid("Indica un istante con offset.");
  date(timestamp.slice(0, 10));
  return new Date(timestamp).toISOString();
}
function boundedDates(value: Record<string, unknown>, from: string, to: string) {
  const start = date(value.from), end = date(value.to);
  if (start < from || end > to || start > end) invalid("Le date dell’ipotesi devono rientrare nello scenario.");
  return { from: start, to: end };
}
export function readSelection(value: unknown): TimeSelection {
  const raw = object(value);
  for (const key of ["calendar", "preferences", "recurrences"]) {
    if (typeof raw[key] !== "boolean") invalid("Selezione delle fonti non valida.");
  }
  return { calendar: raw.calendar === true, preferences: raw.preferences === true,
    recurrences: raw.recurrences === true, seasonId: raw.seasonId ? id(text(raw.seasonId, 36, true)) : null };
}
export function readTimeHypotheses(value: unknown, from: string, to: string): TimeHypotheses {
  const raw = object(value);
  const mode = choice(raw.mode, ["macro", "micro", "dynamic"]);
  const grouping = choice(raw.grouping, ["day", "week", "month", "year"]);
  if (mode === "micro" && Date.parse(to) - Date.parse(from) >= 31 * dayMs) invalid("Per l’analisi Micro scegli fino a 31 giorni.");
  const changes = list(raw.changes, 150).map((value): TimeChange => {
    const row = object(value);
    const kind = choice(row.kind, ["remove", "move", "add", "routine", "suspend"]);
    if (kind === "remove") return { kind, target: text(row.target, 100, true) };
    if (kind === "suspend") return { kind, taskId: id(text(row.taskId, 36, true)), ...boundedDates(row, from, to) };
    if (kind === "move" || kind === "add") {
      const start = instant(row.start), end = instant(row.end);
      if (end <= start || start < midnight(from) || end > midnight(plusDay(to, 1))) invalid("L’intervallo deve rientrare nello scenario.");
      if (kind === "move") return { kind, target: text(row.target, 100, true), start, end };
      return { kind, start, end, title: text(row.title, 160, true), category: text(row.category, 60, true),
        taskId: row.taskId ? id(text(row.taskId, 36, true)) : null,
        effect: choice(row.effect, ["busy", "rest", "available", "unavailable", "info"]) };
    }
    const start = clock(row.start), end = clock(row.end);
    if (start === end) invalid("Una routine richiede orari diversi.");
    const weekdays = [...new Set(list(row.weekdays, 7).map((day) => integer(day, 1, 7)))];
    if (!weekdays.length) invalid("Seleziona almeno un giorno della routine.");
    return { kind, ...boundedDates(row, from, to), start, end, weekdays,
      title: text(row.title, 160, true), category: text(row.category, 60, true),
      taskId: row.taskId ? id(text(row.taskId, 36, true)) : null,
      effect: choice(row.effect, ["busy", "rest", "available", "unavailable", "info"]) };
  });
  const allocations = list(raw.allocations, 100).map((value): TimeAllocation => {
    const row = object(value);
    return { category: text(row.category, 60, true), minutes: integer(row.minutes, 0, 366 * 1500), ...boundedDates(row, from, to) };
  });
  const constraints = list(raw.constraints, 30).map((value): TimeConstraint => {
    const row = object(value);
    const kind = choice(row.kind, ["min-rest", "min-free", "max-category", "min-frequency"]);
    if (typeof row.required !== "boolean") invalid("Indica se il vincolo è obbligatorio.");
    return { kind, required: row.required, threshold: integer(row.threshold, 0, kind === "min-frequency" ? 150 : 366 * 1500),
      category: text(row.category ?? "", 60, kind === "max-category" || kind === "min-frequency"),
      taskId: null };
  });
  return { mode, grouping, changes, allocations, constraints, selection: readSelection(raw.selection) };
}

function applyChanges(snapshot: TimeSnapshot, changes: TimeChange[]) {
  const entries = new Map(snapshot.entries.map((entry) => [entry.id, entry]));
  const modified = new Set<string>();
  const displaced: TimeAnalysis["displaced"] = [];
  function remove(entry: TimeEntry) {
    entries.delete(entry.id);
    displaced.push({ title: entry.title, minutes: entry.start && entry.end ? (Date.parse(entry.end) - Date.parse(entry.start)) / minute : 0 });
  }
  for (const [index, change] of changes.entries()) {
    if (change.kind === "suspend") {
      if (!snapshot.entries.some((entry) => entry.taskId === change.taskId)) invalid("La missione da sospendere non compare nella fotografia.");
      for (const entry of entries.values()) {
        if (entry.taskId !== change.taskId || entry.fixed || entry.completed || entry.effect !== "busy") continue;
        const day = entry.date ?? (entry.start ? romeDate(new Date(entry.start)) : null);
        if (day && day >= change.from && day <= change.to) remove(entry);
      }
      continue;
    }
    if (change.kind === "remove" || change.kind === "move") {
      const entry = entries.get(change.target);
      if (!entry || modified.has(change.target)) invalid("Un elemento della fotografia è mancante o modificato più volte.");
      if (entry.fixed || entry.completed) invalid("Gli impegni fissi, il riposo protetto e le sessioni completate restano invariati.");
      modified.add(change.target);
      if (change.kind === "remove") {
        remove(entry);
      } else {
        entries.set(entry.id, { ...entry, date: romeDate(new Date(change.start)), start: change.start, end: change.end, source: "hypothesis" });
      }
      continue;
    }
    if (change.taskId && (!snapshot.frequencies.some((entry) => entry.taskId === change.taskId) || change.effect !== "busy")) {
      invalid("Collega la sessione a una frequenza importata e usa l’effetto Impegno.");
    }
    function add(start: string, end: string, day: string, suffix: string, source: Extract<TimeChange, { kind: "add" | "routine" }>) {
      if (end <= start) invalid("Una routine produce un intervallo non valido durante il cambio dell’ora.");
      const key = "hypothesis:" + index + ":" + suffix;
      entries.set(key, { id: key, start, end, date: day, title: source.title, category: source.category,
        effect: source.effect, source: "hypothesis", fixed: false, completed: false, area: null, taskId: source.taskId });
    }
    if (change.kind === "add") add(change.start, change.end, romeDate(new Date(change.start)), "", change);
    else for (let day = change.from; day <= change.to; day = plusDay(day, 1)) {
      const weekday = (new Date(day + "T12:00Z").getUTCDay() || 7);
      if (!change.weekdays.includes(weekday)) continue;
      const endDay = change.end < change.start ? plusDay(day, 1) : day;
      add(romeOccurrenceInstant(day, change.start), romeOccurrenceInstant(endDay, change.end), day, day, change);
      if (entries.size > 6500) invalid("Troppe occorrenze simulate. Riduci il periodo o il numero di routine.");
    }
  }
  return { entries: [...entries.values()], displaced };
}
type Interval = { entry: TimeEntry; start: number; end: number };
function intervals(entries: TimeEntry[], from: string, to: string): Interval[] {
  const lower = Date.parse(midnight(from)), upper = Date.parse(midnight(to));
  return entries.flatMap((entry) => {
    if (!entry.start || !entry.end) return [];
    const start = Math.max(lower, Date.parse(entry.start)), end = Math.min(upper, Date.parse(entry.end));
    return end > start ? [{ entry, start, end }] : [];
  });
}
function measure(entries: TimeEntry[], allocations: TimeAllocation[], from: string, to: string): TimeMetrics {
  const events = intervals(entries, from, to).flatMap((span) => [{ at: span.start, enter: true, span }, { at: span.end, enter: false, span }])
    .sort((a, b) => a.at - b.at);
  const capacity = (Date.parse(midnight(to)) - Date.parse(midnight(from))) / minute;
  let occupied = 0, planned = 0, protectedMinutes = 0, protectedOverlap = 0, overlap = 0, completedScheduled = 0, declaredMinutes = 0, free = 0, allocated = 0;
  let last = events[0]?.at ?? 0;
  const byArea = new Map<string, number>(), byCategory = new Map<string, number>();
  const active = new Set<Interval>();
  function credit(map: Map<string, number>, key: string, amount: number) { map.set(key, (map.get(key) ?? 0) + amount); }
  for (const event of events) {
    const delta = (event.at - last) / minute;
    if (delta && active.size) {
      const busy = [...active].filter(({ entry }) => entry.effect === "busy");
      const protectedTime = [...active].some(({ entry }) => entry.effect === "rest" || entry.effect === "unavailable");
      const declared = [...active].some(({ entry }) => entry.effect === "available");
      if (declared) declaredMinutes += delta;
      if (protectedTime) protectedMinutes += delta;
      if (busy.length || protectedTime) allocated += delta;
      if (!busy.length && declared && !protectedTime) free += delta;
      if (busy.length) {
        occupied += delta;
        if (busy.length > 1) overlap += delta;
        if (protectedTime) protectedOverlap += delta;
        if (busy.some(({ entry }) => !entry.completed)) planned += delta;
        if (busy.some(({ entry }) => entry.completed)) completedScheduled += delta;
        const areas = new Set(busy.map(({ entry }) => entry.area ?? "Senza area"));
        const categories = new Set(busy.map(({ entry }) => entry.category));
        for (const area of areas) credit(byArea, area, delta / areas.size);
        for (const category of categories) credit(byCategory, category, delta / categories.size);
      }
    }
    if (event.enter) active.add(event.span); else active.delete(event.span);
    last = event.at;
  }
  let hypotheticalMinutes = 0;
  for (const item of allocations) {
    const start = Math.max(Date.parse(from), Date.parse(item.from));
    const end = Math.min(Date.parse(to), Date.parse(plusDay(item.to, 1)));
    if (end <= start) continue;
    const contribution = item.minutes * (end - start) / (Date.parse(plusDay(item.to, 1)) - Date.parse(item.from));
    hypotheticalMinutes += contribution;
    credit(byCategory, item.category, contribution);
  }
  const hasAvailability = events.some((event) => event.span.entry.effect === "available");
  const unestimated = entries.filter((entry) => {
    if (entry.effect !== "busy" || (entry.start && entry.end)) return false;
    const day = entry.date ?? (entry.start ? romeDate(new Date(entry.start)) : null);
    return day !== null && day >= from && day < to;
  }).length;
  return { capacity, occupied, planned, protected: protectedMinutes, completedScheduled, declared: hasAvailability ? declaredMinutes : null,
    free: hasAvailability ? free : null, nonAllocated: capacity - allocated, overlap, protectedOverlap, unestimated, hypotheticalMinutes,
    aggregateExcess: Math.max(0, hypotheticalMinutes - (hasAvailability ? free : capacity - allocated)),
    byArea: Object.fromEntries(byArea), byCategory: Object.fromEntries(byCategory) };
}

function windows(snapshot: TimeSnapshot, input: TimeHypotheses) {
  const result: { from: string; to: string }[] = [];
  const end = plusDay(snapshot.to, 1);
  for (let from = snapshot.from; from < end;) {
    const day = new Date(from + "T12:00Z");
    let boundary: string;
    if (input.grouping === "day") boundary = plusDay(from, 1);
    else if (input.grouping === "week") boundary = plusDay(from, 8 - (day.getUTCDay() || 7));
    else if (input.grouping === "month") {
      day.setUTCMonth(day.getUTCMonth() + 1, 1);
      boundary = day.toISOString().slice(0, 10);
    } else boundary = String(day.getUTCFullYear() + 1) + "-01-01";
    const to = boundary < end ? boundary : end;
    result.push({ from, to });
    from = to;
  }
  return result;
}

function checkAvailability(entries: TimeEntry[], from: string, end: string) {
  const checks: TimeAnalysis["slotChecks"] = [];
  const availability = entries.filter((entry) => entry.effect === "available");
  const newWork = entries.filter((entry) => entry.source === "hypothesis" && entry.effect === "busy");
  for (let day = from; day < end; day = plusDay(day, 1)) {
    const tomorrow = plusDay(day, 1);
    const declared = intervals(availability, day, tomorrow)
      .map((span) => ({ start: new Date(span.start).toISOString(), end: new Date(span.end).toISOString() }));
    for (const { entry, start, end: stop } of intervals(newWork, day, tomorrow)) {
      const duration = (stop - start) / minute;
      const outside = declared.length ? freeSlots([{ start: new Date(start).toISOString(), end: new Date(stop).toISOString() }], declared)
        .reduce((sum, span) => sum + (span.end - span.start) / minute, 0) : duration;
      if (!outside) continue;
      if (checks.length === 200) return { slotChecks: checks, slotChecksTruncated: true };
      checks.push({ id: entry.id, day, minutes: outside, status: declared.length ? "outside-availability" : "availability-unknown" });
    }
  }
  return { slotChecks: checks, slotChecksTruncated: false };
}

export function evaluateTime(snapshot: TimeSnapshot, input: TimeHypotheses): TimeAnalysis {
  const { entries, displaced } = applyChanges(snapshot, input.changes);
  const end = plusDay(snapshot.to, 1);
  const original = measure(snapshot.entries, [], snapshot.from, end);
  const simulated = measure(entries, input.allocations, snapshot.from, end);
  const periods: TimePeriodResult[] = windows(snapshot, input).map(({ from, to }) => ({
    from, to: plusDay(to, -1), original: measure(snapshot.entries, [], from, to), simulated: measure(entries, input.allocations, from, to),
  }));
  const conflicts: TimeAnalysis["conflicts"] = [];
  let conflictsTruncated = false;
  const timed = intervals(entries.filter((entry) => entry.effect !== "info" && entry.effect !== "available"), snapshot.from, end)
    .sort((a, b) => a.start - b.start);
  outer: for (const [i, first] of timed.entries()) {
    for (let j = i + 1; j < timed.length; j++) {
      const second = timed[j]!;
      if (second.start >= first.end) break;
      if (first.entry.effect !== "busy" && second.entry.effect !== "busy") continue;
      if (conflicts.length === 200) { conflictsTruncated = true; break outer; }
      conflicts.push({ first: first.entry.id, second: second.entry.id,
        minutes: (Math.min(first.end, second.end) - second.start) / minute,
        kind: first.entry.effect === "busy" && second.entry.effect === "busy" ? "overlap" : "protected" });
    }
  }
  const violations: TimeAnalysis["violations"] = [];
  for (const period of periods) for (const constraint of input.constraints) {
    const stop = plusDay(period.to, 1);
    const observed = constraint.kind === "min-free" ? period.simulated.free
      : constraint.kind === "max-category" ? period.simulated.byCategory[constraint.category] ?? 0
      : constraint.kind === "min-frequency" ? entries.filter((entry) => entry.effect === "busy" && entry.category === constraint.category && entry.start &&
          entry.start >= midnight(period.from) && entry.start < midnight(stop)).length
      : freeSlots(intervals(entries.filter((entry) => entry.effect === "rest" && (!constraint.category || entry.category === constraint.category)), period.from, stop)
        .map((span) => ({ start: new Date(span.start).toISOString(), end: new Date(span.end).toISOString() })), [])
        .reduce((sum, span) => sum + (span.end - span.start) / minute, 0);
    if (observed === null || (constraint.kind === "max-category" ? observed > constraint.threshold : observed < constraint.threshold)) {
      violations.push({ constraint, from: period.from, to: period.to, observed });
    }
  }
  const warnings = ["Le sessioni completate mostrano la durata pianificata; il tempo effettivo non è attribuibile agli intervalli."];
  if (simulated.declared === null) warnings.push("La disponibilità dichiarata non è conosciuta. Il tempo non allocato non è disponibilità.");
  if (simulated.unestimated) warnings.push("Gli impegni senza durata o senza orario non concorrono ai minuti occupati.");
  if (simulated.hypotheticalMinutes) warnings.push("I totali senza orario sono ripartiti pro quota sui giorni. La fattibilità negli slot non è verificata.");
  if (snapshot.season) warnings.push("La stagione è una fonte di contesto. I suoi testi non diventano vincoli automaticamente.");
  const frequencyChanges = snapshot.frequencies.map((frequency) => {
    const partial = frequency.windowStart < snapshot.from || frequency.windowEnd > snapshot.to;
    const count = (rows: TimeEntry[]) => rows.filter((entry) => {
      if (entry.taskId !== frequency.taskId || entry.completed || entry.effect !== "busy") return false;
      const day = entry.date ?? (entry.start ? romeDate(new Date(entry.start)) : null);
      if (!day) return false;
      if (entry.source === "hypothesis") return (entry.id.startsWith("hypothesis:") || Boolean(entry.frequencyWindow)) &&
        day >= frequency.windowStart && day <= frequency.windowEnd;
      return entry.frequencyWindow === frequency.windowStart;
    }).length;
    const simulatedPlanned = Math.max(0, frequency.planned + count(entries) - count(snapshot.entries));
    return { ...frequency, simulatedPlanned, partial };
  });
  if (input.selection.recurrences) warnings.push("La proiezione delle frequenze somma alle quote canoniche le variazioni delle sessioni con orario. Le settimane parziali sono segnalate.");
  return { version: 1, input, snapshot, original, simulated, periods, entries, conflicts, conflictsTruncated, violations, displaced, warnings,
    frequencyChanges, ...checkAvailability(entries, snapshot.from, end) };
}
