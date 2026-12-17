import type { AcademyFlashcard, ReviewGrade } from "@the-plan/contracts/world-academy";
import { MissionError, type Queryable } from "../../mission/db.js";
import {
  type Actor, addDays, assertExists, assertSubject, assertTopic, bool, changes, choice, dateValue, expected, history, insertRow, invalid, lockRow, objectValue, optUuid, romeToday, text, updateRow, uuidValue, omit } from "./common.js";

/**
 * Sprint 07 · Flashcards and spaced review. Scheduler: Leitner boxes with doubling intervals, documented in
 * docs/worlds/academy/sprint-07-academy-learning-engine.md. Pure, civil dates (Europe/Rome), reproducible from the review history:
 *   box 0 = new; intervals by box 1…8 = 1, 2, 4, 8, 16, 32, 64, 128 days;
 *   again → box 1 (due tomorrow) · hard → same box (at least 1), half its interval · good → box + 1 · easy → box + 2 (max 8).
 * No percentages, no streaks, no penalties. Cards with `spaced = false` are reviewed freely and never scheduled.
 */
export const INTERVALS = [0, 1, 2, 4, 8, 16, 32, 64, 128] as const;
export const grades = ["again", "hard", "good", "easy"] as const;

export function schedule(box: number, grade: ReviewGrade, reviewedOn: string): { box: number; dueOn: string; interval: number } {
  let next: number;
  let interval: number;
  if (grade === "again") { next = 1; interval = 1; }
  else if (grade === "hard") { next = Math.max(1, box); interval = Math.max(1, Math.floor(INTERVALS[next]! / 2)); }
  else if (grade === "good") { next = Math.min(8, box + 1); interval = INTERVALS[next]!; }
  else { next = Math.min(8, box + 2); interval = INTERVALS[next]!; }
  return { box: next, dueOn: addDays(reviewedOn, interval), interval };
}

const cardColumns = `id,subject_id as "subjectId",topic_id as "topicId",page_id as "pageId",front,back,source,notes,spaced,box,due_on::text as "dueOn",suspended,origin,version,archived_at as "archivedAt"`;

export async function listFlashcards(db: Queryable, f: { subjectId?: string | null; topicId?: string | null; pageId?: string | null; due?: string | null; archived?: boolean; limit?: number }): Promise<AcademyFlashcard[]> {
  return (await db.query(`select ${cardColumns} from the_plan.academy_flashcards where ($1::uuid is null or subject_id=$1) and ($2::uuid is null or topic_id=$2)
    and ($3::uuid is null or page_id=$3) and ($4::date is null or (spaced and not suspended and (due_on is null or due_on <= $4::date)))
    and (archived_at is null) <> $5 order by ($4::date is not null and due_on is null), due_on nulls last, created_at limit $6`,
  [f.subjectId ?? null, f.topicId ?? null, f.pageId ?? null, f.due ?? null, f.archived === true, f.limit ?? 1000])).rows;
}

export async function flashcardDetail(db: Queryable, id: string): Promise<AcademyFlashcard> {
  const row = (await db.query(`select ${cardColumns} from the_plan.academy_flashcards where id=$1`, [uuidValue(id)])).rows[0];
  if (!row) throw new MissionError(404, "Flashcard non trovata.");
  row.reviews = (await db.query(`select id,kind,reviewed_at as "reviewedAt",reviewed_on::text as "reviewedOn",grade,box_before as "boxBefore",box_after as "boxAfter",
    due_before::text as "dueBefore",due_after::text as "dueAfter" from the_plan.academy_reviews where flashcard_id=$1 order by reviewed_at desc limit 100`, [id])).rows;
  return row;
}

function cardSpec() {
  return {
    topicId: ["topic_id", optUuid], pageId: ["page_id", optUuid], front: ["front", (v: unknown) => text(v, "domanda", 2000, true)], back: ["back", (v: unknown) => text(v, "risposta", 4000)],
    source: ["source", (v: unknown) => text(v, "fonte", 300)], notes: ["notes", (v: unknown) => text(v, "note", 4000)], spaced: ["spaced", (v: unknown) => bool(v, "ripasso dilazionato")],
  } as const;
}

/** New cards are due today (first review); a card can also stay out of the spaced schedule. */
export async function createFlashcard(db: Queryable, raw: unknown, actor: Actor = "owner") {
  const b = objectValue(raw);
  let subjectId = optUuid(b.subjectId);
  const rest = omit(b, "subjectId");
  const set = changes(rest, cardSpec());
  if (!subjectId && set.topic_id) subjectId = await assertTopic(db, set.topic_id as string);
  if (!subjectId && set.page_id) subjectId = (await db.query<{ subject_id: string }>("select subject_id from the_plan.academy_pages where id=$1", [set.page_id])).rows[0]?.subject_id ?? null;
  if (!subjectId) invalid("Indica la materia della flashcard.");
  await assertSubject(db, subjectId);
  if (!set.front) invalid("La domanda della flashcard è obbligatoria.");
  if (set.topic_id) await assertTopic(db, set.topic_id as string, subjectId);
  await assertExists(db, "academy_pages", (set.page_id as string | null) ?? null, "L’appunto");
  const spaced = set.spaced !== false;
  const row = await insertRow(db, "academy_flashcards", { subject_id: subjectId, ...set, spaced, due_on: spaced ? romeToday() : null, origin: actor === "owner" ? "user" : actor });
  await history(db, "flashcard", row.id, "CREATED", actor);
  return row.id;
}

export async function updateFlashcard(db: Queryable, id: string, raw: unknown) {
  const before = await lockRow<{ subject_id: string; spaced: boolean }>(db, "academy_flashcards", uuidValue(id), expected(raw), "Flashcard");
  const set = changes(raw, { ...cardSpec(), archived: ["archived_at", (v: unknown) => (bool(v, "archiviata") ? new Date().toISOString() : null)] });
  if (set.topic_id) await assertTopic(db, set.topic_id as string, before.subject_id);
  if (set.spaced === true && !before.spaced) set.due_on = romeToday();
  if (set.spaced === false) set.due_on = null;
  await updateRow(db, "academy_flashcards", id, set, { touch: true });
}

/** Records one review (append-only) and moves the card according to the documented rule. */
export async function review(db: Queryable, id: string, raw: unknown) {
  const body = objectValue(raw);
  const card = await lockRow<{ box: number; spaced: boolean; suspended: boolean; archived_at: string | null }>(db, "academy_flashcards", uuidValue(id), expected(raw), "Flashcard");
  const due = (await db.query<{ d: string | null }>("select due_on::text as d from the_plan.academy_flashcards where id=$1", [id])).rows[0]!.d;
  const grade = choice(body.grade, grades, "valutazione");
  const on = body.reviewedOn === undefined ? romeToday() : dateValue(body.reviewedOn);
  if (on > romeToday()) invalid("Un ripasso non può essere registrato nel futuro.");
  const sessionId = optUuid(body.sessionId);
  await assertExists(db, "academy_study_sessions", sessionId, "La sessione");
  const next = card.spaced && !card.suspended ? schedule(card.box, grade, on) : { box: card.box, dueOn: due };
  await insertRow(db, "academy_reviews", { flashcard_id: id, kind: "review", reviewed_on: on, grade, answer: text(body.answer, "risposta data", 4000), box_before: card.box, box_after: next.box, due_before: due, due_after: next.dueOn, session_id: sessionId });
  const version = await updateRow(db, "academy_flashcards", id, { box: next.box, due_on: next.dueOn }, { touch: true });
  return { box: next.box, dueOn: next.dueOn, version };
}

/** Manual reschedule, suspension, resumption or reset: each is recorded in the history, nothing is silent. */
export async function adjust(db: Queryable, id: string, raw: unknown) {
  const body = objectValue(raw);
  const card = await lockRow<{ box: number }>(db, "academy_flashcards", uuidValue(id), expected(raw), "Flashcard");
  const due = (await db.query<{ d: string | null }>("select due_on::text as d from the_plan.academy_flashcards where id=$1", [id])).rows[0]!.d;
  const action = choice(body.action, ["reschedule", "suspend", "resume", "reset"] as const, "azione");
  const set: Record<string, unknown> = {};
  if (action === "reschedule") set.due_on = dateValue(body.dueOn);
  if (action === "suspend") set.suspended = true;
  if (action === "resume") { set.suspended = false; if (!due) set.due_on = romeToday(); }
  if (action === "reset") { set.box = 0; set.due_on = romeToday(); }
  await insertRow(db, "academy_reviews", { flashcard_id: id, kind: action, reviewed_on: romeToday(), box_before: card.box, box_after: (set.box as number | undefined) ?? card.box, due_before: due, due_after: (set.due_on as string | undefined) ?? due });
  await updateRow(db, "academy_flashcards", id, set, { touch: true });
}
