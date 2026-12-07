import type { AcademyAnalytics, AcademyFlashcard, AcademyStudySession, AcademySubject, AcademyTopic } from "@the-plan/contracts/world-academy";
import { academySend, addDays, formatDate, formatMinutes, formatTime, learningStateLabel, romeToday, sessionKindLabel, sessionStatusLabel, useAcademy } from "../api";
import { Action, Disclosure, Empty, Field, Form, href, Loading, PageTitle, Pill, Section, Select, val } from "../ui";
import { InlineText } from "../editor/BlockView";
import type { Ctx, Spread } from "../pages/types";

/** Sprint 07 · flashcards and spaced review, study sessions of a chapter, progress without scores. */
export const reviewSpread = (ctx: Ctx, s: AcademySubject): Spread => ({ left: <Cards subject={s} />, right: <ReviewDesk ctx={ctx} subject={s} />, heads: [`${s.title} · Ripasso`, "Ripasso distribuito"] });
export const sessionsSpread = (ctx: Ctx, s: AcademySubject): Spread => ({ left: <SessionLog subject={s} />, right: <StartSession ctx={ctx} subject={s} />, heads: [`${s.title} · Sessioni`, "Studiare ora"] });
export const progressSpread = (_ctx: Ctx, s: AcademySubject): Spread => ({ left: <Declared subject={s} />, right: <Recorded subject={s} />, heads: [`${s.title} · Progressi`, "Tempo e verifiche"] });

function Cards({ subject }: { subject: AcademySubject }) {
  const cards = useAcademy<{ items: AcademyFlashcard[] }>(`/flashcards?subjectId=${subject.id}`);
  const topics = useAcademy<{ items: AcademyTopic[] }>(`/subjects/${subject.id}/topics`);
  return (
    <div>
      <PageTitle kicker="Ripasso" id="page-title">Flashcard</PageTitle>
      <Form submit="Aggiungi la flashcard" onSubmit={(d) => academySend("/flashcards", "POST", { subjectId: subject.id, topicId: val(d, "topicId"), front: val(d, "front"), back: val(d, "back") ?? "", spaced: d.get("spaced") === "on" })}>
        <Field label="Domanda"><textarea name="front" rows={2} required maxLength={2000} /></Field>
        <Field label="Risposta"><textarea name="back" rows={2} maxLength={4000} /></Field>
        <div className="row">
          <Select label="Argomento" name="topicId" options={[["", "—"], ...(topics.data?.items ?? []).map((t) => [t.id, t.title] as [string, string])]} />
          <label className="check"><input type="checkbox" name="spaced" defaultChecked /> Nel ripasso distribuito</label>
        </div>
      </Form>
      {!cards.data ? <Loading error={cards.error} /> : cards.data.items.length === 0 ? <Empty>Nessuna flashcard.</Empty> : (
        <ul className="cards">
          {cards.data.items.map((c) => (
            <li key={c.id} className={c.suspended ? "is-off" : undefined}>
              <p className="cards__front"><InlineText text={c.front} /></p>
              <p className="small muted">{c.spaced ? (c.suspended ? "Sospesa" : `Scatola ${c.box} · prossimo ripasso ${c.dueOn ? formatDate(c.dueOn) : "—"}`) : "Fuori dal ripasso"}{c.origin === "agent" ? " · proposta da JARVIS" : c.origin === "import" ? " · importata" : ""}</p>
              <p className="row small">
                {c.spaced && !c.suspended && <Action className="link" label="Sospendi" run={() => academySend(`/flashcards/${c.id}/adjust`, "POST", { action: "suspend", expectedVersion: c.version })} />}
                {c.suspended && <Action className="link" label="Riprendi" run={() => academySend(`/flashcards/${c.id}/adjust`, "POST", { action: "resume", expectedVersion: c.version })} />}
                <Action className="link" label="Archivia" run={() => academySend(`/flashcards/${c.id}`, "PUT", { archived: true, expectedVersion: c.version })} />
              </p>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function ReviewDesk({ ctx, subject }: { ctx: Ctx; subject: AcademySubject }) {
  const due = useAcademy<{ items: AcademyFlashcard[]; today: string }>(`/review/due?subjectId=${subject.id}`);
  return (
    <div>
      <PageTitle kicker="Ripasso distribuito">Da ripassare oggi</PageTitle>
      {!due.data ? <Loading error={due.error} /> : (
        <>
          <p className="big-number">{due.data.items.length}</p>
          <p className="center">{due.data.items.length === 1 ? "flashcard in scadenza" : "flashcard in scadenza"}</p>
          {due.data.items.length > 0 && <p className="center"><a className="button primary" href={href(`studio/ripasso/${subject.id}`, { da: ctx.route })}>Inizia il ripasso</a></p>}
        </>
      )}
      <Section title="La regola, per esteso">
        <p className="note">Scatole di Leitner: una carta nuova è da ripassare oggi. «Bene» la sposta alla scatola successiva, «Facile» di due, «Difficile» la lascia dov’è con metà intervallo, «Di nuovo» la riporta alla prima. Intervalli: 1, 2, 4, 8, 16, 32, 64, 128 giorni.</p>
        <p className="note">Ogni ripasso registra scatola e data prima e dopo: puoi sempre ricostruire perché una carta compare oggi. Nessuna serie da mantenere, nessuna penalità per i giorni saltati.</p>
      </Section>
    </div>
  );
}

function SessionLog({ subject }: { subject: AcademySubject }) {
  const today = romeToday();
  const sessions = useAcademy<{ items: AcademyStudySession[] }>(`/sessions?subjectId=${subject.id}&from=${addDays(today, -60)}&to=${addDays(today, 30)}`);
  return (
    <div>
      <PageTitle kicker="Sessioni" id="page-title">Diario di studio</PageTitle>
      {!sessions.data ? <Loading error={sessions.error} /> : sessions.data.items.length === 0 ? <Empty>Nessuna sessione negli ultimi due mesi.</Empty> : (
        <table className="ledger">
          <thead><tr><th scope="col">Quando</th><th scope="col">Cosa</th><th scope="col">Previsto</th><th scope="col">Registrato</th></tr></thead>
          <tbody>
            {sessions.data.items.map((s) => (
              <tr key={s.id}>
                <td>{formatDate((s.startedAt ?? s.plannedStart ?? s.plannedDate) as string)}{(s.startedAt ?? s.plannedStart) ? ` ${formatTime(s.startedAt ?? s.plannedStart)}` : ""}</td>
                <td>{sessionKindLabel[s.kind]}{s.topicTitle ? ` · ${s.topicTitle}` : ""}{s.goal ? <span className="small muted"> · {s.goal}</span> : null} <Pill tone={s.status === "completed" ? "ink" : "muted"}>{sessionStatusLabel[s.status]}</Pill></td>
                <td>{s.plannedMinutes ? formatMinutes(s.plannedMinutes) : "—"}</td>
                <td>{s.status === "completed" || s.status === "abandoned" ? (s.timer ? formatMinutes(Math.round(s.activeSeconds / 60)) : "senza timer") : "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

function StartSession({ ctx, subject }: { ctx: Ctx; subject: AcademySubject }) {
  const topics = useAcademy<{ items: AcademyTopic[] }>(`/subjects/${subject.id}/topics`);
  return (
    <div>
      <PageTitle kicker="Studiare ora">Una sessione su {subject.title}</PageTitle>
      {ctx.overview.liveSession ? <p className="live-strip"><Pill tone="wine">In corso</Pill> C’è già una sessione aperta: <a href={href("sessione")}>riprendila</a>.</p> : (
        <Form submit="Inizia adesso" onSubmit={async (d) => {
          await academySend("/sessions", "POST", { subjectId: subject.id, topicId: val(d, "topicId"), kind: val(d, "kind"), goal: val(d, "goal") ?? "", timer: d.get("timer") === "on", start: true, origin: "subject" });
          window.location.hash = href("sessione");
        }}>
          <div className="row">
            <Select label="Argomento" name="topicId" options={[["", "—"], ...(topics.data?.items ?? []).map((t) => [t.id, t.title] as [string, string])]} />
            <Select label="Tipo" name="kind" options={sessionKindLabel} defaultValue="study" />
          </div>
          <Field label="Obiettivo (facoltativo)"><input name="goal" maxLength={500} /></Field>
          <label className="check"><input type="checkbox" name="timer" defaultChecked /> Usa il timer</label>
        </Form>
      )}
      <Disclosure summary="Pianifica per un altro momento">
        <p className="note">Dallo <a href={href("planner")}>Study Planner</a>: la sessione diventa un evento del calendario unico.</p>
      </Disclosure>
    </div>
  );
}

function Declared({ subject }: { subject: AcademySubject }) {
  const topics = useAcademy<{ items: AcademyTopic[] }>(`/subjects/${subject.id}/topics`);
  if (!topics.data) return <Loading error={topics.error} />;
  const total = topics.data.items.length;
  const by = topics.data.items.reduce<Record<string, number>>((m, t) => ({ ...m, [t.learningState ?? "none"]: (m[t.learningState ?? "none"] ?? 0) + 1 }), {});
  return (
    <div>
      <PageTitle kicker="Progressi" id="page-title">Ciò che hai dichiarato</PageTitle>
      {total === 0 ? <Empty>Nessun argomento.</Empty> : (
        <ul className="bars" aria-label="Argomenti per stato dichiarato">
          {[...Object.keys(learningStateLabel), "none"].filter((k) => by[k]).map((k) => (
            <li key={k}><span className="bars__label">{learningStateLabel[k] ?? "Senza stato"}</span><span className="bars__track"><span style={{ width: `${(by[k]! / total) * 100}%` }} /></span><span className="bars__value">{by[k]}</span></li>
          ))}
        </ul>
      )}
      <p className="note">Autovalutazioni attuali di {total} argomenti. «Verificato» significa solo che l’hai segnato tu dopo una verifica: il libro non ne deduce la preparazione.</p>
    </div>
  );
}

function Recorded({ subject }: { subject: AcademySubject }) {
  const to = romeToday();
  const data = useAcademy<AcademyAnalytics>(`/analytics?from=${addDays(to, -29)}&to=${to}&subjectId=${subject.id}`);
  if (!data.data) return <Loading error={data.error} />;
  const a = data.data;
  return (
    <div>
      <PageTitle kicker="Ultimi 30 giorni">Registrato e verificato</PageTitle>
      <dl className="facts">
        <div><dt>Tempo registrato</dt><dd>{formatMinutes(Math.round(a.sessions.activeSeconds / 60))}</dd></div>
        <div><dt>Tempo pianificato</dt><dd>{formatMinutes(a.sessions.plannedMinutes)}</dd></div>
        <div><dt>Sessioni svolte</dt><dd>{a.sessions.completed}</dd></div>
        <div><dt>Interrotte</dt><dd>{a.sessions.abandoned}</dd></div>
        <div><dt>Tentativi di esercizi</dt><dd>{a.exercises.attempts}</dd></div>
        <div><dt>Ripassi</dt><dd>{a.flashcards.reviews}</dd></div>
        <div><dt>Errori aperti</dt><dd>{a.errors.open}</dd></div>
        <div><dt>Argomenti studiati</dt><dd>{a.topics.studied}</dd></div>
      </dl>
      {a.exercises.attempts > 0 && <p className="small">Esiti: {Object.entries(a.exercises.byOutcome).map(([k, n]) => `${n} ${{ correct: "corretti", wrong: "errati", partial: "parziali", unassessed: "da valutare" }[k] ?? k}`).join(", ")} · fonti: {Object.entries(a.exercises.bySource).map(([k, n]) => `${n} ${{ deterministic: "verifica automatica", self: "autovalutazione", manual: "correzione", none: "nessuna" }[k] ?? k}`).join(", ")}.</p>}
      {a.byDay.length > 0 && (
        <div className="spark" role="img" aria-label="Minuti registrati per giorno">
          {a.byDay.map((d) => <span key={d.day} title={`${formatDate(d.day)}: ${formatMinutes(Math.round(d.activeSeconds / 60))}`} style={{ height: `${Math.min(100, (d.activeSeconds / 3600 / 4) * 100)}%` }} />)}
        </div>
      )}
      <Section title="Che cosa significano">{a.notes.map((n) => <p key={n} className="note">{n}</p>)}</Section>
    </div>
  );
}
