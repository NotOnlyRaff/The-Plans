import { useState } from "react";
import type { AcademySubject } from "@the-plan/contracts/world-academy";
import type { CypherRecord } from "@the-plan/contracts/world-cypher";
import { analyzeWord, hyphenate } from "../lang/phonetics";
import { base, formatDate, href, mutate, request, useData, useRecords } from "../api";
import { Feedback, Heading, Panel, State, Tags, splitList, useAction } from "../ui";

const posList = ["nome", "verbo", "aggettivo", "avverbio", "espressione", "altro"] as const;
const learning = ["nuova", "in studio", "acquisita"] as const;

export default function Dictionary({ id, query }: { id?: string; query: URLSearchParams }) {
  if (id) return <Entry id={id} />;
  return <List query={query} />;
}

function List({ query }: { query: URLSearchParams }) {
  const [q, setQ] = useState(query.get("q") ?? "");
  const [state, setState] = useState("");
  const [reload, setReload] = useState(0);
  const params = new URLSearchParams({ limit: "200", ...(q.trim() ? { q: q.trim() } : {}), r: String(reload) });
  const { data, loading, error } = useRecords("lexeme", params.toString());
  const items = (data?.items ?? []).filter((l) => !state || l.details.learning === state);
  return <>
    <Heading title="Dizionario personale" intro="Parole tue: significato, pronuncia, accento, esempi originali. Le definizioni personali restano distinte da quelle documentate." />
    <NewEntry onSaved={() => setReload((n) => n + 1)} />
    <Panel>
      <div className="cy-form__row">
        <label>Cerca<input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="parola, significato, esempio…" /></label>
        <label>Apprendimento<select value={state} onChange={(e) => setState(e.target.value)}><option value="">Tutte</option>{learning.map((l) => <option key={l}>{l}</option>)}</select></label>
      </div>
    </Panel>
    <State loading={loading} error={error} empty={items.length === 0 ? (q ? "Nessuna voce corrisponde." : "Il dizionario è vuoto: aggiungi la prima parola.") : false}>
      <ul className="cy-lexicon">{items.map((l) => <li key={l.id}><a href={href(`lexicon/${l.id}`)}>
        <strong>{l.title}</strong> <span className="cy-meta">{hyphenate(String(l.details.stressForm || l.title))}{l.details.pos ? ` · ${String(l.details.pos)}` : ""}</span>
        <span>{String(l.details.meaning ?? "").slice(0, 140)}</span>
        <span className="cy-meta">{String(l.details.learning ?? "nuova")}{l.details.definitionKind === "personale" ? " · definizione personale" : ""}{l.flashcardId ? " · in THE ACADEMY" : ""}</span>
      </a></li>)}</ul>
    </State>
  </>;
}

function NewEntry({ onSaved }: { onSaved: () => void }) {
  const [word, setWord] = useState("");
  const [meaning, setMeaning] = useState("");
  const [kind, setKind] = useState<"personale" | "documentata">("personale");
  const action = useAction();
  const preview = word.trim() ? analyzeWord(word.trim()) : null;
  return <Panel title="Nuova parola">
    <form className="cy-form" onSubmit={(e) => {
      e.preventDefault();
      if (!word.trim()) return;
      void action.run(async () => {
        await mutate(`${base}/records/lexeme`, "POST", { title: word.trim(), details: { meaning: meaning.trim() || null, definitionKind: kind, learning: "nuova" } });
        setWord(""); setMeaning(""); onSaved();
      }, "Parola aggiunta.");
    }}>
      <div className="cy-form__row">
        <label>Parola o espressione<input value={word} onChange={(e) => setWord(e.target.value)} maxLength={200} required /></label>
        <label>Definizione<select value={kind} onChange={(e) => setKind(e.target.value as typeof kind)}><option value="personale">personale</option><option value="documentata">documentata (con fonte)</option></select></label>
      </div>
      <label>Significato<textarea rows={2} value={meaning} onChange={(e) => setMeaning(e.target.value)} /></label>
      {preview && <p className="cy-note">Sillabazione stimata: <strong>{preview.syllables.map((s, i) => (i === preview.stress ? s.text.toUpperCase() : s.text)).join("-")}</strong> ({preview.ending}{preview.stressSource === "rule" ? ", accento stimato: correggilo nella scheda se serve" : ""})</p>}
      <div><button type="submit" className="cy-primary" disabled={action.busy}>Aggiungi</button></div>
      <Feedback error={action.error} done={action.done} />
    </form>
  </Panel>;
}

type Form = { title: string; tags: string; details: Record<string, string> };
const textFields = ["meaning", "pronunciation", "stressForm", "register", "etymology", "examples", "expressions", "source", "field"] as const;
const listFields = ["synonyms", "antonyms"] as const;

function toForm(r: CypherRecord): Form {
  const details: Record<string, string> = {};
  for (const k of [...textFields, "pos", "definitionKind", "learning"]) details[k] = r.details[k] == null ? "" : String(r.details[k]);
  for (const k of listFields) details[k] = Array.isArray(r.details[k]) ? (r.details[k] as string[]).join(", ") : "";
  return { title: r.title, tags: r.tags.join(", "), details };
}

function Entry({ id }: { id: string }) {
  const loaded = useData<CypherRecord>(`${base}/record/${id}`);
  const [record, setRecord] = useState<CypherRecord | null>(null);
  const [form, setForm] = useState<Form | null>(null);
  const action = useAction();
  const [seen, setSeen] = useState<CypherRecord | undefined>(undefined);
  if (loaded.data && loaded.data !== seen) { setSeen(loaded.data); setRecord(loaded.data); setForm(toForm(loaded.data)); }
  if (loaded.error) return <p className="cy-error" role="alert">{loaded.error}</p>;
  if (!record || !form) return <p className="cy-state" role="status">Caricamento…</p>;
  const set = (k: string, v: string) => setForm({ ...form, details: { ...form.details, [k]: v } });
  const analysis = analyzeWord(form.details.stressForm || form.title);
  async function save() {
    const details: Record<string, unknown> = {};
    for (const k of [...textFields, "pos", "definitionKind", "learning"]) details[k] = form!.details[k]?.trim() || null;
    for (const k of listFields) details[k] = splitList(form!.details[k] ?? "");
    const saved = await action.run(() => mutate<CypherRecord>(`${base}/record/${id}`, "PATCH", { expectedVersion: record!.version, title: form!.title.trim(), tags: splitList(form!.tags), details }), "Voce salvata.");
    if (saved) { setRecord(saved); setForm(toForm(saved)); }
  }
  const field = (k: string, label: string, long = false, placeholder = "") => <label key={k}>{label}{long
    ? <textarea rows={3} value={form.details[k] ?? ""} onChange={(e) => set(k, e.target.value)} placeholder={placeholder} />
    : <input value={form.details[k] ?? ""} onChange={(e) => set(k, e.target.value)} placeholder={placeholder} />}</label>;
  return <>
    <Heading title={record.title} intro={`Aggiornata il ${formatDate(record.updatedAt)} · versione ${record.version}`}>
      <a href={href("lexicon")}>← Dizionario</a>
      <a href={href("lexicon/rime", { q: record.title })}>Rime</a>
    </Heading>
    <div className="cy-grid">
      <Panel title="Scheda">
        <form className="cy-form" onSubmit={(e) => { e.preventDefault(); void save(); }}>
          <label>Parola<input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} required /></label>
          {field("meaning", "Significato", true)}
          <div className="cy-form__row">
            <label>Definizione<select value={form.details.definitionKind} onChange={(e) => set("definitionKind", e.target.value)}><option value="">—</option><option value="personale">personale</option><option value="documentata">documentata</option></select></label>
            {field("source", "Fonte", false, "se documentata")}
            <label>Categoria<select value={form.details.pos} onChange={(e) => set("pos", e.target.value)}><option value="">—</option>{posList.map((p) => <option key={p}>{p}</option>)}</select></label>
            <label>Apprendimento<select value={form.details.learning} onChange={(e) => set("learning", e.target.value)}><option value="">—</option>{learning.map((p) => <option key={p}>{p}</option>)}</select></label>
          </div>
          <div className="cy-form__row">
            {field("stressForm", "Forma accentata", false, "es. àncora, ancòra")}
            {field("pronunciation", "Pronuncia", false, "note libere")}
            {field("register", "Registro")}
            {field("field", "Campo semantico")}
          </div>
          {field("etymology", "Etimologia", true)}
          <div className="cy-form__row">{field("synonyms", "Sinonimi (virgole)")}{field("antonyms", "Contrari (virgole)")}</div>
          {field("examples", "Esempi originali", true)}
          {field("expressions", "Espressioni", true)}
          <label>Etichette<input value={form.tags} onChange={(e) => setForm({ ...form, tags: e.target.value })} /></label>
          <div className="cy-actions">
            <button type="submit" className="cy-primary" disabled={action.busy}>Salva</button>
            <button type="button" onClick={() => void action.run(async () => { const r = await mutate<CypherRecord>(`${base}/record/${id}`, "PATCH", { expectedVersion: record.version, archived: !record.archivedAt }); setRecord(r); })}>{record.archivedAt ? "Ripristina" : "Archivia"}</button>
          </div>
          <Feedback error={action.error} done={action.done} />
        </form>
      </Panel>
      <div>
        <Panel title="Pronuncia stimata">
          <p className="cy-big">{analysis.syllables.map((s, i) => <span key={i} className={i === analysis.stress ? "is-stress" : ""}>{s.text}</span>)}</p>
          <p className="cy-meta">{analysis.syllables.length} sillabe · {analysis.ending} · accento da {analysis.stressSource === "rule" ? "regola (stima)" : analysis.stressSource === "written" ? "forma accentata" : "lessico"}</p>
          {analysis.doubts.map((d) => <p key={d} className="cy-note">≈ {d}</p>)}
        </Panel>
        <Flashcard record={record} onDone={(r) => setRecord(r)} />
        {record.tags.length > 0 && <Panel title="Etichette"><Tags items={record.tags} /></Panel>}
      </div>
    </div>
  </>;
}

/** La flashcard vive in THE ACADEMY: si sceglie la materia, il ripasso è quello di THE ACADEMY. */
function Flashcard({ record, onDone }: { record: CypherRecord; onDone: (r: CypherRecord) => void }) {
  const subjects = useData<{ items: AcademySubject[] }>("/world/academy/subjects");
  const [subject, setSubject] = useState("");
  const action = useAction();
  if (record.flashcardId) return <Panel title="Ripasso"><p>Questa parola è una flashcard di THE ACADEMY.</p><a href="#/mondo/academy">Apri THE ACADEMY</a></Panel>;
  return <Panel title="Ripasso">
    <p className="cy-note">Crea una flashcard in THE ACADEMY (fronte: la parola; retro: significato ed esempi). Nessun secondo sistema di ripasso.</p>
    {subjects.data && subjects.data.items.length === 0 ? <p className="cy-state">Serve una materia in THE ACADEMY. <a href="#/mondo/academy">Creala lì</a>, poi torna qui.</p>
      : <div className="cy-actions">
        <label className="sr-only" htmlFor="cy-subject">Materia</label>
        <select id="cy-subject" value={subject} onChange={(e) => setSubject(e.target.value)}><option value="">Scegli la materia…</option>{subjects.data?.items.map((s) => <option key={s.id} value={s.id}>{s.title}</option>)}</select>
        <button type="button" disabled={!subject || action.busy} onClick={() => void action.run(async () => {
          await mutate(`${base}/lexicon/${record.id}/flashcard`, "POST", { subjectId: subject });
          onDone(await request<CypherRecord>(`${base}/record/${record.id}`));
        }, "Flashcard creata in THE ACADEMY.")}>Crea flashcard</button>
      </div>}
    <Feedback error={action.error} done={action.done} />
  </Panel>;
}
