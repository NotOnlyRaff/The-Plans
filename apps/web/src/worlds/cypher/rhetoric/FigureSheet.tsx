import { useState } from "react";
import type { CypherFigure, CypherFigureExample, CypherFigureState, CypherRecord } from "@the-plan/contracts/world-cypher";
import { base, href, mutate } from "../api";
import { Feedback, MissionComposer, useAction } from "../ui";
import { categoryLabel, ideaTypeFor, linkFigures, stateLabels } from "./atlas";

const personalPath = (key: string) => `${base}/rhetoric/${key}/personal`;

/** One block per verse: a long verse that wraps is indented, so it is never mistaken for two. Quotation marks are drawn once. */
export function Quote({ text: written, own = false }: { text: string; own?: boolean }) {
  const text = own ? written : written.replace(/^«([^«»]*)»$/u, "$1");
  return <blockquote className="cy-quote" data-own={own || undefined}>{text.split(/\r?\n/u).map((line, index) => <p key={index}>{line || "\u200b"}</p>)}</blockquote>;
}

/** The author's sheet of one figure: what it is, how it sounds, when it fails, and everything the owner added to it. */
export function FigureSheet({ figure, figures, onEdit }: { figure: CypherFigure; figures: CypherFigure[]; onEdit: () => void }) {
  const state = useAction();
  const effect = [figure.howItWorks, figure.purpose].filter(Boolean);
  const linked = (text: string) => linkFigures(text, figures, figure.key).map((segment, index) => (segment.key
    ? <a key={index} href={href(`rhetoric/${segment.key}`)}>{segment.text}</a> : segment.text));
  return <article className="cy-figure" aria-labelledby="page-title">
    <header>
      <p className="cy-kicker">{categoryLabel(figure.category)}{figure.source === "personale" && " · figura tua"}</p>
      <h1 id="page-title" tabIndex={-1}>{figure.name}</h1>
      <p className="cy-figure__definition">{figure.definition}</p>
      <div className="cy-figure__state">
        <div className="cy-pills" role="group" aria-label="Il tuo rapporto con questa figura">
          {(Object.keys(stateLabels) as CypherFigureState[]).map((value) => <button key={value} type="button" aria-pressed={figure.state === value} disabled={state.busy}
            onClick={() => { if (value !== figure.state) void state.run(() => mutate(personalPath(figure.key), "PUT", { state: value })); }}>{stateLabels[value]}</button>)}
        </div>
        {figure.record && <PersonalActions figure={figure} onEdit={onEdit} />}
      </div>
      <Feedback error={state.error} />
    </header>

    {(figure.rapExample || figure.poetryExample || figure.rap || figure.poetry) && <section className="cy-figure__uses" aria-label="Applicazioni">
      {(figure.rapExample || figure.rap) && <div><h2>Nel rap</h2>{figure.rapExample && <Quote text={figure.rapExample} />}{figure.rap && <p className="cy-figure__use">{figure.rap}</p>}</div>}
      {(figure.poetryExample || figure.poetry) && <div><h2>In poesia e scrittura</h2>{figure.poetryExample && <Quote text={figure.poetryExample} />}{figure.poetry && <p className="cy-figure__use">{figure.poetry}</p>}</div>}
    </section>}

    {(effect.length > 0 || figure.differences || figure.pitfalls || figure.examples.length > 0) && <section className="cy-figure__notes" aria-label="Uso">
      {effect.length > 0 && <div><h2>Come funziona, che effetto fa</h2>{effect.map((text) => <p key={text}>{text}</p>)}</div>}
      {figure.differences && <div><h2>Da non confondere</h2><p>{linked(figure.differences)}</p></div>}
      {figure.pitfalls && <div><h2>Trappole da evitare</h2><p>{figure.pitfalls}</p></div>}
      {figure.examples.length > 0 && <div><h2>Altri esempi</h2>{figure.examples.map((text) => <Quote key={text} text={text} />)}</div>}
    </section>}

    <Workbench figure={figure} />
    <Examples figure={figure} />
    <Notes figure={figure} />
    {figure.sources.length > 0 && <footer className="cy-figure__sources">Per approfondire: {figure.sources.join(" · ")}</footer>}
  </article>;
}

function PersonalActions({ figure, onEdit }: { figure: CypherFigure; onEdit: () => void }) {
  const action = useAction();
  async function remove() {
    if (!window.confirm(`Rimuovere «${figure.name}» dal tuo atlante? Anche gli esempi e gli appunti di questa scheda non saranno più visibili.`)) return;
    const removed = await action.run(() => mutate(`${base}/record/${figure.record!.id}`, "PATCH", { expectedVersion: figure.record!.version, archived: true }));
    if (removed) window.location.replace(href("rhetoric"));
  }
  return <div className="cy-actions"><button type="button" className="cy-quiet" onClick={onEdit}>Modifica figura</button>
    <button type="button" className="cy-quiet" onClick={() => void remove()} disabled={action.busy}>Rimuovi</button><Feedback error={action.error} /></div>;
}

/** From study to writing: a mission, a loose bar, the notebook. */
function Workbench({ figure }: { figure: CypherFigure }) {
  const [open, setOpen] = useState(false);
  const [body, setBody] = useState("");
  const action = useAction();
  async function send() {
    const saved = await action.run(() => mutate<CypherRecord>(`${base}/records/idea`, "POST", {
      title: body.trim().split("\n")[0]!.slice(0, 200), body: body.trim(), technique: figure.key, tags: [figure.name.slice(0, 40)], details: { type: ideaTypeFor(figure) },
    }), "Salvata in Barre Sparse.");
    if (saved) { setBody(""); setOpen(false); }
  }
  return <section className="cy-figure__work" aria-label="Mettila al lavoro">
    <MissionComposer label="+ Crea Missione su questa tecnica" title={`Scrivere una strofa allenando: ${figure.name}`.slice(0, 200)} description={`Tecnica: ${figure.name}. ${figure.definition}`} />
    {!open && <button type="button" onClick={() => setOpen(true)}>Invia spunto a Barre Sparse</button>}
    {!open && <a className="cy-quiet" href={href("pen")}>Apri Taccuino</a>}
    {open && <form className="cy-inline" onSubmit={(event) => { event.preventDefault(); if (body.trim()) void send(); }}>
      <label className="cy-grow"><span className="sr-only">Spunto per Barre Sparse</span><textarea autoFocus rows={2} value={body} onChange={(event) => setBody(event.target.value)} placeholder={`Una barra o un'immagine nata da: ${figure.name}`} /></label>
      <button type="submit" className="cy-primary" disabled={action.busy || !body.trim()}>Salva spunto</button>
      <button type="button" className="cy-quiet" onClick={() => setOpen(false)}>Annulla</button>
    </form>}
    {action.done ? <p className="cy-done" role="status">{action.done} <a href={href("pen/barre")}>Vai alle Barre Sparse</a></p> : <Feedback error={action.error} />}
  </section>;
}

type ExampleDraft = { body: string; author: string; context: string };

function Examples({ figure }: { figure: CypherFigure }) {
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const [removed, setRemoved] = useState<{ id: string; version: number } | null>(null);
  const action = useAction();
  async function archive(id: string, version: number, archived: boolean) {
    const result = await action.run(() => mutate<CypherRecord>(`${base}/record/${id}`, "PATCH", { expectedVersion: version, archived }));
    if (result) setRemoved(archived ? { id: result.id, version: result.version } : null);
  }
  async function update(entry: CypherFigureExample, draft: ExampleDraft) {
    await mutate(`${base}/record/${entry.id}`, "PATCH", {
      expectedVersion: entry.version, title: draft.body.split("\n")[0]!.slice(0, 200), body: draft.body, details: { author: draft.author || null, context: draft.context || null },
    });
    setEditing(null);
  }
  return <section className="cy-mine" aria-labelledby="cy-mine-title">
    <div className="cy-mine__head"><h2 id="cy-mine-title">Le mie barre ed esempi</h2>{!adding && <button type="button" onClick={() => setAdding(true)}>+ Aggiungi esempio</button>}</div>
    {adding && <ExampleForm label="Salva esempio" onCancel={() => setAdding(false)}
      onSave={async (draft) => { await mutate(`${base}/rhetoric/${figure.key}/examples`, "POST", draft); setAdding(false); }} />}
    {figure.mine.length === 0 && !adding && <p className="cy-note">Le barre che incarnano questa figura, tue o di chi studi, restano qui.</p>}
    {figure.mine.length > 0 && <ul>{figure.mine.map((entry) => <li key={entry.id}>
      {editing === entry.id ? <ExampleForm label="Salva modifiche" initial={entry} onCancel={() => setEditing(null)} onSave={(draft) => update(entry, draft)} />
        : <><Quote text={entry.body} own />
          <div className="cy-mine__foot"><span className="cy-meta">{[entry.author, entry.context].filter(Boolean).join(", ")}</span>
            <span className="cy-actions"><button type="button" className="cy-quiet" onClick={() => setEditing(entry.id)}>Modifica</button>
              <button type="button" className="cy-quiet" onClick={() => void archive(entry.id, entry.version, true)} disabled={action.busy}>Elimina</button></span></div></>}
    </li>)}</ul>}
    {removed && <p className="cy-done" role="status">Esempio eliminato. <button type="button" className="cy-quiet" onClick={() => void archive(removed.id, removed.version, false)}>Annulla</button></p>}
    <Feedback error={action.error} />
  </section>;
}

function ExampleForm({ initial, label, onSave, onCancel }: { initial?: ExampleDraft; label: string; onSave: (draft: ExampleDraft) => Promise<void>; onCancel: () => void }) {
  const [draft, setDraft] = useState<ExampleDraft>({ body: initial?.body ?? "", author: initial?.author ?? "", context: initial?.context ?? "" });
  const action = useAction();
  return <form className="cy-form cy-mine__form" onSubmit={(event) => {
    event.preventDefault();
    if (draft.body.trim()) void action.run(() => onSave({ body: draft.body.trim(), author: draft.author.trim(), context: draft.context.trim() }));
  }}>
    <label><span className="sr-only">Barra o citazione</span><textarea autoFocus rows={3} value={draft.body} onChange={(event) => setDraft({ ...draft, body: event.target.value })} placeholder="La barra o la citazione, una riga per verso" /></label>
    <div className="cy-inline">
      <label className="cy-grow"><span className="sr-only">Autore</span><input value={draft.author} maxLength={300} onChange={(event) => setDraft({ ...draft, author: event.target.value })} placeholder="Autore (facoltativo)" /></label>
      <label className="cy-grow"><span className="sr-only">Contesto</span><input value={draft.context} maxLength={300} onChange={(event) => setDraft({ ...draft, context: event.target.value })} placeholder="Brano, libro, occasione (facoltativo)" /></label>
    </div>
    <div className="cy-actions"><button type="submit" className="cy-primary" disabled={action.busy || !draft.body.trim()}>{label}</button><button type="button" className="cy-quiet" onClick={onCancel}>Annulla</button></div>
    <Feedback error={action.error} />
  </form>;
}

/** Notes are saved when the field is left, so moving to another figure never drops a line. */
function Notes({ figure }: { figure: CypherFigure }) {
  const [draft, setDraft] = useState<string | null>(null);
  const action = useAction();
  const saved = figure.note?.body ?? "";
  const dirty = draft !== null && draft !== saved;
  async function save() {
    if (!dirty || action.busy) return;
    const result = await action.run(() => mutate<CypherRecord>(personalPath(figure.key), "PUT", { body: draft, ...(figure.note ? { expectedVersion: figure.note.version } : {}) }), "Appunti salvati.");
    if (result) setDraft((current) => (current === draft ? result.body : current));
  }
  return <section className="cy-figure__own" aria-labelledby="cy-notes-title">
    <h2 id="cy-notes-title">I miei appunti</h2>
    <textarea aria-labelledby="cy-notes-title" rows={4} value={draft ?? saved} maxLength={20000} onChange={(event) => setDraft(event.target.value)} onBlur={() => void save()} placeholder="Quando la usi, cosa ti riesce, cosa ti sfugge ancora…" />
    {dirty && <div className="cy-actions"><button type="button" onClick={() => void save()} disabled={action.busy}>Salva appunti</button></div>}
    <Feedback error={action.error} done={dirty ? null : action.done} />
  </section>;
}
