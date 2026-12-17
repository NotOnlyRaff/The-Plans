import { useState } from "react";
import type { AcademyCareer, AcademyExam, AcademySitting } from "@the-plan/contracts/world-academy";
import { academySend, bookingLabel, certaintyLabel, daysBetween, examModeLabel, formatDate, formatTime, localToIso, outcomeLabel, romeToday, sittingStatusLabel, useAcademy } from "../api";
import { RequestError } from "../../../missions/missionClient";
import { openMission } from "../book/MissionLayer";
import { chapterPath } from "../book/locations";
import { Action, Disclosure, Empty, Field, Form, href, Loading, PageTitle, Pill, Section, Select, num, val } from "../ui";
import type { Ctx, Spread } from "./types";

/** Sprint 07 · Appelli and university career: subject ≠ exam ≠ sitting ≠ attempt; dates carry their certainty. */
export const examPlannerSpread = (ctx: Ctx): Spread => ({ left: <Sittings ctx={ctx} />, right: <ExamsBySubject ctx={ctx} />, heads: ["Appelli", "Esami e appelli"] });
export const careerSpread = (ctx: Ctx): Spread => ({ left: <CareerTotals />, right: <CareerExams ctx={ctx} />, heads: ["Carriera universitaria", "Esami"] });

type Row = AcademySitting & { exam: AcademyExam };

function Sittings({ ctx }: { ctx: Ctx }) {
  const exams = ctx.exams;
  const today = romeToday();
  const rows: Row[] = (exams.data?.items ?? []).flatMap((exam) => exam.sittings.map((s) => ({ ...s, exam })));
  const id = ctx.query.get("appello");
  const week = ctx.query.get("settimana") ?? undefined;
  const visible = id ? rows.filter((s) => s.id === id) : rows;
  const upcoming = visible.filter((s) => s.onDate && (id || s.onDate >= today && s.status !== "cancelled" && s.status !== "held")).sort((a, b) => a.onDate!.localeCompare(b.onDate!));
  const unknown = visible.filter((s) => !s.onDate && s.status !== "cancelled");
  const title = (id: string) => ctx.subjects.find((s) => s.id === id)?.title;
  return (
    <div>
      <PageTitle kicker="Appelli" id="page-title">{id ? "Dettaglio appello" : "Prossimi appelli"}</PageTitle>
      {id && <p className="row"><a href={href("agenda", { settimana: week })}>← Settimana</a><a href={href("esami", { settimana: week })}>Tutti gli appelli</a></p>}
      {!exams.data ? <Loading error={exams.error} /> : upcoming.length === 0 && unknown.length === 0 ? <Empty>Nessun appello in programma.</Empty> : (
        <ol className="timeline">
          {upcoming.map((s) => {
            const days = daysBetween(today, s.onDate!);
            return (
              <li key={s.id} className={`timeline__item timeline__item--${s.certainty}`}>
                <span className="timeline__date"><strong>{formatDate(s.onDate, "short")}</strong><span className="muted small">{days === 0 ? "oggi" : days < 0 ? `${-days} g fa` : `tra ${days} g`}</span></span>
                <div>
                  <p><strong>{id ? s.exam.title : <a href={href("esami", { appello: s.id, settimana: week })}>{s.exam.title}</a>}</strong>{title(s.exam.subjectId) && title(s.exam.subjectId) !== s.exam.title && <span className="muted"> · {title(s.exam.subjectId)}</span>}</p>
                  <p className="small">
                    <Pill tone={s.certainty === "confirmed" ? "ink" : "warn"}>{certaintyLabel[s.certainty]}</Pill> <Pill tone="muted">{bookingLabel[s.booking]}</Pill>
                    {s.status === "changed" && <> <Pill tone="warn">{sittingStatusLabel.changed}</Pill></>}
                    {s.startsAt && <span className="muted"> · {formatTime(s.startsAt)}</span>}{s.location && <span className="muted"> · {s.location}</span>}
                  </p>
                  {id && <p>{sittingStatusLabel[s.status]} · {s.mode || examModeLabel[s.exam.mode]}{s.bookingDeadline && ` · Prenotazione entro il ${formatDate(s.bookingDeadline)}`}{s.notes && ` · ${s.notes}`}</p>}
                  <div className="row small">
                    <Preparation sitting={s} />
                    {s.status !== "cancelled" && s.status !== "held" && s.booking !== "booked" && <Action className="link" label="Segna prenotato" run={() => academySend(`/sittings/${s.id}`, "PUT", { booking: "booked", expectedVersion: s.version })} />}
                  </div>
                </div>
              </li>
            );
          })}
          {unknown.map((s) => (
            <li key={s.id} className="timeline__item timeline__item--unknown">
              <span className="timeline__date"><strong>?</strong><span className="muted small">data non nota</span></span>
              <div><p><strong>{s.exam.title}</strong></p><p className="small muted">La data non viene stimata: aggiornala quando è pubblicata.</p><Preparation sitting={s} /></div>
            </li>
          ))}
        </ol>
      )}
      <p className="note">Una data provvisoria o stimata non è mai mostrata come certa. Gli appelli con data confermata o provvisoria sono anche nel calendario di Temporal Command.</p>
    </div>
  );
}

function Preparation({ sitting }: { sitting: Row }) {
  const [opened, setOpened] = useState(false);
  const task = sitting.prepTaskId;
  if (task) return <button type="button" className="link" onClick={() => openMission(task)}>Missione di preparazione</button>;
  if (sitting.status === "held" || sitting.status === "cancelled") return null;
  return <details className="disclosure" onToggle={(e) => { if (e.currentTarget.open) setOpened(true); }}>
    <summary>Prepara un piano</summary>
    {opened && <div className="disclosure__body"><PrepPlan sitting={sitting} /></div>}
  </details>;
}

function PrepPlan({ sitting }: { sitting: Row }) {
  const topics = useAcademy<{ items: { id: string; title: string; parentId: string | null }[] }>(`/subjects/${sitting.exam.subjectId}/topics`);
  if (!topics.data) return <Loading error={topics.error} />;
  const dated = sitting.onDate && ["confirmed", "provisional"].includes(sitting.certainty);
  return (
    <Form submit="Crea la missione di preparazione" onSubmit={async (d) => {
      const topicIds = d.getAll("topicIds");
      if (topicIds.length > 60) throw new Error("Seleziona al massimo 60 argomenti.");
      try {
        const result = await academySend<{ taskId: string }>(`/sittings/${sitting.id}/prep-plan`, "POST", { topicIds });
        openMission(result.taskId);
      } catch (error) {
        if (!(error instanceof RequestError && error.status === 409 && typeof error.details.taskId === "string")) throw error;
        openMission(error.details.taskId);
      }
    }}>
      <p className="note">Una missione {dated ? "con scadenza il giorno prima dell’appello" : "senza scadenza finché la data è incerta"} e una sotto-missione per ogni argomento scelto. Il calendario resta invariato.</p>
      <fieldset className="checks"><legend>Argomenti</legend>
        {topics.data.items.map((t) => <label key={t.id} className="check"><input type="checkbox" name="topicIds" value={t.id} defaultChecked={!t.parentId} /> {t.title}</label>)}
        {topics.data.items.length === 0 && <span className="muted">Il capitolo non ha argomenti: la missione sarà senza sotto-missioni.</span>}
      </fieldset>
    </Form>
  );
}

function ExamsBySubject({ ctx }: { ctx: Ctx }) {
  const exams = ctx.exams;
  return (
    <div>
      <PageTitle kicker="Appelli">Esami per capitolo</PageTitle>
      {!exams.data ? <Loading error={exams.error} /> : ctx.subjects.map((subject) => {
        const list = exams.data!.items.filter((e) => e.subjectId === subject.id);
        if (!list.length) return null;
        return (
          <Section key={subject.id} title={<a href={href(chapterPath(subject.id, "exams"))}>{subject.title}</a>}>
            {list.map((e) => <ExamCard key={e.id} exam={e} />)}
          </Section>
        );
      })}
      <Section title="Nuovo esame">
        {ctx.subjects.length === 0 ? <Empty>Crea prima un capitolo.</Empty> : <NewExam subjects={ctx.subjects.map((s) => [s.id, s.title] as [string, string])} />}
      </Section>
    </div>
  );
}

export function NewExam({ subjects, subjectId }: { subjects?: [string, string][]; subjectId?: string }) {
  return (
    <Form submit="Aggiungi l’esame" onSubmit={(d) => academySend("/exams", "POST", { subjectId: subjectId ?? val(d, "subjectId"), title: val(d, "title"), mode: val(d, "mode"), grading: val(d, "grading"), credits: num(d, "credits") })}>
      {subjects && <Select label="Capitolo" name="subjectId" options={subjects} required />}
      <Field label="Nome dell’esame"><input name="title" required maxLength={160} /></Field>
      <div className="row">
        <Select label="Modalità" name="mode" options={examModeLabel} defaultValue="written" />
        <Select label="Valutazione" name="grading" options={{ grade30: "In trentesimi", pass_fail: "Idoneità" }} />
        <Field label="CFU"><input name="credits" type="number" min={0} max={60} /></Field>
      </div>
    </Form>
  );
}

export function ExamCard({ exam }: { exam: AcademyExam }) {
  return (
    <article className="card">
      <h4>{exam.title} <span className="muted small">· {examModeLabel[exam.mode] ?? exam.mode}{exam.credits != null ? ` · ${exam.credits} CFU` : ""}{exam.grading === "pass_fail" ? " · idoneità" : ""}</span></h4>
      {exam.prerequisites.length > 0 && <p className="small muted">Propedeuticità: {exam.prerequisites.map((p) => p.title).join(", ")}</p>}
      <ul className="plain small">
        {exam.sittings.map((s) => (
          <li key={s.id}>
            <a href={href("esami", { appello: s.id })}>{s.onDate ? formatDate(s.onDate, "long") : "Data non nota"}</a> · {certaintyLabel[s.certainty]} · {sittingStatusLabel[s.status]}
            {s.status !== "held" && s.status !== "cancelled" && <Disclosure summary="Aggiorna">
              <Form submit="Aggiorna l’appello" reset={false} onSubmit={(d) => academySend(`/sittings/${s.id}`, "PUT", { onDate: val(d, "onDate") ?? null, certainty: val(d, "certainty"), booking: val(d, "booking"), status: val(d, "status"), expectedVersion: s.version })}>
                <div className="row">
                  <Field label="Data"><input name="onDate" type="date" defaultValue={s.onDate ?? ""} /></Field>
                  <Select label="Certezza" name="certainty" options={certaintyLabel} defaultValue={s.certainty} />
                </div>
                <div className="row">
                  <Select label="Prenotazione" name="booking" options={bookingLabel} defaultValue={s.booking} />
                  <Select label="Stato" name="status" options={sittingStatusLabel} defaultValue={s.status} />
                </div>
              </Form>
            </Disclosure>}
          </li>
        ))}
      </ul>
      {exam.attempts.length > 0 && <p className="small">Esiti: {exam.attempts.map((a) => `${outcomeLabel[a.outcome]}${a.grade ? ` ${a.grade}${a.honors ? " e lode" : ""}` : ""} (${formatDate(a.attemptedOn)}${a.source === "official" ? ", verbalizzato" : ""})`).join("; ")}</p>}
      <Disclosure summary="Nuovo appello">
        <Form submit="Aggiungi l’appello" onSubmit={(d) => {
          const at = val(d, "at");
          const certainty = val(d, "certainty") ?? "confirmed";
          const date = val(d, "onDate") ?? at?.slice(0, 10);
          return academySend(`/exams/${exam.id}/sittings`, "POST", {
            certainty, onDate: certainty === "unknown" ? null : date ?? null, ...(at && certainty !== "unknown" ? { startsAt: localToIso(at), endsAt: new Date(new Date(at).getTime() + (num(d, "hours") ?? 2) * 3_600_000).toISOString() } : {}),
            location: val(d, "location") ?? "", booking: val(d, "booking"),
          });
        }}>
          <div className="row">
            <Field label="Data"><input name="onDate" type="date" /></Field>
            <Select label="Certezza" name="certainty" options={certaintyLabel} defaultValue="confirmed" />
          </div>
          <div className="row">
            <Field label="Inizio (facoltativo)"><input name="at" type="datetime-local" /></Field>
            <Field label="Durata (ore)"><input name="hours" type="number" min={1} max={8} defaultValue={2} /></Field>
          </div>
          <div className="row">
            <Field label="Sede"><input name="location" maxLength={200} /></Field>
            <Select label="Prenotazione" name="booking" options={bookingLabel} defaultValue="planned" />
          </div>
        </Form>
      </Disclosure>
      <Disclosure summary="Registra un esito">
        <AttemptForm exam={exam} />
      </Disclosure>
    </article>
  );
}

function AttemptForm({ exam }: { exam: AcademyExam }) {
  return (
    <Form submit="Registra l’esito" onSubmit={(d) => academySend(`/exams/${exam.id}/attempts`, "POST", {
      attemptedOn: val(d, "on"), outcome: val(d, "outcome"), grade: exam.grading === "grade30" ? num(d, "grade") ?? null : null, honors: d.get("honors") === "on",
      source: val(d, "source"), sittingId: val(d, "sittingId"), notes: val(d, "notes") ?? "",
    })}>
      <div className="row">
        <Field label="Data"><input name="on" type="date" required defaultValue={romeToday()} /></Field>
        <Select label="Esito" name="outcome" options={outcomeLabel} defaultValue="passed" />
      </div>
      {exam.grading === "grade30" && (
        <div className="row">
          <Field label="Voto (18–30)"><input name="grade" type="number" min={18} max={30} /></Field>
          <label className="check"><input type="checkbox" name="honors" /> Lode</label>
        </div>
      )}
      <div className="row">
        <Select label="Fonte" name="source" options={{ reported: "Indicato da me", official: "Verbalizzato" }} />
        {exam.sittings.length > 0 && <Select label="Appello" name="sittingId" options={[["", "—"], ...exam.sittings.map((s) => [s.id, s.onDate ? formatDate(s.onDate) : "data non nota"] as [string, string])]} />}
      </div>
      <Field label="Note"><input name="notes" maxLength={4000} /></Field>
    </Form>
  );
}

function CareerTotals() {
  const career = useAcademy<AcademyCareer>("/career");
  if (!career.data) return <Loading error={career.error} />;
  const t = career.data.totals;
  return (
    <div>
      <PageTitle kicker="Carriera universitaria" id="page-title">{career.data.profile.degreeCourse || "Il tuo percorso"}</PageTitle>
      <dl className="facts facts--large">
        <div><dt>CFU acquisiti</dt><dd>{t.creditsPassed}{t.plannedCredits ? <span className="muted"> / {t.plannedCredits}</span> : null}</dd></div>
        <div><dt>di cui verbalizzati</dt><dd>{t.creditsPassedOfficial}</dd></div>
        <div><dt>Esami superati</dt><dd>{t.examsPassed}</dd></div>
        <div><dt>Esami da sostenere</dt><dd>{t.examsPending}</dd></div>
        <div><dt>Media aritmetica</dt><dd>{t.mean ?? "—"}</dd></div>
        <div><dt>Media ponderata</dt><dd>{t.weightedMean ?? "—"}</dd></div>
      </dl>
      {t.plannedCredits ? <div className="meter" role="img" aria-label={`${t.creditsPassed} CFU su ${t.plannedCredits}`}><span style={{ width: `${Math.min(100, (t.creditsPassed / t.plannedCredits) * 100)}%` }} /></div> : <p className="note">Indica i CFU previsti nel frontespizio per vedere la proporzione.</p>}
      <Section title="Come sono calcolate">
        <p className="note">{t.criteria}</p>
        {t.examsWithoutCredits > 0 && <p className="note">{t.examsWithoutCredits} esami senza CFU indicati non entrano nella media ponderata.</p>}
        <p className="note">Nessuna previsione di voto o di laurea: solo ciò che è stato registrato.</p>
      </Section>
    </div>
  );
}

function CareerExams({ ctx }: { ctx: Ctx }) {
  const career = useAcademy<AcademyCareer>("/career");
  if (!career.data) return <Loading error={career.error} />;
  return (
    <div>
      <PageTitle kicker="Carriera universitaria">Esami</PageTitle>
      {career.data.exams.length === 0 ? <Empty>Nessun esame registrato. Aggiungili dall’Appelli o dal capitolo.</Empty> : (
        <table className="ledger">
          <thead><tr><th scope="col">Esame</th><th scope="col">CFU</th><th scope="col">Stato</th><th scope="col">Esito</th></tr></thead>
          <tbody>
            {career.data.exams.map((e) => (
              <tr key={e.examId}>
                <th scope="row"><a href={href(chapterPath(e.subjectId, "exams"))}>{e.title}</a>{e.prerequisites.some((p) => !p.satisfied) && <span className="small muted"> · propedeuticità da completare</span>}</th>
                <td>{e.credits ?? "—"}</td>
                <td><Pill tone={e.status === "passed" ? "ink" : e.status === "planned" ? "gold" : "muted"}>{{ passed: "Superato", pending: "Da sostenere", planned: "In programma" }[e.status]}</Pill></td>
                <td>{e.result ? `${e.result.grade ?? "idoneo"}${e.result.honors ? " e lode" : ""} · ${formatDate(e.result.on)}${e.result.source === "official" ? " · verbalizzato" : ""}` : "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <p className="note">Per registrare un esito apri l’esame in <a href={href("esami")}>Agenda · Appelli</a>. {ctx.subjects.length} capitoli attivi.</p>
      <Action className="link" label="Aggiorna" run={async () => { window.dispatchEvent(new Event("the-plan:data-change")); }} />
    </div>
  );
}
