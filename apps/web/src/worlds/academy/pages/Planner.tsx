import type { AcademyLessonOccurrence, AcademyLessonSeries, AcademyStudySession } from "@the-plan/contracts/world-academy";
import { academySend, addDays, formatDate, formatMinutes, formatTime, lessonKindLabel, localToIso, mondayOf, romeToday, sessionKindLabel, sessionStatusLabel, useAcademy } from "../api";
import { openMission } from "../book/MissionLayer";
import { chapterPath } from "../book/locations";
import { Action, Disclosure, Empty, Field, Form, href, Loading, PageTitle, Pill, Section, Select, num, val } from "../ui";
import type { Ctx, Spread } from "./types";

/** Sprint 07 · Study Planner and lesson timetable: both read and write the one Temporal Command calendar (origin `academy`). */
export function weekOf(value: string | null) {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value) || !Number.isFinite(Date.parse(value)) || addDays(value, 0) !== value) return mondayOf(romeToday());
  return mondayOf(value);
}

export const plannerSpread = (ctx: Ctx): Spread => {
  const week = weekOf(ctx.query.get("settimana"));
  return { left: <Week ctx={ctx} monday={week} />, right: <PlanSide ctx={ctx} monday={week} />, heads: ["Agenda", `Settimana del ${formatDate(week, "long")}`] };
};
export const timetableSpread = (ctx: Ctx): Spread => ({ left: <WeeklyGrid ctx={ctx} />, right: <TimetableSide ctx={ctx} />, heads: ["Orario lezioni", "Lezioni e presenze"] });

const weekdays = ["Lunedì", "Martedì", "Mercoledì", "Giovedì", "Venerdì", "Sabato", "Domenica"];
export function sessionDay(s: Pick<AcademyStudySession, "startedAt" | "plannedStart" | "plannedDate">) {
  const instant = s.startedAt ?? s.plannedStart;
  return instant ? romeToday(new Date(instant)) : s.plannedDate;
}

function Week({ ctx, monday }: { ctx: Ctx; monday: string }) {
  const data = ctx.planner;
  const today = romeToday();
  return (
    <div>
      <PageTitle kicker="Agenda settimanale" id="page-title">{formatDate(monday)} – {formatDate(addDays(monday, 6))}</PageTitle>
      <nav className="weeknav" aria-label="Settimane">
        <a href={href("agenda", { settimana: addDays(monday, -7) })}>‹ precedente</a>
        <a href={href("agenda")}>oggi</a>
        <a href={href("agenda", { settimana: addDays(monday, 7) })}>successiva ›</a>
      </nav>
      {!data.data ? <Loading error={data.error} /> : (
        <ol className="week">
          {weekdays.map((label, i) => {
            const day = addDays(monday, i);
            const lessons = data.data!.lessons.filter((l) => l.onDate === day);
            const sessions = data.data!.sessions.filter((s) => sessionDay(s) === day);
            const sittings = data.data!.sittings.filter((s) => s.onDate === day);
            const missions = data.data!.missions.filter((m) => m.dueOn === day);
            const empty = !lessons.length && !sessions.length && !sittings.length && !missions.length;
            return (
              <li key={day} className={day === today ? "week__day week__day--today" : "week__day"}>
                <h4>{label} <span className="muted">{formatDate(day)}</span></h4>
                {empty && <p className="muted small">Libero</p>}
                <ul className="agenda">
                  {lessons.map((l) => <li key={l.id} className={`agenda__item agenda__item--lesson${l.status === "cancelled" ? " is-off" : ""}`}><span className="agenda__time">{formatTime(l.startsAt)}</span> {lessonKindLabel[l.kind]} · <a href={href(chapterPath(l.subjectId))}>{l.subjectTitle}</a>{l.status === "cancelled" && <Pill tone="muted">annullata</Pill>}</li>)}
                  {sittings.map((s) => <li key={s.id} className="agenda__item agenda__item--exam"><span className="agenda__time">{s.startsAt ? formatTime(s.startsAt) : "—"}</span> Appello · <a href={href("esami", { appello: s.id, settimana: monday })}>{s.examTitle}</a> {s.certainty !== "confirmed" && <Pill tone="warn">{s.certainty === "provisional" ? "provvisoria" : "stimata"}</Pill>}</li>)}
                  {sessions.map((s) => (
                    <li key={s.id} className={`agenda__item agenda__item--session agenda__item--${s.status}`}>
                      <span className="agenda__time">{s.startedAt ? formatTime(s.startedAt) : s.plannedStart ? formatTime(s.plannedStart) : "—"}</span> {sessionKindLabel[s.kind]}{s.subjectTitle ? ` · ${s.subjectTitle}` : ""}{s.topicTitle ? ` — ${s.topicTitle}` : ""}
                      {" "}<Pill tone={s.status === "completed" ? "ink" : s.status === "planned" ? "muted" : "wine"}>{sessionStatusLabel[s.status]}{s.status === "completed" && s.timer ? ` · ${formatMinutes(Math.round(s.activeSeconds / 60))}` : s.plannedMinutes ? ` · ${formatMinutes(s.plannedMinutes)} previsti` : ""}</Pill>
                      {s.status === "planned" && <Action className="link" label="Inizia" run={() => academySend(`/sessions/${s.id}/transition`, "POST", { action: "start", expectedVersion: s.version }).then(() => { window.location.hash = href("sessione"); })} />}
                    </li>
                  ))}
                  {missions.map((m) => <li key={m.id} className="agenda__item agenda__item--mission"><span className="agenda__time">entro</span> <button type="button" className="link" onClick={() => openMission(m.id)}>Missione · {m.title}</button></li>)}
                </ul>
              </li>
            );
          })}
        </ol>
      )}
      <p className="note">Lezioni, appelli e sessioni sono eventi del calendario unico di Temporal Command. Una sessione pianificata resta «pianificata» finché non la avvii: il tempo non si deduce dall’orario.</p>
      {ctx.overview.liveSession && <p className="live-strip"><Pill tone="wine">In corso</Pill> <a href={href("sessione")}>Torna alla sessione di studio</a></p>}
    </div>
  );
}

function PlanSide({ ctx, monday }: { ctx: Ctx; monday: string }) {
  const data = ctx.planner;
  return (
    <div>
      <PageTitle kicker="Sessioni">Pianifica lo studio</PageTitle>
      <Form submit="Pianifica nel calendario" onSubmit={async (d) => {
        const at = val(d, "at"); const day = val(d, "day");
        await academySend("/sessions", "POST", {
          subjectId: val(d, "subjectId"), kind: val(d, "kind"), goal: val(d, "goal") ?? "", plannedMinutes: num(d, "minutes"),
          ...(at ? { plannedStart: localToIso(at) } : { plannedDate: day ?? (romeToday() >= monday && romeToday() <= addDays(monday, 6) ? romeToday() : monday) }),
        });
      }}>
        <Select label="Capitolo" name="subjectId" options={[["", "Studio libero"], ...ctx.subjects.map((s) => [s.id, s.title] as [string, string])]} />
        <div className="row">
          <Select label="Tipo" name="kind" options={sessionKindLabel} defaultValue="study" />
          <Field label="Durata (min)"><input name="minutes" type="number" min={5} max={600} step={5} defaultValue={60} /></Field>
        </div>
        <div className="row">
          <Field label="Giorno e ora"><input name="at" type="datetime-local" /></Field>
          <Field label="oppure solo il giorno"><input name="day" type="date" /></Field>
        </div>
        <Field label="Obiettivo"><input name="goal" maxLength={500} placeholder="es. Esercizi sui limiti notevoli" /></Field>
      </Form>
      <p className="row"><a className="button" href={href("sessione")}>Inizia ora una sessione</a></p>
      {!data.data ? <Loading error={data.error} /> : (
        <>
          <Section title="Settimana selezionata">
            <dl className="facts">
              <div><dt>Minuti pianificati</dt><dd>{formatMinutes(data.data.minutes.planned)}</dd></div>
              <div><dt>Minuti registrati</dt><dd>{formatMinutes(data.data.minutes.recorded)}</dd></div>
            </dl>
            <p className="note">Registrati = timer attivo delle sessioni svolte. Le due cifre non si compensano.</p>
          </Section>
          {data.data.conflicts.length > 0 && <Section title="Sovrapposizioni"><p className="form-error">{data.data.conflicts.length} sovrapposizioni nel calendario di Università. <a href={`#/calendar?date=${monday}`}>Aprile in Temporal Command</a>.</p></Section>}
          <Section title="Ripasso in scadenza">
            {data.data.dueFlashcards.length === 0 ? <Empty>Nessuna flashcard in scadenza.</Empty> : (
              <ul className="plain">{data.data.dueFlashcards.map((d) => <li key={d.subjectId}><a href={href(`studio/ripasso/${d.subjectId}`, { da: ctx.route })}>{d.subjectTitle}</a> · {d.count}</li>)}</ul>
            )}
          </Section>
          {data.data.subjectsWithoutSessions.length > 0 && (
            <Section title="Capitoli senza sessioni da due settimane">
              <ul className="plain">{data.data.subjectsWithoutSessions.map((s) => <li key={s.id}><a href={href(chapterPath(s.id))}>{s.title}</a></li>)}</ul>
              <p className="note">Solo un promemoria: nessuna penalità, nessuna serie da mantenere.</p>
            </Section>
          )}
        </>
      )}
    </div>
  );
}

function WeeklyGrid({ ctx }: { ctx: Ctx }) {
  const series = useAcademy<{ items: AcademyLessonSeries[] }>("/lesson-series");
  const active = series.data?.items.filter((s) => s.status === "active") ?? [];
  const title = (id: string) => ctx.subjects.find((s) => s.id === id)?.title ?? "Capitolo archiviato";
  return (
    <div>
      <PageTitle kicker="Orario lezioni" id="page-title">L’orario settimanale</PageTitle>
      {!series.data ? <Loading error={series.error} /> : active.length === 0 ? <Empty>Nessuna lezione ricorrente. Aggiungila nella pagina accanto.</Empty> : (
        <div className="timetable" role="table" aria-label="Orario settimanale">
          {weekdays.map((d, i) => {
            const rows = active.filter((s) => s.weekday === i + 1).sort((a, b) => a.startsTime.localeCompare(b.startsTime));
            if (!rows.length && i >= 5) return null;
            return (
              <div key={d} className="timetable__day" role="row">
                <h4 role="rowheader">{d}</h4>
                <ul role="cell">
                  {rows.map((s) => (
                    <li key={s.id} className="timetable__slot">
                      <span className="agenda__time">{s.startsTime}–{s.endsTime}</span> <a href={href(chapterPath(s.subjectId))}>{title(s.subjectId)}</a>
                      <span className="muted small"> · {lessonKindLabel[s.kind]}{s.room ? ` · ${s.room}` : ""}{s.teacher ? ` · ${s.teacher}` : ""}</span>
                      <span className="muted small"> · fino al {formatDate(s.validTo)}</span>
                      <Disclosure summary="Cambia da una data in poi">
                        <Form submit="Applica la modifica" onSubmit={(d) => academySend(`/lesson-series/${s.id}/change`, "POST", { effectiveFrom: val(d, "from"), startsTime: val(d, "start"), endsTime: val(d, "end"), room: val(d, "room") ?? s.room, expectedVersion: s.version })}>
                          <div className="row">
                            <Field label="Da"><input name="from" type="date" required defaultValue={romeToday()} min={romeToday()} /></Field>
                            <Field label="Inizio"><input name="start" type="time" defaultValue={s.startsTime} required /></Field>
                            <Field label="Fine"><input name="end" type="time" defaultValue={s.endsTime} required /></Field>
                          </div>
                          <Field label="Aula"><input name="room" defaultValue={s.room} maxLength={120} /></Field>
                          <p className="note">Le lezioni passate restano come sono state; quelle future spostate a mano restano spostate.</p>
                        </Form>
                        <Action className="link danger" label="Termina la serie da oggi" confirm="Le lezioni future di questa serie verranno tolte dal calendario. Continuare?" run={() => academySend(`/lesson-series/${s.id}/end`, "POST", { from: romeToday(), expectedVersion: s.version })} />
                      </Disclosure>
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

function TimetableSide({ ctx }: { ctx: Ctx }) {
  const monday = weekOf(ctx.query.get("settimana"));
  const lessons = useAcademy<{ items: AcademyLessonOccurrence[] }>(`/lessons?from=${monday}&to=${addDays(monday, 6)}`);
  const today = romeToday();
  return (
    <div>
      <PageTitle kicker="Lezioni e presenze">Dal {formatDate(monday)} al {formatDate(addDays(monday, 6))}</PageTitle>
      {!lessons.data ? <Loading error={lessons.error} /> : lessons.data.items.length === 0 ? <Empty>Nessuna lezione in questa settimana.</Empty> : (
        <ul className="agenda agenda--list">
          {lessons.data.items.map((l) => (
            <li key={l.id} className={`agenda__item agenda__item--lesson${l.status === "cancelled" ? " is-off" : ""}`}>
              <span className="agenda__time">{formatDate(l.onDate)} {formatTime(l.startsAt)}</span> {l.subjectTitle} <span className="muted small">· {lessonKindLabel[l.kind]}{l.room ? ` · ${l.room}` : ""}</span>
              {l.status === "moved" && <Pill tone="warn">spostata</Pill>}
              {l.attendance && <Pill tone="ink">{{ attended: "frequentata", missed: "persa", partial: "in parte" }[l.attendance]}</Pill>}
              <span className="row small">
                {l.status === "cancelled"
                  ? <Action className="link" label="Ripristina" run={() => academySend(`/lessons/${l.id}`, "PATCH", { action: "restore", expectedVersion: l.version })} />
                  : <Action className="link" label="Annulla" run={() => academySend(`/lessons/${l.id}`, "PATCH", { action: "cancel", expectedVersion: l.version })} />}
                {l.onDate <= today && l.status !== "cancelled" && (["attended", "partial", "missed"] as const).map((a) => (
                  <Action key={a} className="link" label={{ attended: "C’ero", partial: "In parte", missed: "Assente" }[a]} run={() => academySend(`/lessons/${l.id}`, "PATCH", { action: "attendance", attendance: a, expectedVersion: l.version })} />
                ))}
              </span>
            </li>
          ))}
        </ul>
      )}
      <Section title="Nuova lezione ricorrente">
        {ctx.subjects.length === 0 ? <Empty>Crea prima un capitolo.</Empty> : (
          <Form submit="Aggiungi all’orario" onSubmit={(d) => academySend("/lesson-series", "POST", {
            subjectId: val(d, "subjectId"), kind: val(d, "kind"), weekday: num(d, "weekday"), startsTime: val(d, "start"), endsTime: val(d, "end"),
            validFrom: val(d, "from"), validTo: val(d, "to"), room: val(d, "room") ?? "", teacher: val(d, "teacher") ?? "",
          })}>
            <Select label="Capitolo" name="subjectId" options={ctx.subjects.map((s) => [s.id, s.title] as [string, string])} required />
            <div className="row">
              <Select label="Tipo" name="kind" options={lessonKindLabel} defaultValue="lesson" />
              <Select label="Giorno" name="weekday" options={weekdays.map((w, i) => [String(i + 1), w] as [string, string])} />
            </div>
            <div className="row">
              <Field label="Inizio"><input name="start" type="time" required defaultValue="09:00" /></Field>
              <Field label="Fine"><input name="end" type="time" required defaultValue="11:00" /></Field>
            </div>
            <div className="row">
              <Field label="Dal"><input name="from" type="date" required defaultValue={romeToday()} /></Field>
              <Field label="Al"><input name="to" type="date" required defaultValue={addDays(romeToday(), 90)} /></Field>
            </div>
            <div className="row">
              <Field label="Aula"><input name="room" maxLength={120} /></Field>
              <Field label="Docente"><input name="teacher" maxLength={160} /></Field>
            </div>
            <p className="note">Ogni lezione diventa un evento del calendario unico: niente secondo calendario. Massimo un anno per serie.</p>
          </Form>
        )}
      </Section>
    </div>
  );
}
