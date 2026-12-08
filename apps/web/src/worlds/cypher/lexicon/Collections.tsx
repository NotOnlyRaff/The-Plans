import { useState } from "react";
import type { CypherRecord } from "@the-plan/contracts/world-cypher";
import { base, href, mutate, useData, useRecords } from "../api";
import { Feedback, Heading, Panel, State, splitList, useAction } from "../ui";

const types = ["parole ricercate", "parole evocative", "slang", "termini filosofici", "espressioni", "immagini poetiche", "vocabolario tematico", "famiglia di rima", "parole straniere", "neologismi", "altro"];

/** Raccolte: elenchi di parole personali (anche famiglie di rima salvate dal Rhyme Explorer). */
export default function Collections({ id }: { id?: string }) {
  const [reload, setReload] = useState(0);
  const { data, loading, error } = useRecords("collection", `limit=200&r=${reload}`);
  const action = useAction();
  const [title, setTitle] = useState("");
  const [type, setType] = useState(types[0]!);
  if (id) return <Detail id={id} />;
  return <>
    <Heading title="Raccolte" intro="Vocabolari tematici, slang, immagini, famiglie di rima: elenchi tuoi, da usare nel Freestyle e nella scrittura." />
    <Panel title="Nuova raccolta">
      <form className="cy-form__row" onSubmit={(e) => { e.preventDefault(); if (title.trim()) void action.run(async () => { await mutate(`${base}/records/collection`, "POST", { title: title.trim(), details: { type, words: [] } }); setTitle(""); setReload((n) => n + 1); }, "Raccolta creata."); }}>
        <label>Nome<input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} /></label>
        <label>Tipo<select value={type} onChange={(e) => setType(e.target.value)}>{types.map((t) => <option key={t}>{t}</option>)}</select></label>
        <div style={{ alignSelf: "end" }}><button type="submit" disabled={action.busy}>Crea</button></div>
      </form>
      <Feedback error={action.error} done={action.done} />
    </Panel>
    <State loading={loading} error={error} empty={data?.items.length === 0 ? "Nessuna raccolta." : false}>
      <ul className="cy-cards">{data?.items.map((c) => <li key={c.id} className="cy-panel"><h2><a href={href(`lexicon/raccolte/${c.id}`)}>{c.title}</a></h2>
        <p className="cy-meta">{String(c.details.type ?? "")} · {(c.details.words as string[] | undefined)?.length ?? 0} parole</p>
        <p>{((c.details.words as string[] | undefined) ?? []).slice(0, 12).join(", ")}</p></li>)}</ul>
    </State>
  </>;
}

function Detail({ id }: { id: string }) {
  const loaded = useData<CypherRecord>(`${base}/record/${id}`);
  const [record, setRecord] = useState<CypherRecord | null>(null);
  const [words, setWords] = useState("");
  const [title, setTitle] = useState("");
  const action = useAction();
  const [seen, setSeen] = useState<CypherRecord | undefined>(undefined);
  if (loaded.data && loaded.data !== seen) { setSeen(loaded.data); setRecord(loaded.data); setWords(((loaded.data.details.words as string[] | undefined) ?? []).join(", ")); setTitle(loaded.data.title); }
  if (loaded.error) return <p className="cy-error" role="alert">{loaded.error}</p>;
  if (!record) return <p className="cy-state" role="status">Caricamento…</p>;
  return <>
    <Heading title={record.title}><a href={href("lexicon/raccolte")}>← Raccolte</a><a href={href("freestyle", { pool: record.id })}>Usa nel Freestyle</a></Heading>
    <Panel>
      <form className="cy-form" onSubmit={(e) => { e.preventDefault(); void action.run(async () => { const r = await mutate<CypherRecord>(`${base}/record/${id}`, "PATCH", { expectedVersion: record.version, title, details: { words: splitList(words) } }); setRecord(r); }, "Raccolta salvata."); }}>
        <label>Nome<input value={title} onChange={(e) => setTitle(e.target.value)} /></label>
        <label>Parole (separate da virgole)<textarea rows={6} value={words} onChange={(e) => setWords(e.target.value)} /></label>
        <div className="cy-actions"><button type="submit" className="cy-primary" disabled={action.busy}>Salva</button>
          <button type="button" onClick={() => void action.run(async () => { setRecord(await mutate<CypherRecord>(`${base}/record/${id}`, "PATCH", { expectedVersion: record.version, archived: !record.archivedAt })); })}>{record.archivedAt ? "Ripristina" : "Archivia"}</button></div>
        <Feedback error={action.error} done={action.done} />
      </form>
    </Panel>
  </>;
}
