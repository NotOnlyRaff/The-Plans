import { useState } from "react";
import type { CypherRecord, CypherText, CypherTextSummary } from "@the-plan/contracts/world-cypher";
import type { WorldPage } from "@the-plan/contracts/world-registry";
import { base, formatDate, href, mutate, useData, useDebounced, useRecords } from "../api";
import { Feedback, State, useAction } from "../ui";
import { barHeading, barPayload, barText, barTypeLabel, barTypes, sectionName, splitTags } from "./notebook";

/**
 * 07.12 · Barre Sparse: everything not yet placed in a text. One field to write it down, then search, insert, archive.
 * The pages of the old journal are readable here under «Diario storico».
 */
export function LooseBars({ diary }: { diary: boolean }) {
  const [q, setQ] = useState("");
  const [type, setType] = useState("");
  const [tag, setTag] = useState("");
  const [archived, setArchived] = useState(false);
  const search = useDebounced(q.trim());
  const old = useRecords("journal", "limit=1");
  const query = new URLSearchParams({ limit: "100", ...(search ? { q: search } : {}), ...(type && !diary ? { type } : {}), ...(tag && !diary ? { tag } : {}), ...(archived ? { archived: "true" } : {}) });
  const { data, loading, error } = useRecords(diary ? "journal" : "idea", query.toString());
  const choose = (value: string) => { setType(value); if (diary) window.location.hash = href("pen/barre"); };
  return <>
    {!diary && <QuickBar />}
    <div className="cy-tools" role="search">
      <label className="cy-grow"><span className="sr-only">Cerca nelle Barre Sparse</span><input type="search" value={q} onChange={(event) => setQ(event.target.value)} placeholder={diary ? "Cerca nel diario…" : "Cerca una parola, un'immagine, un'etichetta…"} /></label>
      <label className="cy-check"><input type="checkbox" role="switch" checked={archived} onChange={() => setArchived(!archived)} />Archiviate</label>
      <div className="cy-pills cy-tools__line" role="group" aria-label="Tipo">
        <button type="button" aria-pressed={!type && !diary} onClick={() => choose("")}>Tutte</button>
        {barTypes.map((entry) => <button key={entry.id} type="button" aria-pressed={!diary && type === entry.id} onClick={() => choose(entry.id)}>{entry.label}</button>)}
        {(diary || Boolean(old.data?.total)) && <button type="button" aria-pressed={diary} onClick={() => { window.location.hash = href("pen/barre", { tipo: "diario" }); }}>Diario storico</button>}
        {tag && !diary && <button type="button" aria-pressed="true" onClick={() => setTag("")} aria-label={`Togli il filtro ${tag}`}>#{tag} ✕</button>}
      </div>
    </div>
    <State loading={loading} error={data ? undefined : error} empty={data?.items.length === 0
      ? search || type || tag ? "Niente corrisponde alla ricerca." : archived ? "Nessuna barra archiviata." : diary ? "Il diario storico è vuoto." : "Nessuna barra sparsa. Scrivine una qui sopra: basta la frase." : undefined}>
      <ul className="cy-bars">{data?.items.map((record) => (record.kind === "journal"
        ? <DiaryPage key={record.id} record={record} /> : <Bar key={record.id} bar={record} onTag={setTag} />))}</ul>
      {data && data.total > data.items.length && <p className="cy-note">Qui ne vedi {data.items.length} su {data.total}: cerca per trovare le altre.</p>}
    </State>
  </>;
}

/** Write and save: type and tags are optional, Ctrl+Enter saves from the keyboard. */
export function QuickBar({ projectId, compact = false, onSaved }: { projectId?: string; compact?: boolean; onSaved?: (bar: CypherRecord) => void }) {
  const [body, setBody] = useState("");
  const [type, setType] = useState("");
  const [tags, setTags] = useState("");
  const action = useAction();
  async function save() {
    if (!body.trim() || action.busy) return;
    const bar = await action.run(() => mutate<CypherRecord>(`${base}/records/idea`, "POST", { ...barPayload(body, type, tags), ...(projectId ? { projectId } : {}) }), "Salvata.");
    if (bar) { setBody(""); setTags(""); onSaved?.(bar); }
  }
  return <form className={`cy-quickbar ${compact ? "is-compact" : ""}`} aria-label="Nuova barra sparsa" onSubmit={(event) => { event.preventDefault(); void save(); }}
    onKeyDown={(event) => { if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) { event.preventDefault(); void save(); } }}>
    <label><span className="sr-only">Nuova barra</span><textarea rows={compact ? 2 : 1} value={body} maxLength={20000} onChange={(event) => setBody(event.target.value)} placeholder="Una barra, un'immagine, un titolo…" /></label>
    <div className="cy-quickbar__foot">
      <label><span className="sr-only">Tipo</span><select value={type} onChange={(event) => setType(event.target.value)}><option value="">Senza tipo</option>{barTypes.map((entry) => <option key={entry.id} value={entry.id}>{entry.label}</option>)}</select></label>
      {!compact && <label className="cy-grow"><span className="sr-only">Etichette</span><input value={tags} onChange={(event) => setTags(event.target.value)} placeholder="etichette, separate da virgole" /></label>}
      <Feedback error={action.error} done={body ? null : action.done} />
      <button type="submit" className="cy-primary" disabled={action.busy || !body.trim()}>Salva barra</button>
    </div>
  </form>;
}

export function UsedIn({ bar }: { bar: CypherRecord }) {
  if (!bar.usedIn?.length) return null;
  return <p className="cy-meta">Usata in {bar.usedIn.map((entry, index) => <span key={entry.textId}>{index > 0 && ", "}<a href={href(`pen/${entry.textId}`)}>{entry.title}</a></span>)}</p>;
}

function Bar({ bar, onTag }: { bar: CypherRecord; onTag: (tag: string) => void }) {
  const [mode, setMode] = useState<"" | "edit" | "insert">("");
  const action = useAction();
  const heading = barHeading(bar);
  const type = barTypeLabel(bar);
  if (mode === "edit") return <li><EditBar bar={bar} onClose={() => setMode("")} /></li>;
  return <li>
    {heading && <h2>{heading}</h2>}
    <p className="cy-bars__body">{barText(bar)}</p>
    <p className="cy-meta">{[type, formatDate(bar.updatedAt)].filter(Boolean).join(" · ")}{bar.tags.map((entry) => <button key={entry} type="button" className="cy-quiet cy-tag" onClick={() => onTag(entry)}>#{entry}</button>)}</p>
    <UsedIn bar={bar} />
    {mode === "insert" ? <InsertBar bar={bar} onClose={() => setMode("")} /> : <div className="cy-actions">
      {!bar.archivedAt && <button type="button" className="cy-quiet" onClick={() => setMode("insert")}>Inserisci in un testo</button>}
      {!bar.archivedAt && <button type="button" className="cy-quiet" onClick={() => setMode("edit")}>Modifica</button>}
      <button type="button" className="cy-quiet" disabled={action.busy} onClick={() => void action.run(() => mutate(`${base}/record/${bar.id}`, "PATCH", { expectedVersion: bar.version, archived: !bar.archivedAt }))}>{bar.archivedAt ? "Ripristina" : "Archivia"}</button>
    </div>}
    <Feedback error={action.error} />
  </li>;
}

function EditBar({ bar, onClose }: { bar: CypherRecord; onClose: () => void }) {
  const [body, setBody] = useState(barText(bar));
  const [type, setType] = useState(typeof bar.details.type === "string" ? bar.details.type : "");
  const [tags, setTags] = useState(bar.tags.join(", "));
  const action = useAction();
  const heading = barHeading(bar);
  const known = barTypes.some((entry) => entry.id === type);
  return <form className="cy-form" onSubmit={(event) => {
    event.preventDefault();
    const { title, ...rest } = barPayload(body, type, tags);
    void action.run(() => mutate(`${base}/record/${bar.id}`, "PATCH", { expectedVersion: bar.version, ...rest, ...(heading ? {} : { title }), tags: splitTags(tags) })).then((saved) => { if (saved) onClose(); });
  }}>
    <label><span className="sr-only">Testo della barra</span><textarea autoFocus className="cy-bars__body" rows={3} value={body} onChange={(event) => setBody(event.target.value)} /></label>
    <label><span className="sr-only">Tipo</span><select value={type} onChange={(event) => setType(event.target.value)}><option value="">Senza tipo</option>
      {type && !known && <option value={type}>{barTypeLabel(bar) || "Frammento"}</option>}{barTypes.map((entry) => <option key={entry.id} value={entry.id}>{entry.label}</option>)}</select></label>
    <label><span className="sr-only">Etichette</span><input value={tags} onChange={(event) => setTags(event.target.value)} placeholder="etichette, separate da virgole" /></label>
    <div className="cy-actions"><button type="submit" className="cy-primary" disabled={action.busy || !body.trim()}>Salva</button><button type="button" className="cy-quiet" onClick={onClose}>Annulla</button></div>
    <Feedback error={action.error} />
  </form>;
}

/** Text first, then the section (the last one is proposed: new bars usually go at the end). */
function InsertBar({ bar, onClose }: { bar: CypherRecord; onClose: () => void }) {
  const [textId, setTextId] = useState("");
  const [sectionId, setSectionId] = useState("");
  const texts = useData<WorldPage<CypherTextSummary>>(`${base}/texts?limit=60`);
  const text = useData<CypherText>(textId ? `${base}/texts/${textId}` : null);
  const action = useAction();
  const sections = text.data?.sections ?? [];
  const target = sections.some((entry) => entry.id === sectionId) ? sectionId : sections.at(-1)?.id ?? "";
  async function insert() {
    if (!text.data) return;
    const again = Boolean(bar.usedIn?.some((entry) => entry.textId === textId));
    if (again && !window.confirm("Questa barra è già in quel testo. Inserirla di nuovo?")) return;
    const result = await action.run(() => mutate(`${base}/ideas/${bar.id}/insert`, "POST", { textId, sectionId: target, expectedVersion: text.data!.version, again }));
    if (result) onClose();
  }
  return <form className="cy-form" onSubmit={(event) => { event.preventDefault(); void insert(); }}>
    <label>Testo<select autoFocus value={textId} onChange={(event) => setTextId(event.target.value)}><option value="">Scegli…</option>{texts.data?.items.map((entry) => <option key={entry.id} value={entry.id}>{entry.title}</option>)}</select></label>
    {sections.length > 1 && <label>Sezione<select value={target} onChange={(event) => setSectionId(event.target.value)}>{sections.map((entry) => <option key={entry.id} value={entry.id}>{sectionName(sections, entry.id)}</option>)}</select></label>}
    <div className="cy-actions"><button type="submit" className="cy-primary" disabled={action.busy || !text.data}>Inserisci</button><button type="button" className="cy-quiet" onClick={onClose}>Annulla</button></div>
    <Feedback error={action.error ?? texts.error ?? text.error ?? null} />
  </form>;
}

/** A page of the old journal: readable as it was, and reusable as a loose bar. */
function DiaryPage({ record }: { record: CypherRecord }) {
  const action = useAction();
  const type = typeof record.details.type === "string" ? record.details.type : "";
  return <li>
    <h2>{record.title}</h2>
    {record.body && record.body !== record.title && <p className="cy-bars__body">{record.body}</p>}
    <p className="cy-meta">{["Diario", type, typeof record.details.date === "string" ? record.details.date : formatDate(record.createdAt), ...record.tags.map((entry) => `#${entry}`)].filter(Boolean).join(" · ")}</p>
    <div className="cy-actions">
      <button type="button" className="cy-quiet" disabled={action.busy} onClick={() => void action.run(() => mutate(`${base}/records/idea`, "POST", { ...barPayload(record.body || record.title, "", ""), tags: record.tags }), "Copiata nelle Barre Sparse.")}>Copia nelle Barre Sparse</button>
      <button type="button" className="cy-quiet" disabled={action.busy} onClick={() => void action.run(() => mutate(`${base}/record/${record.id}`, "PATCH", { expectedVersion: record.version, archived: !record.archivedAt }))}>{record.archivedAt ? "Ripristina" : "Archivia"}</button>
    </div>
    <Feedback error={action.error} done={action.done} />
  </li>;
}
