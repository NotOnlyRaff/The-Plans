import { useState, type ReactNode } from "react";
import type { CypherFigure, CypherForm, CypherRecord } from "@the-plan/contracts/world-cypher";
import { base, formLabels, formOptions, href, request, useDebounced, useFigures, useProjects, useRecords } from "../api";
import { filterFigures, noFilters } from "../rhetoric/atlas";
import { Feedback, MissionComposer, State, useAction } from "../ui";
import type { EditorApi } from "./Editor";
import { QuickBar } from "./LooseBars";
import { barText, duplicateSection, moveLine, moveSection, sectionName } from "./notebook";

type Tab = "barre" | "retorica" | "dettagli";
const tabs: { id: Tab; label: string }[] = [{ id: "barre", label: "Barre Sparse" }, { id: "retorica", label: "Retorica" }, { id: "dettagli", label: "Dettagli & Struttura" }];

/**
 * 07.12 · the drawer of the desk: what may be needed while writing, one thing at a time. Beside the page on a wide
 * screen, a sheet from the bottom on a phone (closed until asked for).
 */
export default function DeskDrawer({ api, children }: { api: EditorApi; children: ReactNode }) {
  const [open, setOpen] = useState(() => window.matchMedia("(min-width: 1001px)").matches);
  const [tab, setTab] = useState<Tab>("barre");
  return <div className="cy-workdesk" data-open={open}>
    <div className="cy-workdesk__page">{children}</div>
    {!open && <button type="button" className="cy-tray__open" aria-expanded="false" onClick={() => setOpen(true)}>Apri il cassetto</button>}
    {open && <aside className="cy-tray" aria-label="Cassetto della scrivania" onKeyDown={(event) => { if (event.key === "Escape") setOpen(false); }}>
      <header>
        <div className="cy-tray__tabs" role="group" aria-label="Strumenti">{tabs.map((entry) => <button key={entry.id} type="button" aria-pressed={tab === entry.id} onClick={() => setTab(entry.id)}>{entry.label}</button>)}</div>
        <button type="button" className="cy-quiet" aria-label="Chiudi il cassetto" onClick={() => setOpen(false)}>✕</button>
      </header>
      <div className="cy-tray__body">
        {tab === "barre" && <Bars api={api} />}
        {tab === "retorica" && <MiniAtlas />}
        {tab === "dettagli" && <Details api={api} />}
      </div>
    </aside>}
  </div>;
}

function Bars({ api }: { api: EditorApi }) {
  const [q, setQ] = useState("");
  const search = useDebounced(q.trim());
  const { data, loading, error } = useRecords("idea", new URLSearchParams({ limit: "30", ...(search ? { q: search } : {}) }).toString());
  const action = useAction();
  const target = sectionName(api.draft.sections, api.activeSection);
  function insert(bar: CypherRecord) {
    const used = Boolean(bar.usedIn?.some((entry) => entry.textId === api.text.id));
    if (used && !window.confirm("Questa barra è già nel testo. Inserirla di nuovo?")) return;
    void action.run(() => api.insertBar(bar, used), `Inserita in «${target}».`);
  }
  return <>
    <label><span className="sr-only">Cerca nelle Barre Sparse</span><input type="search" value={q} onChange={(event) => setQ(event.target.value)} placeholder="Cerca una barra…" /></label>
    <p className="cy-meta">Entrano in fondo a «{target}», la sezione in cui stai scrivendo.</p>
    <Feedback error={action.error} done={action.done} />
    <State loading={loading} error={data ? undefined : error} empty={data?.items.length === 0 ? (search ? "Niente corrisponde." : "Nessuna barra sparsa, per ora.") : undefined}>
      <ul className="cy-tray__bars">{data?.items.map((bar) => <li key={bar.id}>
        <p>{barText(bar)}</p>
        <span><button type="button" onClick={() => insert(bar)} disabled={action.busy || api.readOnly}>Inserisci</button>{bar.usedIn?.some((entry) => entry.textId === api.text.id) && <span className="cy-meta">già in questo testo</span>}</span>
      </li>)}</ul>
    </State>
    <QuickBar compact />
  </>;
}

/** A glance at the atlas without leaving the page; the arsenal comes first. */
function MiniAtlas() {
  const [q, setQ] = useState("");
  const [key, setKey] = useState("");
  const { data, loading, error } = useFigures();
  const all = data?.items ?? [];
  const open = all.find((figure) => figure.key === key);
  const rank = (figure: CypherFigure) => (figure.state === "arsenale" ? 0 : figure.state === "approfondire" ? 1 : 2);
  const found = filterFigures(all, { ...noFilters, q });
  const shown = q.trim() ? found : [...found].sort((a, b) => rank(a) - rank(b));
  if (open) return <article className="cy-mini">
    <button type="button" className="cy-quiet" onClick={() => setKey("")}>← Tutte le figure</button>
    <h2>{open.name}</h2>
    <p>{open.definition}</p>
    {open.rapExample && <blockquote className="cy-mini__quote">{open.rapExample}</blockquote>}
    {open.mine.slice(0, 2).map((entry) => <blockquote key={entry.id} className="cy-mini__quote">{entry.body}</blockquote>)}
    {open.howItWorks && <p>{open.howItWorks}</p>}
    {open.pitfalls && <p className="cy-note">Attenzione: {open.pitfalls}</p>}
    <a href={href(`rhetoric/${open.key}`)}>Apri la scheda completa</a>
  </article>;
  return <>
    <label><span className="sr-only">Cerca una figura</span><input type="search" value={q} onChange={(event) => setQ(event.target.value)} placeholder="Cerca una figura o un effetto…" /></label>
    <State loading={loading} error={data ? undefined : error} empty={data && shown.length === 0 ? "Nessuna figura corrisponde." : undefined}>
      <ul className="cy-mini__list">{shown.map((figure) => <li key={figure.key}><button type="button" onClick={() => setKey(figure.key)}><strong>{figure.name}{figure.state === "arsenale" && <span aria-label="Nel mio arsenale" role="img"> ★</span>}</strong><span>{figure.definition}</span></button></li>)}</ul>
    </State>
  </>;
}

function Details({ api }: { api: EditorApi }) {
  const { draft, update } = api;
  const projects = useProjects();
  const action = useAction();
  const forms: CypherForm[] = draft.form === "monologo" ? [...formOptions, "monologo"] : [...formOptions];
  return <>
    <fieldset className="cy-form cy-tray__fields" disabled={api.readOnly}>
      <legend className="sr-only">Dettagli del testo</legend>
      <div className="cy-form__row">
        <label>Progetto<select value={draft.projectId ?? ""} onChange={(event) => update({ projectId: event.target.value || null })}>
          <option value="">Nessuno</option>{projects.data?.map((project) => <option key={project.id} value={project.id}>{project.title}</option>)}</select></label>
        <label>Forma<select value={draft.form} onChange={(event) => update({ form: event.target.value as CypherForm })}>{forms.map((value) => <option key={value} value={value}>{formLabels[value]}</option>)}</select></label>
      </div>
      <label>Concept<textarea rows={2} value={draft.concept} maxLength={2000} onChange={(event) => update({ concept: event.target.value })} placeholder="Cosa vuole dire questo testo" /></label>
      <label>Note<textarea rows={3} value={draft.notes} maxLength={20000} onChange={(event) => update({ notes: event.target.value })} placeholder="Appunti che non sono versi" /></label>
      <details className="cy-fold"><summary>Tema, genere, atmosfera, punto di vista</summary>
        <div className="cy-form__row">
          <label>Tema<input value={draft.theme} maxLength={200} onChange={(event) => update({ theme: event.target.value })} /></label>
          <label>Genere<input value={draft.genre} maxLength={120} onChange={(event) => update({ genre: event.target.value })} /></label>
          <label>Atmosfera<input value={draft.mood} maxLength={120} onChange={(event) => update({ mood: event.target.value })} /></label>
          <label>Punto di vista<input value={draft.pointOfView} maxLength={120} onChange={(event) => update({ pointOfView: event.target.value })} /></label>
        </div></details>
    </fieldset>
    <Structure api={api} />
    <LineNotes api={api} />
    <div className="cy-tray__end">
      <MissionComposer label="+ Crea Missione per questo testo" title={`Finire il testo: ${draft.title.trim() || "Senza titolo"}`.slice(0, 200)} projectId={draft.projectId} />
      <button type="button" className="cy-quiet" disabled={action.busy} onClick={() => void action.run(() => api.archive())}>{api.text.archivedAt ? "Ripristina il testo" : "Archivia il testo"}</button>
    </div>
    <Feedback error={action.error} />
  </>;
}

function Structure({ api }: { api: EditorApi }) {
  const { sections } = api.draft;
  const [from, setFrom] = useState("");
  const [line, setLine] = useState("");
  const [to, setTo] = useState("");
  const written = (id: string) => sections.find((section) => section.id === id)?.lines.map((text, index) => ({ text, index })).filter(({ text }) => text.trim()) ?? [];
  return <section className="cy-structure" aria-label="Struttura">
    <h2>Struttura</h2>
    <ol>{sections.map((section, index) => {
      const name = sectionName(sections, section.id);
      return <li key={section.id}><span>{name} <span className="cy-meta">{written(section.id).length || ""}</span></span>
        <span className="cy-structure__tools">
          <button type="button" className="cy-quiet" aria-label={`Sposta su ${name}`} disabled={api.readOnly || index === 0} onClick={() => api.setSections(moveSection(sections, section.id, -1))}>↑</button>
          <button type="button" className="cy-quiet" aria-label={`Sposta giù ${name}`} disabled={api.readOnly || index === sections.length - 1} onClick={() => api.setSections(moveSection(sections, section.id, 1))}>↓</button>
          <button type="button" className="cy-quiet" aria-label={`Duplica ${name}`} disabled={api.readOnly} onClick={() => api.setSections(duplicateSection(sections, section.id))}>Duplica</button>
          <button type="button" className="cy-quiet" aria-label={`Elimina ${name}`} disabled={api.readOnly || sections.length === 1}
            onClick={() => { if (!written(section.id).length || window.confirm(`Eliminare «${name}» con i suoi versi?`)) api.setSections(sections.filter((entry) => entry.id !== section.id)); }}>Elimina</button>
        </span></li>;
    })}</ol>
    {sections.length > 1 && <details className="cy-fold"><summary>Sposta un verso in un'altra sezione</summary>
      <div className="cy-form">
        <label>Da<select value={from} onChange={(event) => { setFrom(event.target.value); setLine(""); }}><option value="">Scegli…</option>{sections.map((section) => <option key={section.id} value={section.id}>{sectionName(sections, section.id)}</option>)}</select></label>
        <label>Verso<select value={line} disabled={!from} onChange={(event) => setLine(event.target.value)}><option value="">Scegli…</option>{written(from).map((entry) => <option key={entry.index} value={entry.index}>{entry.text.slice(0, 70)}</option>)}</select></label>
        <label>A<select value={to} onChange={(event) => setTo(event.target.value)}><option value="">Scegli…</option>{sections.filter((section) => section.id !== from).map((section) => <option key={section.id} value={section.id}>{sectionName(sections, section.id)}</option>)}</select></label>
        <button type="button" disabled={api.readOnly || !from || !line || !to || from === to} onClick={() => { api.setSections(moveLine(sections, from, Number(line), to)); setLine(""); }}>Sposta</button>
      </div></details>}
  </section>;
}

function LineNotes({ api }: { api: EditorApi }) {
  const [lineId, setLineId] = useState("");
  const [body, setBody] = useState("");
  const action = useAction();
  const lines = api.draft.sections.flatMap((section) => section.lines.map((text, index) => ({ id: `${section.id}:${index}`, text }))).filter((line) => line.text.trim());
  const notes = api.annotations.filter((entry) => entry.kind === "nota" && entry.status === "accepted");
  async function add() {
    const saved = await action.run(() => request(`${base}/texts/${api.text.id}/annotations`, { method: "POST", body: JSON.stringify({ kind: "nota", lineId, body: body.trim(), quote: lines.find((line) => line.id === lineId)?.text ?? "" }) }));
    if (saved) { setBody(""); api.reloadAnnotations(); }
  }
  return <details className="cy-fold"><summary>Note su un verso{notes.length > 0 && ` (${notes.length})`}</summary>
    {notes.length > 0 && <ul className="cy-rows">{notes.map((note) => <li key={note.id}><span><em>{note.quote}</em><br />{note.body || note.label}</span></li>)}</ul>}
    <form className="cy-form" onSubmit={(event) => { event.preventDefault(); if (lineId && body.trim()) void add(); }}>
      <label>Verso<select value={lineId} onChange={(event) => setLineId(event.target.value)}><option value="">Scegli…</option>{lines.map((line) => <option key={line.id} value={line.id}>{line.text.slice(0, 70)}</option>)}</select></label>
      <label>Nota<textarea rows={2} value={body} maxLength={4000} onChange={(event) => setBody(event.target.value)} /></label>
      <button type="submit" disabled={action.busy || !lineId || !body.trim()}>Aggiungi nota</button>
      <Feedback error={action.error} />
    </form></details>;
}
