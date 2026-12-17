import { useId, useState } from "react";
import closedArtwork from "./assets/briefcase-closed.webp";
import openArtwork from "./assets/briefcase-open.webp";
import "./briefcase-portal.css";

const compartments = {
  career: { name: "Career Center", description: "Esperienze, crescita professionale ed economia del lavoro", object: "Dossier professionale" },
  projects: { name: "Project Workshop", description: "Progetti, sviluppo e investimenti", object: "Laptop" },
  skills: { name: "Skill Tree", description: "Competenze ed evidenze", object: "Taccuino tecnico" },
  knowledge: { name: "Knowledge Base", description: "Procedure e soluzioni" },
  toolkit: { name: "Professional Toolkit", description: "Ambienti, strumenti e modelli" },
  opportunities: { name: "Opportunity Radar", description: "Opportunità e candidature" },
  portfolio: { name: "Portfolio", description: "Risultati e lavori da presentare" },
  enterprise: { name: "Entrepreneurship", description: "Idee e validazione" },
} as const;

export type BriefcasePortalLink = { id: keyof typeof compartments; href: string };

const primary = new Set<BriefcasePortalLink["id"]>(["career", "projects"]);
const objectLinks = ["career", "projects", "skills"] as const;
const storagePrefix = "the-plan.briefcase.";

function readPreference(key: string) {
  try { return window.sessionStorage.getItem(storagePrefix + key); }
  catch { return null; }
}

function savePreference(key: string, value: string) {
  try { window.sessionStorage.setItem(storagePrefix + key, value); }
  catch { /* Navigation remains available when session storage is disabled. */ }
}

function indexText(value: string) {
  return value.toLocaleLowerCase("it-IT").normalize("NFD").replace(/\p{Diacritic}/gu, "");
}

export function BriefcasePortal({ links }: { links: readonly BriefcasePortalLink[] }) {
  const sceneId = useId();
  const [open, setOpen] = useState(() => readPreference("open") === "yes");
  const [visitedOpen, setVisitedOpen] = useState(open);
  const [compact, setCompact] = useState(() => readPreference("compact") === "yes");
  const [animated, setAnimated] = useState(false);
  const [query, setQuery] = useState("");
  const previous = readPreference("last");
  const last = links.find((link) => link.id === previous);
  const phrase = indexText(query.trim());
  const matches = links.filter(({ id }) => {
    const { name, description } = compartments[id];
    return phrase ? indexText(name + " " + description).includes(phrase) : !primary.has(id);
  });

  function toggleCase() {
    const next = !open;
    setAnimated(true);
    setOpen(next);
    if (next) setVisitedOpen(true);
    savePreference("open", next ? "yes" : "no");
  }

  function toggleCompact() {
    setCompact(!compact);
    savePreference("compact", compact ? "no" : "yes");
  }

  function remember(id: BriefcasePortalLink["id"]) {
    savePreference("last", id);
  }

  return (
    <div className="briefcase-portal">
      <section className="briefcase-portal__hero" data-compact={compact} aria-labelledby="page-title">
        <div className="briefcase-portal__intro">
          <p className="briefcase-portal__eyebrow">The Architect</p>
          <h1 id="page-title" tabIndex={-1}>The Briefcase</h1>
          <p className="briefcase-portal__lede">La tua carriera, i tuoi progetti e gli strumenti per farli crescere.</p>
          <div className="briefcase-portal__settings">
            <button type="button" className="briefcase-portal__view" aria-pressed={compact} onClick={toggleCompact}>
              Vista compatta
            </button>
            {last && <a className="briefcase-portal__resume" href={last.href}>Riprendi {compartments[last.id].name}</a>}
          </div>
        </div>

        {!compact && <section className="briefcase-portal__scene" data-open={open} data-animated={animated} aria-label="Valigetta interattiva">
          <button type="button" className="briefcase-portal__toggle" aria-expanded={open} aria-controls={sceneId} onClick={toggleCase}>
            {open ? "Chiudi la valigetta" : "Apri la valigetta"}
          </button>
          <div className="briefcase-portal__artwork" id={sceneId}>
            <div className="briefcase-portal__closed" aria-hidden={open}>
              <img src={closedArtwork} width="960" height="536" fetchPriority="high" alt="Valigetta in pelle nera con chiusure metalliche" />
              <span className="briefcase-portal__latch" aria-hidden="true" />
              <span className="briefcase-portal__latch" aria-hidden="true" />
            </div>
            {visitedOpen && <div className="briefcase-portal__open" aria-hidden={!open}>
              <img src={openArtwork} width="960" height="904" decoding="async" alt="Valigetta aperta con un dossier, un portatile e un taccuino" />
              {open && objectLinks.map((id) => {
                const link = links.find((item) => item.id === id);
                if (!link) return null;
                const { name, object } = compartments[id];
                return <a
                  className="briefcase-portal__hotspot"
                  key={id}
                  data-object={id}
                  href={link.href}
                  onClick={() => remember(id)}
                  aria-label={`${object} · ${name}`}
                ><span>{name}</span></a>;
              })}
            </div>}
          </div>
        </section>}

        <nav className="briefcase-portal__destinations" aria-label="Ambienti principali">
          {links.filter(({ id }) => primary.has(id)).map(({ id, href }) => (
            <a key={id} href={href} onClick={() => remember(id)}>
              <strong>{compartments[id].name}</strong>
              <span>{compartments[id].description}</span>
            </a>
          ))}
        </nav>
      </section>

      <section className="briefcase-portal__tools" aria-labelledby="briefcase-tools-title">
        <div className="briefcase-portal__tools-heading">
          <h2 id="briefcase-tools-title">Strumenti professionali</h2>
          <label>
            <span className="sr-only">Cerca un modulo</span>
            <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Cerca un modulo" />
          </label>
        </div>
        {matches.length > 0
          ? <ul>{matches.map(({ id, href }) => (
              <li key={id}><a href={href} onClick={() => remember(id)}>
                <strong>{compartments[id].name}</strong>
                <span>{compartments[id].description}</span>
              </a></li>
            ))}</ul>
          : <p role="status">Nessun modulo corrisponde alla ricerca.</p>}
      </section>
    </div>
  );
}
