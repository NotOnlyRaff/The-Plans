import { useId, useState } from "react";
import { href, readPreference, savePreference } from "../config";
import closedArtwork from "./assets/briefcase-closed.webp";
import openArtwork from "./assets/briefcase-open.webp";
import "./briefcase-portal.css";

/** The three things drawn inside the open case. `spot` names the hotspot position in the stylesheet (the notebook sits at "skills"). */
const destinations = [
  { id: "projects", name: "Progetti", note: "Dossier, tappe e missioni collegate", object: "Laptop", spot: "projects" },
  { id: "career", name: "Carriera & Finanze", note: "Esperienze, entrate e costi", object: "Dossier", spot: "career" },
  { id: "missioni", name: "Missioni", note: "Le cose da fare, una alla volta", object: "Taccuino", spot: "skills" },
] as const;
const hotspots = [destinations[1], destinations[0], destinations[2]];

export function BriefcasePortal() {
  const sceneId = useId();
  const [open, setOpen] = useState(() => readPreference("open") === "yes");
  const [visitedOpen, setVisitedOpen] = useState(open);
  const [animated, setAnimated] = useState(false);
  const [last] = useState(() => destinations.find(({ id }) => id === readPreference("last")));

  function toggleCase() {
    const next = !open;
    setAnimated(true);
    setOpen(next);
    if (next) setVisitedOpen(true);
    savePreference("open", next ? "yes" : "no");
  }

  return (
    <div className="briefcase-portal">
      <section className="briefcase-portal__hero" aria-labelledby="page-title">
        <div className="briefcase-portal__intro">
          <h1 id="page-title" tabIndex={-1}>The Briefcase</h1>
          <p className="briefcase-portal__motto" lang="en">Build your own future.</p>
          <p className="briefcase-portal__lede">I tuoi progetti, il tuo percorso e l’economia del tuo lavoro, in un solo posto.</p>
          <div className="briefcase-portal__controls">
            <button type="button" className="briefcase-portal__toggle" aria-expanded={open} aria-controls={sceneId} onClick={toggleCase}>
              {open ? "Chiudi la valigetta" : "Apri la valigetta"}
            </button>
            {last && <a className="briefcase-portal__resume" href={href(last.id)}>Riprendi da {last.name}</a>}
          </div>
        </div>

        <div className="briefcase-portal__scene" data-open={open} data-animated={animated} role="group" aria-label="Valigetta">
          <div className="briefcase-portal__artwork" id={sceneId}>
            {/* Clicking the closed case is a shortcut for the pointer: keyboard and screen readers use the button. */}
            <div className="briefcase-portal__closed" aria-hidden={open} onClick={open ? undefined : toggleCase}>
              <img src={closedArtwork} width="960" height="536" fetchPriority="high" alt="Valigetta in pelle nera con chiusure metalliche" />
              <span className="briefcase-portal__latch" aria-hidden="true" />
              <span className="briefcase-portal__latch" aria-hidden="true" />
            </div>
            {visitedOpen && <div className="briefcase-portal__open" aria-hidden={!open}>
              <img src={openArtwork} width="960" height="904" decoding="async" alt="Valigetta aperta con un dossier, un portatile e un taccuino" />
              {open && hotspots.map(({ id, name, object, spot }) => (
                <a key={id} className="briefcase-portal__hotspot" data-object={spot} href={href(id)}
                  onClick={() => savePreference("last", id)} aria-label={`${object} · ${name}`}><span>{name}</span></a>
              ))}
            </div>}
          </div>
        </div>

        <nav className="briefcase-portal__index" aria-label="Destinazioni della valigetta">
          {destinations.map(({ id, name, note }) => (
            <a key={id} href={href(id)} onClick={() => savePreference("last", id)}><strong>{name}</strong><span>{note}</span></a>
          ))}
        </nav>
      </section>
    </div>
  );
}
