import { lazy, useEffect, useRef, useState } from "react";
import type { CypherText, CypherTextSummary } from "@the-plan/contracts/world-cypher";
import type { WorldPage } from "@the-plan/contracts/world-registry";
import { base, formLabels, formOptions, href, mutate, useDebounced, useProjects, useSettled } from "../api";
import { State, errorText } from "../ui";
import { Editor } from "./Editor";
import { LooseBars } from "./LooseBars";
import { ProjectDossier, Projects } from "./Projects";
import { TextList } from "./TextList";
import "./pen.css";

const Import = lazy(() => import("./Import"));
type Tab = "testi" | "barre" | "progetti";

/** 07.12 · Taccuino: Testi, Barre Sparse, Progetti, and the editor of a single text. */
export default function Pen({ rest, query }: { rest: string[]; query: URLSearchParams }) {
  const [id = "", detail = ""] = rest;
  if (id === "new") return <NewText projectId={query.get("progetto")} />;
  if (id === "import") return <Import />;
  if (id === "barre") return <><Head tab="barre" /><LooseBars diary={query.get("tipo") === "diario"} /></>;
  if (id === "progetti") return detail ? <ProjectDossier key={detail} id={detail} /> : <><Head tab="progetti" /><Projects /></>;
  if (id) return <Editor key={id} id={id} query={query} />;
  return <><Head tab="testi" /><TextArchive startArchived={query.get("archived") === "true"} /></>;
}

const tabs: { id: Tab; label: string; path: string }[] = [
  { id: "testi", label: "Testi", path: "pen" }, { id: "barre", label: "Barre Sparse", path: "pen/barre" }, { id: "progetti", label: "Progetti", path: "pen/progetti" },
];

function Head({ tab }: { tab: Tab }) {
  return <header className="cy-notebook">
    <h1 id="page-title" tabIndex={-1}>Taccuino</h1>
    <nav className="cy-notebook__tabs" aria-label="Sezioni del Taccuino">
      {tabs.map((entry) => <a key={entry.id} href={href(entry.path)} aria-current={entry.id === tab ? "page" : undefined}>{entry.label}</a>)}
    </nav>
    {tab === "testi" && <div className="cy-actions cy-notebook__actions"><a className="cy-quiet" href={href("pen/import")}>Importa</a><a className="cy-button cy-button--primary" href={href("pen/new")}>+ Nuova pagina</a></div>}
  </header>;
}

/** Opening a page is enough to start: the text is created and the editor takes its place in the history. */
function NewText({ projectId }: { projectId: string | null }) {
  const started = useRef(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    mutate<CypherText>(`${base}/texts`, "POST", projectId ? { projectId, form: "rap" } : {})
      .then((text) => window.location.replace(href(`pen/${text.id}`)), (reason: unknown) => setError(errorText(reason)));
  }, [projectId]);
  return error ? <p className="cy-error" role="alert">{error} <a href={href("pen")}>Torna al Taccuino</a></p> : <p className="cy-state" role="status">Apertura di una pagina nuova…</p>;
}

function TextArchive({ startArchived }: { startArchived: boolean }) {
  const [q, setQ] = useState("");
  const [form, setForm] = useState("");
  const [projectId, setProjectId] = useState("");
  const [archived, setArchived] = useState(startArchived);
  const search = useDebounced(q.trim());
  const projects = useProjects();
  const params = new URLSearchParams({ limit: "60", ...(search ? { q: search } : {}), ...(form ? { form } : {}), ...(projectId ? { projectId } : {}), ...(archived ? { archived: "true" } : {}) });
  const { data, loading, error } = useSettled<WorldPage<CypherTextSummary>>(`${base}/texts?${params}`);
  const filtered = Boolean(search || form || projectId);
  return <>
    <div className="cy-tools" role="search">
      <label className="cy-grow"><span className="sr-only">Cerca nei testi</span><input type="search" value={q} onChange={(event) => setQ(event.target.value)} placeholder="Cerca un titolo, un tema, un verso…" /></label>
      {Boolean(projects.data?.length) && <label><span className="sr-only">Progetto</span><select value={projectId} onChange={(event) => setProjectId(event.target.value)}>
        <option value="">Tutti i progetti</option>{projects.data?.map((project) => <option key={project.id} value={project.id}>{project.title}</option>)}</select></label>}
      <label className="cy-check"><input type="checkbox" role="switch" checked={archived} onChange={() => setArchived(!archived)} />Archiviati</label>
      <div className="cy-pills cy-tools__line" role="group" aria-label="Forma">
        <button type="button" aria-pressed={!form} onClick={() => setForm("")}>Tutte</button>
        {formOptions.map((value) => <button key={value} type="button" aria-pressed={form === value} onClick={() => setForm(value)}>{formLabels[value]}</button>)}
      </div>
    </div>
    <State loading={loading} error={data ? undefined : error} empty={data?.items.length === 0
      ? filtered ? "Nessun testo corrisponde alla ricerca." : archived ? "L'archivio è vuoto." : <><p>Il taccuino è ancora bianco.</p><a className="cy-button" href={href("pen/new")}>Scrivi la prima pagina</a></> : undefined}>
      <TextList items={data?.items ?? []} projectTitle={(id) => projects.data?.find((project) => project.id === id)?.title} />
      {data && data.total > data.items.length && <p className="cy-note">Qui vedi {data.items.length} testi su {data.total}: cerca per trovare gli altri.</p>}
    </State>
  </>;
}
