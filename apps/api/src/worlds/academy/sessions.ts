import type { AcademyStudySession } from "@the-plan/contracts/world-academy";
import { MissionError, type Queryable } from "../../mission/db.js";
import { cancelEvent, createEvent, updateEvent } from "./calendar.js";
import {
  type Actor, assertExists, assertSubject, assertTopic, bool, changes, choice, expected, history, insertRow, invalid, lockRow, objectValue, optDate, optInstant, optInt, optUuid, text, updateRow, uuidValue,
} from "./common.js";

/**
 * Sprint 07 · Study sessions (planner and Live Study). The plan (calendar event, planned start and minutes) and what really happened
 * (started, active and paused seconds, end, outcome) are separate fields. Time is accumulated by the server from `now()`, so the
 * timer survives reloads and device changes. A session is never "done" because its time has passed: only the owner completes it.
 */
export const sessionKinds = ["study", "review", "exercises", "reading", "exam_prep", "other"] as const;
const origins = ["planner", "subject", "topic", "page", "spontaneous", "exam", "agent"] as const;

const columns = `x.id,x.subject_id as "subjectId",s.title as "subjectTitle",x.topic_id as "topicId",t.title as "topicTitle",x.page_id as "pageId",x.sitting_id as "sittingId",x.task_id as "taskId",
  x.kind,x.goal,x.planned_start as "plannedStart",x.planned_date::text as "plannedDate",x.planned_minutes as "plannedMinutes",x.calendar_event_id as "calendarEventId",x.status,
  x.started_at as "startedAt",x.running_since as "runningSince",x.paused_since as "pausedSince",
  x.active_seconds + case when x.running_since is not null then floor(extract(epoch from now()-x.running_since))::int else 0 end as "activeSeconds",
  x.paused_seconds + case when x.paused_since is not null then floor(extract(epoch from now()-x.paused_since))::int else 0 end as "pausedSeconds",
  x.timer,x.ended_at as "endedAt",x.outcome,x.notes,x.doubts,x.next_steps as "nextSteps",x.materials,x.origin,x.actor,x.version,now() as "serverNow"`;
const from = `from the_plan.academy_study_sessions x left join the_plan.academy_subjects s on s.id=x.subject_id left join the_plan.topics t on t.id=x.topic_id`;

export async function sessionDetail(db: Queryable, id: string): Promise<AcademyStudySession> {
  const row = (await db.query(`select ${columns} ${from} where x.id=$1`, [uuidValue(id)])).rows[0];
  if (!row) throw new MissionError(404, "Sessione non trovata.");
  return row;
}

export async function liveSession(db: Queryable): Promise<AcademyStudySession | null> {
  return (await db.query(`select ${columns} ${from} where x.status in ('running','paused') limit 1`)).rows[0] ?? null;
}

/** Sessions planned in, or really started in, the civil period [from, to] (Europe/Rome). */
export async function listSessions(db: Queryable, f: { from?: string | null; to?: string | null; status?: string | null; subjectId?: string | null; limit?: number }): Promise<AcademyStudySession[]> {
  return (await db.query(`select ${columns} ${from} where ($3::text is null or x.status=$3) and ($4::uuid is null or x.subject_id=$4)
    and ($1::date is null or coalesce((x.started_at at time zone 'Europe/Rome')::date,(x.planned_start at time zone 'Europe/Rome')::date,x.planned_date,(x.created_at at time zone 'Europe/Rome')::date) >= $1::date)
    and ($2::date is null or coalesce((x.started_at at time zone 'Europe/Rome')::date,(x.planned_start at time zone 'Europe/Rome')::date,x.planned_date,(x.created_at at time zone 'Europe/Rome')::date) <= $2::date)
    order by coalesce(x.started_at,x.planned_start,x.planned_date::timestamptz,x.created_at) limit $5`, [f.from ?? null, f.to ?? null, f.status ?? null, f.subjectId ?? null, f.limit ?? 300])).rows;
}

interface Materials { kind: string; id: string; title: string }
function materials(raw: unknown): Materials[] {
  if (!Array.isArray(raw) || raw.length > 20) invalid("Materiali non validi (massimo 20).");
  return raw.map((m) => { const o = objectValue(m); return { kind: choice(o.kind, ["page", "resource", "exercise", "topic"] as const, "tipo di materiale"), id: uuidValue(o.id), title: text(o.title, "titolo", 200) }; });
}

async function eventTitle(db: Queryable, subjectId: string | null, topicId: string | null, goal: string) {
  const s = subjectId ? (await db.query<{ title: string }>("select title from the_plan.academy_subjects where id=$1", [subjectId])).rows[0]?.title : null;
  const t = topicId ? (await db.query<{ title: string }>("select title from the_plan.topics where id=$1", [topicId])).rows[0]?.title : null;
  return `Studio · ${[s, t].filter(Boolean).join(" — ") || goal || "sessione libera"}`.slice(0, 200);
}

export async function createSession(db: Queryable, raw: unknown, actor: Actor = "owner") {
  const b = objectValue(raw);
  const set = changes(b, {
    subjectId: ["subject_id", optUuid], topicId: ["topic_id", optUuid], pageId: ["page_id", optUuid], sittingId: ["sitting_id", optUuid], taskId: ["task_id", optUuid],
    kind: ["kind", (v) => choice(v, sessionKinds, "tipo di sessione")], goal: ["goal", (v) => text(v, "obiettivo", 500)],
    plannedStart: ["planned_start", optInstant], plannedDate: ["planned_date", optDate], plannedMinutes: ["planned_minutes", (v) => optInt(v, "durata prevista", 1, 1440)],
    origin: ["origin", (v) => choice(v, origins, "origine")], timer: ["timer", (v) => bool(v, "timer")], materials: ["materials", materials],
  }, ["calendar", "start"]);
  if (set.planned_start && set.planned_date) invalid("Indica un orario oppure soltanto un giorno.");
  const subjectId = (set.subject_id as string | null) ?? (set.topic_id ? await assertTopic(db, set.topic_id as string) : null);
  if (subjectId) await assertSubject(db, subjectId);
  if (set.topic_id) await assertTopic(db, set.topic_id as string, subjectId);
  await assertExists(db, "academy_pages", (set.page_id as string | null) ?? null, "L’appunto");
  await assertExists(db, "academy_exam_sittings", (set.sitting_id as string | null) ?? null, "L’appello");
  await assertExists(db, "tasks", (set.task_id as string | null) ?? null, "La missione", "and deleted_at is null");
  const start = b.start === true;
  if (start && (await liveSession(db))) throw new MissionError(409, "C’è già una sessione di studio in corso: concludila o mettila in pausa prima di iniziarne un’altra.", { code: "LIVE", current: await liveSession(db) });
  const row = await insertRow(db, "academy_study_sessions", {
    ...set, subject_id: subjectId, actor, origin: set.origin ?? (actor === "agent" ? "agent" : set.planned_start || set.planned_date ? "planner" : "spontaneous"),
    ...(start ? { status: "running", started_at: new Date().toISOString(), running_since: set.timer === false ? null : new Date().toISOString() } : {}),
  });
  if (!start && b.calendar !== false && (set.planned_start || set.planned_date)) {
    const minutes = (set.planned_minutes as number | null) ?? 60;
    const title = await eventTitle(db, subjectId, (set.topic_id as string | null) ?? null, (set.goal as string) ?? "");
    const eventId = await createEvent(db, {
      title, notes: [set.goal && `Obiettivo: ${set.goal}`, "THE ACADEMY · Study Planner"].filter(Boolean).join("\n"), taskId: (set.task_id as string | null) ?? null,
      ...(set.planned_start ? { startsAt: set.planned_start as string, endsAt: new Date(Date.parse(set.planned_start as string) + minutes * 60_000).toISOString() } : { date: set.planned_date as string }),
      occupancy: "BUSY", flexibility: "FLEXIBLE",
    });
    await db.query("update the_plan.academy_study_sessions set calendar_event_id=$2 where id=$1", [row.id, eventId]);
  }
  await history(db, "session", row.id, "CREATED", actor, null, { start, planned: set.planned_start ?? set.planned_date ?? null });
  return row.id;
}

/** Edits the plan of a session that has not started (move, change duration or goal); the history of started sessions is never rewritten. */
export async function updatePlan(db: Queryable, id: string, raw: unknown) {
  const before = await lockRow<{ status: string; calendar_event_id: string | null; planned_minutes: number | null; subject_id: string | null; topic_id: string | null; goal: string }>(db, "academy_study_sessions", uuidValue(id), expected(raw), "Sessione");
  const set = changes(raw, {
    plannedStart: ["planned_start", optInstant], plannedDate: ["planned_date", optDate], plannedMinutes: ["planned_minutes", (v) => optInt(v, "durata prevista", 1, 1440)],
    goal: ["goal", (v) => text(v, "obiettivo", 500)], kind: ["kind", (v) => choice(v, sessionKinds, "tipo di sessione")], topicId: ["topic_id", optUuid], materials: ["materials", materials],
    status: ["status", (v) => choice(v, ["planned", "cancelled"] as const, "stato")],
  });
  if (before.status !== "planned") throw new MissionError(400, "La sessione è già iniziata: il piano non si modifica più, puoi aggiornare note e risultato.");
  if (set.topic_id) await assertTopic(db, set.topic_id as string, before.subject_id);
  if ("planned_start" in set && set.planned_start) set.planned_date = null;
  if ("planned_date" in set && set.planned_date) set.planned_start = null;
  await updateRow(db, "academy_study_sessions", id, set);
  const after = (await db.query<{ planned_start: string | null; planned_date: string | null; planned_minutes: number | null; status: string; goal: string; topic_id: string | null }>(
    "select to_json(planned_start)#>>'{}' as planned_start,planned_date::text as planned_date,planned_minutes,status,goal,topic_id from the_plan.academy_study_sessions where id=$1", [id])).rows[0]!;
  if (after.status === "cancelled") await cancelEvent(db, before.calendar_event_id);
  else if (before.calendar_event_id && (after.planned_start || after.planned_date)) {
    const minutes = after.planned_minutes ?? 60;
    await updateEvent(db, before.calendar_event_id, {
      title: await eventTitle(db, before.subject_id, after.topic_id, after.goal), status: "PLANNED",
      ...(after.planned_start ? { startsAt: after.planned_start, endsAt: new Date(Date.parse(after.planned_start) + minutes * 60_000).toISOString() } : { date: after.planned_date }),
    });
  } else if (!before.calendar_event_id && (after.planned_start || after.planned_date)) {
    const minutes = after.planned_minutes ?? 60;
    const eventId = await createEvent(db, { title: await eventTitle(db, before.subject_id, after.topic_id, after.goal), occupancy: "BUSY", flexibility: "FLEXIBLE",
      ...(after.planned_start ? { startsAt: after.planned_start, endsAt: new Date(Date.parse(after.planned_start) + minutes * 60_000).toISOString() } : { date: after.planned_date }) });
    await db.query("update the_plan.academy_study_sessions set calendar_event_id=$2 where id=$1", [id, eventId]);
  }
  await history(db, "session", id, "PLAN_UPDATED", "owner", null, set);
}

/** Notes, doubts, outcome and next steps can be written during and after the session. */
export async function updateRecord(db: Queryable, id: string, raw: unknown) {
  const before = await lockRow<{ status: string }>(db, "academy_study_sessions", uuidValue(id), expected(raw), "Sessione");
  if (before.status === "planned" || before.status === "cancelled") throw new MissionError(400, "La sessione non è ancora iniziata.");
  const set = changes(raw, {
    notes: ["notes", (v) => text(v, "appunti rapidi", 20000)], doubts: ["doubts", (v) => text(v, "dubbi", 8000)], outcome: ["outcome", (v) => text(v, "risultato", 8000)],
    nextSteps: ["next_steps", (v) => text(v, "passi successivi", 4000)], materials: ["materials", materials], goal: ["goal", (v) => text(v, "obiettivo", 500)],
  });
  await updateRow(db, "academy_study_sessions", id, set);
}

const actions = ["start", "pause", "resume", "complete", "abandon"] as const;
/** Timer transitions computed by PostgreSQL (`now()`), never by the client clock. */
export async function transition(db: Queryable, id: string, raw: unknown) {
  const body = objectValue(raw);
  const action = choice(body.action, actions, "azione");
  const s = await lockRow<{ status: string; timer: boolean; calendar_event_id: string | null }>(db, "academy_study_sessions", uuidValue(id), expected(raw), "Sessione");
  const allowed: Record<string, string[]> = { start: ["planned"], pause: ["running"], resume: ["paused"], complete: ["running", "paused"], abandon: ["running", "paused"] };
  if (!allowed[action]!.includes(s.status)) throw new MissionError(400, `Azione non disponibile per una sessione «${s.status}».`);
  if (action === "start") {
    const live = await liveSession(db);
    if (live) throw new MissionError(409, "C’è già una sessione di studio in corso.", { code: "LIVE", current: live });
    await db.query(`update the_plan.academy_study_sessions set status='running',started_at=now(),running_since=case when timer then now() end,version=version+1 where id=$1`, [id]);
  } else if (action === "pause") {
    await db.query(`update the_plan.academy_study_sessions set status='paused',active_seconds=active_seconds+coalesce(floor(extract(epoch from now()-running_since))::int,0),
      running_since=null,paused_since=now(),version=version+1 where id=$1`, [id]);
  } else if (action === "resume") {
    await db.query(`update the_plan.academy_study_sessions set status='running',paused_seconds=paused_seconds+coalesce(floor(extract(epoch from now()-paused_since))::int,0),
      paused_since=null,running_since=case when timer then now() end,version=version+1 where id=$1`, [id]);
  } else {
    const fields = changes(Object.fromEntries(Object.entries(body).filter(([k]) => ["outcome", "notes", "doubts", "nextSteps"].includes(k))), {
      outcome: ["outcome", (v) => text(v, "risultato", 8000)], notes: ["notes", (v) => text(v, "appunti rapidi", 20000)], doubts: ["doubts", (v) => text(v, "dubbi", 8000)], nextSteps: ["next_steps", (v) => text(v, "passi successivi", 4000)],
    });
    await db.query(`update the_plan.academy_study_sessions set status=$2,ended_at=now(),
      active_seconds=active_seconds+coalesce(floor(extract(epoch from now()-running_since))::int,0),paused_seconds=paused_seconds+coalesce(floor(extract(epoch from now()-paused_since))::int,0),
      running_since=null,paused_since=null,version=version+1 where id=$1`, [id, action === "complete" ? "completed" : "abandoned"]);
    if (Object.keys(fields).length) await updateRow(db, "academy_study_sessions", id, fields);
    if (action === "complete" && s.calendar_event_id) await updateEvent(db, s.calendar_event_id, { status: "COMPLETED" });
  }
  await history(db, "session", id, action.toUpperCase());
}
