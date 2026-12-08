import { useEffect, useMemo, useRef, useState } from "react";
import type { CypherRecord, CypherSession } from "@the-plan/contracts/world-cypher";
import { fields } from "../lang/corpus";
import { base, formatDate, formatDuration, href, mutate, useData } from "../api";
import { Feedback, Heading, Panel, State, errorText, useAction } from "../ui";
import { Metronome } from "../flow/beat";
import { useIndex } from "../lexicon/useIndex";
import { buildPrompts, type FreestyleConfig, type Prompt } from "./prompts";
import "./freestyle.css";

type Catalog = { modes: { id: string; name: string; description: string }[]; themes: string[]; flowCues: string[] };

/** 07.E.7 · THE FREESTYLE: allenamento all'improvvisazione. Nessun punteggio, nessuna classifica: solo la sessione e le tue note. */
export default function Freestyle({ rest, query }: { rest: string[]; query: URLSearchParams }) {
  const [id] = rest;
  if (id) return <Live key={id} id={id} />;
  return <Setup poolId={query.get("pool")} />;
}

const defaults: FreestyleConfig = { mode: "random-words", durationSeconds: 120, intervalSeconds: 10, bpm: 90, difficulty: "", fields: [], rhymeWith: "", theme: "", rules: "", pool: [], metronome: false };

function Setup({ poolId }: { poolId: string | null }) {
  const catalog = useData<Catalog>(`${base}/freestyle/catalog`);
  const pool = useData<CypherRecord>(poolId ? `${base}/record/${poolId}` : null);
  const history = useData<{ items: CypherSession[] }>(`${base}/sessions?kind=freestyle&limit=12`);
  const [config, setConfig] = useState<FreestyleConfig>(defaults);
  const action = useAction();
  const set = (patch: Partial<FreestyleConfig>) => setConfig({ ...config, ...patch });
  const poolWords = Array.isArray(pool.data?.details.words) ? (pool.data!.details.words as string[]) : [];
  async function start() {
    const seed = Math.floor(Math.random() * 2 ** 31);
    const { metronome, pool: _pool, mode, ...rest } = { ...config, pool: poolWords };
    void _pool;
    const session = await action.run(() => mutate<CypherSession>(`${base}/sessions`, "POST", {
      kind: "freestyle", mode, title: catalog.data?.modes.find((m) => m.id === mode)?.name ?? mode, seed,
      config: { ...rest, recording: false, source: poolWords.length ? `raccolta:${pool.data!.title}` : "corpus", vocabulary: poolWords.slice(0, 200), beatRef: metronome ? "metronomo locale" : "" },
    }));
    if (session) window.location.hash = href(`freestyle/${session.id}`, { metronome: metronome ? "1" : undefined });
  }
  return <>
    <Heading title="Freestyle" intro="Scegli una modalità, imposta durata e intervalli, improvvisa. Al termine resta la sessione con le parole uscite e, se vuoi, una tua nota." />
    <State loading={catalog.loading} error={catalog.error}>
      <Panel title="Modalità">
        <div className="cy-modes" role="radiogroup" aria-label="Modalità">{catalog.data?.modes.map((m) => <button key={m.id} type="button" role="radio" aria-checked={config.mode === m.id} onClick={() => set({ mode: m.id })}>
          <strong>{m.name}</strong><span>{m.description}</span></button>)}</div>
      </Panel>
      <Panel title="Impostazioni">
        <div className="cy-form__row">
          <label>Durata (minuti)<input type="number" min={1} max={60} value={config.durationSeconds / 60} onChange={(e) => set({ durationSeconds: Math.max(1, Math.min(60, Number(e.target.value) || 2)) * 60 })} /></label>
          <label>Intervallo (secondi)<input type="number" min={3} max={120} value={config.intervalSeconds} onChange={(e) => set({ intervalSeconds: Math.max(3, Math.min(120, Number(e.target.value) || 10)) })} /></label>
          <label>BPM<input type="number" min={40} max={200} value={config.bpm} onChange={(e) => set({ bpm: Number(e.target.value) || 90 })} /></label>
          <label>Difficoltà<select value={config.difficulty} onChange={(e) => set({ difficulty: e.target.value as FreestyleConfig["difficulty"] })}><option value="">Qualsiasi</option><option value="facile">facile</option><option value="media">media</option><option value="impegnativa">impegnativa</option></select></label>
        </div>
        <fieldset className="cy-filters"><legend>Campi semantici</legend>{fields.map((f) => <label key={f}><input type="checkbox" checked={config.fields.includes(f)} onChange={() => set({ fields: config.fields.includes(f) ? config.fields.filter((x) => x !== f) : [...config.fields, f] })} />{f}</label>)}</fieldset>
        <div className="cy-form__row">
          {(config.mode === "rhyme-chains" || config.mode === "random-words") && <label>Famiglia di rima (facoltativa)<input value={config.rhymeWith} onChange={(e) => set({ rhymeWith: e.target.value })} placeholder="es. strada" /></label>}
          {(config.mode === "theme" || config.mode === "free") && <label>Tema<select value={config.theme} onChange={(e) => set({ theme: e.target.value })}><option value="">{config.mode === "theme" ? "Casuale" : "Nessuno"}</option>{catalog.data?.themes.map((t) => <option key={t}>{t}</option>)}</select></label>}
          {config.mode === "restricted" && <label>Vincoli<input value={config.rules} onChange={(e) => set({ rules: e.target.value })} placeholder="es. vietato: amore, cuore · obbligatorio: asfalto" /></label>}
          <label style={{ alignSelf: "end", display: "flex", gap: ".35rem", alignItems: "center" }}><input type="checkbox" checked={config.metronome} onChange={() => set({ metronome: !config.metronome })} />Metronomo</label>
        </div>
        {poolId && <p className="cy-note">{pool.data ? `Parole dalla raccolta «${pool.data.title}» (${poolWords.length}).` : "Caricamento della raccolta…"} <a href={href("freestyle")}>Usa il corpus</a></p>}
        <div className="cy-actions"><button type="button" className="cy-primary" onClick={() => void start()} disabled={action.busy}>Inizia la sessione</button><PlanLater /></div>
        <Feedback error={action.error} done={action.done} />
      </Panel>
    </State>
    <Panel title="Sessioni passate">
      <State loading={history.loading} error={history.error} empty={history.data?.items.length === 0 ? "Nessuna sessione ancora." : false}>
        <ul className="cy-rows">{history.data?.items.map((s) => <li key={s.id}><a href={href(`freestyle/${s.id}`)}>{s.title || s.mode}</a><span>{formatDate(s.startedAt)} · {s.words.length} prompt{s.endedAt ? ` · ${formatDuration(new Date(s.endedAt).getTime() - new Date(s.startedAt).getTime())}` : ""} · {s.status === "active" ? "in corso" : s.status === "completed" ? "conclusa" : "interrotta"}</span></li>)}</ul>
      </State>
    </Panel>
  </>;
}

/** Pianificazione: un evento del calendario canonico (Temporal Command), area rap. */
function PlanLater() {
  const [open, setOpen] = useState(false);
  const [when, setWhen] = useState("");
  const [minutes, setMinutes] = useState(30);
  const action = useAction();
  if (!open) return <button type="button" onClick={() => setOpen(true)}>Pianifica</button>;
  return <form className="cy-actions" onSubmit={(e) => { e.preventDefault(); if (when) void action.run(async () => { await mutate(`${base}/plan`, "POST", { title: "Sessione di freestyle", startsAt: new Date(when).toISOString(), minutes }); setOpen(false); }, "Sessione aggiunta al calendario."); }}>
    <label>Quando<input type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} required /></label>
    <label>Minuti<input type="number" min={5} max={600} value={minutes} onChange={(e) => setMinutes(Number(e.target.value) || 30)} /></label>
    <button type="submit" disabled={action.busy}>Aggiungi al calendario</button>
    <Feedback error={action.error} done={action.done} />
  </form>;
}

function Live({ id }: { id: string }) {
  const loaded = useData<CypherSession>(`${base}/sessions/${id}`);
  const catalog = useData<Catalog>(`${base}/freestyle/catalog`);
  const { index } = useIndex();
  const [session, setSession] = useState<CypherSession | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const [running, setRunning] = useState(false);
  const [notes, setNotes] = useState("");
  const [reflection, setReflection] = useState("");
  const startedAt = useRef(0);
  const metronome = useRef<Metronome | null>(null);
  const action = useAction();
  const [seen, setSeen] = useState<CypherSession | undefined>(undefined);
  if (loaded.data && loaded.data !== seen) { setSeen(loaded.data); setSession(loaded.data); setNotes(loaded.data.notes); setReflection(loaded.data.reflection); }
  const config = useMemo<FreestyleConfig | null>(() => (session ? {
    ...defaults, ...(session.config as Partial<FreestyleConfig>), mode: session.mode,
    pool: Array.isArray(session.config.vocabulary) ? (session.config.vocabulary as string[]) : [],
  } : null), [session]);
  const prompts = useMemo<Prompt[]>(() => (index && config && catalog.data && session ? buildPrompts(index, config, session.seed ?? 1, catalog.data) : []), [index, config, catalog.data, session]);
  useEffect(() => {
    if (!running) return;
    const timer = window.setInterval(() => setElapsed(Date.now() - startedAt.current), 200);
    return () => window.clearInterval(timer);
  }, [running]);
  useEffect(() => () => metronome.current?.stop(), []);
  const limit = (config?.durationSeconds ?? 0) * 1000;
  if (running && limit && elapsed >= limit) setRunning(false);
  useEffect(() => { if (!running) metronome.current?.stop(); }, [running]);
  if (loaded.error) return <p className="cy-error" role="alert">{loaded.error}</p>;
  if (!session || !config) return <p className="cy-state" role="status">Caricamento…</p>;
  const duration = config.durationSeconds * 1000;
  const shown = session.status === "active" ? prompts.filter((p) => p.at <= elapsed) : prompts.filter((p) => session.words.some((w) => w.at === p.at));
  const current = shown.at(-1);
  function go() {
    startedAt.current = Date.now() - elapsed;
    setRunning(true);
    if (new URLSearchParams(window.location.hash.split("?")[1]).get("metronome") === "1") {
      try { metronome.current = new Metronome(); metronome.current.start({ bpm: config!.bpm, beatsPerBar: 4, stepsPerBeat: 1, onStep: () => undefined }); } catch (reason) { action.setError(errorText(reason)); }
    }
  }
  function pause() { setRunning(false); metronome.current?.stop(); }
  async function finish(status: "completed" | "abandoned") {
    pause();
    const words = prompts.filter((p) => p.at <= elapsed).map((p) => ({ word: `${p.label}: ${p.text}`.slice(0, 60), at: p.at }));
    const saved = await action.run(() => mutate<CypherSession>(`${base}/sessions/${id}`, "PATCH", { expectedVersion: session!.version, status, words, notes, reflection }), "Sessione salvata.");
    if (saved) setSession(saved);
  }
  async function saveNotes() {
    const saved = await action.run(() => mutate<CypherSession>(`${base}/sessions/${id}`, "PATCH", { expectedVersion: session!.version, notes, reflection }), "Note salvate.");
    if (saved) setSession(saved);
  }
  return <>
    <Heading title={session.title || session.mode} intro={`Seme ${session.seed} · ${config.durationSeconds / 60} min · intervallo ${config.intervalSeconds} s`}>
      <a href={href("freestyle")}>← Freestyle</a>
      <a href={href("mic", { sessionId: id })}>Registra (con consenso)</a>
    </Heading>
    {session.status === "active" ? <>
      <section className="cy-live" aria-live="polite" aria-atomic="true">
        <p className="cy-live__label">{current?.label ?? (running ? "via" : "pronto")}</p>
        <p className="cy-live__word">{current?.text ?? (index ? "—" : "Preparazione…")}</p>
        <p className="cy-live__time" aria-live="off">{formatDuration(elapsed)} / {formatDuration(duration)}</p>
        <progress max={duration} value={Math.min(elapsed, duration)} aria-label="Tempo trascorso" />
      </section>
      <div className="cy-actions cy-live__controls">
        {running ? <button type="button" onClick={pause}>Pausa</button> : <button type="button" className="cy-primary" onClick={go} disabled={!index || elapsed >= duration}>{elapsed ? "Riprendi" : "Avvia"}</button>}
        <button type="button" onClick={() => void finish("completed")} disabled={action.busy}>Concludi</button>
        <button type="button" onClick={() => void finish("abandoned")} disabled={action.busy}>Interrompi</button>
      </div>
    </> : <Panel title={session.status === "completed" ? "Sessione conclusa" : "Sessione interrotta"}>
      <ol className="cy-rows">{session.words.map((w) => <li key={w.at}><span>{w.word}</span><span>{formatDuration(w.at)}</span></li>)}</ol>
    </Panel>}
    <Panel title="Dopo la sessione">
      <div className="cy-form">
        <label>Note (barre riuscite, idee da salvare)<textarea rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} /></label>
        <label>Autovalutazione libera<textarea rows={3} value={reflection} onChange={(e) => setReflection(e.target.value)} placeholder="Cosa ha funzionato, cosa riprovare. Nessun punteggio." /></label>
        {session.status !== "active" && <div><button type="button" onClick={() => void saveNotes()} disabled={action.busy}>Salva le note</button></div>}
      </div>
      <Feedback error={action.error} done={action.done} />
    </Panel>
    <Takes sessionId={id} />
  </>;
}

function Takes({ sessionId }: { sessionId: string }) {
  const takes = useData<{ items: { id: string; title: string; durationMs: number }[] }>(`${base}/takes?sessionId=${sessionId}`);
  if (!takes.data?.items.length) return null;
  return <Panel title="Registrazioni della sessione"><ul className="cy-rows">{takes.data.items.map((t) => <li key={t.id}><a href={href(`mic/${t.id}`)}>{t.title}</a><span>{formatDuration(t.durationMs)}</span></li>)}</ul></Panel>;
}

