import { useState } from "react";
import type { CypherRecord, CypherText } from "@the-plan/contracts/world-cypher";
import type { WorldProject } from "@the-plan/contracts";
import { base, href, mutate, request, useData, useRecords } from "../api";
import { Panel, errorText, useAction, Feedback } from "../ui";
import { Sheet, type EditorApi } from "./Editor";

/** Writing Workshop: la pagina con i pannelli contestuali, tutti richiudibili. */
export default function Workshop({ api }: { api: EditorApi }) {
  const [open, setOpen] = useState(true);
  return <div className={`cy-workshop ${open ? "" : "is-collapsed"}`}>
    <Sheet api={api} />
    <aside className="cy-workshop__side" aria-label="Pannelli del workshop">
      <button type="button" className="cy-link" onClick={() => setOpen(!open)} aria-expanded={open}>{open ? "Nascondi pannelli" : "Mostra pannelli"}</button>
      {open && <>
        <Details api={api} />
        <Structure api={api} />
        <Ideas api={api} />
        <Notes api={api} />
      </>}
    </aside>
  </div>;
}

function Details({ api }: { api: EditorApi }) {
  const { draft, update } = api;
  const projects = useData<WorldProject[]>("/worlds/rap/projects");
  return <details className="cy-panel" open>
    <summary><h2>Dettagli</h2></summary>
    <p className="cy-note">Tutti facoltativi.</p>
    <div className="cy-form">
      <label>Forma<select value={draft.form} onChange={(e) => update({ form: e.target.value as CypherText["form"] })}>
        <option value="libero">Libero</option><option value="rap">Rap</option><option value="poesia">Poesia</option><option value="spoken-word">Spoken word</option><option value="monologo">Monologo</option><option value="canzone">Canzone</option></select></label>
      <label>Concetto<textarea rows={2} value={draft.concept} onChange={(e) => update({ concept: e.target.value })} /></label>
      <div className="cy-form__row">
        <label>Tema<input value={draft.theme} onChange={(e) => update({ theme: e.target.value })} /></label>
        <label>Genere<input value={draft.genre} onChange={(e) => update({ genre: e.target.value })} /></label>
        <label>Atmosfera<input value={draft.mood} onChange={(e) => update({ mood: e.target.value })} /></label>
        <label>Punto di vista<input value={draft.pointOfView} onChange={(e) => update({ pointOfView: e.target.value })} placeholder="prima persona…" /></label>
        <label>BPM<input type="number" min={20} max={300} value={draft.bpm ?? ""} onChange={(e) => update({ bpm: e.target.value ? Number(e.target.value) : null })} /></label>
        <label>Strumentale<input value={draft.beatRef} onChange={(e) => update({ beatRef: e.target.value })} placeholder="nome o riferimento della base" /></label>
      </div>
      <label>Progetto artistico<select value={draft.projectId ?? ""} onChange={(e) => update({ projectId: e.target.value || null })}>
        <option value="">Nessuno</option>{projects.data?.filter((p) => !p.archivedAt).map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}</select></label>
      <p className="cy-note">La strumentale è un riferimento testuale: il collegamento ai beat di THE BREAK arriverà con la sua integrazione.</p>
    </div>
  </details>;
}

/** Spostare una riga da una sezione all'altra senza copia e incolla. */
function Structure({ api }: { api: EditorApi }) {
  const { draft, setSections } = api;
  const [from, setFrom] = useState(draft.sections[0]?.id ?? "");
  const [line, setLine] = useState(1);
  const [to, setTo] = useState(draft.sections[1]?.id ?? draft.sections[0]?.id ?? "");
  const source = draft.sections.find((s) => s.id === from);
  function moveLine() {
    if (!source) return;
    const text = source.lines[line - 1];
    if (text === undefined) return;
    setSections(draft.sections.map((s) => {
      let lines = s.lines;
      if (s.id === from) lines = lines.filter((_, i) => i !== line - 1);
      if (s.id === to) lines = [...lines, text];
      return { ...s, lines: lines.length ? lines : [""] };
    }));
  }
  const name = (id: string, i: number) => { const s = draft.sections.find((x) => x.id === id)!; return s.label || `${s.kind} ${i + 1}`; };
  return <details className="cy-panel">
    <summary><h2>Struttura</h2></summary>
    <ol className="cy-rows">{draft.sections.map((s, i) => <li key={s.id}><span>{name(s.id, i)}</span><span>{s.lines.filter((l) => l.trim()).length} righe</span></li>)}</ol>
    <div className="cy-form">
      <div className="cy-form__row">
        <label>Dalla sezione<select value={from} onChange={(e) => setFrom(e.target.value)}>{draft.sections.map((s, i) => <option key={s.id} value={s.id}>{name(s.id, i)}</option>)}</select></label>
        <label>Riga<input type="number" min={1} max={source?.lines.length ?? 1} value={line} onChange={(e) => setLine(Number(e.target.value))} /></label>
        <label>Alla sezione<select value={to} onChange={(e) => setTo(e.target.value)}>{draft.sections.map((s, i) => <option key={s.id} value={s.id}>{name(s.id, i)}</option>)}</select></label>
      </div>
      <button type="button" onClick={moveLine} disabled={!source?.lines[line - 1]}>Sposta la riga</button>
      {source?.lines[line - 1] && <p className="cy-note">«{source.lines[line - 1]}»</p>}
    </div>
  </details>;
}

function Ideas({ api }: { api: EditorApi }) {
  const [q, setQ] = useState("");
  const { data, error } = useRecords("idea", `limit=8${q ? `&q=${encodeURIComponent(q)}` : ""}`);
  const [section, setSection] = useState(api.draft.sections[0]?.id ?? "");
  const action = useAction();
  async function insert(idea: CypherRecord, again = false) {
    await api.saveNow();
    await action.run(async () => {
      const result = await mutate<{ text: CypherText }>(`${base}/ideas/${idea.id}/insert`, "POST", { textId: api.text.id, sectionId: section, expectedVersion: api.latestVersion(), again });
      api.replace(result.text);
    }, `«${idea.title}» inserita nel testo.`);
  }
  return <details className="cy-panel">
    <summary><h2>Idea Bank</h2></summary>
    <div className="cy-form">
      <label>Cerca un'idea<input type="search" value={q} onChange={(e) => setQ(e.target.value)} /></label>
      <label>Inserisci in<select value={section} onChange={(e) => setSection(e.target.value)}>{api.draft.sections.map((s, i) => <option key={s.id} value={s.id}>{s.label || `${s.kind} ${i + 1}`}</option>)}</select></label>
    </div>
    {error && <p className="cy-error">{error}</p>}
    <ul className="cy-rows">{data?.items.map((idea) => {
      const used = idea.usedIn?.some((u) => u.textId === api.text.id);
      return <li key={idea.id}><span><strong>{idea.title}</strong>{idea.body && <><br />{idea.body.slice(0, 120)}</>}{used && <><br /><em>Già inserita in questo testo</em></>}</span>
        <button type="button" onClick={() => void (used ? (window.confirm("L'idea è già nel testo. Inserirla di nuovo?") && insert(idea, true)) : insert(idea))} disabled={action.busy}>Inserisci</button></li>;
    })}</ul>
    {data?.items.length === 0 && <p className="cy-state">Nessuna idea. <a href={href("pen", { mode: "ideas" })}>Apri l'Idea Bank</a></p>}
    <QuickIdea />
    <Feedback error={action.error} done={action.done} />
  </details>;
}

function QuickIdea() {
  const [title, setTitle] = useState("");
  const [error, setError] = useState<string | null>(null);
  return <form className="cy-form" onSubmit={(e) => {
    e.preventDefault();
    if (!title.trim()) return;
    void mutate(`${base}/records/idea`, "POST", { title: title.trim(), body: title.trim(), details: { type: "frammento" } }).then(() => setTitle(""), (r: unknown) => setError(errorText(r)));
  }}>
    <label>Salva al volo un frammento<input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} /></label>
    <button type="submit">Salva nell'Idea Bank</button>{error && <p className="cy-error">{error}</p>}
  </form>;
}

function Notes({ api }: { api: EditorApi }) {
  const [lineId, setLineId] = useState("");
  const [body, setBody] = useState("");
  const action = useAction();
  const lines = api.draft.sections.flatMap((s, si) => s.lines.map((l, i) => ({ id: `${s.id}:${i}`, label: `${s.label || s.kind + " " + (si + 1)} · ${i + 1}: ${l.slice(0, 40)}` }))).filter((l) => l.label);
  const notes = api.annotations.filter((a) => a.status === "accepted");
  return <details className="cy-panel">
    <summary><h2>Annotazioni</h2></summary>
    <label>Note generali<textarea rows={3} value={api.draft.notes} onChange={(e) => api.update({ notes: e.target.value })} /></label>
    <form className="cy-form" onSubmit={(e) => {
      e.preventDefault();
      if (!lineId || !body.trim()) return;
      void action.run(async () => { await request(`${base}/texts/${api.text.id}/annotations`, { method: "POST", body: JSON.stringify({ kind: "nota", lineId, body, quote: lines.find((l) => l.id === lineId)?.label ?? "" }) }); setBody(""); api.reloadAnnotations(); }, "Annotazione salvata.");
    }}>
      <label>Riga<select value={lineId} onChange={(e) => setLineId(e.target.value)}><option value="">Scegli…</option>{lines.map((l) => <option key={l.id} value={l.id}>{l.label}</option>)}</select></label>
      <label>Nota<textarea rows={2} value={body} onChange={(e) => setBody(e.target.value)} /></label>
      <button type="submit" disabled={action.busy}>Annota</button>
    </form>
    <Feedback error={action.error} done={action.done} />
    <ul className="cy-rows">{notes.map((a) => <li key={a.id}><span><span className="cy-badge">{a.kind}</span> {a.label || a.body}</span><span>{a.lineId}</span></li>)}</ul>
  </details>;
}
