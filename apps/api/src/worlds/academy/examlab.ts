import type { AcademyAnswerKey, AcademyAssessment, AcademyAssessmentRun, AcademyQuestion, AcademyRunAnswer } from "@the-plan/contracts/world-academy";
import { MissionError, type Queryable } from "../../mission/db.js";
import { plainText, type parseDocument } from "./blocks.js";
import {
  type Actor, assertExists, assertSubject, assertTopic, bool, changes, choice, expected, history, insertRow, intValue, invalid, lockRow, objectValue, optDate, optInt, optUuid, text, updateRow, uuidValue, omit } from "./common.js";
import { checkAnswer } from "./learning.js";

/**
 * Sprint 07 · Exam Lab: question bank (mandatory provenance), simulations built from existing questions and exercises, runs.
 * A run freezes the items at start (later edits never change it). Deterministic correction only for multiple choice and
 * exercises with an answer key; everything else is self-assessed or corrected manually, and the source of each evaluation is kept.
 * No grade is generated and no exam result is predicted.
 */
export const questionProvenance = ["real_exam", "teacher", "user", "generated"] as const;
const formats = ["open", "oral", "written", "multiple_choice"] as const;

const questionColumns = `id,subject_id as "subjectId",topic_id as "topicId",exam_id as "examId",kind,format,prompt,choices,answer,provenance,provenance_note as "provenanceNote",
  collected_on::text as "collectedOn",version,archived_at as "archivedAt"`;

export async function listQuestions(db: Queryable, f: { subjectId?: string | null; topicId?: string | null; examId?: string | null; provenance?: string | null; archived?: boolean }): Promise<AcademyQuestion[]> {
  return (await db.query(`select ${questionColumns} from the_plan.academy_questions where ($1::uuid is null or subject_id=$1) and ($2::uuid is null or topic_id=$2)
    and ($3::uuid is null or exam_id=$3) and ($4::text is null or provenance=$4) and (archived_at is null) <> $5 order by created_at`,
  [f.subjectId ?? null, f.topicId ?? null, f.examId ?? null, f.provenance ?? null, f.archived === true])).rows;
}

function parseChoices(raw: unknown) {
  if (raw === null || raw === undefined) return null;
  const c = objectValue(raw);
  if (!Array.isArray(c.options) || c.options.length < 2 || c.options.length > 8) invalid("Una domanda a scelta multipla ha da 2 a 8 opzioni.");
  const options = c.options.map((o) => text(o, "opzione", 500, true));
  return { options, correct: intValue(c.correct, "risposta corretta", 0, options.length - 1) };
}

function questionSpec() {
  return {
    topicId: ["topic_id", optUuid], examId: ["exam_id", optUuid], kind: ["kind", (v: unknown) => choice(v, ["theory", "practice"] as const, "tipo")],
    format: ["format", (v: unknown) => choice(v, formats, "formato")], prompt: ["prompt", (v: unknown) => text(v, "domanda", 4000, true)], choices: ["choices", parseChoices],
    answer: ["answer", (v: unknown) => text(v, "risposta di riferimento", 20_000)], provenance: ["provenance", (v: unknown) => choice(v, questionProvenance, "provenienza")],
    provenanceNote: ["provenance_note", (v: unknown) => text(v, "nota sulla provenienza", 500)], collectedOn: ["collected_on", optDate],
  } as const;
}

async function checkQuestion(db: Queryable, subjectId: string, q: Record<string, unknown>) {
  if (q.topic_id) await assertTopic(db, q.topic_id as string, subjectId);
  if (q.exam_id) { const ok = await db.query("select 1 from the_plan.academy_exams where id=$1 and subject_id=$2", [q.exam_id, subjectId]); if (!ok.rowCount) invalid("L’esame indicato appartiene a un’altra materia."); }
  if ((q.format === "multiple_choice") !== Boolean(q.choices)) invalid("Le opzioni servono solo (e sempre) alle domande a scelta multipla.");
}

/** JARVIS can only create `generated` questions: a generated question is never presented as a real exam question. */
export async function createQuestion(db: Queryable, raw: unknown, actor: Actor = "owner") {
  const b = objectValue(raw);
  const subjectId = uuidValue(b.subjectId);
  await assertSubject(db, subjectId);
  const rest = omit(b, "subjectId");
  const set = { kind: "theory", format: "open", provenance: "user", choices: null, ...changes(rest, questionSpec()) } as Record<string, unknown>;
  if (!set.prompt) invalid("Scrivi la domanda.");
  if (actor === "agent") set.provenance = "generated";
  await checkQuestion(db, subjectId, set);
  const row = await insertRow(db, "academy_questions", { subject_id: subjectId, ...set });
  await history(db, "question", row.id, "CREATED", actor, null, { provenance: set.provenance });
  return row.id;
}

export async function updateQuestion(db: Queryable, id: string, raw: unknown) {
  const before = await lockRow<{ subject_id: string; format: string; choices: unknown; provenance: string }>(db, "academy_questions", uuidValue(id), expected(raw), "Domanda");
  const set = changes(raw, { ...questionSpec(), archived: ["archived_at", (v: unknown) => (bool(v, "archiviata") ? new Date().toISOString() : null)] });
  if (before.provenance === "generated" && set.provenance === "real_exam") invalid("Una domanda generata non può diventare una domanda d’esame reale: registra quella reale come nuova domanda.");
  await checkQuestion(db, before.subject_id, { format: before.format, choices: before.choices, ...set });
  await updateRow(db, "academy_questions", id, set);
}

// ── Simulations ─────────────────────────────────────────────────────────────
function parseItems(raw: unknown) {
  if (!Array.isArray(raw) || raw.length < 1 || raw.length > 60) invalid("Una simulazione contiene da 1 a 60 elementi.");
  return raw.map((r) => { const o = objectValue(r); return { kind: choice(o.kind, ["question", "exercise"] as const, "tipo di elemento"), id: uuidValue(o.id) }; });
}

async function checkItems(db: Queryable, subjectId: string, items: { kind: string; id: string }[]) {
  for (const i of items) {
    const table = i.kind === "question" ? "academy_questions" : "academy_exercises";
    const ok = await db.query(`select 1 from the_plan.${table} where id=$1 and subject_id=$2 and archived_at is null`, [i.id, subjectId]);
    if (!ok.rowCount) invalid("Un elemento della simulazione non esiste o appartiene a un’altra materia.");
  }
}

/** Items can be given explicitly or selected from topics (the most recent first, without randomness hidden from the owner). */
export async function createAssessment(db: Queryable, raw: unknown) {
  const b = objectValue(raw);
  const subjectId = uuidValue(b.subjectId);
  await assertSubject(db, subjectId);
  let items = b.items === undefined ? [] : parseItems(b.items);
  if (!items.length) {
    const topicIds = Array.isArray(b.topicIds) ? b.topicIds.map(uuidValue) : [];
    const count = intValue(b.count ?? 10, "numero di elementi", 1, 60);
    const include = Array.isArray(b.include) ? b.include : ["question", "exercise"];
    const rows = (await db.query<{ kind: "question" | "exercise"; id: string }>(`
      select 'question' as kind,id,created_at from the_plan.academy_questions where subject_id=$1 and archived_at is null and $3::boolean and (cardinality($2::uuid[])=0 or topic_id=any($2))
      union all select 'exercise',id,created_at from the_plan.academy_exercises where subject_id=$1 and archived_at is null and $4::boolean and (cardinality($2::uuid[])=0 or topic_id=any($2))
      order by created_at desc limit $5`, [subjectId, topicIds, include.includes("question"), include.includes("exercise"), count])).rows;
    items = rows.map(({ kind, id }) => ({ kind, id }));
    if (!items.length) invalid("Non ci sono domande o esercizi per gli argomenti scelti.");
  }
  await checkItems(db, subjectId, items);
  const examId = optUuid(b.examId);
  await assertExists(db, "academy_exams", examId, "L’esame");
  const row = await insertRow(db, "academy_assessments", { subject_id: subjectId, exam_id: examId, title: text(b.title, "titolo della simulazione", 160, true), items, duration_minutes: optInt(b.durationMinutes, "durata", 1, 600) });
  await history(db, "assessment", row.id, "CREATED");
  return row.id;
}

export async function listAssessments(db: Queryable, subjectId: string | null): Promise<AcademyAssessment[]> {
  const rows = (await db.query(`select id,subject_id as "subjectId",exam_id as "examId",title,items,duration_minutes as "durationMinutes",version,archived_at as "archivedAt"
    from the_plan.academy_assessments where ($1::uuid is null or subject_id=$1) and archived_at is null order by created_at desc`, [subjectId])).rows;
  for (const a of rows) {
    a.runs = (await db.query(`select id,status,started_at as "startedAt",ended_at as "endedAt",answers from the_plan.academy_assessment_runs where assessment_id=$1 order by started_at desc`, [a.id])).rows
      .map((r: { answers: AcademyRunAnswer[] } & Record<string, unknown>) => ({ id: r.id, status: r.status, startedAt: r.startedAt, endedAt: r.endedAt, total: r.answers.length,
        evaluated: r.answers.filter((x) => x.outcome !== "unassessed").length, correct: r.answers.filter((x) => x.outcome === "correct").length }));
  }
  return rows;
}

interface FrozenItem { kind: "question" | "exercise"; id: string; title: string; prompt: string; format: string; options: string[] | null; solution: string; deterministic: boolean; key: AcademyAnswerKey | { correct: number } | null; exerciseVersion?: number; solutionDoc?: unknown }

async function freeze(db: Queryable, item: { kind: string; id: string }): Promise<FrozenItem> {
  if (item.kind === "question") {
    const q = (await db.query("select prompt,format,choices,answer from the_plan.academy_questions where id=$1", [item.id])).rows[0];
    if (!q) invalid("Una domanda della simulazione non esiste più.");
    const mc = q.format === "multiple_choice" && q.choices;
    return { kind: "question", id: item.id, title: q.prompt.slice(0, 120), prompt: q.prompt, format: q.format, options: mc ? q.choices.options : null,
      solution: mc ? `${q.choices.options[q.choices.correct]}${q.answer ? `\n\n${q.answer}` : ""}` : q.answer, deterministic: Boolean(mc), key: mc ? { correct: q.choices.correct } : null };
  }
  const e = (await db.query("select title,prompt,solution,explanation,answer_key,version from the_plan.academy_exercises where id=$1", [item.id])).rows[0];
  if (!e) invalid("Un esercizio della simulazione non esiste più.");
  return { kind: "exercise", id: item.id, title: e.title, prompt: plainText(e.prompt as ReturnType<typeof parseDocument>), format: "exercise", options: null,
    solution: [plainText(e.solution), plainText(e.explanation)].filter(Boolean).join("\n\n"), deterministic: Boolean(e.answer_key), key: e.answer_key, exerciseVersion: e.version, solutionDoc: e.solution };
}

/** The owner's view of a run: solutions and keys are hidden until submission. */
function present(row: Record<string, unknown> & { items: FrozenItem[]; status: string }): AcademyAssessmentRun {
  const open = row.status === "running";
  return { ...(row as Record<string, unknown>), items: row.items.map((item) => ({ ...omit(item as unknown as Record<string, unknown>, "key", "solutionDoc", "exerciseVersion"), solution: open ? null : item.solution })) } as unknown as AcademyAssessmentRun;
}

const runColumns = `r.id,r.assessment_id as "assessmentId",r.status,r.started_at as "startedAt",r.ended_at as "endedAt",a.duration_minutes as "durationMinutes",r.items,r.answers,r.reflection,r.version,now() as "serverNow"`;
export async function runDetail(db: Queryable, id: string) {
  const row = (await db.query(`select ${runColumns} from the_plan.academy_assessment_runs r join the_plan.academy_assessments a on a.id=r.assessment_id where r.id=$1`, [uuidValue(id)])).rows[0];
  if (!row) throw new MissionError(404, "Simulazione non trovata.");
  return present(row);
}

export async function startRun(db: Queryable, assessmentId: string) {
  const a = await lockRow<{ items: { kind: string; id: string }[] }>(db, "academy_assessments", uuidValue(assessmentId), undefined, "Simulazione");
  const items = [];
  for (const i of a.items) items.push(await freeze(db, i));
  const answers: AcademyRunAnswer[] = items.map(() => ({ answer: "", outcome: "unassessed", evaluationSource: "none", note: "" }));
  return (await insertRow(db, "academy_assessment_runs", { assessment_id: assessmentId, items, answers })).id;
}

async function lockRun(db: Queryable, id: string, raw: unknown) {
  return lockRow<{ status: string; items: FrozenItem[]; answers: AcademyRunAnswer[]; assessment_id: string }>(db, "academy_assessment_runs", uuidValue(id), expected(raw), "Simulazione");
}

/** Saves one answer while the run is open (autosave from the client). */
export async function answer(db: Queryable, id: string, raw: unknown) {
  const run = await lockRun(db, id, raw);
  if (run.status !== "running") throw new MissionError(400, "La simulazione è già stata consegnata.");
  const b = objectValue(raw);
  const index = intValue(b.index, "elemento", 0, run.items.length - 1);
  run.answers[index] = { ...run.answers[index]!, answer: text(b.answer, "risposta", 40_000) };
  return { version: await updateRow(db, "academy_assessment_runs", id, { answers: run.answers }) };
}

export async function submit(db: Queryable, id: string, raw: unknown) {
  const run = await lockRun(db, id, raw);
  if (run.status !== "running") throw new MissionError(400, "La simulazione è già stata consegnata.");
  const answers = run.answers.map((a, i) => {
    const item = run.items[i]!;
    if (!item.deterministic || !a.answer.trim()) return a;
    const outcome = item.kind === "question" ? (Number(a.answer) === (item.key as { correct: number }).correct ? "correct" : "wrong") : checkAnswer(item.key as AcademyAnswerKey, a.answer)!;
    return { ...a, outcome, evaluationSource: "deterministic" as const };
  });
  for (const [i, item] of run.items.entries()) {
    if (item.kind !== "exercise" || !answers[i]!.answer.trim()) continue;
    await insertRow(db, "academy_exercise_attempts", { exercise_id: item.id, exercise_version: item.exerciseVersion ?? 1, solution_snapshot: item.solutionDoc ?? { format: "academy-blocks/1", blocks: [] }, run_id: id, answer: answers[i]!.answer, outcome: answers[i]!.outcome, evaluation_source: answers[i]!.evaluationSource });
  }
  await db.query("update the_plan.academy_assessment_runs set status='submitted',ended_at=now(),answers=$2,version=version+1 where id=$1", [id, JSON.stringify(answers)]);
  await history(db, "assessment_run", id, "SUBMITTED");
}

/** Self-assessment or manual correction of an item after submission (deterministic results may be overridden only as manual). */
export async function evaluate(db: Queryable, id: string, raw: unknown) {
  const run = await lockRun(db, id, raw);
  if (run.status === "running") throw new MissionError(400, "Consegna la simulazione prima di valutarla.");
  const b = objectValue(raw);
  if (b.reflection !== undefined || b.reviewed !== undefined) {
    await updateRow(db, "academy_assessment_runs", id, { ...(b.reflection !== undefined ? { reflection: text(b.reflection, "riflessione", 8000) } : {}), ...(b.reviewed === true ? { status: "reviewed" } : {}) });
    if (b.index === undefined) return;
  }
  const index = intValue(b.index, "elemento", 0, run.items.length - 1);
  const outcome = choice(b.outcome, ["unassessed", "correct", "partial", "wrong"] as const, "esito");
  const source = outcome === "unassessed" ? "none" : choice(b.evaluationSource ?? "self", ["self", "manual"] as const, "fonte della valutazione");
  run.answers[index] = { ...run.answers[index]!, outcome, evaluationSource: source, note: text(b.note, "nota", 4000) };
  await db.query("update the_plan.academy_assessment_runs set answers=$2,version=version+1 where id=$1", [id, JSON.stringify(run.answers)]);
  await db.query(`update the_plan.academy_exercise_attempts set outcome=$3,evaluation_source=$4,version=version+1 where run_id=$1 and exercise_id=$2`, [id, run.items[index]!.id, outcome, source]);
}
