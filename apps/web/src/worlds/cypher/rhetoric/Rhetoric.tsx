import { useEffect, useMemo, useRef, useState } from "react";
import type { CypherFigure, CypherFigureState } from "@the-plan/contracts/world-cypher";
import { href, useFigures } from "../api";
import { State } from "../ui";
import { categories, categoryLabel, filterFigures, noFilters, type AtlasFilters } from "./atlas";
import { FigureForm } from "./FigureForm";
import { FigureSheet, Quote } from "./FigureSheet";
import "./rhetoric.css";

/**
 * 07.12 · Retorica: one atlas for the reference figures and the owner's own. Index on the left, author's sheet on the
 * right; on a phone one at a time. The filters live here, above both, so opening a figure and coming back keeps them.
 */
export default function Rhetoric({ rest }: { rest: string[] }) {
  const [key = ""] = rest;
  const { data, loading, error } = useFigures();
  const [filters, setFilters] = useState<AtlasFilters>(noFilters);
  const [editing, setEditing] = useState<CypherFigure | "new" | null>(null);
  const fromIndex = useRef(false);
  const figures = useMemo(() => data?.items ?? [], [data]);
  const shown = useMemo(() => filterFigures(figures, filters), [figures, filters]);
  const open = key ? figures.find((figure) => figure.key === key) : undefined;
  const filtered = Boolean(filters.q || filters.category || filters.state);
  // the chosen figure is always in sight in its own column, even when it was opened from a link or a cross reference
  const index = useRef<HTMLElement>(null);
  const ready = Boolean(data);
  useEffect(() => {
    const box = index.current;
    const current = box?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!box || !current || box.scrollHeight <= box.clientHeight) return;
    const [outer, inner] = [box.getBoundingClientRect(), current.getBoundingClientRect()];
    if (inner.top < outer.top || inner.bottom > outer.bottom) box.scrollTop += inner.top - outer.top - box.clientHeight / 3;
  }, [key, ready]);
  const toggleState = (state: CypherFigureState) => setFilters({ ...filters, state: filters.state === state ? "" : state });

  return <div className="cy-atlas" data-open={Boolean(key)}>
    <header className="cy-head cy-atlas__head">
      <div>
        {key ? <p className="cy-atlas__title">Retorica</p> : <h1 id="page-title" tabIndex={-1}>Retorica</h1>}
        <p>Figure, suoni e tecniche da leggere, riconoscere e portare nelle tue barre.</p>
      </div>
      <button type="button" className="cy-primary" onClick={() => setEditing("new")}>+ Nuova figura / tecnica</button>
    </header>

    <div className="cy-tools cy-atlas__tools" role="search">
      <label className="cy-grow"><span className="sr-only">Cerca nell'atlante</span>
        <input type="search" value={filters.q} onChange={(event) => setFilters({ ...filters, q: event.target.value })} placeholder="Cerca per nome, effetto o esempio…" /></label>
      <div className="cy-pills" role="group" aria-label="Il tuo rapporto con la figura">
        <button type="button" aria-pressed={filters.state === "arsenale"} onClick={() => toggleState("arsenale")}>★ Nel mio arsenale</button>
        <button type="button" aria-pressed={filters.state === "approfondire"} onClick={() => toggleState("approfondire")}>Da approfondire</button>
      </div>
      <div className="cy-pills cy-atlas__categories" role="group" aria-label="Categoria">
        <button type="button" aria-pressed={!filters.category} onClick={() => setFilters({ ...filters, category: "" })}>Tutte</button>
        {categories.map((entry) => <button key={entry.id} type="button" aria-pressed={filters.category === entry.id} onClick={() => setFilters({ ...filters, category: entry.id })}>{entry.label}</button>)}
      </div>
    </div>

    <State loading={loading} error={data ? undefined : error}>
      <div className="cy-atlas__body">
        <nav className="cy-index" ref={index} aria-label="Indice delle figure">
          <p className="cy-meta" role="status">{shown.length === 1 ? "1 voce" : `${shown.length} voci`}{filtered && <> · <button type="button" className="cy-quiet" onClick={() => setFilters(noFilters)}>Azzera i filtri</button></>}</p>
          {shown.length === 0 && <p className="cy-state">{filters.state === "arsenale" && !filters.q ? "Qui l'arsenale è ancora vuoto: apri una figura che usi davvero e aggiungila." : "Nessuna figura corrisponde. Prova un'altra parola, o aggiungila tu."}</p>}
          <ul>{shown.map((figure) => <li key={figure.key}>
            <a href={href(`rhetoric/${figure.key}`)} aria-current={figure.key === key ? "page" : undefined} onClick={() => { if (!key) fromIndex.current = true; }}>
              <span className="cy-index__name">{figure.name}{figure.state === "arsenale" && <span className="cy-index__star" role="img" aria-label="Nel mio arsenale">★</span>}</span>
              <span className="cy-index__definition">{figure.definition}</span>
              <span className="cy-index__meta">{categoryLabel(figure.category)}{figure.source === "personale" && " · tua"}{figure.state === "approfondire" && " · da approfondire"}{figure.mine.length > 0 && ` · ${figure.mine.length === 1 ? "1 esempio tuo" : `${figure.mine.length} esempi tuoi`}`}</span>
            </a></li>)}</ul>
        </nav>

        <div className="cy-atlas__detail">
          {key && <a className="cy-atlas__back" href={href("rhetoric")} onClick={(event) => { if (fromIndex.current) { event.preventDefault(); fromIndex.current = false; window.history.back(); } }}>← Tutte le figure</a>}
          {open && <FigureSheet key={open.key} figure={open} figures={figures} onEdit={() => setEditing(open)} />}
          {key && data && !open && <div className="cy-empty"><h1 id="page-title" tabIndex={-1} className="sr-only">Figura non trovata</h1><p>Questa figura non è più nell'atlante.</p><a href={href("rhetoric")}>Torna all'indice</a></div>}
          {!key && <Opening figures={figures} />}
        </div>
      </div>
    </State>

    {editing && <FigureForm figure={editing === "new" ? null : editing} onClose={() => setEditing(null)}
      onSaved={(saved) => { setEditing(null); if (saved !== key) window.location.hash = href(`rhetoric/${saved}`); }} />}
  </div>;
}

/** Before choosing: one figure to start from and the ones the owner already holds. */
function Opening({ figures }: { figures: CypherFigure[] }) {
  const start = figures.find((figure) => figure.key === "metafora") ?? figures[0];
  const group = (state: CypherFigureState) => figures.filter((figure) => figure.state === state);
  const links = (list: CypherFigure[]) => <p className="cy-opening__links">{list.map((figure) => <a key={figure.key} href={href(`rhetoric/${figure.key}`)}>{figure.name}</a>)}</p>;
  const arsenal = group("arsenale");
  const study = group("approfondire");
  return <section className="cy-opening" aria-label="Da dove cominciare">
    {start && <><Quote text={start.rapExample} />
      <p className="cy-opening__caption"><a href={href(`rhetoric/${start.key}`)}>{start.name}</a>. {start.definition}</p></>}
    {arsenal.length > 0 && <><h2>Nel tuo arsenale</h2>{links(arsenal)}</>}
    {study.length > 0 && <><h2>Da approfondire</h2>{links(study)}</>}
    {!arsenal.length && !study.length && <p className="cy-note">Apri una voce dell'indice e segna quelle che usi davvero: le ritroverai qui.</p>}
  </section>;
}
