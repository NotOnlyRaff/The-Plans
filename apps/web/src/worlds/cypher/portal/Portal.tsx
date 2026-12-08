import { useState, type FormEvent } from "react";
import { href, lastLocation } from "../api";
import { Microphone, Notebook } from "./Microphone";
import "./portal.css";

export const modules = [
  { n: "01", path: "pen", name: "THE PEN", line: "Scrivere, strutturare, revisionare", detail: "Editor dei testi, versioni, Idea Bank" },
  { n: "02", path: "lexicon", name: "THE LEXICON", line: "Parole, rime, significati", detail: "Lessico personale, Rhyme Explorer, raccolte" },
  { n: "03", path: "rhetoric", name: "THE RHETORIC", line: "Tecniche ed esercizi", detail: "Enciclopedia, esercitazioni, percorso" },
  { n: "04", path: "flow", name: "THE FLOW", line: "Parole sulla griglia ritmica", detail: "Flow Grid e interpretazioni" },
  { n: "05", path: "freestyle", name: "THE FREESTYLE", line: "Palestra dell'improvvisazione", detail: "Dieci modalità, parole e temi" },
  { n: "06", path: "archives", name: "THE ARCHIVES", line: "Atlante, analisi, biblioteca", detail: "Artisti, opere, confronti" },
  { n: "07", path: "mic", name: "THE MIC", line: "Voce e performance", detail: "Registrazione con consenso, take, modalità esecuzione" },
  { n: "08", path: "artist", name: "THE ARTIST", line: "Identità e progetti", detail: "Identità, progetti canonici, portfolio" },
  { n: "09", path: "journal", name: "THE JOURNAL", line: "Diario artistico", detail: "Note, osservazioni, collegamenti" },
] as const;

const lightKey = "the-plan.cypher.light";
function readLight() { try { return window.sessionStorage.getItem(lightKey) === "1"; } catch { return false; } }

/**
 * 07.E.1 · Portale: il microfono è l'oggetto centrale, il taccuino apre THE PEN. Le destinazioni restano sempre
 * raggiungibili come elenco testuale (tastiera, lettori di schermo, versione leggera senza illustrazione).
 */
export function Portal() {
  const [focus, setFocus] = useState<string | null>(null);
  const [light, setLight] = useState(readLight);
  const [query, setQuery] = useState("");
  const resume = lastLocation();
  const resumeModule = resume ? modules.find((m) => resume.startsWith(m.path)) : null;
  function toggleLight() {
    const next = !light;
    setLight(next);
    try { window.sessionStorage.setItem(lightKey, next ? "1" : "0"); } catch { /* preference only */ }
  }
  function search(event: FormEvent) {
    event.preventDefault();
    if (query.trim()) window.location.hash = href("studio", { q: query.trim() });
  }
  const active = focus ? modules.find((m) => m.path === focus) : null;
  return (
    <section className={`cy-portal ${light ? "is-light" : ""}`} aria-labelledby="page-title">
      <div className="cy-portal__intro">
        <p className="cy-kicker">World 05 · Words. Flow. Identity.</p>
        <h1 id="page-title" tabIndex={-1}>THE CYPHER</h1>
        <p className="cy-portal__motto">La tecnica amplifica l'espressione, non la sostituisce.</p>
        <form className="cy-portal__search" role="search" onSubmit={search}>
          <label htmlFor="cy-portal-q">Cerca in testi, idee, lessico e tecniche</label>
          <div><input id="cy-portal-q" type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="una parola, un titolo…" /><button type="submit">Cerca</button></div>
        </form>
        <div className="cy-portal__quick">
          <a className="cy-button" href={href("pen/new")}>Apri una pagina</a>
          {resume && resumeModule && <a href={href(resume)}>Riprendi: {resumeModule.name}</a>}
          <a href={href("studio")}>Panoramica</a>
          <button type="button" className="cy-link" onClick={toggleLight} aria-pressed={light}>{light ? "Mostra il microfono" : "Versione leggera"}</button>
        </div>
      </div>

      {!light && <div className="cy-portal__stage">
        <a className="cy-portal__mic" href={href("mic")} aria-label="THE MIC: laboratorio della voce" onPointerEnter={() => setFocus("mic")} onPointerLeave={() => setFocus(null)} onFocus={() => setFocus("mic")} onBlur={() => setFocus(null)}>
          <Microphone active={focus === "mic"} />
        </a>
        <a className="cy-portal__book" href={href("pen")} aria-label="THE PEN: il taccuino dei testi" onPointerEnter={() => setFocus("pen")} onPointerLeave={() => setFocus(null)} onFocus={() => setFocus("pen")} onBlur={() => setFocus(null)}>
          <Notebook />
        </a>
        <p className="cy-portal__caption" aria-live="polite">{active ? `${active.name} · ${active.line}` : "Il microfono illustrato non attiva quello del dispositivo."}</p>
      </div>}

      <nav className="cy-portal__modules" aria-label="Moduli di THE CYPHER">
        <ol>
          {modules.map((m) => (
            <li key={m.path} className={focus === m.path ? "is-focus" : ""}>
              <a href={href(m.path)} onPointerEnter={() => setFocus(m.path)} onPointerLeave={() => setFocus(null)} onFocus={() => setFocus(m.path)} onBlur={() => setFocus(null)}>
                <span className="cy-portal__n" aria-hidden="true">{m.n}</span>
                <span><strong>{m.name}</strong><small>{m.line}</small></span>
              </a>
            </li>
          ))}
        </ol>
      </nav>
    </section>
  );
}
