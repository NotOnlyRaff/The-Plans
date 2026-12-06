import { createHash } from "node:crypto";
import type { DailyBriefing, Situation, SuggestionState, WeeklySummary } from "@the-plan/contracts/agent";
import type { Pool, PoolClient } from "pg";
import { freeSlots, occupiedSlots, planContext, plusDay } from "../../mission/planning.js";
import { romeOccurrenceInstant } from "../../mission/recurrence.js";
import { listTasks } from "../../mission/taskRead.js";
import { calendarRows } from "../../mission/temporalStore.js";
import { AiError } from "../errors.js";
import type { AiEnvironment } from "../runtime.js";

/**
 * Sprint 05.6 · Proactive Intelligence deterministica: solo calcoli locali sui servizi canonici, nessuna chiamata AI,
 * nessun processo in background, nessun punteggio personale né deduzione psicologica, nessuna creazione automatica.
 */
type Db = Pick<Pool | PoolClient, "query">;

export const romeToday = (now = new Date()) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Rome" }).format(now);
const dateSchema = /^\d{4}-\d{2}-\d{2}$/u;
export function parseDay(value: unknown, fallback: string) {
  if (value === undefined || value === "") return fallback;
  if (typeof value !== "string" || !dateSchema.test(value) || new Date(value + "T00:00:00Z").toISOString().slice(0, 10) !== value) throw new AiError("invalid_date", "Data non valida (AAAA-MM-GG).", { httpStatus: 400 });
  return value;
}
export function mondayOf(day: string) {
  const weekday = (new Date(day + "T12:00Z").getUTCDay() + 6) % 7;
  return plusDay(day, -weekday);
}

/** Minuti liberi solo dentro le fasce AVAILABLE dichiarate; null se nel giorno non ce n'è alcuna. */
async function availableMinutes(db: Db, from: string, to: string, notBefore: number) {
  const context = await planContext(db, from, to);
  const available = context.routine.filter((entry) => entry.kind === "AVAILABLE");
  if (!available.length) return null;
  return Math.round(freeSlots(available, occupiedSlots(context)).reduce((sum, slot) => sum + Math.max(0, slot.end - Math.max(slot.start, notBefore)), 0) / 60000);
}

async function states(db: Db, environment: AiEnvironment) {
  const { rows } = await db.query<{ key: string; status: SuggestionState["status"]; until: Date | null }>("select key,status,until from the_plan.ai_suggestion_states where environment=$1", [environment]);
  return new Map(rows.map((row) => [row.key, row]));
}

export async function detectSituations(db: Db, environment: AiEnvironment, now = new Date(), includeHidden = false): Promise<Situation[]> {
  const today = romeToday(now);
  const week = await calendarRows(db, today, plusDay(today, 7), null);
  const situations: Situation[] = [];
  const titleOf = new Map<string, string>([...week.blocks.map((b) => [b.id, `${b.taskTitle}`] as const), ...week.events.map((e) => [e.id, `${e.title}`] as const)]);

  for (const deadline of week.deadlines.filter((d) => !["COMPLETED", "CANCELLED"].includes(d.status))) {
    const due = deadline.dueOn ?? (deadline.dueAt ? new Date(deadline.dueAt).toISOString() : "");
    if ((deadline.dueOn && deadline.dueOn > plusDay(today, 2)) || (deadline.dueAt && Date.parse(deadline.dueAt) > Date.parse(romeOccurrenceInstant(plusDay(today, 3), "00:00")))) continue;
    situations.push({ key: `deadline:${deadline.id}:${due}`, kind: "deadline_soon", severity: "attention", title: `Scadenza vicina: ${deadline.title}`, facts: [`Scade ${deadline.dueOn ?? deadline.dueAt}.`],
      refs: [{ kind: "task", id: deadline.id, revision: null, title: deadline.title }], suggestion: { label: "Proponi sessioni prima della scadenza", action: "planning-proposal" } });
  }
  for (const task of await listTasks(db, { view: "overdue", limit: 30, order: "data" })) {
    situations.push({ key: `overdue:${task.id}:${task.dueOn ?? task.dueAt}`, kind: "overdue", severity: "warning", title: `Missione scaduta ancora attiva: ${task.title}`,
      facts: [`Scadenza ${task.dueOn ?? task.dueAt}, stato ${task.status}.`], refs: [{ kind: "task", id: task.id, revision: String(task.version), title: task.title }],
      suggestion: task.estimatedMinutes ? { label: "Proponi una pianificazione", action: "planning-proposal" } : { label: "Apri la missione", action: "open-mission" } });
  }
  for (const conflict of week.conflicts.slice(0, 20)) {
    situations.push({ key: `conflict:${conflict.first}:${conflict.second}`, kind: "calendar_conflict", severity: "warning", title: "Sovrapposizione nel calendario",
      facts: [`«${titleOf.get(conflict.first) ?? conflict.first}» e «${titleOf.get(conflict.second) ?? conflict.second}» si sovrappongono.`],
      refs: [{ kind: "calendar", id: conflict.first, revision: null, title: null }, { kind: "calendar", id: conflict.second, revision: null, title: null }], suggestion: { label: "Apri il calendario", action: "open-calendar" } });
  }
  for (const frequency of week.frequencies.filter((f) => f.unplanned > 0)) {
    situations.push({ key: `frequency:${frequency.taskId}:${frequency.windowStart}`, kind: "frequency_incomplete", severity: "attention", title: `Frequenza da organizzare: ${frequency.title}`,
      facts: [`${frequency.completed} completate e ${frequency.planned} pianificate su ${frequency.required} (settimana dal ${frequency.windowStart}).`],
      refs: [{ kind: "task", id: frequency.taskId, revision: null, title: frequency.title }], suggestion: { label: "Proponi le sessioni mancanti", action: "planning-proposal" } });
  }
  for (const task of await listTasks(db, { status: "BLOCKED", limit: 20, order: "recente" })) {
    situations.push({ key: `blocked:${task.id}:${task.version}`, kind: "blocked", severity: "attention", title: `Missione bloccata: ${task.title}`, facts: ["Stato BLOCKED."],
      refs: [{ kind: "task", id: task.id, revision: String(task.version), title: task.title }], suggestion: { label: "Apri la missione", action: "open-mission" } });
  }
  const stalled = await db.query<{ id: string; title: string; last: Date }>(`select g.id,g.title,max(t.updated_at) as last from the_plan.goals g
    join the_plan.tasks t on t.goal_id=g.id and t.deleted_at is null where g.archived_at is null
    group by g.id,g.title having count(*) filter (where t.status not in ('COMPLETED','CANCELLED'))>0 and max(t.updated_at) < now() - interval '21 days'
    order by max(t.updated_at) limit 10`);
  for (const goal of stalled.rows) {
    situations.push({ key: `stalled:${goal.id}:${goal.last.toISOString().slice(0, 10)}`, kind: "stalled_goal", severity: "info", title: `Obiettivo senza modifiche recenti: ${goal.title}`,
      facts: [`Ultima modifica alle sue missioni il ${goal.last.toISOString().slice(0, 10)}.`], refs: [], suggestion: null });
  }
  const todayBlocks = week.blocks.filter((b) => (b.date ?? (b.startsAt ? romeToday(new Date(b.startsAt)) : "")) === today && b.status === "PLANNED");
  if (todayBlocks.length) situations.push({ key: `sessions:${today}`, kind: "sessions_today", severity: "info", title: `${todayBlocks.length} sessioni pianificate oggi`, facts: todayBlocks.slice(0, 8).map((b) => `${b.taskTitle}${b.startsAt ? ` alle ${new Intl.DateTimeFormat("it-IT", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Rome" }).format(new Date(b.startsAt))}` : ""}`), refs: [], suggestion: null });
  const free = await availableMinutes(db, today, plusDay(today, 1), now.getTime());
  situations.push({ key: `availability:${today}:${free ?? "none"}`, kind: "availability", severity: "info", title: free === null ? "Nessuna disponibilità dichiarata oggi" : `${free} minuti liberi nelle fasce dichiarate di oggi`, facts: free === null ? ["Un giorno senza fasce dichiarate non è considerato libero."] : [], refs: [], suggestion: null });
  for (let day = today; day < plusDay(today, 7); day = plusDay(day, 1)) {
    const context = await planContext(db, day, plusDay(day, 1));
    const declared = context.routine.filter((entry) => entry.kind === "AVAILABLE").reduce((sum, entry) => sum + (Date.parse(entry.end) - Date.parse(entry.start)) / 60000, 0);
    const dayStart = Date.parse(romeOccurrenceInstant(day, "00:00")); const dayEnd = Date.parse(romeOccurrenceInstant(plusDay(day, 1), "00:00"));
    const planned = context.calendar.blocks.filter((b) => b.startsAt && b.endsAt && b.status === "PLANNED").reduce((sum, b) => sum + Math.max(0, Math.min(dayEnd, +new Date(b.endsAt)) - Math.max(dayStart, +new Date(b.startsAt))) / 60000, 0);
    if (declared > 0 && planned > declared) {
      situations.push({ key: `overload:${day}:${Math.round(planned)}`, kind: "overload", severity: "attention", title: `Carico pianificato oltre la disponibilità il ${day}`, facts: [`${Math.round(planned)} minuti di sessioni su ${Math.round(declared)} disponibili dichiarati.`], refs: [], suggestion: { label: "Apri il calendario", action: "open-calendar" } });
    }
  }
  if (includeHidden) return situations;
  const hidden = await states(db, environment);
  return situations.filter((situation) => {
    const state = hidden.get(situation.key);
    return !state || (state.status === "snoozed" && state.until && state.until.getTime() <= now.getTime());
  });
}

export async function dailyBriefing(db: Db, environment: AiEnvironment, day: string, now = new Date()): Promise<DailyBriefing> {
  const calendar = await calendarRows(db, day, plusDay(day, 1), null);
  const deadlines = (await calendarRows(db, day, plusDay(day, 2), null)).deadlines.filter((d) => !["COMPLETED", "CANCELLED"].includes(d.status));
  const overdue = (await listTasks(db, { view: "overdue", limit: 20, order: "data" })).map((t) => ({ taskId: t.id, title: t.title, dueOn: t.dueOn, dueAt: t.dueAt ? new Date(t.dueAt).toISOString() : null }));
  const week = await calendarRows(db, mondayOf(day), plusDay(mondayOf(day), 7), null);
  const facts = {
    date: day,
    sessions: calendar.blocks.map((b) => ({ id: b.id, taskId: b.taskId, title: b.taskTitle, startsAt: b.startsAt ? new Date(b.startsAt).toISOString() : null, endsAt: b.endsAt ? new Date(b.endsAt).toISOString() : null, date: b.date, flexibility: b.flexibility })),
    events: calendar.events.map((e) => ({ id: e.id, title: e.title, startsAt: e.startsAt ? new Date(e.startsAt).toISOString() : null, endsAt: e.endsAt ? new Date(e.endsAt).toISOString() : null, allDay: e.allDay, occupancy: e.occupancy })),
    deadlines: deadlines.map((d) => ({ taskId: d.id, title: d.title, dueOn: d.dueOn, dueAt: d.dueAt ? new Date(d.dueAt).toISOString() : null, status: d.status })),
    overdue,
    conflicts: calendar.conflicts,
    frequencies: week.frequencies.map((f) => ({ taskId: f.taskId, title: f.title, required: f.required, completed: f.completed, planned: f.planned, unplanned: f.unplanned })),
    availableMinutes: await availableMinutes(db, day, plusDay(day, 1), day === romeToday(now) ? now.getTime() : 0),
    occupiedMinutes: calendar.occupiedMinutes,
  };
  const situations = day === romeToday(now) ? await detectSituations(db, environment, now) : [];
  const factsHash = createHash("sha256").update(JSON.stringify(facts)).digest("hex");
  return {
    ...facts, timezone: "Europe/Rome", generatedAt: now.toISOString(), factsHash, situations,
    limitations: [
      "Calcolo locale deterministico: nessuna richiesta AI.",
      "Minuti liberi calcolati solo dentro le fasce di disponibilità dichiarate.",
      ...(facts.availableMinutes === null ? ["Nessuna fascia di disponibilità dichiarata per il giorno."] : []),
    ],
  };
}

export async function weeklySummary(db: Db, weekStart: string): Promise<WeeklySummary> {
  const weekEnd = plusDay(weekStart, 7);
  const from = romeOccurrenceInstant(weekStart, "00:00"); const to = romeOccurrenceInstant(weekEnd, "00:00");
  const completed = await db.query<{ id: string; title: string; at: Date }>(`select id,title,completed_at as at from the_plan.tasks
    where deleted_at is null and status='COMPLETED' and completed_at >= $1 and completed_at < $2 order by completed_at limit 200`, [from, to]);
  const active = await db.query<{ n: number }>("select count(*)::int as n from the_plan.tasks where deleted_at is null and status not in ('COMPLETED','CANCELLED')");
  const createdCount = await db.query<{ n: number }>("select count(*)::int as n from the_plan.tasks where deleted_at is null and created_at >= $1 and created_at < $2", [from, to]);
  const sessions = await db.query<{ status: string; n: number }>(`select status,count(*)::int as n from the_plan.schedule_blocks b
    where (b.starts_at >= $1 and b.starts_at < $2) or (b.scheduled_date >= $3::date and b.scheduled_date < $4::date) group by status`, [from, to, weekStart, weekEnd]);
  const byArea = await db.query<{ area: string | null; minutes: number }>(`select t.area_id as area, sum(extract(epoch from (least(b.ends_at,$2::timestamptz)-greatest(b.starts_at,$1::timestamptz)))/60)::float8 as minutes
    from the_plan.schedule_blocks b join the_plan.tasks t on t.id=b.task_id where b.status<>'CANCELLED' and b.starts_at is not null and b.ends_at is not null
    and b.starts_at < $2 and b.ends_at > $1 group by t.area_id`, [from, to]);
  const actual = await db.query<{ total: number | null; n: number }>(`select sum(actual_minutes)::int as total,count(actual_minutes)::int as n from the_plan.tasks
    where id=any($1::uuid[])`, [completed.rows.map((row) => row.id)]);
  const calendar = await calendarRows(db, weekStart, weekEnd, null);
  const goals = await db.query<{ id: string; title: string; done: number; active: number }>(`select g.id,g.title,
    count(*) filter (where t.status='COMPLETED' and t.completed_at >= $1 and t.completed_at < $2)::int as done,
    count(*) filter (where t.status not in ('COMPLETED','CANCELLED'))::int as active
    from the_plan.goals g join the_plan.tasks t on t.goal_id=g.id and t.deleted_at is null where g.archived_at is null group by g.id,g.title
    having count(*) filter (where t.status='COMPLETED' and t.completed_at >= $1 and t.completed_at < $2) > 0 or count(*) filter (where t.status not in ('COMPLETED','CANCELLED')) > 0
    order by g.title limit 30`, [from, to]);
  const count = (status: string) => sessions.rows.find((row) => row.status === status)?.n ?? 0;
  return {
    weekStart, weekEnd,
    completed: completed.rows.map((row) => ({ taskId: row.id, title: row.title, completedAt: row.at.toISOString() })),
    activeCount: active.rows[0]!.n, createdCount: createdCount.rows[0]!.n,
    sessions: { planned: count("PLANNED"), completed: count("COMPLETED"), cancelled: count("CANCELLED") },
    plannedMinutesByArea: Object.fromEntries(byArea.rows.map((row) => [row.area ?? "senza-area", Math.round(row.minutes)])),
    recordedActualMinutes: actual.rows[0]!.n > 0 ? actual.rows[0]!.total : null,
    frequencies: calendar.frequencies.map((f) => ({ taskId: f.taskId, title: f.title, required: f.required, completed: f.completed })),
    conflicts: calendar.conflicts.length,
    goals: goals.rows.map((row) => ({ goalId: row.id, title: row.title, completedInWeek: row.done, active: row.active })),
    limitations: [
      "Il tempo pianificato (sessioni con orario) non è tempo effettivamente svolto.",
      "Il tempo effettivo è riportato solo se registrato nelle missioni completate.",
      "Calcolo locale deterministico: nessuna richiesta AI, nessuna valutazione personale.",
    ],
  };
}

export async function setSuggestionState(db: Db, environment: AiEnvironment, key: string, body: unknown) {
  if (typeof key !== "string" || !/^[a-z_]+:[A-Za-z0-9:._+-]{1,200}$/u.test(key)) throw new AiError("invalid_key", "Chiave del suggerimento non valida.", { httpStatus: 400 });
  const value = body as { status?: unknown; until?: unknown } | null;
  if (!value || (value.status !== "dismissed" && value.status !== "snoozed")) throw new AiError("invalid_state", "Stato: dismissed oppure snoozed.", { httpStatus: 400 });
  let until: string | null = null;
  if (value.status === "snoozed") {
    if (typeof value.until !== "string" || !Number.isFinite(Date.parse(value.until)) || Date.parse(value.until) <= Date.now() || Date.parse(value.until) > Date.now() + 90 * 86400000) {
      throw new AiError("invalid_state", "Indica fino a quando sospendere (entro 90 giorni).", { httpStatus: 400 });
    }
    until = new Date(value.until).toISOString();
  }
  await db.query(`insert into the_plan.ai_suggestion_states(environment,key,status,until) values ($1,$2,$3,$4)
    on conflict (environment,key) do update set status=excluded.status,until=excluded.until,updated_at=now()`, [environment, key, value.status, until]);
  return { key, status: value.status, until } satisfies SuggestionState;
}

export async function clearSuggestionState(db: Db, environment: AiEnvironment, key: string) {
  await db.query("delete from the_plan.ai_suggestion_states where environment=$1 and key=$2", [environment, key]);
}
