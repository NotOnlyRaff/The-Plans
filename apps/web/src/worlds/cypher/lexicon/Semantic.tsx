import { useMemo, useState } from "react";
import type { CypherRecord } from "@the-plan/contracts/world-cypher";
import { fields } from "../lang/corpus";
import { href, useRecords } from "../api";
import { Heading, Panel, State } from "../ui";
import { useIndex } from "./useIndex";

/**
 * Esplorazione per significato: campi semantici del corpus e relazioni scritte da te nel Lessico (sinonimi, contrari).
 * Nessun thesaurus esterno: le relazioni documentate richiedono una fonte con licenza compatibile (vedi docs).
 */
export default function Semantic({ query }: { query: URLSearchParams }) {
  const { index, error } = useIndex();
  const [field, setField] = useState(query.get("campo") ?? fields[0]);
  const [q, setQ] = useState("");
  const lexemes = useRecords("lexeme", "limit=200");
  const words = useMemo(() => index?.words.filter((w) => w.field === field) ?? [], [index, field]);
  const byPos = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const w of words) map.set(w.pos ?? "altro", [...(map.get(w.pos ?? "altro") ?? []), w.display]);
    return [...map];
  }, [words]);
  const needle = q.trim().toLocaleLowerCase("it-IT");
  const related = needle ? (lexemes.data?.items ?? []).filter((l) => l.title.toLocaleLowerCase("it-IT") === needle || list(l, "synonyms").includes(needle) || list(l, "antonyms").includes(needle)) : [];
  const inFields = needle && index ? [...new Set(index.words.filter((w) => w.display.toLocaleLowerCase("it-IT") === needle).map((w) => w.field).filter(Boolean))] : [];
  return <>
    <Heading title="Esplora per significato" intro="Campi semantici del corpus di base e le relazioni che hai scritto nel tuo Lessico." />
    <Panel title="Una parola">
      <label>Parola<input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="es. notte" /></label>
      {needle && <>
        {inFields.length > 0 && <p>Nel corpus appartiene a: {inFields.map((f) => <button key={f} type="button" className="cy-link" onClick={() => setField(f!)}>{f}</button>)}</p>}
        {related.length > 0 ? <ul className="cy-rows">{related.map((l) => <li key={l.id}><a href={href(`lexicon/${l.id}`)}>{l.title}</a><span>sinonimi: {list(l, "synonyms").join(", ") || "—"} · contrari: {list(l, "antonyms").join(", ") || "—"}</span></li>)}</ul>
          : <p className="cy-state">Nessuna relazione nel tuo Lessico per «{q}». <a href={href("lexicon")}>Aggiungila</a></p>}
      </>}
    </Panel>
    <Panel title="Campi semantici">
      <div className="cy-tabs" role="group" aria-label="Campo">{fields.map((f) => <button key={f} type="button" aria-pressed={f === field} onClick={() => setField(f)}>{f}</button>)}</div>
      <State loading={!index && !error} error={error ?? undefined}>
        {byPos.map(([pos, list]) => <section key={pos}><h3>{pos} <span className="cy-meta">{list.length}</span></h3>
          <ul className="cy-inline">{list.map((w) => <li key={w}><a href={href("lexicon/rime", { q: w })}>{w}</a></li>)}</ul></section>)}
      </State>
    </Panel>
  </>;
}

function list(record: CypherRecord, key: string) {
  const value = record.details[key];
  return Array.isArray(value) ? value.map((v) => String(v).toLocaleLowerCase("it-IT")) : [];
}
