import type { ReactNode } from "react";
import type { AcademyPage, AcademyResource, AcademySubject } from "@the-plan/contracts/world-academy";
import { academySend, consultLabel, fileUrl, resourceKindLabel, useAcademy } from "../api";
import { chapterPath } from "../book/locations";
import { PageEditor } from "../editor/PageEditor";
import { Action, Field, Form, href, Loading, Section, val } from "../ui";
import { ExamRun, ExerciseAttempt, ReviewSession } from "./Practice";

/**
 * Sprint 07 · Expanded Study Mode: the page lifts off the book onto a wide desk sheet. The way back returns to the exact
 * book route (`da`), drafts stay in the browser, nothing is lost by switching between the two modes.
 */
export function StudyDesk({ tool, id, query, subjects }: { tool: string; id: string; query: URLSearchParams; subjects: AcademySubject[] }) {
  const back = query.get("da");
  let content: ReactNode;
  let title = "Study Mode";
  let fallback = "indice";
  switch (tool) {
    case "pagina": content = <PageDesk id={id} back={back} />; title = "Pagina"; fallback = `pagina/${id}`; break;
    case "risorsa": content = <ResourceDesk id={id} pages={query.get("pagine")} />; title = "Leggio"; break;
    case "ripasso": content = <ReviewSession subjectId={id === "tutto" ? null : id} subjects={subjects} />; title = "Ripasso"; fallback = id === "tutto" ? "planner" : chapterPath(id, "review"); break;
    case "simulazione": content = <ExamRun id={id} />; title = "Simulazione d’esame"; break;
    case "esercizio": content = <ExerciseAttempt id={id} />; title = "Esercizio"; break;
    default: content = <p className="empty">Strumento sconosciuto.</p>;
  }
  return (
    <div className="desk" data-tool={tool}>
      <nav className="desk__bar" aria-label="Study Mode">
        <a className="desk__back" href={back ? `#/mondo/academy/${back}` : href(fallback)}>‹ Torna al libro</a>
        <span className="desk__title">{title}</span>
        <a className="desk__live" href={href("sessione")}>Sessione di studio</a>
      </nav>
      <div className="desk__sheet">{content}</div>
    </div>
  );
}

function PageDesk({ id, back }: { id: string; back: string | null }) {
  const page = useAcademy<AcademyPage>(`/pages/${id}`);
  if (!page.data) return <Loading error={page.error} />;
  return (
    <>
      <h1 className="sr-only" id="page-title" tabIndex={-1}>{page.data.title}</h1>
      <PageEditor key={page.data.id} page={page.data} wide expandHref={undefined} />
      <p className="desk__foot small"><a href={back ? `#/mondo/academy/${back}` : href(`pagina/${id}`)}>Torna alla pagina nel libro</a> · le modifiche sono le stesse in entrambe le modalità.</p>
    </>
  );
}

function ResourceDesk({ id, pages }: { id: string; pages: string | null }) {
  const resource = useAcademy<AcademyResource>(`/resources/${id}`);
  if (!resource.data) return <Loading error={resource.error} />;
  const r = resource.data;
  const firstPage = pages ? Number.parseInt(pages, 10) : NaN;
  return (
    <div className="lectern">
      <div className="lectern__view">
        <h1 className="lectern__title" id="page-title" tabIndex={-1}>{r.title}</h1>
        {!r.file ? (
          r.url ? <p><a href={r.url} target="_blank" rel="noopener noreferrer">Apri la risorsa esterna ↗</a></p> : <p className="empty">Questa risorsa non ha un file allegato.</p>
        ) : r.file.mime === "application/pdf" ? (
          <>
            <iframe className="lectern__pdf" title={`PDF: ${r.title}`} src={`${fileUrl(r.file.id)}${Number.isFinite(firstPage) ? `#page=${firstPage}` : ""}`} />
            <p className="small muted">Visualizzatore PDF del browser. Se non compare, <a href={fileUrl(r.file.id)} target="_blank" rel="noopener noreferrer">apri o scarica il file</a>.</p>
          </>
        ) : <img className="lectern__image" src={fileUrl(r.file.id)} alt={r.title} />}
      </div>
      <aside className="lectern__notes">
        <p className="small muted">{resourceKindLabel[r.kind]}{r.author ? ` · ${r.author}` : ""}{r.year ? ` · ${r.year}` : ""}{pages ? ` · pp. ${pages}` : ""}</p>
        <Section title="Annotazioni">
          <Form key={r.version} submit="Salva" reset={false} onSubmit={(d) => academySend(`/resources/${r.id}`, "PUT", { notes: val(d, "notes") ?? "", consultState: val(d, "consult"), expectedVersion: r.version })}>
            <Field label="Note di lettura"><textarea name="notes" rows={10} defaultValue={r.notes} maxLength={8000} /></Field>
            <Field label="Stato"><select name="consult" defaultValue={r.consultState}>{Object.entries(consultLabel).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
          </Form>
        </Section>
        {r.subjectId && <p className="small"><a href={href(chapterPath(r.subjectId, "library"), { risorsa: r.id })}>Scheda nella biblioteca</a></p>}
        {r.subjectId && <Action className="link" label="Studia con questo materiale" run={async () => { await academySend("/sessions", "POST", { subjectId: r.subjectId, kind: "reading", goal: `Lettura: ${r.title}`.slice(0, 500), start: true, materials: [{ kind: "resource", id: r.id, title: r.title }] }); window.location.hash = href("sessione"); }} />}
      </aside>
    </div>
  );
}
