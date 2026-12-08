import type { AcademyLessonOccurrence, AcademyLessonSeries } from "@the-plan/contracts/world-academy";
import { MissionError, type Queryable } from "../../mission/db.js";
import { cancelEvent, createEvent, romeInstant, updateEvent } from "./calendar.js";
import {
  addDays, assertExists, assertSubject, bool, choice, dateValue, expected, history, insertRow, instantValue, intValue, invalid, lockRow, objectValue, optUrl, optUuid, romeToday, text, updateRow, uuidValue, weekday, omit } from "./common.js";

/**
 * Sprint 07 · Course timetable. A series is a weekly slot valid in a date range (≤ 366 days); each occurrence is a canonical
 * calendar event, so the calendar distinguishes lessons from study and exams by title/notes and origin `academy`.
 * Changing the timetable from a date closes the series and opens a successor: past occurrences (and their attendance) are never rewritten.
 */
export const lessonKinds = ["lesson", "lab", "exercise_class", "office_hours", "seminar"] as const;
const kindLabel: Record<string, string> = { lesson: "Lezione", lab: "Laboratorio", exercise_class: "Esercitazione", office_hours: "Ricevimento", seminar: "Seminario" };
const time = (value: unknown, name: string) => {
  const t = text(value, name, 5, true);
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(t)) invalid(`Orario non valido per ${name} (HH:MM).`);
  return t;
};

interface SeriesInput {
  subjectId: string; kind: string; teacher: string; room: string; location: string; onlineUrl: string | null; weekday: number;
  startsTime: string; endsTime: string; validFrom: string; validTo: string; periodId: string | null; notes: string;
}

function parseSeries(raw: unknown, base?: Partial<SeriesInput>): SeriesInput {
  const b = { ...base, ...objectValue(raw) } as Record<string, unknown>;
  const s: SeriesInput = {
    subjectId: uuidValue(b.subjectId), kind: choice(b.kind ?? "lesson", lessonKinds, "tipo di lezione"), teacher: text(b.teacher, "docente", 160), room: text(b.room, "aula", 120),
    location: text(b.location, "sede", 200), onlineUrl: optUrl(b.onlineUrl), weekday: intValue(b.weekday, "giorno della settimana", 1, 7),
    startsTime: time(b.startsTime, "inizio"), endsTime: time(b.endsTime, "fine"), validFrom: dateValue(b.validFrom), validTo: dateValue(b.validTo),
    periodId: optUuid(b.periodId), notes: text(b.notes, "note", 2000),
  };
  if (s.endsTime <= s.startsTime) invalid("La lezione deve finire dopo l’inizio.");
  if (s.validTo < s.validFrom) invalid("Il periodo di validità termina prima di iniziare.");
  if ((Date.parse(s.validTo) - Date.parse(s.validFrom)) / 86_400_000 > 366) invalid("Il periodo di validità può durare al massimo un anno.");
  return s;
}

async function subjectTitle(db: Queryable, id: string) {
  return (await db.query<{ title: string }>("select title from the_plan.academy_subjects where id=$1", [id])).rows[0]?.title ?? "";
}

function eventFields(s: SeriesInput, title: string, date: string) {
  const notes = [s.room && `Aula ${s.room}`, s.location, s.teacher && `Docente: ${s.teacher}`, s.onlineUrl, "THE ACADEMY · orario delle lezioni"].filter(Boolean).join("\n");
  return { title: `${kindLabel[s.kind]} · ${title}`, notes, startsAt: romeInstant(date, s.startsTime), endsAt: romeInstant(date, s.endsTime), occupancy: "BUSY" as const, flexibility: "FIXED" as const };
}

/** Materialises the occurrences of a series from `from` (inclusive) as canonical events. */
async function generate(db: Queryable, seriesId: string, s: SeriesInput, from: string) {
  const title = await subjectTitle(db, s.subjectId);
  let date = from > s.validFrom ? from : s.validFrom;
  let count = 0;
  while (date <= s.validTo) {
    if (weekday(date) === s.weekday) {
      const exists = await db.query("select 1 from the_plan.academy_lesson_occurrences where series_id=$1 and on_date=$2", [seriesId, date]);
      if (!exists.rowCount) {
        const eventId = await createEvent(db, eventFields(s, title, date));
        await insertRow(db, "academy_lesson_occurrences", { series_id: seriesId, on_date: date, calendar_event_id: eventId });
        count++;
      }
    }
    date = addDays(date, 1);
  }
  return count;
}

const seriesColumns = `id,subject_id as "subjectId",kind,teacher,room,location,online_url as "onlineUrl",weekday,starts_time as "startsTime",ends_time as "endsTime",
  valid_from::text as "validFrom",valid_to::text as "validTo",period_id as "periodId",previous_id as "previousId",notes,status,version`;

export async function listSeries(db: Queryable, subjectId: string | null): Promise<AcademyLessonSeries[]> {
  return (await db.query(`select ${seriesColumns} from the_plan.academy_lesson_series where ($1::uuid is null or subject_id=$1) order by status,weekday,starts_time`, [subjectId])).rows;
}

async function readSeries(db: Queryable, id: string) {
  const row = (await db.query<AcademyLessonSeries>(`select ${seriesColumns} from the_plan.academy_lesson_series where id=$1`, [id])).rows[0];
  if (!row) throw new MissionError(404, "Lezione non trovata.");
  return row;
}

export async function createSeries(db: Queryable, raw: unknown) {
  const s = parseSeries(raw);
  await assertSubject(db, s.subjectId);
  await assertExists(db, "academy_periods", s.periodId, "Il periodo");
  const row = await insertRow(db, "academy_lesson_series", {
    subject_id: s.subjectId, kind: s.kind, teacher: s.teacher, room: s.room, location: s.location, online_url: s.onlineUrl, weekday: s.weekday,
    starts_time: s.startsTime, ends_time: s.endsTime, valid_from: s.validFrom, valid_to: s.validTo, period_id: s.periodId, notes: s.notes,
  });
  const occurrences = await generate(db, row.id, s, s.validFrom);
  await history(db, "lesson_series", row.id, "CREATED", "owner", null, { ...s, occurrences });
  return { id: row.id, occurrences };
}

/** Retires the occurrences from `from` on (never past ones, never those with a recorded attendance; moved ones only if asked). */
async function retireFrom(db: Queryable, seriesId: string, from: string, keepMoved: boolean) {
  const rows = (await db.query<{ id: string; calendar_event_id: string | null; status: string }>(`select id,calendar_event_id,status from the_plan.academy_lesson_occurrences
    where series_id=$1 and on_date>=$2 and attendance is null and status in ('scheduled','moved') for update`, [seriesId, from])).rows;
  let retired = 0; const kept: string[] = [];
  for (const o of rows) {
    if (o.status === "moved" && keepMoved) { kept.push(o.id); continue; }
    await cancelEvent(db, o.calendar_event_id);
    await db.query("update the_plan.academy_lesson_occurrences set status='retired',version=version+1 where id=$1", [o.id]);
    retired++;
  }
  return { retired, kept };
}

/**
 * Changes the timetable from `effectiveFrom` (today or later): the current series ends the day before, a successor carries the
 * new values. Moved single occurrences after that date are kept unless `keepMoved` is false.
 */
export async function changeSeries(db: Queryable, id: string, raw: unknown) {
  const body = objectValue(raw);
  await lockRow(db, "academy_lesson_series", uuidValue(id), expected(raw), "Lezione");
  const current = await readSeries(db, id);
  if (current.status !== "active") throw new MissionError(400, "Questa serie è già chiusa: modifica quella che la sostituisce.");
  const from = dateValue(body.effectiveFrom);
  if (from < romeToday()) invalid("Le modifiche valgono da oggi in poi: lo storico delle lezioni passate non si riscrive.");
  if (from > current.validTo) invalid("La data di efficacia è successiva alla fine della serie.");
  const keepMoved = body.keepMoved;
  const patch = omit(body, "effectiveFrom", "keepMoved", "expectedVersion", "version") as Record<string, unknown>;
  const next = parseSeries({ ...patch, validFrom: from, validTo: patch.validTo ?? current.validTo }, { ...current, onlineUrl: current.onlineUrl ?? undefined } as never);
  const result = await retireFrom(db, id, from, keepMoved !== false);
  const endsAt = addDays(from, -1);
  await updateRow(db, "academy_lesson_series", id, endsAt >= current.validFrom ? { valid_to: endsAt, status: "closed" } : { status: "closed" });
  const created = await createSeries(db, next);
  await db.query("update the_plan.academy_lesson_series set previous_id=$2 where id=$1", [created.id, id]);
  await history(db, "lesson_series", id, "CHANGED", "owner", current, { successor: created.id, effectiveFrom: from });
  return { id: created.id, retired: result.retired, keptMoved: result.kept.length, occurrences: created.occurrences };
}

/** Ends (or suspends) a series from a date: future occurrences are retired, the past stays. */
export async function endSeries(db: Queryable, id: string, raw: unknown) {
  const body = objectValue(raw);
  await lockRow(db, "academy_lesson_series", uuidValue(id), expected(raw), "Lezione");
  const current = await readSeries(db, id);
  const from = dateValue(body.from ?? romeToday());
  if (from < romeToday()) invalid("Una serie si chiude da oggi in poi.");
  const result = await retireFrom(db, id, from, body.keepMoved !== false);
  const endsAt = addDays(from, -1);
  await updateRow(db, "academy_lesson_series", id, { status: body.suspend === true ? "suspended" : "closed", ...(endsAt >= current.validFrom ? { valid_to: endsAt } : {}) });
  await history(db, "lesson_series", id, body.suspend === true ? "SUSPENDED" : "ENDED", "owner", null, { from, ...result });
  return result;
}

const occurrenceColumns = `o.id,o.series_id as "seriesId",s.subject_id as "subjectId",sub.title as "subjectTitle",s.kind,o.on_date::text as "onDate",
  e.starts_at as "startsAt",e.ends_at as "endsAt",o.status,o.attendance,o.calendar_event_id as "calendarEventId",s.room,o.version`;

export async function listOccurrences(db: Queryable, from: string, to: string, subjectId: string | null, includeRetired = false): Promise<AcademyLessonOccurrence[]> {
  if ((Date.parse(to) - Date.parse(from)) / 86_400_000 > 366) invalid("Intervallo massimo 366 giorni.");
  return (await db.query(`select ${occurrenceColumns} from the_plan.academy_lesson_occurrences o join the_plan.academy_lesson_series s on s.id=o.series_id
    join the_plan.academy_subjects sub on sub.id=s.subject_id left join the_plan.calendar_events e on e.id=o.calendar_event_id
    where o.on_date between $1 and $2 and ($3::uuid is null or s.subject_id=$3) and ($4 or o.status<>'retired') order by o.on_date,s.starts_time`, [from, to, subjectId, includeRetired])).rows;
}

/** Exceptions on a single occurrence: cancel, restore, move, attendance (only from the day of the lesson), note. */
export async function updateOccurrence(db: Queryable, id: string, raw: unknown) {
  const body = objectValue(raw);
  const o = await lockRow<{ calendar_event_id: string | null; status: string; series_id: string }>(db, "academy_lesson_occurrences", uuidValue(id), expected(raw), "Lezione");
  const onDate = (await db.query<{ d: string }>("select on_date::text as d from the_plan.academy_lesson_occurrences where id=$1", [id])).rows[0]!.d;
  const action = choice(body.action, ["cancel", "restore", "move", "attendance", "note"] as const, "azione");
  if (o.status === "retired") throw new MissionError(400, "Questa lezione appartiene a un orario non più valido.");
  if (action === "cancel") {
    await cancelEvent(db, o.calendar_event_id);
    await updateRow(db, "academy_lesson_occurrences", id, { status: "cancelled" });
  } else if (action === "restore") {
    if (o.status !== "cancelled") invalid("La lezione non è annullata.");
    if (o.calendar_event_id) await updateEvent(db, o.calendar_event_id, { status: "PLANNED" });
    await updateRow(db, "academy_lesson_occurrences", id, { status: "scheduled" });
  } else if (action === "move") {
    const startsAt = instantValue(body.startsAt); const endsAt = instantValue(body.endsAt);
    if (endsAt <= startsAt) invalid("La lezione deve finire dopo l’inizio.");
    if (o.calendar_event_id) await updateEvent(db, o.calendar_event_id, { startsAt, endsAt, status: "PLANNED" });
    await updateRow(db, "academy_lesson_occurrences", id, { status: "moved" });
  } else if (action === "attendance") {
    if (onDate > romeToday()) invalid("La frequenza si indica dal giorno della lezione in poi.");
    const attendance = body.attendance === null ? null : choice(body.attendance, ["attended", "missed", "partial"] as const, "frequenza");
    await updateRow(db, "academy_lesson_occurrences", id, { attendance });
  } else {
    await updateRow(db, "academy_lesson_occurrences", id, { note: text(body.note, "nota", 1000) });
  }
  await history(db, "lesson_occurrence", id, action.toUpperCase(), "owner", { status: o.status }, body);
}

export { bool };
