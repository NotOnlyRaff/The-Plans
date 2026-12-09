import { useState } from "react";
import type { CypherPathStep, CypherRecord, CypherTechnique } from "@the-plan/contracts/world-cypher";
import { base, formatDate, href, mutate, useData, useRecords } from "../api";
import { Feedback, Heading, Panel, State, useAction } from "../ui";

const categories: Record<CypherTechnique["category"], string> = { significato: "Significato", struttura: "Struttura", suono: "Suono", narrativa: "Narrativa", metrica: "Metrica", rap: "Rap", stile: "Stile" };

/** 07.E.5 · THE RHETORIC: enciclopedia delle tecniche, esercizi aperti, percorso in 12 tappe. */
export default function Rhetoric({ rest }: { rest: string[] }) {
  const [slug = ""] = rest;
  return <>
    <nav className="cy-tabs" aria-label="The Rhetoric">
      <a href={href("rhetoric")} aria-current={slug !== "percorso" ? "page" : undefined}>Enciclopedia</a>
      <a href={href("rhetoric/percorso")} aria-current={slug === "percorso" ? "page" : undefined}>Percorso</a>
    </nav>
    {slug === "percorso" ? <Path /> : slug ? <Technique slug={slug} /> : <Encyclopedia />}
  </>;
}

function Encyclopedia() {
  const { data, loading, error } = useData<{ items: CypherTechnique[] }>(`${base}/techniques`);
  const [q, setQ] = useState("");
  const [cat, setCat] = useState("");
  const needle = q.trim().toLocaleLowerCase("it-IT");
  const items = (data?.items ?? []).filter((t) => (!cat || t.category === cat) && (!needle || `${t.name} ${t.definition}`.toLocaleLowerCase("it-IT").includes(needle)));
  return <>
    <Heading title="The Rhetoric" intro="Figure, strutture, suono, metrica e tecniche del rap. Esempi originali; le fonti sono citate in ogni scheda." />
    <Panel><div className="cy-form__row">
      <label>Cerca<input type="search" value={q} onChange={(e) => setQ(e.target.value)} /></label>
      <label>Categoria<select value={cat} onChange={(e) => setCat(e.target.value)}><option value="">Tutte</option>{Object.entries(categories).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
    </div></Panel>
    <State loading={loading} error={error} empty={data && items.length === 0 ? "Nessuna tecnica corrisponde." : false}>
      {Object.entries(categories).map(([k, label]) => {
        const list = items.filter((t) => t.category === k);
        return list.length ? <Panel key={k} title={label}><ul className="cy-cards cy-cards--compact">{list.map((t) => <li key={t.slug}><a href={href(`rhetoric/${t.slug}`)}><strong>{t.name}</strong><span>{t.definition}</span></a></li>)}</ul></Panel> : null;
      })}
    </State>
  </>;
}

function Technique({ slug }: { slug: string }) {
  const { data: t, loading, error } = useData<CypherTechnique>(`${base}/techniques/${slug}`);
  return <State loading={loading} error={error}>
    {t && <>
      <Heading title={t.name} intro={t.definition}><span className="cy-badge">{categories[t.category]}</span><a href={href("rhetoric")}>← Enciclopedia</a></Heading>
      <div className="cy-grid">
        <Panel title="Come funziona"><p>{t.howItWorks}</p><h3>A cosa serve</h3><p>{t.purpose}</p><h3>Differenze</h3><p>{t.differences}</p><h3>Errori comuni</h3><p>{t.pitfalls}</p></Panel>
        <Panel title="Esempi originali">
          <ul className="cy-examples">{t.examples.map((e) => <li key={e}>{e}</li>)}</ul>
          <h3>In poesia</h3><p>{t.poetry}</p><h3>Nel rap</h3><p>{t.rap}</p>
          {t.sources.length > 0 && <><h3>Fonti</h3><ul className="cy-note">{t.sources.map((s) => <li key={s}>{s}</li>)}</ul></>}
        </Panel>
      </div>
      <Exercises technique={t} />
      <TechniqueNote slug={t.slug} name={t.name} />
    </>}
  </State>;
}

/** Esercizi: la risposta è tua. Nessuna soluzione automatica né punteggio; una traccia di controllo solo dove esiste. */
function Exercises({ technique }: { technique: CypherTechnique }) {
  const [reload, setReload] = useState(0);
  const attempts = useRecords("exercise-attempt", `technique=${encodeURIComponent(technique.slug)}&limit=50&r=${reload}`);
  return <Panel title="Esercizi">
    {technique.exercises.map((exercise, i) => <Exercise key={i} index={i} technique={technique} exercise={exercise} attempts={(attempts.data?.items ?? []).filter((a) => a.details.exercise === String(i))} onSaved={() => setReload((n) => n + 1)} />)}
  </Panel>;
}

function Exercise({ index, technique, exercise, attempts, onSaved }: { index: number; technique: CypherTechnique; exercise: CypherTechnique["exercises"][number]; attempts: CypherRecord[]; onSaved: () => void }) {
  const [answer, setAnswer] = useState("");
  const [note, setNote] = useState("");
  const [showCheck, setShowCheck] = useState(false);
  const [outcome, setOutcome] = useState(exercise.open ? "aperto" : "da rivedere");
  const action = useAction();
  return <div className="cy-exercise">
    <p><strong>{index + 1}.</strong> {exercise.prompt} {exercise.open && <span className="cy-badge">aperto</span>}</p>
    <form className="cy-form" onSubmit={(e) => {
      e.preventDefault();
      if (!answer.trim()) return;
      void action.run(async () => {
        await mutate(`${base}/records/exercise-attempt`, "POST", { title: `${technique.name} · esercizio ${index + 1}`, body: answer, technique: technique.slug, details: { prompt: exercise.prompt, open: exercise.open, exercise: String(index), selfNote: note || null, outcome } });
        setAnswer(""); setNote(""); onSaved();
      }, "Tentativo salvato.");
    }}>
      <label>La tua risposta<textarea rows={3} value={answer} onChange={(e) => setAnswer(e.target.value)} /></label>
      <div className="cy-form__row">
        <label>Autovalutazione<select value={outcome} onChange={(e) => setOutcome(e.target.value)}><option>aperto</option><option>da rivedere</option><option>corretto</option><option>da riprovare</option></select></label>
        <label>Nota per te<input value={note} onChange={(e) => setNote(e.target.value)} /></label>
      </div>
      <div className="cy-actions"><button type="submit" disabled={action.busy}>Salva il tentativo</button>
        {exercise.check && <button type="button" className="cy-link" onClick={() => setShowCheck(!showCheck)} aria-expanded={showCheck}>{showCheck ? "Nascondi la traccia" : "Traccia di controllo"}</button>}</div>
      {showCheck && <p className="cy-note">{exercise.check}</p>}
      <Feedback error={action.error} done={action.done} />
    </form>
    {attempts.length > 0 && <details><summary>{attempts.length} tentativi</summary><ul className="cy-rows">{attempts.map((a) => <li key={a.id}><span className="cy-pre">{a.body}</span><span>{String(a.details.outcome ?? "")} · {formatDate(a.createdAt)}</span></li>)}</ul></details>}
  </div>;
}

function TechniqueNote({ slug, name }: { slug: string; name: string }) {
  const [reload, setReload] = useState(0);
  const notes = useRecords("technique-note", `technique=${encodeURIComponent(slug)}&limit=1&r=${reload}`);
  const current = notes.data?.items[0];
  const [body, setBody] = useState<string | null>(null);
  const action = useAction();
  const value = body ?? current?.body ?? "";
  return <Panel title="I tuoi appunti">
    <form className="cy-form" onSubmit={(e) => { e.preventDefault(); void action.run(async () => {
      if (current) await mutate(`${base}/record/${current.id}`, "PATCH", { expectedVersion: current.version, body: value });
      else await mutate(`${base}/records/technique-note`, "POST", { title: name, technique: slug, body: value });
      setBody(null); setReload((n) => n + 1);
    }, "Appunti salvati."); }}>
      <label className="sr-only" htmlFor="cy-tnote">Appunti</label><textarea id="cy-tnote" rows={4} value={value} onChange={(e) => setBody(e.target.value)} placeholder="Come la usi, esempi tuoi, dubbi…" />
      <div><button type="submit" disabled={action.busy}>Salva</button></div>
      <Feedback error={action.error} done={action.done} />
    </form>
  </Panel>;
}

type PathData = { steps: (CypherPathStep & { record: { id: string; state: string; version: number; body: string } | null })[] };
const pathStates = ["da iniziare", "in corso", "completato", "saltato"];

/** Percorso in 12 tappe: non vincolante, l'ordine è un suggerimento. Lo stato lo decidi tu. */
function Path() {
  const [reload, setReload] = useState(0);
  const { data, loading, error } = useData<PathData>(`${base}/path?r=${reload}`);
  const action = useAction();
  return <>
    <Heading title="Percorso" intro="Dodici tappe dalla sillaba all'identità artistica. Nessun blocco: puoi iniziare da dove vuoi." />
    <State loading={loading} error={error}>
      <ol className="cy-path">{data?.steps.map((s) => <li key={s.slug} className="cy-panel">
        <div className="cy-panel__head"><h2>{s.order}. {s.title}</h2>
          <label className="sr-only" htmlFor={`st-${s.slug}`}>Stato</label>
          <select id={`st-${s.slug}`} value={s.record?.state || "da iniziare"} onChange={(e) => void action.run(async () => { await mutate(`${base}/path/${s.slug}`, "PUT", { state: e.target.value, expectedVersion: s.record?.version }); setReload((n) => n + 1); })}>
            {pathStates.map((p) => <option key={p}>{p}</option>)}</select></div>
        <p>{s.summary}</p>
        <p className="cy-meta">Tecniche: {s.techniques.map((t, i) => <span key={t}>{i > 0 && ", "}<a href={href(`rhetoric/${t}`)}>{t}</a></span>)}</p>
        <ul>{s.practice.map((p) => <li key={p}>{p}</li>)}</ul>
      </li>)}</ol>
      <Feedback error={action.error} done={action.done} />
    </State>
  </>;
}
