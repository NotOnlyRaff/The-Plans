import type { AcademyAnswerKey, AcademyError, AcademyExercise, AcademyExerciseAttempt } from "@the-plan/contracts/world-academy";
import { MissionError, type Queryable } from "../../mission/db.js";
import { parseDocument, plainText } from "./blocks.js";
import {
  type Actor, assertExists, assertSubject, assertTopic, bool, changes, choice, expected, history, insertRow, invalid, lockRow, objectValue, optInt, optUuid, text, updateRow, uuidValue, omit } from "./common.js";

/**
 * Sprint 07 · Learning engine: Exercise Bank, attempts and Error Journal. One exercise model for every discipline
 * (prompt, hints, solution and explanation are block documents: text, formulas, code, images).
 * Deterministic correction exists only for an explicit answer key (exact text or number with tolerance), never keyword matching.
 */
export const exerciseKinds = ["math", "theory", "programming", "text", "other"] as const;
export const exerciseSources = ["official", "teacher", "past_exam", "book", "personal", "generated"] as const;
const errorCauses = ["unknown", "concept", "method", "calculation", "reading", "memory", "distraction", "other"] as const;

function answerKey(raw: unknown): AcademyAnswerKey | null {
  if (raw === null || raw === undefined || raw === "") return null;
  const k = objectValue(raw);
  const type = choice(k.type, ["exact", "numeric"] as const, "tipo di soluzione verificabile");
  const value = text(k.value, "risposta attesa", 500, true);
  if (type === "numeric" && !Number.isFinite(Number(value.replace(",", ".")))) invalid("La risposta numerica attesa non è un numero.");
  const tolerance = k.tolerance === undefined || k.tolerance === null ? undefined : Number(k.tolerance);
  if (tolerance !== undefined && (!Number.isFinite(tolerance) || tolerance < 0 || tolerance > 1e9)) invalid("Tolleranza non valida.");
  return { type, value, ...(tolerance !== undefined ? { tolerance } : {}) };
}

/** Deterministic check of an objectively verifiable answer; returns null when the exercise has no key. */
export function checkAnswer(key: AcademyAnswerKey | null, answer: string): "correct" | "wrong" | null {
  if (!key) return null;
  if (key.type === "numeric") {
    const given = Number(answer.trim().replace(",", "."));
    if (!Number.isFinite(given)) return "wrong";
    return Math.abs(given - Number(key.value.replace(",", "."))) <= (key.tolerance ?? 0) ? "correct" : "wrong";
  }
  const norm = (s: string) => s.normalize("NFC").trim().replace(/\s+/g, " ").toLocaleLowerCase("it");
  return norm(answer) === norm(key.value) ? "correct" : "wrong";
}

const exerciseColumns = `e.id,e.subject_id as "subjectId",e.topic_id as "topicId",e.title,e.kind,e.difficulty,e.source_kind as "sourceKind",e.source_label as "sourceLabel",
  e.version,e.archived_at as "archivedAt"`;

export async function listExercises(db: Queryable, f: { subjectId?: string | null; topicId?: string | null; archived?: boolean }) {
  return (await db.query(`select ${exerciseColumns},e.answer_key is not null as "verifiable",
    (select count(*)::int from the_plan.academy_exercise_attempts a where a.exercise_id=e.id) as attempts,
    (select outcome from the_plan.academy_exercise_attempts a where a.exercise_id=e.id order by attempted_at desc limit 1) as "lastOutcome"
    from the_plan.academy_exercises e where ($1::uuid is null or e.subject_id=$1) and ($2::uuid is null or e.topic_id=$2) and (e.archived_at is null) <> $3
    order by e.created_at`, [f.subjectId ?? null, f.topicId ?? null, f.archived === true])).rows;
}

const attemptColumns = `id,exercise_id as "exerciseId",exercise_version as "exerciseVersion",solution_snapshot as "solutionSnapshot",session_id as "sessionId",attempted_at as "attemptedAt",
  answer,duration_seconds as "durationSeconds",outcome,evaluation_source as "evaluationSource",correction,notes,solution_viewed as "solutionViewed",version`;

export async function exerciseDetail(db: Queryable, id: string): Promise<AcademyExercise> {
  const row = (await db.query(`select ${exerciseColumns},e.prompt,e.hints,e.solution,e.explanation,e.answer_key as "answerKey" from the_plan.academy_exercises e where e.id=$1`, [uuidValue(id)])).rows[0];
  if (!row) throw new MissionError(404, "Esercizio non trovato.");
  row.attempts = (await db.query(`select ${attemptColumns} from the_plan.academy_exercise_attempts where exercise_id=$1 order by attempted_at desc`, [id])).rows;
  return row;
}

function exerciseSpec() {
  return {
    topicId: ["topic_id", optUuid], title: ["title", (v: unknown) => text(v, "titolo", 200, true)], kind: ["kind", (v: unknown) => choice(v, exerciseKinds, "tipologia")],
    difficulty: ["difficulty", (v: unknown) => optInt(v, "difficoltà indicativa", 1, 5)], sourceKind: ["source_kind", (v: unknown) => choice(v, exerciseSources, "fonte")],
    sourceLabel: ["source_label", (v: unknown) => text(v, "riferimento della fonte", 300)],
    prompt: ["prompt", (v: unknown) => parseDocument(v, "traccia")], hints: ["hints", (v: unknown) => parseDocument(v, "suggerimenti")],
    solution: ["solution", (v: unknown) => parseDocument(v, "soluzione")], explanation: ["explanation", (v: unknown) => parseDocument(v, "spiegazione")],
    answerKey: ["answer_key", answerKey],
  } as const;
}

const searchable = (set: Record<string, unknown>, current?: Record<string, unknown>) => [set.prompt ?? current?.prompt, set.explanation ?? current?.explanation]
  .filter(Boolean).map((d) => plainText(d as ReturnType<typeof parseDocument>)).join("\n").slice(0, 100_000);

export async function createExercise(db: Queryable, raw: unknown, actor: Actor = "owner") {
  const b = objectValue(raw);
  const subjectId = uuidValue(b.subjectId);
  await assertSubject(db, subjectId);
  const rest = omit(b, "subjectId");
  const set = changes(rest, exerciseSpec());
  if (!set.title) invalid("Il titolo dell’esercizio è obbligatorio.");
  if (set.topic_id) await assertTopic(db, set.topic_id as string, subjectId);
  if (actor === "agent") set.source_kind = "generated";
  const empty = parseDocument(null);
  const row = await insertRow(db, "academy_exercises", { subject_id: subjectId, prompt: empty, hints: empty, solution: empty, explanation: empty, ...set, plain_text: searchable(set) });
  await history(db, "exercise", row.id, "CREATED", actor, null, { title: set.title });
  return row.id;
}

/** Editing an exercise (solution included) never touches past attempts: they keep their own snapshot. */
export async function updateExercise(db: Queryable, id: string, raw: unknown) {
  const before = await lockRow<{ subject_id: string; prompt: unknown; explanation: unknown }>(db, "academy_exercises", uuidValue(id), expected(raw), "Esercizio");
  const set = changes(raw, { ...exerciseSpec(), archived: ["archived_at", (v: unknown) => (bool(v, "archiviato") ? new Date().toISOString() : null)] });
  if (set.topic_id) await assertTopic(db, set.topic_id as string, before.subject_id);
  if (set.prompt || set.explanation) set.plain_text = searchable(set, before);
  await updateRow(db, "academy_exercises", id, set, { touch: true });
  await history(db, "exercise", id, "UPDATED", "owner", null, Object.keys(set));
}

export async function createAttempt(db: Queryable, exerciseId: string, raw: unknown) {
  const e = await lockRow<{ version: number; solution: unknown; answer_key: AcademyAnswerKey | null; archived_at: string | null }>(db, "academy_exercises", uuidValue(exerciseId), undefined, "Esercizio");
  const set = changes(raw, {
    answer: ["answer", (v) => text(v, "risposta", 40_000)], durationSeconds: ["duration_seconds", (v) => optInt(v, "durata", 0, 86_400)], sessionId: ["session_id", optUuid],
    solutionViewed: ["solution_viewed", (v) => bool(v, "soluzione vista")], outcome: ["outcome", (v) => choice(v, ["unassessed", "correct", "partial", "wrong"] as const, "esito")],
    evaluationSource: ["evaluation_source", (v) => choice(v, ["none", "self", "manual"] as const, "fonte della valutazione")],
    correction: ["correction", (v) => text(v, "correzione", 20_000)], notes: ["notes", (v) => text(v, "note", 8000)],
  });
  await assertExists(db, "academy_study_sessions", (set.session_id as string | null) ?? null, "La sessione");
  const auto = set.outcome === undefined ? checkAnswer(e.answer_key, (set.answer as string) ?? "") : null;
  const outcome = auto ?? set.outcome ?? "unassessed";
  const source = auto ? "deterministic" : set.outcome && set.outcome !== "unassessed" ? set.evaluation_source ?? "self" : "none";
  const row = await insertRow(db, "academy_exercise_attempts", { exercise_id: exerciseId, exercise_version: e.version, solution_snapshot: e.solution, ...set, outcome, evaluation_source: source });
  await history(db, "exercise_attempt", row.id, "CREATED", "owner", null, { outcome, source });
  return { id: row.id, outcome, evaluationSource: source };
}

/** Self-assessment or manual correction after the attempt; the deterministic result can be overridden only as `manual`. */
export async function evaluateAttempt(db: Queryable, id: string, raw: unknown) {
  await lockRow(db, "academy_exercise_attempts", uuidValue(id), expected(raw), "Tentativo");
  const set = changes(raw, {
    outcome: ["outcome", (v) => choice(v, ["unassessed", "correct", "partial", "wrong"] as const, "esito")],
    evaluationSource: ["evaluation_source", (v) => choice(v, ["self", "manual"] as const, "fonte della valutazione")],
    correction: ["correction", (v) => text(v, "correzione", 20_000)], notes: ["notes", (v) => text(v, "note", 8000)], solutionViewed: ["solution_viewed", (v) => bool(v, "soluzione vista")],
  });
  if (set.outcome && !set.evaluation_source) set.evaluation_source = set.outcome === "unassessed" ? "none" : "self";
  await updateRow(db, "academy_exercise_attempts", id, set);
}

// ── Error journal ───────────────────────────────────────────────────────────
const errorColumns = `id,subject_id as "subjectId",topic_id as "topicId",exercise_id as "exerciseId",attempt_id as "attemptId",page_id as "pageId",resource_id as "resourceId",
  session_id as "sessionId",question_id as "questionId",description,correction,cause,concept,status,version,created_at as "createdAt",updated_at as "updatedAt"`;

export async function listErrors(db: Queryable, f: { subjectId?: string | null; topicId?: string | null; status?: string | null; exerciseId?: string | null }): Promise<AcademyError[]> {
  return (await db.query(`select ${errorColumns} from the_plan.academy_errors where ($1::uuid is null or subject_id=$1) and ($2::uuid is null or topic_id=$2)
    and ($3::text is null or status=$3) and ($4::uuid is null or exercise_id=$4) order by status='resolved',created_at desc limit 500`, [f.subjectId ?? null, f.topicId ?? null, f.status ?? null, f.exerciseId ?? null])).rows;
}

function errorSpec() {
  return {
    topicId: ["topic_id", optUuid], exerciseId: ["exercise_id", optUuid], attemptId: ["attempt_id", optUuid], pageId: ["page_id", optUuid], resourceId: ["resource_id", optUuid],
    sessionId: ["session_id", optUuid], questionId: ["question_id", optUuid], description: ["description", (v: unknown) => text(v, "descrizione dell’errore", 4000, true)],
    correction: ["correction", (v: unknown) => text(v, "correzione", 8000)], cause: ["cause", (v: unknown) => choice(v, errorCauses, "causa")],
    concept: ["concept", (v: unknown) => text(v, "concetto da approfondire", 300)], status: ["status", (v: unknown) => choice(v, ["open", "reviewing", "resolved"] as const, "stato")],
  } as const;
}

async function checkErrorLinks(db: Queryable, subjectId: string, set: Record<string, unknown>) {
  if (set.topic_id) await assertTopic(db, set.topic_id as string, subjectId);
  for (const [col, table, label] of [["exercise_id", "academy_exercises", "L’esercizio"], ["attempt_id", "academy_exercise_attempts", "Il tentativo"], ["page_id", "academy_pages", "L’appunto"],
    ["resource_id", "resources", "La risorsa"], ["session_id", "academy_study_sessions", "La sessione"], ["question_id", "academy_questions", "La domanda"]] as const) {
    await assertExists(db, table, (set[col] as string | null) ?? null, label);
  }
}

export async function createError(db: Queryable, raw: unknown) {
  const b = objectValue(raw);
  let subjectId = optUuid(b.subjectId);
  const rest = omit(b, "subjectId");
  const set = changes(rest, errorSpec());
  if (!subjectId && set.exercise_id) subjectId = (await db.query<{ subject_id: string }>("select subject_id from the_plan.academy_exercises where id=$1", [set.exercise_id])).rows[0]?.subject_id ?? null;
  if (!subjectId) invalid("Indica la materia dell’errore.");
  await assertSubject(db, subjectId);
  if (!set.description) invalid("Descrivi l’errore.");
  await checkErrorLinks(db, subjectId, set);
  const row = await insertRow(db, "academy_errors", { subject_id: subjectId, ...set });
  await history(db, "error", row.id, "CREATED");
  return row.id;
}

export async function updateError(db: Queryable, id: string, raw: unknown) {
  const before = await lockRow<{ subject_id: string }>(db, "academy_errors", uuidValue(id), expected(raw), "Errore");
  const set = changes(raw, errorSpec());
  await checkErrorLinks(db, before.subject_id, set);
  await updateRow(db, "academy_errors", id, set, { touch: true });
}

export type { AcademyExerciseAttempt };
