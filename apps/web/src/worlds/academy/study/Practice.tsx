import { useEffect, useRef, useState } from "react";
import type { AcademyAssessmentRun, AcademyExercise, AcademyFlashcard, AcademySubject, ReviewGrade } from "@the-plan/contracts/world-academy";
import { versionConflict } from "../../../missions/missionClient";
import { academyGet, academySend, attemptOutcomeLabel, errorText, evaluationLabel, exerciseKindLabel, exerciseSourceLabel, formatDate, formatDuration, useAcademy, useAcademyTimed, useTicker } from "../api";
import { chapterPath } from "../book/locations";
import { DocumentView, InlineText } from "../editor/BlockView";
import { Action, Empty, Field, Form, href, Loading, Pill, Section, Select, val } from "../ui";

/** Sprint 07 · active recall tools of the Study Mode: review session, exam simulation, exercise attempt. */
const gradeLabel: Record<ReviewGrade, string> = { again: "Di nuovo", hard: "Difficile", good: "Bene", easy: "Facile" };
const gradeKeys: ReviewGrade[] = ["again", "hard", "good", "easy"];

export function ReviewSession({ subjectId, subjects }: { subjectId: string | null; subjects: AcademySubject[] }) {
  const [queue, setQueue] = useState<AcademyFlashcard[] | null>(null);
  const [index, setIndex] = useState(0);
  const [shown, setShown] = useState(false);
  const [done, setDone] = useState<Record<ReviewGrade, number>>({ again: 0, hard: 0, good: 0, easy: 0 });
  const [error, setError] = useState<string | null>(null);
  const busy = useRef(false);
  useEffect(() => {
    let active = true;
    void academyGet<{ items: AcademyFlashcard[] }>(`/review/due${subjectId ? `?subjectId=${subjectId}` : ""}`).then((r) => { if (active) setQueue(r.items); }, (e) => { if (active) setError(errorText(e)); });
    return () => { active = false; };
  }, [subjectId]);
  const card = queue?.[index];
  const grade = async (g: ReviewGrade) => {
    if (!card || busy.current) return;
    busy.current = true; setError(null);
    try {
      await academySend(`/flashcards/${card.id}/review`, "POST", { grade: g, expectedVersion: card.version });
      setDone((d) => ({ ...d, [g]: d[g] + 1 })); setShown(false); setIndex((i) => i + 1);
    } catch (e) { setError(errorText(e)); } finally { busy.current = false; }
  };
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.target as HTMLElement | null)?.closest("input, textarea, select")) return;
      if (event.key === " " && !shown) { event.preventDefault(); setShown(true); }
      else if (shown && ["1", "2", "3", "4"].includes(event.key)) { event.preventDefault(); void grade(gradeKeys[Number(event.key) - 1]!); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });
  const subject = subjects.find((s) => s.id === subjectId);
  if (!queue) return <Loading error={error ?? undefined} />;
  const total = Object.values(done).reduce((a, b) => a + b, 0);
  return (
    <div className="review">
      <h1 className="desk__heading" id="page-title" tabIndex={-1}>Ripasso{subject ? ` · ${subject.title}` : ""}</h1>
      {!card ? (
        <div className="review__end">
          <p className="big-number">{total}</p>
          <p className="center">{total ? "ripassi registrati in questa sessione" : "Nessuna flashcard da ripassare oggi."}</p>
          {total > 0 && <p className="center small">{gradeKeys.filter((g) => done[g]).map((g) => `${gradeLabel[g]}: ${done[g]}`).join(" · ")}</p>}
          <p className="center"><a className="button" href={subjectId ? href(chapterPath(subjectId, "review")) : href("planner")}>Torna al libro</a></p>
        </div>
      ) : (
        <>
          <p className="review__progress" aria-live="polite">{index + 1} di {queue.length}</p>
          <article className={`flashcard${shown ? " flashcard--shown" : ""}`}>
            <div className="flashcard__front"><InlineText text={card.front} /></div>
            {shown && <div className="flashcard__back"><InlineText text={card.back || "(nessuna risposta scritta)"} /></div>}
          </article>
          {!shown ? <p className="center"><button type="button" className="primary" onClick={() => setShown(true)} autoFocus>Mostra la risposta <kbd>spazio</kbd></button></p> : (
            <div className="grades" role="group" aria-label="Come è andata?">
              {gradeKeys.map((g, i) => <button key={g} type="button" className={`grade grade--${g}`} onClick={() => void grade(g)}>{gradeLabel[g]} <kbd>{i + 1}</kbd></button>)}
            </div>
          )}
          <p className="note center">Scatola attuale: {card.box}. La prossima data dipende solo dalla risposta che scegli (regola nel capitolo, sezione Ripasso).</p>
        </>
      )}
      {error && <p className="form-error" role="alert">{error}</p>}
    </div>
  );
}

export function ExamRun({ id }: { id: string }) {
  const run = useAcademyTimed<AcademyAssessmentRun>(`/runs/${id}`);
  const [answers, setAnswers] = useState<Record<number, string>>({});
  // Versions only grow: the answer of the last save is used until the refreshed run catches up.
  const [savedVersion, setSavedVersion] = useState(0);
  const [status, setStatus] = useState<string | null>(null);
  const data = run.data;
  const now = useTicker(data?.status === "running" && Boolean(data.durationMinutes));
  if (!data) return <Loading error={run.error} />;
  const v = Math.max(savedVersion, data.version);
  const skew = Date.parse(data.serverNow) - data.receivedAt;
  const left = data.durationMinutes ? Math.max(0, Date.parse(data.startedAt) + data.durationMinutes * 60_000 - (Math.max(now, data.receivedAt) + skew)) / 1000 : null;
  const save = async (index: number) => {
    const value = answers[index];
    if (value === undefined || value === data.answers[index]?.answer) return;
    setStatus("Salvataggio…");
    try {
      const r = await academySend<{ version: number }>(`/runs/${id}/answers`, "PUT", { index, answer: value, expectedVersion: v });
      setSavedVersion((x) => Math.max(x, r.version)); setStatus("Risposte salvate");
    } catch (e) { setStatus(versionConflict(e) ? "La simulazione è stata aggiornata altrove: ricarica la pagina." : errorText(e)); }
  };
  return (
    <div className="exam-run">
      <h1 className="desk__heading" id="page-title" tabIndex={-1}>Simulazione d’esame</h1>
      <p className="small muted">Iniziata il {new Date(data.startedAt).toLocaleString("it-IT")}{left !== null && data.status === "running" ? ` · tempo rimasto ${formatDuration(left)}` : ""}{data.status !== "running" ? ` · consegnata` : ""}</p>
      {left === 0 && data.status === "running" && <p className="notice">Il tempo indicato è scaduto: puoi comunque consegnare quando vuoi.</p>}
      <ol className="exam-run__items">
        {data.items.map((item, i) => {
          const a = data.answers[i]!;
          return (
            <li key={`${item.kind}:${item.id}`} className="exam-run__item">
              <p className="small muted">{item.kind === "question" ? "Domanda" : "Esercizio"}{item.deterministic ? " · correzione automatica" : " · autovalutazione"}</p>
              <p className="exam-run__prompt"><InlineText text={item.prompt} /></p>
              {data.status === "running" ? (
                item.options ? (
                  <fieldset className="choices"><legend className="sr-only">Opzioni</legend>
                    {item.options.map((o, j) => <label key={j} className="check"><input type="radio" name={`q${i}`} value={j} defaultChecked={a.answer === String(j)} onChange={() => { setAnswers((m) => ({ ...m, [i]: String(j) })); }} onBlur={() => void save(i)} /> <InlineText text={o} /></label>)}
                  </fieldset>
                ) : <textarea aria-label={`Risposta ${i + 1}`} rows={4} defaultValue={a.answer} onChange={(e) => setAnswers((m) => ({ ...m, [i]: e.target.value }))} onBlur={() => void save(i)} />
              ) : (
                <>
                  <p className="exam-run__answer"><strong>Risposta:</strong> {item.options && a.answer ? item.options[Number(a.answer)] : a.answer || <span className="muted">nessuna</span>}</p>
                  <p><Pill tone={a.outcome === "correct" ? "ink" : a.outcome === "wrong" ? "wine" : "muted"}>{attemptOutcomeLabel[a.outcome]}</Pill> <span className="small muted">{evaluationLabel[a.evaluationSource]}</span></p>
                  {item.solution && <div className="exam-run__solution"><strong>Soluzione di riferimento</strong><p>{item.solution}</p></div>}
                  {!item.deterministic && data.status === "submitted" && (
                    <p className="row small">{(["correct", "partial", "wrong"] as const).map((o) => <Action key={o} className="link" label={attemptOutcomeLabel[o]} run={() => academySend(`/runs/${id}/evaluate`, "POST", { index: i, outcome: o, evaluationSource: "self", expectedVersion: v })} />)}</p>
                  )}
                </>
              )}
            </li>
          );
        })}
      </ol>
      {status && <p className="small" role="status">{status}</p>}
      {data.status === "running" ? (
        <Action className="primary" label="Consegna" confirm="Consegnare la simulazione? Le soluzioni verranno mostrate." run={async () => {
          for (const k of Object.keys(answers)) await save(Number(k));
          const fresh = await academyGet<AcademyAssessmentRun>(`/runs/${id}`);
          await academySend(`/runs/${id}/submit`, "POST", { expectedVersion: fresh.version });
        }} />
      ) : (
        <Section title="Riflessione">
          <Form key={data.version} submit={data.status === "reviewed" ? "Aggiorna" : "Chiudi la revisione"} reset={false} onSubmit={(d) => academySend(`/runs/${id}/evaluate`, "POST", { reflection: val(d, "reflection") ?? "", reviewed: true, expectedVersion: v })}>
            <Field label="Che cosa ripassare, che cosa è andato bene"><textarea name="reflection" rows={4} defaultValue={data.reflection} maxLength={8000} /></Field>
          </Form>
          <p className="note">Nessun voto stimato: solo esiti per domanda, con la fonte di ogni valutazione.</p>
        </Section>
      )}
    </div>
  );
}

export function ExerciseAttempt({ id }: { id: string }) {
  const exercise = useAcademy<AcademyExercise>(`/exercises/${id}`);
  const [hints, setHints] = useState(false);
  const [last, setLast] = useState<{ id: string; outcome: string; evaluationSource: string } | null>(null);
  const [started] = useState(() => Date.now());
  if (!exercise.data) return <Loading error={exercise.error} />;
  const e = exercise.data;
  const reveal = Boolean(last) || e.attempts.length > 0;
  return (
    <div className="exercise">
      <p className="small muted">{exerciseKindLabel[e.kind]} · {exerciseSourceLabel[e.sourceKind]}{e.sourceLabel ? ` · ${e.sourceLabel}` : ""}{e.difficulty ? ` · difficoltà ${e.difficulty}/5` : ""}{e.answerKey ? " · risposta verificabile" : ""}</p>
      <h1 className="desk__heading" id="page-title" tabIndex={-1}>{e.title}</h1>
      {e.sourceKind === "generated" && <p className="notice">Esercizio generato: non proviene da materiale ufficiale.</p>}
      <Section title="Traccia"><DocumentView document={e.prompt} /></Section>
      {e.hints.blocks.length > 0 && (hints ? <Section title="Suggerimenti"><DocumentView document={e.hints} /></Section> : <button type="button" className="link" onClick={() => setHints(true)}>Mostra un suggerimento</button>)}
      <Section title="Il tuo tentativo">
        <Form submit="Registra il tentativo" onSubmit={async (d) => {
          const r = await academySend<{ id: string; outcome: string; evaluationSource: string }>(`/exercises/${e.id}/attempts`, "POST", { answer: val(d, "answer") ?? "", durationSeconds: Math.min(86_400, Math.round((Date.now() - started) / 1000)) });
          setLast(r);
        }}>
          <Field label="Risposta o svolgimento"><textarea name="answer" rows={6} maxLength={40000} /></Field>
        </Form>
        {last && (
          <p className="attempt-result" role="status">
            <Pill tone={last.outcome === "correct" ? "ink" : last.outcome === "wrong" ? "wine" : "muted"}>{attemptOutcomeLabel[last.outcome]}</Pill> <span className="small muted">{evaluationLabel[last.evaluationSource]}</span>
            {last.outcome === "unassessed" && <span className="row small">Come è andata? {(["correct", "partial", "wrong"] as const).map((o) => <Action key={o} className="link" label={attemptOutcomeLabel[o]} run={async () => { await academySend(`/exercise-attempts/${last.id}`, "PUT", { outcome: o, evaluationSource: "self", solutionViewed: true }); setLast({ ...last, outcome: o, evaluationSource: "self" }); }} />)}</span>}
          </p>
        )}
      </Section>
      {reveal && e.solution.blocks.length > 0 && <Section title="Soluzione"><DocumentView document={e.solution} />{e.explanation.blocks.length > 0 && <DocumentView document={e.explanation} />}</Section>}
      {!reveal && e.solution.blocks.length > 0 && <p className="note">La soluzione compare dopo il primo tentativo.</p>}
      {last && (last.outcome === "wrong" || last.outcome === "partial") && (
        <Section title="Annota l’errore">
          <Form submit="Aggiungi al diario degli errori" onSubmit={(d) => academySend("/errors", "POST", { exerciseId: e.id, attemptId: last.id, topicId: e.topicId ?? undefined, description: val(d, "description"), cause: val(d, "cause") })}>
            <Field label="Che cosa non ha funzionato"><textarea name="description" rows={2} required /></Field>
            <Select label="Causa" name="cause" options={{ unknown: "Non chiara", concept: "Concetto", method: "Metodo", calculation: "Calcolo", reading: "Lettura della traccia", memory: "Memoria", distraction: "Distrazione", other: "Altro" }} />
          </Form>
        </Section>
      )}
      <Section title="Tentativi precedenti">
        {e.attempts.length === 0 ? <Empty>Nessun tentativo.</Empty> : (
          <ul className="plain small">{e.attempts.map((a) => <li key={a.id}>{formatDate(a.attemptedAt)} · <Pill tone={a.outcome === "correct" ? "ink" : a.outcome === "wrong" ? "wine" : "muted"}>{attemptOutcomeLabel[a.outcome]}</Pill> {evaluationLabel[a.evaluationSource]}{a.exerciseVersion !== e.version ? ` · sulla versione ${a.exerciseVersion} dell’esercizio` : ""}</li>)}</ul>
        )}
      </Section>
      <p className="note">Il codice nelle tracce e nelle soluzioni non viene mai eseguito.</p>
    </div>
  );
}
