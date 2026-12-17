import type { AcademyAssessment, AcademyError, AcademyExam, AcademyExercise, AcademyQuestion, AcademySubject, AcademyTopic } from "@the-plan/contracts/world-academy";
import { academySend, attemptOutcomeLabel, errorCauseLabel, errorStatusLabel, exerciseKindLabel, exerciseSourceLabel, formatDate, provenanceLabel, useAcademy } from "../api";
import { chapterPath } from "../book/locations";
import { InlineText } from "../editor/BlockView";
import { ExamCard, NewExam } from "../pages/Exams";
import { Action, Disclosure, Empty, Field, Form, href, Loading, PageTitle, Pill, Section, Select, num, val } from "../ui";
import type { Ctx, Spread } from "../pages/types";

/** Sprint 07 · Exercise Bank, Error Journal and Exam Lab (question bank with provenance, simulations). */
export const exercisesSpread = (ctx: Ctx, s: AcademySubject): Spread => ({ left: <ExerciseBank ctx={ctx} subject={s} />, right: <ErrorJournal subject={s} />, heads: [`${s.title} · Esercizi`, "Diario degli errori"] });
export const examsSpread = (ctx: Ctx, s: AcademySubject): Spread => ({ left: <ChapterExams subject={s} />, right: <ExamLab ctx={ctx} subject={s} />, heads: [`${s.title} · Esami`, "Exam Lab"] });

/** Plain text → blocks (one paragraph per blank-line-separated part; `$$…$$` alone on a part becomes a formula). */
export function textToDocument(value: string) {
  const parts = value.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);
  return {
    format: "academy-blocks/1",
    blocks: parts.map((p, i) => {
      const math = /^\$\$([\s\S]+)\$\$$/.exec(p);
      return math ? { id: `t${i}`, type: "math", tex: math[1]!.trim() } : { id: `t${i}`, type: "paragraph", text: p };
    }),
  };
}

type ExerciseRow = Pick<AcademyExercise, "id" | "title" | "kind" | "difficulty" | "sourceKind" | "topicId"> & { attempts: number; lastOutcome: string | null; verifiable: boolean };

function ExerciseBank({ ctx, subject }: { ctx: Ctx; subject: AcademySubject }) {
  const list = useAcademy<{ items: ExerciseRow[] }>(`/exercises?subjectId=${subject.id}`);
  const topics = useAcademy<{ items: AcademyTopic[] }>(`/subjects/${subject.id}/topics`);
  return (
    <div>
      <PageTitle kicker="Esercizi" id="page-title">Banca degli esercizi</PageTitle>
      {!list.data ? <Loading error={list.error} /> : list.data.items.length === 0 ? <Empty>Nessun esercizio.</Empty> : (
        <ol className="exercises">
          {list.data.items.map((e) => (
            <li key={e.id}>
              <a href={href(`studio/esercizio/${e.id}`, { da: ctx.route })}><strong>{e.title}</strong></a>
              <span className="small muted"> · {exerciseKindLabel[e.kind]}{e.difficulty ? ` · difficoltà ${e.difficulty}/5` : ""} · {exerciseSourceLabel[e.sourceKind]}{e.attempts ? ` · ${e.attempts} tentativi` : ""}{e.verifiable ? " · verificabile" : ""}</span>
              {e.lastOutcome && <Pill tone={e.lastOutcome === "correct" ? "ink" : e.lastOutcome === "wrong" ? "wine" : "muted"}>ultimo: {attemptOutcomeLabel[e.lastOutcome]}</Pill>}
              {e.sourceKind === "generated" && <Pill tone="warn">generato</Pill>}
            </li>
          ))}
        </ol>
      )}
      <Disclosure summary="Nuovo esercizio">
        <Form submit="Aggiungi l’esercizio" onSubmit={(d) => {
          const key = val(d, "key");
          return academySend("/exercises", "POST", {
            subjectId: subject.id, topicId: val(d, "topicId"), title: val(d, "title"), kind: val(d, "kind"), difficulty: num(d, "difficulty"), sourceKind: val(d, "source"), sourceLabel: val(d, "sourceLabel") ?? "",
            prompt: textToDocument(val(d, "prompt") ?? ""), hints: textToDocument(val(d, "hints") ?? ""), solution: textToDocument(val(d, "solution") ?? ""),
            ...(key ? { answerKey: { type: val(d, "keyType") ?? "exact", value: key, ...(num(d, "tolerance") !== undefined ? { tolerance: num(d, "tolerance") } : {}) } } : {}),
          });
        }}>
          <Field label="Titolo"><input name="title" required maxLength={200} /></Field>
          <div className="row">
            <Select label="Tipo" name="kind" options={exerciseKindLabel} defaultValue="math" />
            <Select label="Fonte" name="source" options={Object.fromEntries(Object.entries(exerciseSourceLabel).filter(([k]) => k !== "generated"))} defaultValue="personal" />
            <Field label="Difficoltà (1–5)"><input name="difficulty" type="number" min={1} max={5} /></Field>
          </div>
          <div className="row">
            <Select label="Argomento" name="topicId" options={[["", "—"], ...(topics.data?.items ?? []).map((t) => [t.id, t.title] as [string, string])]} />
            <Field label="Riferimento"><input name="sourceLabel" maxLength={300} placeholder="es. Libro, cap. 3, es. 12" /></Field>
          </div>
          <Field label="Traccia" hint="Righe vuote separano i paragrafi; $…$ per le formule, $$…$$ da sola in un paragrafo per una formula centrata."><textarea name="prompt" rows={4} required /></Field>
          <Field label="Suggerimenti"><textarea name="hints" rows={2} /></Field>
          <Field label="Soluzione"><textarea name="solution" rows={3} /></Field>
          <div className="row">
            <Field label="Risposta verificabile (facoltativa)" hint="Solo se il risultato è oggettivo: confronto esatto o numerico."><input name="key" maxLength={500} /></Field>
            <Select label="Confronto" name="keyType" options={{ exact: "Esatto", numeric: "Numerico" }} />
            <Field label="Tolleranza"><input name="tolerance" type="number" step="any" min={0} /></Field>
          </div>
        </Form>
      </Disclosure>
      <p className="note">Correggere una soluzione non cambia i tentativi passati: ognuno conserva la soluzione che c’era allora.</p>
    </div>
  );
}

function ErrorJournal({ subject }: { subject: AcademySubject }) {
  const errors = useAcademy<{ items: AcademyError[] }>(`/errors?subjectId=${subject.id}`);
  return (
    <div>
      <PageTitle kicker="Esercizi">Diario degli errori</PageTitle>
      {!errors.data ? <Loading error={errors.error} /> : errors.data.items.length === 0 ? <Empty>Nessun errore annotato. Dopo un tentativo sbagliato puoi scrivere qui che cosa non ha funzionato.</Empty> : (
        <ul className="errors">
          {errors.data.items.map((e) => (
            <li key={e.id} className={`errors__item errors__item--${e.status}`}>
              <p>{e.description}</p>
              <p className="small muted">{errorCauseLabel[e.cause]}{e.concept ? ` · da approfondire: ${e.concept}` : ""} · {formatDate(e.createdAt)}</p>
              {e.correction && <p className="small"><strong>Correzione:</strong> {e.correction}</p>}
              <p className="row small">
                <Pill tone={e.status === "resolved" ? "ink" : "wine"}>{errorStatusLabel[e.status]}</Pill>
                {e.exerciseId && <a href={href(`studio/esercizio/${e.exerciseId}`)}>esercizio</a>}
                {e.status !== "resolved" && <Action className="link" label="Segna risolto" run={() => academySend(`/errors/${e.id}`, "PUT", { status: "resolved", expectedVersion: e.version })} />}
                {e.status === "resolved" && <Action className="link" label="Riapri" run={() => academySend(`/errors/${e.id}`, "PUT", { status: "open", expectedVersion: e.version })} />}
              </p>
            </li>
          ))}
        </ul>
      )}
      <Disclosure summary="Annota un errore">
        <Form submit="Annota" onSubmit={(d) => academySend("/errors", "POST", { subjectId: subject.id, description: val(d, "description"), cause: val(d, "cause"), concept: val(d, "concept") ?? "", correction: val(d, "correction") ?? "" })}>
          <Field label="Che cosa è andato storto"><textarea name="description" rows={2} required maxLength={4000} /></Field>
          <div className="row">
            <Select label="Causa" name="cause" options={errorCauseLabel} defaultValue="unknown" />
            <Field label="Concetto da approfondire"><input name="concept" maxLength={300} /></Field>
          </div>
          <Field label="Correzione"><textarea name="correction" rows={2} maxLength={8000} /></Field>
        </Form>
      </Disclosure>
    </div>
  );
}

function ChapterExams({ subject }: { subject: AcademySubject }) {
  const exams = useAcademy<{ items: AcademyExam[] }>(`/exams?subjectId=${subject.id}`);
  return (
    <div>
      <PageTitle kicker="Esami" id="page-title">Esami del capitolo</PageTitle>
      {!exams.data ? <Loading error={exams.error} /> : exams.data.items.length === 0 ? <Empty>Nessun esame collegato a questo capitolo.</Empty> : exams.data.items.map((e) => <ExamCard key={e.id} exam={e} />)}
      <Disclosure summary="Nuovo esame"><NewExam subjectId={subject.id} /></Disclosure>
      <p className="note">Tutti gli appelli, con il conto alla rovescia, sono in <a href={href("esami")}>Agenda · Appelli</a>.</p>
    </div>
  );
}

function ExamLab({ ctx, subject }: { ctx: Ctx; subject: AcademySubject }) {
  const questions = useAcademy<{ items: AcademyQuestion[] }>(`/questions?subjectId=${subject.id}`);
  const assessments = useAcademy<{ items: AcademyAssessment[] }>(`/assessments?subjectId=${subject.id}`);
  const exams = useAcademy<{ items: AcademyExam[] }>(`/exams?subjectId=${subject.id}`);
  const topics = useAcademy<{ items: AcademyTopic[] }>(`/subjects/${subject.id}/topics`);
  return (
    <div>
      <PageTitle kicker="Exam Lab">Domande e simulazioni</PageTitle>
      <Section title="Simulazioni">
        {!assessments.data ? <Loading error={assessments.error} /> : assessments.data.items.length === 0 ? <Empty>Nessuna simulazione.</Empty> : (
          <ul className="plain">
            {assessments.data.items.map((a) => {
              const open = a.runs.find((r) => r.status === "running");
              return (
                <li key={a.id}>
                  <strong>{a.title}</strong> <span className="small muted">· {a.items.length} elementi{a.durationMinutes ? ` · ${a.durationMinutes} min` : ""}</span>
                  <span className="row small">
                    {open ? <a href={href(`studio/simulazione/${open.id}`, { da: ctx.route })}>Riprendi</a>
                      : <Action className="link" label="Inizia" run={async () => { const run = await academySend<{ id: string }>(`/assessments/${a.id}/runs`, "POST", {}); window.location.hash = href(`studio/simulazione/${run.id}`, { da: ctx.route }); }} />}
                    {a.runs.filter((r) => r.status !== "running").slice(0, 3).map((r) => <a key={r.id} href={href(`studio/simulazione/${r.id}`, { da: ctx.route })}>{formatDate(r.startedAt)}: {r.correct}/{r.total} corrette, {r.evaluated} valutate</a>)}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
        <Disclosure summary="Nuova simulazione">
          <Form submit="Prepara la simulazione" onSubmit={(d) => academySend("/assessments", "POST", {
            subjectId: subject.id, title: val(d, "title"), durationMinutes: num(d, "minutes"), count: num(d, "count") ?? 10, examId: val(d, "examId"),
            topicIds: d.getAll("topicIds").map(String), include: d.getAll("include").map(String),
          })}>
            <Field label="Titolo"><input name="title" required maxLength={160} defaultValue={`Simulazione ${subject.title}`} /></Field>
            <div className="row">
              <Field label="Elementi"><input name="count" type="number" min={1} max={60} defaultValue={10} /></Field>
              <Field label="Durata (min)"><input name="minutes" type="number" min={1} max={600} /></Field>
              <Select label="Esame" name="examId" options={[["", "—"], ...(exams.data?.items ?? []).map((e) => [e.id, e.title] as [string, string])]} />
            </div>
            <fieldset className="checks"><legend>Includi</legend>
              <label className="check"><input type="checkbox" name="include" value="question" defaultChecked /> Domande</label>
              <label className="check"><input type="checkbox" name="include" value="exercise" defaultChecked /> Esercizi</label>
            </fieldset>
            <fieldset className="checks"><legend>Argomenti (nessuno = tutti)</legend>
              {(topics.data?.items ?? []).map((t) => <label key={t.id} className="check"><input type="checkbox" name="topicIds" value={t.id} /> {t.title}</label>)}
            </fieldset>
            <p className="note">Gli elementi più recenti degli argomenti scelti, senza estrazioni nascoste. La correzione automatica vale solo per scelta multipla e risposte verificabili.</p>
          </Form>
        </Disclosure>
      </Section>
      <Section title={`Banca domande${questions.data ? ` (${questions.data.items.length})` : ""}`}>
        {questions.data && questions.data.items.length > 0 && (
          <ul className="questions">
            {questions.data.items.slice(0, 30).map((q) => (
              <li key={q.id}><Pill tone={q.provenance === "real_exam" ? "wine" : q.provenance === "generated" ? "warn" : "muted"}>{provenanceLabel[q.provenance]}</Pill> <InlineText text={q.prompt} />{q.collectedOn && <span className="small muted"> · {formatDate(q.collectedOn)}</span>}</li>
            ))}
          </ul>
        )}
        <Disclosure summary="Nuova domanda">
          <Form submit="Aggiungi la domanda" onSubmit={(d) => {
            const options = (val(d, "options") ?? "").split("\n").map((o) => o.trim()).filter(Boolean);
            const mc = val(d, "format") === "multiple_choice";
            return academySend("/questions", "POST", {
              subjectId: subject.id, prompt: val(d, "prompt"), format: val(d, "format"), answer: val(d, "answer") ?? "", provenance: val(d, "provenance"), provenanceNote: val(d, "note") ?? "",
              collectedOn: val(d, "collected"), topicId: val(d, "topicId"), ...(mc ? { choices: { options, correct: (num(d, "correct") ?? 1) - 1 } } : {}),
            });
          }}>
            <Field label="Domanda"><textarea name="prompt" rows={2} required maxLength={4000} /></Field>
            <div className="row">
              <Select label="Formato" name="format" options={{ open: "Aperta", oral: "Orale", written: "Scritta", multiple_choice: "Scelta multipla" }} />
              <Select label="Provenienza" name="provenance" options={{ real_exam: "Esame reale", teacher: "Docente", user: "Personale" }} defaultValue="user" />
              <Field label="Raccolta il"><input name="collected" type="date" /></Field>
            </div>
            <Field label="Opzioni (scelta multipla, una per riga)"><textarea name="options" rows={3} /></Field>
            <div className="row">
              <Field label="Opzione corretta (numero)"><input name="correct" type="number" min={1} max={8} /></Field>
              <Select label="Argomento" name="topicId" options={[["", "—"], ...(topics.data?.items ?? []).map((t) => [t.id, t.title] as [string, string])]} />
            </div>
            <Field label="Risposta di riferimento"><textarea name="answer" rows={2} maxLength={20000} /></Field>
            <Field label="Nota sulla provenienza"><input name="note" maxLength={500} placeholder="es. Appello di giugno, domanda 3" /></Field>
          </Form>
        </Disclosure>
        <p className="note">Le domande generate (anche da JARVIS) restano etichettate come tali e non diventano mai «esame reale».</p>
      </Section>
      <p className="small"><a href={href(chapterPath(subject.id, "exercises"))}>Esercizi del capitolo ›</a></p>
    </div>
  );
}
