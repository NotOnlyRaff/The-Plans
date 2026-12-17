import type { CypherTextSummary } from "@the-plan/contracts/world-cypher";
import type { WorldPage } from "@the-plan/contracts/world-registry";
import { base, formatDate, formLabels, href, linesLabel, useData, useProjects } from "../api";
import { HangingMic } from "./HangingMic";
import "./portal.css";

const rooms = [
  { path: "pen", label: "Taccuino", about: "Testi, Barre Sparse, Progetti" },
  { path: "rhetoric", label: "Retorica", about: "Figure, suoni e tecniche" },
  { path: "missioni", label: "Missioni", about: "Quello che hai deciso di portare a termine" },
];

/**
 * 07.12 · Studio: a stage at night and one thing to do on it. The microphone is the control: it goes back to the last
 * active page, or opens the first one. It never asks for the microphone of the device.
 */
export function Portal() {
  const latest = useData<WorldPage<CypherTextSummary>>(`${base}/texts?limit=1`);
  const projects = useProjects();
  const text = latest.data?.items[0];
  const project = text?.projectId ? projects.data?.find((entry) => entry.id === text.projectId) : undefined;
  const waiting = !latest.data && !latest.error;
  return (
    <main className="cy-portal" aria-labelledby="page-title">
      <header className="cy-portal__title">
        <h1 id="page-title" tabIndex={-1}>THE CYPHER</h1>
        <p>La tecnica amplifica l'espressione, non la sostituisce.</p>
      </header>

      <a className="cy-stage" href={waiting ? undefined : text ? href(`pen/${text.id}`) : latest.data ? href("pen/new") : href("pen")} aria-disabled={waiting || undefined}>
        <HangingMic />
        <span className="cy-stage__sheet cy-paper">
          {waiting ? <span className="cy-stage__lines">Cerco l'ultima pagina…</span> : <>
            <span className="cy-stage__action">{text ? "Riprendi scrittura" : latest.data ? "Nuova pagina" : "Apri il Taccuino"}<span aria-hidden="true">→</span></span>
            {text && <><strong>{text.title}</strong>
              {text.excerpt && <span className="cy-stage__lines">{text.excerpt}</span>}
              <span className="cy-stage__meta">{[project?.title, formLabels[text.form], linesLabel(text.lines), formatDate(text.updatedAt)].filter(Boolean).join(" · ")}</span></>}
            {latest.data && !text && <span className="cy-stage__lines">Il microfono è libero. Comincia dal primo verso.</span>}
          </>}
        </span>
      </a>

      <div className="cy-portal__rooms">
        {latest.error && !latest.data && <p className="cy-error" role="alert">{latest.error}</p>}
        <ul>{rooms.map((room) => <li key={room.path}><a href={href(room.path)}><strong>{room.label}</strong><span>{room.about}</span></a></li>)}</ul>
        {text && <a className="cy-button" href={href("pen/new")}>+ Nuova pagina</a>}
      </div>
    </main>
  );
}
