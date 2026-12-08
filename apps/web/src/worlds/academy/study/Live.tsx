import { useState } from "react";
import type { AcademyStudySession, AcademySubject } from "@the-plan/contracts/world-academy";
import { announceMissionChange, versionConflict } from "../../../missions/missionClient";
import { academySend, formatDuration, formatMinutes, formatTime, romeToday, sessionKindLabel, sessionStatusLabel, useAcademy, useAcademyTimed, useTicker } from "../api";
import { chapterPath } from "../book/locations";
import { Action, Disclosure, Empty, Field, Form, href, Loading, Pill, Section, Select, num, val } from "../ui";

/**
 * Sprint 07 · Live Study. The timer lives in PostgreSQL (`running_since`, `active_seconds`): the page only displays it,
 * corrected by the offset between the server clock and this browser. Reloading, closing the tab or opening another
 * device never loses or doubles time. Planned and recorded minutes stay two separate numbers.
 */
export function LiveStudy({ subjects, back, subjectId }: { subjects: AcademySubject[]; back: string | null; subjectId: string | null }) {
  const live = useAcademyTimed<{ session: AcademyStudySession | null; serverNow?: string }>("/sessions/live");
  const [finished, setFinished] = useState<string | null>(null);
  return (
    <div className="desk" data-tool="sessione">
      <nav className="desk__bar" aria-label="Sessione di studio">
        <a className="desk__back" href={back ? `#/mondo/academy/${back}` : href("planner")}>‹ Torna al libro</a>
        <span className="desk__title">Sessione di studio</span>
        <a className="desk__live" href={href("planner")}>Study Planner</a>
      </nav>
      <div className="desk__sheet">
        <h1 className="desk__heading" id="page-title" tabIndex={-1}>Sessione di studio</h1>
        {!live.data ? <Loading error={live.error} /> : live.data.session ? (
          <Running key={live.data.session.id} session={live.data.session} receivedAt={live.data.receivedAt} onEnd={setFinished} />
        ) : (
          <>
            {finished && <Finished id={finished} />}
            <StartNow subjects={subjects} subjectId={subjectId} />
            <PlannedToday />
          </>
        )}
      </div>
    </div>
  );
}

function elapsed(s: AcademyStudySession, now: number, receivedAt: number) {
  if (!s.runningSince) return s.activeSeconds;
  const skew = Date.parse(s.serverNow) - receivedAt;
  return s.activeSeconds + Math.max(0, Math.floor((now + skew - Date.parse(s.runningSince)) / 1000));
}

function Running({ session: s, receivedAt, onEnd }: { session: AcademyStudySession; receivedAt: number; onEnd: (id: string) => void }) {
  const now = useTicker(s.status === "running");
  const [ending, setEnding] = useState<"complete" | "abandon" | null>(null);
  const seconds = elapsed(s, Math.max(now, receivedAt), receivedAt);
  const conflictSafe = async (run: () => Promise<unknown>) => {
    try { await run(); } catch (e) {
      if (versionConflict(e)) { announceMissionChange(); throw new Error("La sessione è cambiata in un’altra finestra: ho ricaricato lo stato attuale, riprova.", { cause: e }); }
      throw e;
    }
  };
  const transition = (action: string, extra: Record<string, unknown> = {}) => conflictSafe(() => academySend(`/sessions/${s.id}/transition`, "POST", { action, expectedVersion: s.version, ...extra }));
  const planned = s.plannedMinutes ? s.plannedMinutes * 60 : null;
  return (
    <div className="live">
      <div className="live__clock-card">
        <p className="live__what">
          {s.subjectId ? <a href={href(chapterPath(s.subjectId))}>{s.subjectTitle}</a> : "Studio libero"}
          {s.topicTitle ? ` · ${s.topicTitle}` : ""} · {sessionKindLabel[s.kind]}
        </p>
        {s.goal && <p className="live__goal">{s.goal}</p>}
        {s.timer ? (
          <p className="live__clock" role="timer" aria-live="off" aria-label={`Tempo attivo ${formatDuration(seconds)}`}>{formatDuration(seconds)}</p>
        ) : <p className="live__clock live__clock--off">senza timer</p>}
        <p className="live__state">
          <Pill tone={s.status === "running" ? "gold" : "muted"}>{sessionStatusLabel[s.status]}</Pill>
          {s.startedAt && <span className="small muted"> iniziata alle {formatTime(s.startedAt)}{s.pausedSeconds ? ` · in pausa per ${formatMinutes(Math.round(s.pausedSeconds / 60))}` : ""}</span>}
        </p>
        {planned && s.timer && (
          <div className="live__plan">
            <div className="meter" role="img" aria-label={`Previsti ${formatMinutes(s.plannedMinutes!)}, registrati ${formatMinutes(Math.floor(seconds / 60))}`}>
              <span style={{ width: `${Math.min(100, (seconds / planned) * 100)}%` }} />
            </div>
            <p className="small muted">Previsti {formatMinutes(s.plannedMinutes!)} · registrati {formatMinutes(Math.floor(seconds / 60))}{seconds > planned ? " · oltre il previsto" : ""}</p>
          </div>
        )}
        <div className="live__controls">
          {s.status === "running" && <Action className="primary" label="Pausa" run={() => transition("pause")} />}
          {s.status === "paused" && <Action className="primary" label="Riprendi" run={() => transition("resume")} />}
          <button type="button" onClick={() => setEnding("complete")}>Concludi</button>
          <button type="button" className="link" onClick={() => setEnding("abandon")}>Interrompi</button>
        </div>
        <p className="note small">Il tempo è calcolato dal server: puoi ricaricare la pagina o chiudere il browser senza perderlo.</p>
      </div>

      {ending && (
        <Section title={ending === "complete" ? "Concludi la sessione" : "Interrompi la sessione"}>
          <Form submit={ending === "complete" ? "Concludi" : "Interrompi"} onSubmit={async (d) => {
            await transition(ending, { outcome: val(d, "outcome") ?? "", nextSteps: val(d, "nextSteps") ?? "" });
            onEnd(s.id);
          }}>
            <Field label={ending === "complete" ? "Che cosa hai fatto" : "Perché ti fermi"}><textarea name="outcome" rows={3} maxLength={8000} defaultValue={s.outcome} /></Field>
            <Field label="Prossimi passi"><textarea name="nextSteps" rows={2} maxLength={4000} defaultValue={s.nextSteps} /></Field>
          </Form>
          <button type="button" className="link" onClick={() => setEnding(null)}>Annulla</button>
        </Section>
      )}

      <Section title="Appunti rapidi">
        <Form submit="Salva" reset={false} onSubmit={(d) => conflictSafe(() => academySend(`/sessions/${s.id}/record`, "PUT", { notes: val(d, "notes") ?? "", doubts: val(d, "doubts") ?? "", expectedVersion: s.version }))}>
          <Field label="Appunti" hint="Restano nella sessione; per un appunto vero apri una pagina del capitolo."><textarea name="notes" rows={5} maxLength={20000} defaultValue={s.notes} /></Field>
          <Field label="Dubbi da chiarire"><textarea name="doubts" rows={2} maxLength={8000} defaultValue={s.doubts} /></Field>
        </Form>
      </Section>

      {s.materials.length > 0 && (
        <Section title="Materiali">
          <ul className="plain">
            {s.materials.map((m) => (
              <li key={`${m.kind}:${m.id}`}>
                <a href={m.kind === "resource" ? href(`studio/risorsa/${m.id}`, { da: "sessione" }) : m.kind === "page" ? href(`studio/pagina/${m.id}`, { da: "sessione" }) : href(`argomento/${m.id}`)}>{m.title}</a>
              </li>
            ))}
          </ul>
        </Section>
      )}
      {s.pageId && <p><a className="button" href={href(`studio/pagina/${s.pageId}`, { da: "sessione" })}>Apri la pagina collegata</a></p>}
    </div>
  );
}

function StartNow({ subjects, subjectId }: { subjects: AcademySubject[]; subjectId: string | null }) {
  const active = subjects.filter((s) => !s.archivedAt);
  return (
    <Section title="Studia adesso">
      {active.length === 0 ? <Empty>Crea prima un capitolo dall’indice.</Empty> : (
        <Form submit="Inizia" onSubmit={(d) => academySend("/sessions", "POST", {
          subjectId: val(d, "subjectId"), kind: val(d, "kind"), goal: val(d, "goal") ?? "", plannedMinutes: num(d, "minutes"), timer: d.get("timer") === "on", start: true,
        })}>
          <div className="row">
            <Select label="Capitolo" name="subjectId" defaultValue={subjectId ?? undefined} options={active.map((s) => [s.id, s.title] as [string, string])} />
            <Select label="Tipo" name="kind" options={sessionKindLabel} defaultValue="study" />
          </div>
          <Field label="Obiettivo"><input name="goal" maxLength={500} placeholder="Per esempio: capire il teorema di Rolle" /></Field>
          <div className="row">
            <Field label="Durata prevista (minuti)" hint="Facoltativa: serve solo a confrontare previsto e registrato."><input name="minutes" type="number" min={1} max={1440} inputMode="numeric" /></Field>
            <label className="check"><input type="checkbox" name="timer" defaultChecked /> Usa il timer</label>
          </div>
        </Form>
      )}
    </Section>
  );
}

function PlannedToday() {
  const today = romeToday();
  const planned = useAcademy<{ items: AcademyStudySession[] }>(`/sessions?from=${today}&to=${today}&status=planned`);
  if (!planned.data) return <Loading error={planned.error} />;
  if (!planned.data.items.length) return null;
  return (
    <Section title="Pianificate per oggi">
      <ul className="agenda agenda--list">
        {planned.data.items.map((s) => (
          <li key={s.id} className="agenda__item agenda__item--session">
            <span className="agenda__time">{s.plannedStart ? formatTime(s.plannedStart) : "in giornata"}</span>
            <span className="grow">{s.subjectTitle ?? "Studio"}{s.topicTitle ? ` · ${s.topicTitle}` : ""}{s.goal ? <span className="small muted"> · {s.goal}</span> : null}{s.plannedMinutes ? <span className="small muted"> · {formatMinutes(s.plannedMinutes)}</span> : null}</span>
            <Action className="link" label="Inizia" run={() => academySend(`/sessions/${s.id}/transition`, "POST", { action: "start", expectedVersion: s.version })} />
          </li>
        ))}
      </ul>
    </Section>
  );
}

function Finished({ id }: { id: string }) {
  const session = useAcademy<AcademyStudySession>(`/sessions/${id}`);
  const s = session.data;
  if (!s) return <Loading error={session.error} />;
  return (
    <Section title={s.status === "completed" ? "Sessione conclusa" : "Sessione interrotta"}>
      <dl className="facts facts--large">
        <div><dt>Tempo attivo</dt><dd>{s.timer ? formatMinutes(Math.round(s.activeSeconds / 60)) : "senza timer"}</dd></div>
        <div><dt>Previsto</dt><dd>{s.plannedMinutes ? formatMinutes(s.plannedMinutes) : "—"}</dd></div>
        <div><dt>Pause</dt><dd>{formatMinutes(Math.round(s.pausedSeconds / 60))}</dd></div>
      </dl>
      {s.outcome && <p>{s.outcome}</p>}
      <Disclosure summary="Appunti e prossimi passi">
        {s.notes ? <p className="pre">{s.notes}</p> : <p className="muted small">Nessun appunto rapido.</p>}
        {s.nextSteps && <p><strong>Prossimi passi:</strong> {s.nextSteps}</p>}
      </Disclosure>
      {s.subjectId && <p><a href={href(chapterPath(s.subjectId, "sessions"))}>Diario delle sessioni del capitolo</a></p>}
    </Section>
  );
}
