import type { CalendarRange } from "@the-plan/contracts";
import { plusDay, romeDate, romeInstant } from "./dates";

/**
 * Sprint 09.3 · una sola trasformazione dal calendario canonico (`GET /calendar?sessions=1`) alla Timeline.
 * Grafico del carico, consuntivo e agenda leggono le stesse voci: un numero e il suo dettaglio non possono divergere.
 *
 * Carico di un giorno
 * - occupato: unione degli intervalli con inizio e fine reali (blocchi, eventi «Occupato», sedute con orario e stima),
 *   tagliati sul giorno civile Europe/Rome. Un'ora di orologio vale un'ora anche se due impegni si sovrappongono;
 *   la parte sovrapposta è riportata a parte. Gli eventi «tutto il giorno», le scadenze, «Riposo» e «Solo informativo»
 *   non producono minuti.
 * - stimato: minuti stimati delle attività assegnate al giorno senza orario (blocchi o sedute solo con data),
 *   esclusa la missione che quel giorno ha già un blocco con orario: la stima non si somma al blocco.
 * - senza stima: attività assegnate al giorno senza orario né stima. Si contano, non diventano minuti.
 *
 * Previsto e completato
 * - Si confrontano solo attività con un esito: blocchi di lavoro e sedute. Eventi e scadenze restano fuori.
 * - Contano i giorni fino a oggi; i giorni futuri non entrano e nulla di futuro è «mancato».
 * - Una seduta parziale conserva k/n e non è completata; una saltata resta distinta da una trascorsa senza esito.
 * - Una seduta ripianificata conta una volta sola, nel giorno in cui si svolge, con la data originaria accanto.
 */

export type TimelineKind = "block" | "event" | "session" | "deadline";
export type LoadMeasure = "occupied" | "estimated" | "unestimated" | "none";
export type Outcome = "done" | "partial" | "skipped" | "missed" | "open" | "planned";

export interface TimelineEntry {
  key: string;
  kind: TimelineKind;
  title: string;
  date: string;
  start: string | null;
  end: string | null;
  allDay: boolean;
  taskId: string | null;
  occurrenceKey: string | null;
  areaId: string | null;
  /** Misura con cui la voce entra nel carico del giorno. */
  measure: LoadMeasure;
  /** Minuti della voce nel giorno (parte tagliata sul giorno per gli intervalli). */
  minutes: number;
  overlaps: boolean;
  outcome: Outcome | null;
  progress: { done: number; total: number } | null;
  /** Data originaria di una seduta ripianificata. */
  originalDate: string | null;
  status: string | null;
  occupancy: "BUSY" | "INFO" | "REST" | null;
  /** Legame per ID fra scadenza e lavoro della stessa missione nello stesso giorno. */
  linked: { deadline: string | null; work: string | null };
  /** Chiave usata dall'editor: blocchi ed eventi aprono il proprio record. */
  recordKey: string;
  version: number;
}

export interface DayLoad {
  date: string;
  occupiedMinutes: number;
  overlapMinutes: number;
  estimatedMinutes: number;
  unestimated: number;
  deadlines: number;
  entries: TimelineEntry[];
}

export interface Ledger {
  from: string;
  to: string;
  planned: number;
  done: number;
  partial: number;
  skipped: number;
  missed: number;
  open: number;
  /** null quando non ci sono attività confrontabili: mai 0% su denominatore zero. */
  ratio: number | null;
  days: { date: string; planned: number; done: number; entries: TimelineEntry[] }[];
}

const dayStart = (date: string) => Date.parse(romeInstant(date + "T00:00")!);
const minutesOf = (ms: number) => Math.round(ms / 60000);

function clip(date: string, start: string, end: string) {
  const from = Math.max(dayStart(date), Date.parse(start));
  const to = Math.min(dayStart(plusDay(date, 1)), Date.parse(end));
  return to > from ? { from, to } : null;
}

/** Giorni civili toccati da un intervallo: un blocco 23:00–01:00 appartiene a due giorni. */
function daysOf(start: string, end: string) {
  const first = romeDate(new Date(start)), last = romeDate(new Date(Date.parse(end) - 1));
  const days = [first];
  while (days.at(-1)! < last) days.push(plusDay(days.at(-1)!, 1));
  return days;
}

function sessionOutcome(state: string | undefined, date: string, today: string): Outcome {
  if (state === "completed") return "done";
  if (state === "partial") return date < today ? "partial" : date === today ? "partial" : "planned";
  if (state === "skipped") return "skipped";
  if (date < today) return "missed";
  return date === today ? "open" : "planned";
}

function blockOutcome(status: string, taskStatus: string | undefined, date: string, today: string): Outcome {
  if (status === "COMPLETED" || taskStatus === "COMPLETED") return "done";
  if (date < today) return "missed";
  return date === today ? "open" : "planned";
}

/** Voci del periodo, una per giorno toccato; `today` è la data reale (o quella del collaudo). */
export function timelineEntries(data: CalendarRange | undefined, today = romeDate()): TimelineEntry[] {
  if (!data) return [];
  const entries: TimelineEntry[] = [];
  const blockFor = new Set(data.blocks.filter((b) => b.occurrenceKey).map((b) => b.taskId + ":" + b.occurrenceKey));
  const occurrenceFor = new Map(data.occurrences.map((o) => [o.taskId + ":" + o.key, o]));
  const base = { overlaps: false, linked: { deadline: null, work: null }, originalDate: null, occupancy: null, progress: null } as const;

  function push(entry: Omit<TimelineEntry, "minutes" | "measure" | "date"> & { measure: LoadMeasure; estimate: number | null; date: string | null; endDate?: string | null }) {
    const { estimate, endDate, ...rest } = entry;
    if (entry.start && entry.end) {
      for (const date of daysOf(entry.start, entry.end)) {
        const part = clip(date, entry.start, entry.end);
        entries.push({ ...rest, date, minutes: part && entry.measure === "occupied" ? minutesOf(part.to - part.from) : 0, key: entry.key + "@" + date });
      }
      return;
    }
    const first = entry.date ?? (entry.start ? romeDate(new Date(entry.start)) : today);
    const last = endDate && endDate > first ? endDate : first;
    for (let date = first; date <= last; date = plusDay(date, 1)) {
      // Una stima appartiene a un giorno solo: su più giorni l'attività resta visibile ma senza minuti inventati.
      const measure = rest.measure === "estimated" && last !== first ? "unestimated" : rest.measure;
      entries.push({ ...rest, measure, date, minutes: measure === "estimated" ? estimate ?? 0 : 0, key: entry.key + (last === first ? "" : "@" + date) });
    }
  }

  for (const b of data.blocks) {
    if (b.status === "CANCELLED") continue;
    const occurrence = b.occurrenceKey ? occurrenceFor.get(b.taskId + ":" + b.occurrenceKey) : undefined;
    const timed = !!(b.startsAt && b.endsAt);
    const date = b.date ?? (b.startsAt ? romeDate(new Date(b.startsAt)) : today);
    const estimate = b.estimatedMinutes ?? null;
    push({
      ...base, key: b.id, recordKey: b.id, kind: occurrence ? "session" : "block", title: b.taskTitle, date: b.date, endDate: b.endDate,
      start: b.startsAt, end: b.endsAt, allDay: !!b.allDay, taskId: b.taskId, occurrenceKey: b.occurrenceKey, areaId: b.areaId,
      measure: timed ? "occupied" : estimate ? "estimated" : "unestimated", estimate,
      outcome: occurrence ? sessionOutcome(occurrence.sessionState, date, today) : blockOutcome(b.status ?? "PLANNED", b.taskStatus, date, today),
      progress: occurrence?.stepCount ? { done: occurrence.completedStepCount ?? 0, total: occurrence.stepCount } : null,
      originalDate: occurrence?.isRescheduled ? occurrence.originalDate : null, status: b.status ?? null, version: b.version,
    });
  }
  for (const o of data.occurrences) {
    if (blockFor.has(o.taskId + ":" + o.key)) continue;
    const date = o.scheduledDate ?? o.windowStart;
    if (!date) continue;
    const end = o.scheduledAt && o.estimatedMinutes ? new Date(Date.parse(o.scheduledAt) + o.estimatedMinutes * 60000).toISOString() : null;
    const timed = !!(o.scheduledAt && end);
    push({
      ...base, key: o.taskId + ":" + o.key, recordKey: o.taskId + ":" + o.key, kind: "session", title: o.taskTitle, date,
      start: o.scheduledAt, end, allDay: false, taskId: o.taskId, occurrenceKey: o.key, areaId: o.areaId,
      measure: o.status === "skipped" ? "none" : timed ? "occupied" : o.estimatedMinutes ? "estimated" : "unestimated", estimate: o.estimatedMinutes,
      outcome: sessionOutcome(o.sessionState, date, today),
      progress: o.stepCount ? { done: o.completedStepCount ?? 0, total: o.stepCount } : null,
      originalDate: o.isRescheduled ? o.originalDate : null, status: o.status, version: o.version,
    });
  }
  for (const e of data.events) {
    if (e.status === "CANCELLED") continue;
    const occupancy = e.occupancy ?? "BUSY";
    push({
      ...base, key: e.id, recordKey: e.id, kind: "event", title: e.title, date: e.date, endDate: e.endDate,
      start: e.startsAt, end: e.endsAt, allDay: !!e.allDay, taskId: e.taskId ?? null, occurrenceKey: null, areaId: e.areaId ?? null,
      measure: e.startsAt && e.endsAt && occupancy === "BUSY" ? "occupied" : "none", estimate: null,
      outcome: null, occupancy, status: e.status ?? null, version: e.version,
    });
  }
  for (const d of data.deadlines) {
    entries.push({
      ...base, key: "due:" + d.id, recordKey: "due:" + d.id, kind: "deadline", title: d.title,
      date: d.dueOn ?? romeDate(new Date(d.dueAt!)), start: d.dueAt, end: null, allDay: !d.dueAt, taskId: d.id, occurrenceKey: null,
      areaId: d.areaId, measure: "none", minutes: 0, outcome: null, status: d.status, version: 0,
    });
  }

  // Stima e blocco della stessa missione nello stesso giorno: vale il blocco con orario.
  const timedWork = new Set(entries.filter((e) => e.measure === "occupied" && e.taskId).map((e) => e.date + "|" + e.taskId + "|" + (e.occurrenceKey ?? "")));
  for (const e of entries) if (e.measure === "estimated" && timedWork.has(e.date + "|" + e.taskId + "|" + (e.occurrenceKey ?? ""))) { e.measure = "none"; e.minutes = 0; }

  // Legami per ID, mai per titolo.
  for (const e of entries) {
    if (!e.taskId) continue;
    if (e.kind === "deadline") e.linked = { deadline: null, work: entries.find((w) => w !== e && w.date === e.date && w.taskId === e.taskId && w.kind !== "event")?.key ?? null };
    else if (e.kind !== "event") e.linked = { deadline: entries.find((d) => d.kind === "deadline" && d.date === e.date && d.taskId === e.taskId)?.key ?? null, work: null };
  }
  return entries;
}

/** Carico dei giorni richiesti, con le voci che lo spiegano. */
export function dayLoads(entries: TimelineEntry[], days: string[]): DayLoad[] {
  return days.map((date) => {
    const own = entries.filter((e) => e.date === date);
    const intervals = own.filter((e) => e.measure === "occupied" && e.start && e.end)
      .map((e) => ({ e, ...clip(date, e.start!, e.end!)! })).sort((a, b) => a.from - b.from);
    let union = 0, sum = 0, cursor = -Infinity, reach = -Infinity, owner: (typeof intervals)[number] | null = null;
    for (const item of intervals) {
      sum += item.to - item.from;
      if (item.from < reach) { item.e.overlaps = true; if (owner) owner.e.overlaps = true; }
      if (item.to > reach) owner = item;
      reach = Math.max(reach, item.to);
      const from = Math.max(item.from, cursor);
      if (item.to > from) { union += item.to - from; cursor = item.to; }
    }
    return {
      date,
      occupiedMinutes: minutesOf(union),
      overlapMinutes: minutesOf(sum - union),
      estimatedMinutes: own.filter((e) => e.measure === "estimated").reduce((n, e) => n + e.minutes, 0),
      unestimated: own.filter((e) => e.measure === "unestimated").length,
      deadlines: own.filter((e) => e.kind === "deadline" && !["COMPLETED", "CANCELLED"].includes(e.status ?? "")).length,
      entries: own,
    };
  });
}

/** Consuntivo dei giorni `from`…`to` inclusi, fino a `today`. */
export function ledger(entries: TimelineEntry[], from: string, to: string, today = romeDate()): Ledger {
  const last = to < today ? to : today;
  const days: Ledger["days"] = [];
  for (let date = from; date <= last; date = plusDay(date, 1)) {
    const comparable = entries.filter((e) => e.date === date && (e.kind === "block" || e.kind === "session") && e.outcome && e.outcome !== "planned"
      // un blocco a cavallo della mezzanotte conta una volta, nel giorno in cui comincia
      && !(e.start && romeDate(new Date(e.start)) !== date));
    // Due pianificazioni della stessa missione nello stesso giorno sono un solo impegno: vale l'esito migliore.
    const rank: Record<Outcome, number> = { done: 0, partial: 1, open: 2, skipped: 3, missed: 4, planned: 5 };
    const unique = new Map<string, TimelineEntry>();
    for (const e of comparable) {
      const id = (e.taskId ?? e.key) + "|" + (e.occurrenceKey ?? "");
      const prior = unique.get(id);
      if (!prior || rank[e.outcome!] < rank[prior.outcome!] || (rank[e.outcome!] === rank[prior.outcome!] && e.start && !prior.start)) unique.set(id, e);
    }
    const kept = [...unique.values()];
    days.push({ date, planned: kept.length, done: kept.filter((e) => e.outcome === "done").length, entries: kept });
  }
  const all = days.flatMap((d) => d.entries);
  const count = (outcome: Outcome) => all.filter((e) => e.outcome === outcome).length;
  return {
    from, to: last, planned: all.length, done: count("done"), partial: count("partial"), skipped: count("skipped"), missed: count("missed"), open: count("open"),
    ratio: all.length ? count("done") / all.length : null, days,
  };
}

export const weekDays = (start: string) => Array.from({ length: 7 }, (_, i) => plusDay(start, i));

/** «2 h in agenda · 45 min stimati · 2 senza stima». */
export function loadSummary(load: Pick<DayLoad, "occupiedMinutes" | "estimatedMinutes" | "unestimated">) {
  const parts: string[] = [];
  if (load.occupiedMinutes) parts.push(duration(load.occupiedMinutes) + " in agenda");
  if (load.estimatedMinutes) parts.push(duration(load.estimatedMinutes) + " stimati");
  if (load.unestimated) parts.push(load.unestimated + (load.unestimated === 1 ? " attività senza stima" : " attività senza stima"));
  return parts.join(" · ") || "Nessun lavoro assegnato";
}

export function duration(minutes: number) {
  const h = Math.floor(minutes / 60), m = minutes % 60;
  return h && m ? `${h} h ${m} min` : h ? `${h} h` : `${m} min`;
}
