import { useState } from "react";
import type { BreakKind } from "@the-plan/contracts/world-break";
import { addBreak, breakHref, useBreakRows, useCatalog } from "./client";
import { productionTopics, theoryTopics, type MusicTopic } from "./learning";
import { overlayLegacyCatalog } from "./legacy-overlay";
import { AudioLibrary, BreakCollection, BreakHeading } from "./Records";

const fold = (text: string) => text.toLocaleLowerCase("it").normalize("NFD").replace(/\p{Diacritic}/gu, "");

function Filter({ labels, q, setQ, category, setCategory }: {
  labels: string[]; q: string; setQ: (value: string) => void; category: string; setCategory: (value: string) => void;
}) {
  return <div className="brk-actions">
    <label>Cerca<input type="search" value={q} onChange={(e) => setQ(e.target.value)} /></label>
    {labels.length > 0 && <label>Categoria<select value={category} onChange={(e) => setCategory(e.target.value)}>
      <option value="">Tutte</option>{labels.map((label) => <option key={label}>{label}</option>)}
    </select></label>}
  </div>;
}

export function Knowledge({ studio }: { studio: boolean }) {
  const sources = studio ? productionTopics : theoryTopics;
  const catalog = useCatalog();
  const [q, setQ] = useState("");
  const [category, setCategory] = useState("");
  const cards = sources.filter((row) => (!category || category === row.section) && fold(row.title + " " + row.concept).includes(fold(q)));
  return <>
    <BreakHeading title={studio ? "The Studio" : "The Theory"}><p>{studio ? "Dalla registrazione alla versione pronta da riascoltare." : "Dalle prime note all’armonia, con esercizi da suonare."}</p></BreakHeading>
    <div className="brk-actions"><a href={breakHref("lab/" + (studio ? "effects" : "piano"))}>{studio ? "Apri Effects Lab" : "Apri The Piano"}</a>
      <a href={breakHref("glossary")}>Glossario</a>{studio && <a href="#/mondo/briefcase/toolkit">Inventario in THE BRIEFCASE</a>}
    </div>
    {studio && catalog.data && <section className="brk-panel"><h2>Workflow originale</h2>
      <ol className="brk-list">{catalog.data.workflow.map((row) => <li key={row.title}><strong>{row.title}</strong><span>{row.tools}</span></li>)}</ol>
    </section>}
    <Filter labels={[...new Set(sources.map((x) => x.section))]} q={q} setQ={setQ} category={category} setCategory={setCategory} />
    {cards.length === 0 && <p>Nessun concetto corrispondente.</p>}
    <div className="brk-grid">{cards.map((entry) => <Topic key={entry.title} entry={entry} />)}</div>
    {studio && <BreakCollection kind="technique" title="Enciclopedia personale" />}
  </>;
}

function Topic({ entry }: { entry: MusicTopic }) {
  return <article className="brk-panel"><small>{entry.section}</small><h2>{entry.title}</h2><p>{entry.concept}</p>
    <details><summary>Prova pratica</summary><p>{entry.exercise}</p></details>
    <div className="brk-actions"><a href={breakHref("lab/" + entry.lab)}>Apri il laboratorio</a>
      <a href={entry.source} rel="noreferrer">Fonte tecnica</a></div>
  </article>;
}

export function Roots() {
  const catalog = useCatalog();
  const [q, setQ] = useState("");
  const periods = catalog.data?.periods.filter((entry) => fold(entry.title + " " + entry.period + " " + entry.description).includes(fold(q)));
  return <>
    <BreakHeading title="The Roots"><p>Storia e cultura hip-hop attraverso epoche, scene e documenti.</p></BreakHeading>
    <section className="brk-panel"><h2>Timeline originale</h2>
      <label>Cerca nella timeline<input type="search" value={q} onChange={(e) => setQ(e.target.value)} /></label>
      {catalog.loading && <p role="status">Caricamento…</p>}{catalog.error && <p role="alert">{catalog.error}</p>}
      <ol className="brk-timeline">{periods?.map((row) => <li key={row.id}><details><summary><span>{row.period}</span> {row.title}</summary>
        <p>{row.description}</p></details></li>)}</ol>
      <a href="https://americanhistory.si.edu/press/releases/hip-hop-comes-smithsonian" rel="noreferrer">Collezione hip-hop dello Smithsonian</a>
    </section>
    <BreakCollection kind="root" title="Hip-Hop Atlas personale" />
  </>;
}

const crateTabs: [string, string][] = [["", "Dischi"], ["listening", "Ascolti guidati"], ["analysis", "Analisi"], ["library", "Biblioteca"], ["audio", "Audio locale"]];

export function Crates({ section }: { section: string }) {
  const mode = crateTabs.some(([key]) => key === section) ? section : "";
  return <>
    <BreakHeading title="The Crates" />
    <nav className="brk-tabs" aria-label="Collezione e biblioteca">{crateTabs.map(([key, title]) =>
      <a key={key} href={breakHref(key ? "crates/" + key : "crates")} aria-current={key === mode ? "page" : undefined}>{title}</a>)}</nav>
    {mode === "audio" ? <AudioLibrary /> : mode === "analysis" ? <BreakCollection kind="analysis" title="Beat analysis" />
      : <CrateIndex key={mode} tab={mode} />}
  </>;
}

function CrateIndex({ tab }: { tab: string }) {
  const catalog = useCatalog();
  const imported = useBreakRows("legacy");
  const kind: BreakKind = tab === "library" ? "library" : tab === "listening" ? "listening" : "release";
  const personal = useBreakRows(kind);
  const [q, setQ] = useState("");
  const [category, setCategory] = useState("");
  const [pending, setPending] = useState("");
  const [error, setError] = useState("");
  const content = catalog.data;
  const overlay = content ? overlayLegacyCatalog(content, imported.data ?? []) : undefined;
  const originals = content ? tab === "library" ? overlay?.resources ?? [] : tab === "listening" ? content.assignments : content.albums : [];
  const matches = originals.filter((row) => (!category || "type" in row && row.type === category)
    && fold(row.title + " " + ("artist" in row ? row.artist : row.author) + " " + row.description).includes(fold(q)));
  const statuses = new Map((personal.data ?? []).map((row) => [row.data.catalogId, row]));
  async function collect(row: typeof originals[number]) {
    setPending(row.id);
    setError("");
    try {
      const recording = "artist" in row;
      const data = (recording ? { artist: row.artist, ...(kind === "release" ? { year: row.year } : {}) }
        : { type: row.type, author: row.author, ...(row.url ? { url: row.url } : {}) });
      const entry = await addBreak(kind, { title: row.title, body: row.description, data: { ...data, catalogId: row.id } });
      window.location.assign(breakHref("item/" + entry.id));
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Salvataggio non riuscito."); }
    finally { setPending(""); }
  }
  return <>
    <section className="brk-panel"><h2>{tab === "library" ? "Biblioteca originale" : tab === "listening" ? "Ascolti del percorso" : "Discografia originale"}</h2>
      <Filter q={q} setQ={setQ} category={category} setCategory={setCategory} labels={[...new Set(originals.flatMap((row) => "type" in row ? [row.type] : []))]} />
      {error && <p role="alert">{error}</p>}{catalog.error && <p role="alert">{catalog.error}</p>}{catalog.loading && <p role="status">Caricamento…</p>}
      <ul className="brk-list">{matches.map((row) => {
        const saved = statuses.get(row.id);
        const previous = overlay?.progress[row.id];
        return <li key={row.id}><details><summary>{row.title}</summary><p>{row.description}</p>
          <p>{"artist" in row ? [row.artist, row.year].filter(Boolean).join(" · ") : [row.type, row.author].filter(Boolean).join(" · ")}</p>
          {previous?.checked && <p>Completato nel percorso importato</p>}
          {previous?.note && <p className="brk-text">{previous.note}</p>}
          <div className="brk-actions">{"url" in row && row.url && <a href={row.url} rel="noreferrer">Consulta la fonte</a>}
            {saved ? <a href={breakHref("item/" + saved.id)}>Apri scheda personale</a>
              : <button type="button" disabled={Boolean(pending) || personal.loading} onClick={() => void collect(row)}>Crea scheda personale</button>}</div>
        </details></li>;
      })}</ul>
    </section>
    <BreakCollection kind={kind} title="Collezione personale" />
  </>;
}

export function Glossary() {
  const catalog = useCatalog();
  const [q, setQ] = useState("");
  const [category, setCategory] = useState("");
  const rows = catalog.data?.glossary ?? [];
  const visible = rows.filter((entry) => (!category || category === entry.category) && fold(entry.term + " " + entry.definition).includes(fold(q)));
  return <>
    <BreakHeading title="Glossario musicale" />
    <section className="brk-panel"><h2>Termini del percorso</h2>
      <Filter labels={[...new Set(rows.map((entry) => entry.category))]} q={q} setQ={setQ} category={category} setCategory={setCategory} />
      {catalog.loading && <p role="status">Caricamento…</p>}{catalog.error && <p role="alert">{catalog.error}</p>}
      <dl className="brk-glossary">{visible.map((row) => <div key={row.id}><dt>{row.term}</dt><dd>{row.definition}</dd></div>)}</dl>
    </section>
    <BreakCollection kind="glossary" title="Aggiunte personali" />
  </>;
}
