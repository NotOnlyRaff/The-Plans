import { useEffect, useMemo, useState } from "react";
import type { BodyExercise, BodyExerciseSummary, BodySession, BodySessionExercise, BodySetLog } from "@the-plan/contracts/world-body";
import { RequestError } from "../../../missions/missionClient";
import { worldHref } from "../../registry";
import { bodyGet, bodySend, formatDuration, useBody } from "../api";
import { useTicker } from "../hooks";
import { ExercisePicker } from "../exercises/ExercisePicker";

const indexKey = (id: string) => `the-plan.body.live.${id}`;

/**
 * Sprint 07 · Live Workout: mobile-first, no 3D. All state lives in PostgreSQL (session, exercises, set logs), so a reload
 * or another device resumes exactly where it was; only the exercise being viewed is remembered locally.
 */
/** The server computes activeSeconds at fetch time: remember when each payload arrived to keep the clock running locally. */
const arrivals = new WeakMap<object, number>();
function fetchedAt(payload: object) {
  let at = arrivals.get(payload);
  if (at === undefined) { at = Date.now(); arrivals.set(payload, at); }
  return at;
}

export function LiveWorkout({ id, navigate }: { id: string; navigate: (path: string, params?: Record<string, string | undefined>) => void }) {
  const session = useBody<BodySession>(`/sessions/${id}`);
  const [index, setIndex] = useState(() => Number(localStorage.getItem(indexKey(id)) ?? 0));
  const [error, setError] = useState<string | null>(null);
  const [restUntil, setRestUntil] = useState<number | null>(null);
  const [finishing, setFinishing] = useState(false);
  const [adding, setAdding] = useState(false);
  const catalog = useBody<{ items: BodyExerciseSummary[] }>(adding ? "/exercises" : null);
  const s = session.data;
  const running = s?.status === "in_progress";
  const now = useTicker(running || restUntil !== null);
  const loadedAt = s ? fetchedAt(s) : 0;
  useEffect(() => { localStorage.setItem(indexKey(id), String(index)); }, [id, index]);
  useEffect(() => {
    if (restUntil === null) return;
    const timer = window.setTimeout(() => { setRestUntil(null); navigator.vibrate?.(200); }, Math.max(0, restUntil - Date.now()));
    return () => window.clearTimeout(timer);
  }, [restUntil]);

  if (session.error) return <p className="body-error" role="alert">{session.error}</p>;
  if (!s) return <p className="body-loading" aria-busy="true">Carico l’allenamento…</p>;
  const current = s.exercises[Math.min(index, s.exercises.length - 1)];
  const elapsed = s.activeSeconds + (running ? Math.max(0, Math.floor((now - loadedAt) / 1000)) : 0);
  const act = async (action: string, extra: object = {}) => {
    setError(null);
    try { await bodySend(`/sessions/${id}/transition`, "POST", { action, version: s.version, ...extra }); }
    catch (e) { setError(e instanceof RequestError ? e.message : "Operazione non riuscita."); }
  };
  const done = s.exercises.filter((e) => e.status !== "pending").length;

  return (
    <div className="live">
      <header className="live__head">
        <div>
          <p className="kicker">{({ planned: "Pronto", paused: "In pausa", in_progress: "In corso", completed: "Concluso", abandoned: "Interrotto", skipped: "Saltato" } as Record<string, string>)[s.status] ?? s.status}</p>
          <h1 id="page-title" tabIndex={-1}>{s.title}</h1>
        </div>
        <div className="live__clock" aria-label="Tempo attivo" role="timer">{formatDuration(elapsed)}</div>
      </header>
      {s.restrictions.length > 0 && (
        <div className="callout callout--health" role="note">
          <strong>Restrizioni attive dal tuo percorso di recupero</strong>
          <ul>{s.restrictions.map((r) => <li key={r.id}>{r.description}{r.limitText ? ` (${r.limitText})` : ""}{r.source ? ` · ${r.source}` : ""}</li>)}</ul>
          <small>THE PLAN le mostra e non decide al posto tuo: in caso di dubbio chiedi a chi ti segue.</small>
        </div>
      )}
      {error && <p className="body-error" role="alert">{error}</p>}
      {s.status === "planned" && <button className="primary big" onClick={() => void act("start")}>Inizia allenamento</button>}
      <nav className="live__steps" aria-label="Esercizi della sessione">
        {s.exercises.map((e, i) => (
          <button key={e.id} aria-current={i === index ? "step" : undefined} className={`is-${e.status}`} onClick={() => setIndex(i)} title={e.nameIt}>{i + 1}</button>
        ))}
        <span className="live__progress">{done}/{s.exercises.length}</span>
      </nav>
      {current ? <ExercisePanel key={current.id} item={current} session={s} onRest={(sec) => setRestUntil(Date.now() + sec * 1000)} onError={setError} /> : <p className="empty">Sessione senza esercizi.</p>}
      {restUntil !== null && (
        <div className="rest" role="timer" aria-live="polite">Recupero {formatDuration(Math.max(0, Math.ceil((restUntil - now) / 1000)))}
          <button onClick={() => setRestUntil((r) => (r ?? Date.now()) + 15000)}>+15s</button><button onClick={() => setRestUntil(null)}>Salta</button></div>
      )}
      {(s.status === "planned" || s.status === "in_progress" || s.status === "paused") && <button className="add" onClick={() => setAdding(true)}>+ Aggiungi esercizio</button>}
      {adding && <ExercisePicker items={catalog.data?.items ?? []} onClose={() => setAdding(false)} onPick={(exerciseId) => void bodySend(`/sessions/${id}/exercises`, "POST", { exerciseId }).then(() => { setAdding(false); setIndex(s.exercises.length); }, (e: Error) => setError(e.message))} />}
      <div className="live__nav">
        <button disabled={index === 0} onClick={() => setIndex(index - 1)}>← Precedente</button>
        <button disabled={index >= s.exercises.length - 1} onClick={() => setIndex(index + 1)}>Successivo →</button>
      </div>
      {(s.status === "in_progress" || s.status === "paused") && (
        <div className="live__controls">
          {s.status === "in_progress" ? <button onClick={() => void act("pause")}>Pausa</button> : <button className="primary" onClick={() => void act("resume")}>Riprendi</button>}
          <button onClick={() => setFinishing(true)}>Concludi</button>
          <button className="danger" onClick={() => void act("abandon")}>Interrompi</button>
        </div>
      )}
      {finishing && <FinishForm onCancel={() => setFinishing(false)} onFinish={(effort, notes) => void act("complete", { perceivedEffort: effort, notes }).then(() => { setFinishing(false); localStorage.removeItem(indexKey(id)); })} />}
      {s.status === "completed" && <p className="body-note">Allenamento salvato nello storico. <a href={worldHref("body", "schede", { vista: "storico" })}>Vai allo storico</a> · <button className="link" onClick={() => navigate("")}>Torna al Corpo 3D</button></p>}
    </div>
  );
}

function FinishForm({ onCancel, onFinish }: { onCancel: () => void; onFinish: (effort: number | null, notes: string) => void }) {
  const [effort, setEffort] = useState<number | null>(null);
  const [notes, setNotes] = useState("");
  return (
    <div className="picker" role="dialog" aria-modal="true" aria-label="Concludi allenamento">
      <div className="picker__box">
        <h2>Concludi allenamento</h2>
        <fieldset className="effort"><legend>Fatica percepita (facoltativa)</legend>
          {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => <button key={n} aria-pressed={effort === n} onClick={() => setEffort(effort === n ? null : n)}>{n}</button>)}
        </fieldset>
        <label>Note<textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={3} /></label>
        <div className="actions"><button onClick={onCancel}>Annulla</button><button className="primary" onClick={() => onFinish(effort, notes)}>Salva</button></div>
      </div>
    </div>
  );
}

const value = (v: number | null | undefined) => (v === null || v === undefined ? "" : String(v));
const num = (v: string) => (v.trim() === "" ? null : Number(v.replace(",", ".")));

function ExercisePanel({ item, session, onRest, onError }: { item: BodySessionExercise; session: BodySession; onRest: (seconds: number) => void; onError: (m: string | null) => void }) {
  const p = item.planned;
  const last = item.sets.at(-1);
  const [form, setForm] = useState({ reps: value(last?.reps ?? p.repsMax ?? p.repsMin), loadKg: value(last?.loadKg ?? p.loadKg), seconds: value(last?.durationSeconds ?? p.durationSeconds), rpe: "", side: p.side === "left" || p.side === "right" ? p.side : "none", kind: "work" as BodySetLog["kind"] });
  const [editing, setEditing] = useState<string | null>(null);
  const [alternatives, setAlternatives] = useState<BodyExercise["alternatives"] | null>(null);
  const open = session.status === "in_progress" || session.status === "paused";
  const editable = open || session.status === "completed";
  const target = useMemo(() => [p.sets ? `${p.sets} serie` : null, p.repsMin != null || p.repsMax != null ? `${p.repsMin ?? ""}${p.repsMax != null && p.repsMax !== p.repsMin ? `–${p.repsMax}` : ""} rip.` : null, p.loadKg != null ? `${p.loadKg} kg` : p.loadNote || null, p.rpe != null ? `RPE ${p.rpe}` : null, p.rir != null ? `RIR ${p.rir}` : null, p.tempo ? `tempo ${p.tempo}` : null, p.rom ? `ROM ${p.rom}` : null].filter(Boolean).join(" · "), [p]);

  const submit = async () => {
    onError(null);
    const body = { setNumber: editing ? item.sets.find((x) => x.id === editing)!.setNumber : item.sets.length + 1, reps: num(form.reps), loadKg: num(form.loadKg), durationSeconds: num(form.seconds), rpe: num(form.rpe), side: form.side, kind: form.kind };
    try {
      if (editing) { await bodySend(`/sets/${editing}`, "PUT", body); setEditing(null); }
      else { await bodySend(`/session-exercises/${item.id}/sets`, "POST", body); if (p.restSeconds) onRest(p.restSeconds); }
    } catch (e) { onError(e instanceof RequestError ? e.message : "Serie non salvata."); }
  };
  const showAlternatives = async () => {
    const detail = await bodyGet<BodyExercise>(`/exercises/${item.exerciseId}`);
    setAlternatives(detail.alternatives);
  };

  return (
    <section className="live__exercise" aria-labelledby={`ex-${item.id}`}>
      <p className="kicker">{item.blockLabel || "Esercizio"} {item.position}{item.substitutedFrom ? ` · sostituisce ${item.substitutedFrom}` : ""}</p>
      <h2 id={`ex-${item.id}`}><a href={worldHref("body", `esercizi/${item.exerciseId}`)}>{item.nameIt}</a></h2>
      <p className="live__target">{target || "Parametri liberi"}{p.restSeconds ? ` · recupero ${p.restSeconds}s` : ""}</p>
      {p.notes && <p className="body-note">{p.notes}</p>}
      <ol className="sets">
        {item.sets.map((x) => (
          <li key={x.id} className={editing === x.id ? "is-editing" : undefined}>
            <span>Serie {x.setNumber}{x.kind !== "work" ? ` (${{ warmup: "riscaldamento", drop: "drop", failure: "cedimento" }[x.kind as "warmup"]})` : ""}</span>
            <span>{x.reps ?? "—"} rip. · {x.loadKg != null ? `${x.loadKg} kg` : "carico non indicato"}{x.durationSeconds != null ? ` · ${x.durationSeconds}s` : ""}{x.rpe != null ? ` · RPE ${x.rpe}` : ""}{x.side !== "none" ? ` · ${x.side === "left" ? "sx" : "dx"}` : ""}</span>
            {editable && <span className="mover">
              <button aria-label={`Modifica serie ${x.setNumber}`} onClick={() => { setEditing(x.id); setForm({ reps: value(x.reps), loadKg: value(x.loadKg), seconds: value(x.durationSeconds), rpe: value(x.rpe), side: x.side === "left" || x.side === "right" ? x.side : "none", kind: x.kind }); }}>✎</button>
              <button aria-label={`Elimina serie ${x.setNumber}`} onClick={() => void bodySend(`/sets/${x.id}`, "DELETE").catch((e: Error) => onError(e.message))}>✕</button>
            </span>}
          </li>
        ))}
      </ol>
      {editable && (
        <form className="set-form" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
          <label>Rip.<input inputMode="numeric" value={form.reps} onChange={(e) => setForm({ ...form, reps: e.target.value })} /></label>
          <label>Kg<input inputMode="decimal" value={form.loadKg} onChange={(e) => setForm({ ...form, loadKg: e.target.value })} /></label>
          <label>Sec<input inputMode="numeric" value={form.seconds} onChange={(e) => setForm({ ...form, seconds: e.target.value })} /></label>
          <label>RPE<input inputMode="decimal" value={form.rpe} onChange={(e) => setForm({ ...form, rpe: e.target.value })} /></label>
          <label>Lato<select value={form.side} onChange={(e) => setForm({ ...form, side: e.target.value })}><option value="none">—</option><option value="left">Sx</option><option value="right">Dx</option></select></label>
          <label>Tipo<select value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value as BodySetLog["kind"] })}><option value="work">Lavoro</option><option value="warmup">Riscald.</option><option value="drop">Drop</option><option value="failure">Cedimento</option></select></label>
          <button className="primary">{editing ? "Aggiorna" : "Registra serie"}</button>
          {editing && <button type="button" onClick={() => setEditing(null)}>Annulla</button>}
        </form>
      )}
      {open && (
        <div className="actions">
          {item.sets.length === 0 && <button onClick={() => void showAlternatives()}>Sostituisci</button>}
          {item.status !== "skipped" ? <button onClick={() => void bodySend(`/session-exercises/${item.id}`, "PATCH", { status: "skipped" })}>Salta esercizio</button>
            : <button onClick={() => void bodySend(`/session-exercises/${item.id}`, "PATCH", { status: "pending" })}>Riprendi esercizio</button>}
        </div>
      )}
      {alternatives && (
        <div className="alternatives">
          <p className="body-note">Alternative dal catalogo (stesso schema, muscoli principali in comune). La scheda originale non cambia.</p>
          {alternatives.length === 0 ? <p>Nessuna alternativa nel catalogo.</p> : (
            <ul>{alternatives.map((a) => <li key={a.id}><button onClick={() => void bodySend(`/session-exercises/${item.id}/substitute`, "POST", { exerciseId: a.id }).then(() => setAlternatives(null), (e: Error) => onError(e.message))}>{a.nameIt}</button></li>)}</ul>
          )}
          <button onClick={() => setAlternatives(null)}>Chiudi</button>
        </div>
      )}
    </section>
  );
}
