import type { AcademyAnalytics, AcademyOverview, AcademyPlanner } from "@the-plan/contracts/world-academy";
import type { Queryable } from "../../mission/db.js";
import { calendarRows } from "../../mission/temporalStore.js";
import { addDays, dateValue, invalid, romeToday } from "./common.js";
import { listOccurrences } from "./timetable.js";
import { listSessions, liveSession } from "./sessions.js";
import { listSubjects, profile } from "./subjects.js";

/**
 * Sprint 07 · Overviews built only from recorded data. Every figure says what it counts; planned, recorded, self-assessed,
 * verified and missing values are kept apart. No preparation score, no ranking of hours as quality.
 */
const sittingView = `x.id,x.exam_id as "examId",x.on_date::text as "onDate",x.starts_at as "startsAt",x.ends_at as "endsAt",x.certainty,x.mode,x.location,
  x.booking_deadline::text as "bookingDeadline",x.status,x.booking,x.calendar_event_id as "calendarEventId",x.prep_task_id as "prepTaskId",x.notes,x.version,
  e.title as "examTitle",e.subject_id as "subjectId",s.title as "subjectTitle"`;

async function upcomingSittings(db: Queryable, from: string, to: string | null, limit: number | null) {
  return (await db.query(`select ${sittingView} from the_plan.academy_exam_sittings x join the_plan.academy_exams e on e.id=x.exam_id join the_plan.academy_subjects s on s.id=e.subject_id
    where e.archived_at is null and x.status<>'cancelled' and x.on_date >= $1::date and ($2::date is null or x.on_date <= $2::date) order by x.on_date limit $3`, [from, to, limit])).rows;
}

export async function overview(db: Queryable): Promise<AcademyOverview> {
  const today = romeToday();
  const monday = addDays(today, 1 - (new Date(`${today}T12:00:00Z`).getUTCDay() || 7));
  const subjects = await listSubjects(db, "active");
  const week = (await db.query<{ planned: number; completed: number }>(`select count(*) filter (where status='planned')::int as planned,count(*) filter (where status='completed')::int as completed
    from the_plan.academy_study_sessions where coalesce((started_at at time zone 'Europe/Rome')::date,(planned_start at time zone 'Europe/Rome')::date,planned_date) between $1::date and $2::date`, [monday, addDays(monday, 6)])).rows[0]!;
  const pages = (await db.query<{ n: number }>("select count(*)::int as n from the_plan.academy_pages where archived_at is null")).rows[0]!.n;
  return {
    profile: await profile(db), subjects, activeSubjects: subjects.filter((s) => s.status === "active").length,
    upcomingSittings: await upcomingSittings(db, today, null, 5), weekSessions: week,
    recentPages: (await db.query(`select id,subject_id as "subjectId",title,updated_at as "updatedAt" from the_plan.academy_pages where archived_at is null
      and subject_id=any($1::uuid[]) order by updated_at desc limit 5`, [subjects.map((s) => s.id)])).rows,
    dueFlashcards: (await db.query<{ n: number }>("select count(*)::int as n from the_plan.academy_flashcards where archived_at is null and spaced and not suspended and due_on <= $1", [today])).rows[0]!.n,
    liveSession: await liveSession(db),
    // The paper block grows with the knowledge really written: chapters and pages, never a fixed decoration.
    book: { chapters: subjects.length, pages, leaves: 8 + subjects.length * 2 + pages },
  };
}

/** Study data only. The Academy tool must not read mission deadlines via the calendar. */
export async function studySchedule(db: Queryable, rawFrom: unknown, rawTo: unknown) {
  const from = dateValue(rawFrom ?? romeToday());
  const to = dateValue(rawTo ?? addDays(from, 6));
  if (to < from || (Date.parse(to) - Date.parse(from)) / 86_400_000 > 92) invalid("Il planner mostra al massimo tre mesi.");
  const sessions = await listSessions(db, { from, to });
  const lessons = await listOccurrences(db, from, to, null);
  const today = romeToday();
  const due = (await db.query(`select f.subject_id as "subjectId",s.title as "subjectTitle",count(*)::int as count from the_plan.academy_flashcards f join the_plan.academy_subjects s on s.id=f.subject_id
    where f.archived_at is null and s.archived_at is null and f.spaced and not f.suspended and f.due_on <= $1 group by 1,2 order by 2`, [to < today ? today : to])).rows;
  const idle = (await db.query(`select s.id,s.title from the_plan.academy_subjects s where s.archived_at is null and s.status='active' and not exists(
    select 1 from the_plan.academy_study_sessions x where x.subject_id=s.id and x.status in ('planned','running','paused','completed')
    and coalesce((x.started_at at time zone 'Europe/Rome')::date,(x.planned_start at time zone 'Europe/Rome')::date,x.planned_date) between $1::date - 14 and $2::date) order by s.position`, [from, to])).rows;
  const minutes = {
    planned: sessions.filter((s) => s.status !== "cancelled").reduce((n, s) => n + (s.plannedMinutes ?? 0), 0),
    recorded: Math.round(sessions.reduce((n, s) => n + (s.timer ? s.activeSeconds : 0), 0) / 60),
  };
  return { from, to, sessions, lessons, sittings: await upcomingSittings(db, from, to, null), dueFlashcards: due, subjectsWithoutSessions: idle, minutes };
}

export async function planner(db: Queryable, rawFrom: unknown, rawTo: unknown): Promise<AcademyPlanner> {
  const schedule = await studySchedule(db, rawFrom, rawTo);
  const { from, to } = schedule;
  const calendar = await calendarRows(db, from, addDays(to, 1), "universita");
  // Temporal Command already resolves all area memberships and the Rome-local date range.
  const deadlines = calendar.deadlines.filter((row) => row.status !== "COMPLETED");
  const topics = deadlines.length ? (await db.query<{ id: string; topic_id: string }>(
    "select id,topic_id from the_plan.tasks where id=any($1::uuid[]) and topic_id is not null",
    [deadlines.map((row) => row.id)],
  )).rows : [];
  const topicIds = new Map(topics.map((row) => [row.id, row.topic_id]));
  const missions = deadlines.map(({ id, title, status, dueOn, dueAt }) => ({
    id, title, status, dueOn: dueOn ?? romeToday(new Date(dueAt)), topicId: topicIds.get(id) ?? null,
  }));
  return { ...schedule, missions, conflicts: calendar.conflicts };
}

export async function analytics(db: Queryable, rawFrom: unknown, rawTo: unknown, subjectId: string | null): Promise<AcademyAnalytics> {
  const to = dateValue(rawTo ?? romeToday());
  const from = dateValue(rawFrom ?? addDays(to, -29));
  if (to < from || (Date.parse(to) - Date.parse(from)) / 86_400_000 > 730) invalid("Periodo massimo due anni.");
  const args = [from, to, subjectId];
  const sessionDay = "coalesce((x.started_at at time zone 'Europe/Rome')::date,(x.planned_start at time zone 'Europe/Rome')::date,x.planned_date)";
  const s = (await db.query(`select count(*) filter (where status='completed')::int as completed,count(*) filter (where status='abandoned')::int as abandoned,
    count(*) filter (where status='planned')::int as "plannedOnly",coalesce(sum(active_seconds) filter (where status in ('completed','abandoned') and timer),0)::int as "activeSeconds",
    coalesce(sum(paused_seconds) filter (where status in ('completed','abandoned')),0)::int as "pausedSeconds",coalesce(sum(planned_minutes) filter (where status<>'cancelled'),0)::int as "plannedMinutes"
    from the_plan.academy_study_sessions x where ${sessionDay} between $1::date and $2::date and ($3::uuid is null or subject_id=$3)`, args)).rows[0];
  const byDay = (await db.query(`select (x.started_at at time zone 'Europe/Rome')::date::text as day,sum(case when timer then active_seconds else 0 end)::int as "activeSeconds",count(*)::int as sessions
    from the_plan.academy_study_sessions x where x.status in ('completed','abandoned') and (x.started_at at time zone 'Europe/Rome')::date between $1::date and $2::date and ($3::uuid is null or subject_id=$3) group by 1 order by 1`, args)).rows;
  const bySubject = (await db.query(`select x.subject_id as "subjectId",coalesce(s.title,'Studio libero') as title,sum(case when timer then active_seconds else 0 end)::int as "activeSeconds",count(*)::int as sessions
    from the_plan.academy_study_sessions x left join the_plan.academy_subjects s on s.id=x.subject_id where x.status in ('completed','abandoned')
    and (x.started_at at time zone 'Europe/Rome')::date between $1::date and $2::date and ($3::uuid is null or x.subject_id=$3) group by 1,2 order by 3 desc`, args)).rows;
  const topicRows = (await db.query<{ state: string | null; n: number }>(`select a.learning_state as state,count(*)::int as n from the_plan.academy_topics a join the_plan.topics t on t.id=a.topic_id
    where t.archived_at is null and ($3::uuid is null or a.subject_id=$3) and ($1::date is not null and $2::date is not null) group by 1`, args)).rows;
  const studied = (await db.query<{ n: number }>(`select count(distinct topic_id)::int as n from the_plan.academy_study_sessions x where topic_id is not null and x.status in ('completed','abandoned')
    and (x.started_at at time zone 'Europe/Rome')::date between $1::date and $2::date and ($3::uuid is null or subject_id=$3)`, args)).rows[0]!.n;
  const ex = (await db.query<{ outcome: string; source: string; n: number }>(`select a.outcome,a.evaluation_source as source,count(*)::int as n from the_plan.academy_exercise_attempts a
    join the_plan.academy_exercises e on e.id=a.exercise_id where (a.attempted_at at time zone 'Europe/Rome')::date between $1::date and $2::date and ($3::uuid is null or e.subject_id=$3) group by 1,2`, args)).rows;
  const errors = (await db.query<{ status: string; n: number }>(`select status,count(*)::int as n from the_plan.academy_errors where ($3::uuid is null or subject_id=$3) and ($1::date is not null and $2::date is not null) group by 1`, args)).rows;
  const reviews = (await db.query<{ grade: string; n: number }>(`select r.grade,count(*)::int as n from the_plan.academy_reviews r join the_plan.academy_flashcards f on f.id=r.flashcard_id
    where r.kind='review' and r.reviewed_on between $1::date and $2::date and ($3::uuid is null or f.subject_id=$3) group by 1`, args)).rows;
  const cards = (await db.query<{ n: number }>(`select count(*)::int as n from the_plan.academy_flashcards where archived_at is null and ($3::uuid is null or subject_id=$3) and ($1::date is not null and $2::date is not null)`, args)).rows[0]!.n;
  const attempts = (await db.query(`select e.title as "examTitle",a.outcome,a.grade,a.honors,a.attempted_on::text as "on",a.source,coalesce(e.credits,s.credits) as credits
    from the_plan.academy_exam_attempts a join the_plan.academy_exams e on e.id=a.exam_id join the_plan.academy_subjects s on s.id=e.subject_id
    where a.attempted_on between $1::date and $2::date and ($3::uuid is null or e.subject_id=$3) order by a.attempted_on`, args)).rows;
  const count = <T extends { n: number }>(rows: T[], key: keyof T) => Object.fromEntries(rows.map((r) => [String(r[key] ?? "none"), r.n]));
  const sum = (rows: { n: number; outcome?: string; source?: string }[], key: "outcome" | "source") => rows.reduce<Record<string, number>>((m, r) => ({ ...m, [r[key]!]: (m[r[key]!] ?? 0) + r.n }), {});
  const passed = attempts.filter((a) => a.outcome === "passed");
  return {
    from, to, subjectId, sessions: s, byDay, bySubject,
    topics: { studied, withState: count(topicRows, "state"), total: topicRows.reduce((n, r) => n + r.n, 0) },
    exercises: { attempts: ex.reduce((n, r) => n + r.n, 0), byOutcome: sum(ex, "outcome"), bySource: sum(ex, "source") },
    errors: { open: errors.find((e) => e.status === "open")?.n ?? 0, reviewing: errors.find((e) => e.status === "reviewing")?.n ?? 0, resolved: errors.find((e) => e.status === "resolved")?.n ?? 0 },
    flashcards: { reviews: reviews.reduce((n, r) => n + r.n, 0), byGrade: count(reviews, "grade"), cards },
    exams: { attempts: attempts.length, passed: passed.length, creditsPassed: passed.reduce((n, a) => n + (a.credits ?? 0), 0), grades: passed.map(({ examTitle, grade, honors, on, source }) => ({ examTitle, grade, honors, on, source })) },
    notes: [
      "Tempo registrato: secondi di timer attivo delle sessioni concluse o interrotte; le sessioni senza timer contano come sessioni ma non come tempo.",
      "Pianificato: minuti previsti delle sessioni non annullate. Non è tempo studiato.",
      "Stati degli argomenti: autovalutazioni attuali, non valutazioni ufficiali.",
      "Esercizi: esiti per fonte della valutazione (deterministica, autovalutazione, correzione manuale, nessuna).",
      "Esami: esiti registrati in THE ACADEMY; «ufficiale» solo se l’hai indicato come verbalizzato.",
    ],
  };
}
