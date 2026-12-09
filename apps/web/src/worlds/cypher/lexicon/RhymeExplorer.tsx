import { useDeferredValue, useMemo, useState } from "react";
import { fields } from "../lang/corpus";
import { findMultis, findRhymes, type RhymeResult } from "../lang/explorer";
import type { Ending } from "../lang/phonetics";
import { rhymeKindLabels, type RhymeKind } from "../lang/rhyme";
import { base, href, mutate } from "../api";
import { Feedback, Heading, Panel, State, useAction } from "../ui";
import { useIndex } from "./useIndex";

const kinds: RhymeKind[] = ["ricca", "perfetta", "imperfetta", "approssimativa", "assonanza", "consonanza"];

/** Rhyme Explorer: ricerca per chiave fonetica sul corpus dichiarato più il Lessico personale. Nessuna rete. */
export default function RhymeExplorer({ query }: { query: URLSearchParams }) {
  const { index, error } = useIndex();
  const [q, setQ] = useState(query.get("q") ?? "");
  const word = useDeferredValue(q.trim().split(/\s+/u).at(-1) ?? "");
  const [phrase, setPhrase] = useState(false);
  const [filters, setFilters] = useState<{ kinds: RhymeKind[]; min: string; max: string; ending: string; pos: string; field: string; source: string }>({ kinds: [], min: "", max: "", ending: "", pos: "", field: "", source: "" });
  const [picked, setPicked] = useState<string[]>([]);
  const result = useMemo(() => (index && word ? findRhymes(index, word, {
    kinds: filters.kinds, syllables: { min: Number(filters.min) || undefined, max: Number(filters.max) || undefined }, ending: (filters.ending || null) as Ending | null,
    pos: (filters.pos || null) as never, field: filters.field || null, source: (filters.source || null) as never, limit: 300,
  }) : null), [index, word, filters]);
  const multis = useMemo(() => (index && phrase && q.trim().includes(" ") ? findMultis(index, q.trim()) : null), [index, phrase, q]);
  const groups = useMemo(() => {
    const map = new Map<RhymeKind, RhymeResult[]>();
    for (const r of result?.results ?? []) map.set(r.kind, [...(map.get(r.kind) ?? []), r]);
    return kinds.filter((k) => map.has(k)).map((k) => [k, map.get(k)!] as const);
  }, [result]);
  const toggleKind = (k: RhymeKind) => setFilters({ ...filters, kinds: filters.kinds.includes(k) ? filters.kinds.filter((x) => x !== k) : [...filters.kinds, k] });
  return <>
    <Heading title="Rhyme Explorer" intro={`Rime dalla vocale tonica, assonanze, consonanze e rime approssimative. Corpus di base originale${index ? ` (${index.size} parole, incluso il tuo Lessico)` : ""}: non è un rimario completo.`} />
    <Panel>
      <form className="cy-form" role="search" onSubmit={(e) => e.preventDefault()}>
        <div className="cy-form__row">
          <label>Parola o frase<input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="es. inchiostro, oppure: resto nel buio" autoFocus /></label>
          <label style={{ alignSelf: "end", display: "flex", gap: ".35rem", alignItems: "center" }}><input type="checkbox" checked={phrase} onChange={() => setPhrase(!phrase)} />Rime multisillabiche sulla frase</label>
        </div>
        <fieldset className="cy-filters"><legend>Tipi</legend>{kinds.map((k) => <label key={k}><input type="checkbox" checked={filters.kinds.includes(k)} onChange={() => toggleKind(k)} />{rhymeKindLabels[k]}</label>)}</fieldset>
        <div className="cy-form__row">
          <label>Sillabe min<input type="number" min={1} max={8} value={filters.min} onChange={(e) => setFilters({ ...filters, min: e.target.value })} /></label>
          <label>Sillabe max<input type="number" min={1} max={8} value={filters.max} onChange={(e) => setFilters({ ...filters, max: e.target.value })} /></label>
          <label>Terminazione<select value={filters.ending} onChange={(e) => setFilters({ ...filters, ending: e.target.value })}><option value="">Tutte</option><option value="tronca">tronca</option><option value="piana">piana</option><option value="sdrucciola">sdrucciola</option></select></label>
          <label>Categoria<select value={filters.pos} onChange={(e) => setFilters({ ...filters, pos: e.target.value })}><option value="">Tutte</option><option>nome</option><option>verbo</option><option>aggettivo</option><option>avverbio</option></select></label>
          <label>Campo<select value={filters.field} onChange={(e) => setFilters({ ...filters, field: e.target.value })}><option value="">Tutti</option>{fields.map((f) => <option key={f}>{f}</option>)}</select></label>
          <label>Fonte<select value={filters.source} onChange={(e) => setFilters({ ...filters, source: e.target.value })}><option value="">Tutte</option><option value="corpus">corpus</option><option value="personale">Lessico personale</option></select></label>
        </div>
      </form>
    </Panel>
    <State loading={!index && !error} error={error ?? undefined}>
      {result && <Panel title={`«${word}»`} actions={<span className="cy-meta">{result.target.syllables.map((s, i) => (i === result.target.stress ? s.text.toUpperCase() : s.text)).join("-")} · chiave /{result.keys.perfect}/</span>}>
        {result.target.stressSource === "rule" && result.target.syllables.length >= 3 && <p className="cy-note">≈ Accento stimato con la regola della penultima: se la parola è sdrucciola o tronca scrivila con l'accento (es. «tàvolo»).</p>}
        {groups.length === 0 ? <p className="cy-state">Nessun risultato nel corpus disponibile. Prova una rima approssimativa o aggiungi parole al Lessico.</p>
          : groups.map(([kind, list]) => <section key={kind} className="cy-rhymes">
            <h3>{rhymeKindLabels[kind]} <span className="cy-meta">{list.length}</span></h3>
            <ul>{list.map((r) => <li key={r.word.display}><button type="button" aria-pressed={picked.includes(r.word.display)} title={r.reason}
              onClick={() => setPicked(picked.includes(r.word.display) ? picked.filter((p) => p !== r.word.display) : [...picked, r.word.display])}>
              {r.word.display}<small>{r.word.analysis.syllables.length}{r.word.source === "personale" ? " · tuo" : ""}</small></button></li>)}</ul>
          </section>)}
        {result.total > result.results.length && <p className="cy-note">Mostrati {result.results.length} risultati su {result.total}: usa i filtri.</p>}
      </Panel>}
      {multis && <Panel title="Rime multisillabiche" actions={<span className="cy-meta">coda vocalica {multis.tail.split("").join("·")}</span>}>
        {multis.results.length ? <ul className="cy-inline">{multis.results.map((m) => <li key={m.word.display}>{m.word.display} <small>{m.length}</small></li>)}</ul> : <p className="cy-state">Nessuna parola del corpus condivide almeno 3 vocali finali.</p>}
        <p className="cy-note">Corrispondenza delle sole vocali dalla fine: un'indicazione, da verificare a voce.</p>
      </Panel>}
      {picked.length > 0 && <SaveFamily word={word} picked={picked} onSaved={() => setPicked([])} />}
    </State>
  </>;
}

/** Salva le parole scelte come raccolta «famiglia di rima». */
function SaveFamily({ word, picked, onSaved }: { word: string; picked: string[]; onSaved: () => void }) {
  const [title, setTitle] = useState(`Famiglia di «${word}»`);
  const action = useAction();
  return <Panel title={`Selezionate (${picked.length})`}>
    <p>{picked.join(", ")}</p>
    <form className="cy-actions" onSubmit={(e) => { e.preventDefault(); void action.run(async () => { await mutate(`${base}/records/collection`, "POST", { title, details: { type: "famiglia di rima", words: [word, ...picked], rhymeKey: word } }); onSaved(); }, "Famiglia salvata nelle raccolte."); }}>
      <label className="sr-only" htmlFor="cy-fam">Nome della raccolta</label><input id="cy-fam" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} />
      <button type="submit" disabled={action.busy}>Salva come famiglia</button><a href={href("lexicon/raccolte")}>Raccolte</a>
    </form>
    <Feedback error={action.error} done={action.done} />
  </Panel>;
}
