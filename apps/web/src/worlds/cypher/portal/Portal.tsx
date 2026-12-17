import type { CypherTextSummary } from "@the-plan/contracts/world-cypher";
import type { WorldPage } from "@the-plan/contracts/world-registry";
import { base, formatDate, formLabels, href, linesLabel, useData, useProjects } from "../api";
import { Microphone, Notebook } from "./Microphone";
import "./portal.css";

/**
 * 07.12 · Studio: the writer's desk at night. On one side the emblem of the world (the microphone is only an illustration,
 * the notebook opens the Taccuino); on the other the few actions that matter and the last page, one click away.
 */
export function Portal() {
  const latest = useData<WorldPage<CypherTextSummary>>(`${base}/texts?limit=1`);
  const projects = useProjects();
  const text = latest.data?.items[0];
  const project = text?.projectId ? projects.data?.find((entry) => entry.id === text.projectId) : undefined;
  return (
    <main className="cy-portal" aria-labelledby="page-title">
      <div className="cy-portal__stage">
        <Microphone className="cy-portal__mic" />
        <a className="cy-portal__book" href={href("pen")} aria-label="Apri il Taccuino"><Notebook /></a>
      </div>

      <div className="cy-desk">
        <p className="cy-kicker">Lo studio di scrittura</p>
        <h1 id="page-title" tabIndex={-1}>THE CYPHER</h1>
        <p className="cy-desk__motto">La tecnica amplifica l'espressione, non la sostituisce.</p>
        <div className="cy-desk__actions">
          <a className="cy-button cy-button--primary" href={href("pen/new")}>+ Nuova pagina</a>
          <a className="cy-button" href={href("rhetoric")}>Esplora Retorica</a>
          <a className="cy-button" href={href("missioni")}>Missioni</a>
        </div>

        <section className="cy-resume" aria-labelledby="cy-resume-title">
          <h2 id="cy-resume-title">Riprendi scrittura</h2>
          {latest.error && <p className="cy-error" role="alert">{latest.error}</p>}
          {latest.loading && <p className="cy-state" role="status">Cerco l'ultima pagina…</p>}
          {latest.data && !text && <p className="cy-state">Il taccuino è ancora bianco. La prima pagina si apre da sola: basta iniziare.</p>}
          {text && <a className="cy-resume__page cy-paper" href={href(`pen/${text.id}`)}>
            <strong>{text.title}</strong>
            <span className="cy-resume__lines">{text.excerpt || "Pagina ancora vuota"}</span>
            <span className="cy-resume__meta">{[project?.title, formLabels[text.form], linesLabel(text.lines), formatDate(text.updatedAt)].filter(Boolean).join(" · ")}</span>
          </a>}
        </section>
      </div>
    </main>
  );
}
