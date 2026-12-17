import { useState } from "react";
import type { BodyExerciseHistory, BodyOverview, BodySessionSummary } from "@the-plan/contracts/world-body";
import { worldHref } from "../../registry";
import { formatDate, formatDuration, useBody } from "../api";
import { chartWidth, LineChart, num as kg } from "./charts";

/** Monday (local) of the last n weeks, oldest first, as YYYY-MM-DD: a week without completed sessions is a real 0, shown as an empty slot. */
function lastWeeks(n: number) {
  const day = new Date(); day.setHours(12, 0, 0, 0);
  day.setDate(day.getDate() - ((day.getDay() + 6) % 7));
  return Array.from({ length: n }, (_, i) => {
    const d = new Date(day); d.setDate(day.getDate() - 7 * (n - 1 - i));
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  });
}

const statusText: Record<string, string> = { planned: "Pianificata", in_progress: "In corso", paused: "In pausa", completed: "Completata", abandoned: "Interrotta", skipped: "Saltata" };

/**
 * Sprint 07 / 07.15 · «Storico & Sessioni», the second view of Schede: real logged values, estimates labelled as such, planned vs executed, missing ≠ zero.
 * No global "health score": THE BODY shows facts, not a judgement.
 */
export function History({ query, navigate }: { query: URLSearchParams; navigate: (path: string, params?: Record<string, string | undefined>) => void }) {
  const overview = useBody<BodyOverview>("/overview");
  const trained = useBody<{ items: { id: string; nameIt: string; sessions: number; last: string }[] }>("/history/exercises");
  const sessions = useBody<{ items: BodySessionSummary[] }>("/sessions");
  const exercise = query.get("esercizio");
  const [filter, setFilter] = useState("");
  const o = overview.data;
  const weeks = lastWeeks(8).map((week) => o?.weeks.find((w) => w.week === week) ?? { week, sessions: 0, sets: 0 });
  const maxSets = Math.max(1, ...weeks.map((w) => w.sets));
  return (
    <div className="history">
      {o && (
        <section className="stats" aria-label="Ultime settimane">
          <div className="stat"><strong>{o.sessions.completed}</strong><span>allenamenti completati</span></div>
          <div className="stat"><strong>{o.sessions.planned}</strong><span>pianificati</span></div>
          <figure className="weeks">
            <figcaption>Serie di lavoro per settimana (ultime 8)</figcaption>
            {o.weeks.length === 0 ? <p className="body-note">Nessun allenamento completato nelle ultime 8 settimane.</p> : (
              <div className="bars" role="img" aria-label={weeks.map((w) => `settimana del ${formatDate(w.week)}: ${w.sessions} allenamenti, ${w.sets} serie`).join("; ")}>
                {weeks.map((w) => (
                  <span key={w.week} className="bars__slot" title={`${formatDate(w.week)}: ${w.sessions} allenamenti · ${w.sets} serie`}>
                    <b>{w.sets || ""}</b><i style={{ height: `${(w.sets / maxSets) * 100}%` }} /><small>{formatDate(w.week).replace(/ \d{4}$/u, "")}</small>
                  </span>
                ))}
              </div>
            )}
          </figure>
          {o.regionSets.length > 0 && (
            <figure className="weeks region-sets"><figcaption>Serie per regione (28 giorni, muscoli principali)</figcaption>
              <ul>{o.regionSets.map((r) => <li key={r.regionId}><span>{r.nameIt}</span><b>{r.sets}</b></li>)}</ul>
            </figure>
          )}
        </section>
      )}
      <div className="history__grid">
        <section aria-label="Esercizi con storico">
          <h2>Esercizi</h2>
          <input type="search" placeholder="Filtra" value={filter} onChange={(e) => setFilter(e.target.value)} aria-label="Filtra esercizi con storico" />
          {trained.data?.items.length === 0 && <p className="empty">Ancora nessuna serie registrata.</p>}
          <ul className="lines">
            {trained.data?.items.filter((t) => t.nameIt.toLocaleLowerCase("it").includes(filter.toLocaleLowerCase("it"))).map((t) => (
              <li key={t.id}><button aria-current={exercise === t.id ? "true" : undefined} onClick={() => navigate("schede", { vista: "storico", esercizio: exercise === t.id ? undefined : t.id })}>{t.nameIt} <small>{t.sessions === 1 ? "1 sessione" : `${t.sessions} sessioni`} · ultima {formatDate(t.last)}</small></button></li>
            ))}
          </ul>
        </section>
        <section aria-label="Dettaglio">
          {exercise && <a className="back" href={worldHref("body", "schede", { vista: "storico" })}>← Tutte le sessioni</a>}
          {exercise ? <ExerciseHistoryView id={exercise} /> : <SessionList items={sessions.data?.items ?? []} />}
        </section>
      </div>
    </div>
  );
}

function SessionList({ items }: { items: BodySessionSummary[] }) {
  return (
    <>
      <h2>Sessioni</h2>
      {items.length === 0 && <p className="empty">Nessuna sessione.</p>}
      <ul className="rows">
        {items.map((s) => (
          <li key={s.id}><a href={worldHref("body", `allenamento/${s.id}`)}>
            <strong>{s.title}</strong><span>{statusText[s.status]} · {s.startedAt ? formatDate(s.startedAt) : s.plannedFor ? `previsto ${formatDate(s.plannedFor)}` : "senza data"}{s.activeSeconds ? ` · ${formatDuration(s.activeSeconds)}` : ""}{s.programVersion ? ` · da scheda v${s.programVersion}` : ""}</span>
          </a></li>
        ))}
      </ul>
    </>
  );
}

function ExerciseHistoryView({ id }: { id: string }) {
  const h = useBody<BodyExerciseHistory>(`/history/exercises/${id}`);
  if (h.error) return <p className="body-error" role="alert">{h.error}</p>;
  if (!h.data) return <p className="body-loading" aria-busy="true">Carico lo storico…</p>;
  const pts = h.data.points;
  const loads = pts.filter((p) => p.bestLoadKg !== null);
  return (
    <article>
      <h2><a href={worldHref("body", `esercizi/${id}`)}>{h.data.nameIt}</a></h2>
      {pts.length === 0 ? <p className="empty">Nessuna serie registrata per questo esercizio.</p> : (
        <figure className="chart">
          <LineChart dates={pts.map((p) => p.date)} unit="kg" width={chartWidth()}
            label={`Carico massimo per sessione: ${loads.map((p) => `${formatDate(p.date)} ${kg(p.bestLoadKg!)} kg`).join(", ") || "nessun carico registrato"}`}
            series={[
              { key: "estimate", className: "line-chart__estimate", hollow: true, values: pts.map((p) => p.estimated1rmKg), title: (i, v) => `${formatDate(pts[i]!.date)} · 1RM stimato ≈ ${kg(v)} kg (stima)` },
              { key: "real", className: "line-chart__real", values: pts.map((p) => p.bestLoadKg), title: (i, v) => `${formatDate(pts[i]!.date)} · carico massimo ${kg(v)} kg × ${pts[i]!.bestReps ?? "—"} rip.` },
            ]} />
          <figcaption><span className="legend legend--real">Carico massimo reale</span> <span className="legend legend--estimate">1RM stimato (Epley, solo da serie 1–10 rip.): è una stima</span></figcaption>
        </figure>
      )}
      <div className="table-scroll"><table className="history-table">
        <thead><tr><th scope="col">Data</th><th scope="col">Serie</th><th scope="col">Carico max</th><th scope="col">Rip. max</th><th scope="col">Volume</th><th scope="col">1RM stimato</th></tr></thead>
        <tbody>{pts.slice().reverse().map((p) => (
          <tr key={p.sessionId}><td><a href={worldHref("body", `allenamento/${p.sessionId}`)}>{formatDate(p.date)}</a></td><td>{p.sets}</td><td>{p.bestLoadKg !== null ? `${kg(p.bestLoadKg)} kg` : "—"}</td><td>{p.bestReps ?? "—"}</td><td>{p.volumeKg !== null ? `${kg(p.volumeKg)} kg` : "—"}</td><td>{p.estimated1rmKg !== null ? `≈ ${kg(p.estimated1rmKg)} kg` : "—"}</td></tr>
        ))}</tbody>
      </table></div>
      <p className="body-note">«—» significa non registrato, non zero.</p>
      {h.data.missing.length > 0 && (
        <section aria-label="Sessioni senza dati"><h3>Pianificato ma non registrato</h3>
          <ul>{h.data.missing.map((m) => <li key={m.sessionId}><a href={worldHref("body", `allenamento/${m.sessionId}`)}>{formatDate(m.date)}</a> · {statusText[m.status] ?? m.status}</li>)}</ul>
        </section>
      )}
    </article>
  );
}
