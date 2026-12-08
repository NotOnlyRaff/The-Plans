import { useState } from "react";
import type { CypherRecord } from "@the-plan/contracts/world-cypher";
import { base, formatDate, href, mutate, useData, useRecords } from "../api";
import { Heading, Panel, State, Tags, useAction, Feedback } from "../ui";
import { RecordForm, type Field } from "../RecordForm";

const types = ["idea", "osservazione", "esperienza", "immagine", "concetto", "sogno", "ispirazione", "frase", "analisi", "dubbio", "esperimento", "errore", "progresso", "considerazione"] as const;
const fields: Field[] = [{ key: "type", label: "Tipo", type: "text", options: types }, { key: "date", label: "Data", type: "text", placeholder: "AAAA-MM-GG" }];

/** 07.E.11 · THE JOURNAL: diario creativo. Privato, cercabile, collegabile a testi e progetti. */
export default function Journal({ rest }: { rest: string[] }) {
  const [id] = rest;
  return id ? <Entry id={id} /> : <List />;
}

function List() {
  const [q, setQ] = useState("");
  const [type, setType] = useState("");
  const [reload, setReload] = useState(0);
  const params = new URLSearchParams({ limit: "100", ...(q.trim() ? { q: q.trim() } : {}), ...(type ? { type } : {}), r: String(reload) });
  const { data, loading, error } = useRecords("journal", params.toString());
  return <>
    <Heading title="Diario" intro="Osservazioni, immagini, dubbi, esperimenti. Solo per te." />
    <Panel title="Nuova pagina di diario">
      <RecordForm kind="journal" record={null} fields={fields} bodyRows={5} onSaved={() => setReload((n) => n + 1)} extra={{}} submit="Aggiungi al diario" />
    </Panel>
    <Panel><div className="cy-form__row">
      <label>Cerca<input type="search" value={q} onChange={(e) => setQ(e.target.value)} /></label>
      <label>Tipo<select value={type} onChange={(e) => setType(e.target.value)}><option value="">Tutti</option>{types.map((t) => <option key={t}>{t}</option>)}</select></label>
    </div></Panel>
    <State loading={loading} error={error} empty={data?.items.length === 0 ? "Nessuna pagina." : false}>
      <ol className="cy-journal">{data?.items.map((j) => <li key={j.id}><a href={href(`journal/${j.id}`)}><strong>{j.title}</strong>
        <span className="cy-meta">{String(j.details.date || formatDate(j.createdAt))}{j.details.type ? ` · ${String(j.details.type)}` : ""}</span>
        <span>{j.body.slice(0, 220)}</span></a></li>)}</ol>
    </State>
  </>;
}

function Entry({ id }: { id: string }) {
  const loaded = useData<CypherRecord>(`${base}/record/${id}`);
  const [record, setRecord] = useState<CypherRecord | null>(null);
  const texts = useData<{ items: { id: string; title: string }[] }>(`${base}/texts?limit=60`);
  const action = useAction();
  const current = record ?? loaded.data ?? null;
  if (loaded.error) return <p className="cy-error" role="alert">{loaded.error}</p>;
  if (!current) return <p className="cy-state" role="status">Caricamento…</p>;
  return <>
    <Heading title={current.title} intro={`Creata il ${formatDate(current.createdAt)} · versione ${current.version}`}><a href={href("journal")}>← Diario</a></Heading>
    <div className="cy-grid">
      <Panel title="Pagina"><RecordForm kind="journal" record={current} fields={fields} bodyRows={10} onSaved={setRecord} /></Panel>
      <div>
        <Panel title="Collegamenti">
          <label>Testo collegato<select value={current.textId ?? ""} onChange={(e) => void action.run(async () => setRecord(await mutate<CypherRecord>(`${base}/record/${id}`, "PATCH", { expectedVersion: current.version, textId: e.target.value || null })), "Collegamento salvato.")}>
            <option value="">Nessuno</option>{texts.data?.items.map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}</select></label>
          {current.textId && <p><a href={href(`pen/${current.textId}`)}>Apri il testo</a></p>}
          <Feedback error={action.error} done={action.done} />
        </Panel>
        <Panel><Tags items={current.tags} />
          <button type="button" onClick={() => void action.run(async () => setRecord(await mutate<CypherRecord>(`${base}/record/${id}`, "PATCH", { expectedVersion: current.version, archived: !current.archivedAt })))}>{current.archivedAt ? "Ripristina" : "Archivia"}</button></Panel>
      </div>
    </div>
  </>;
}
