import { lazy, useEffect, useRef, useState } from "react";
import type { CypherText, CypherTextSummary } from "@the-plan/contracts/world-cypher";
import type { WorldPage } from "@the-plan/contracts/world-registry";
import { base, formLabels, formOptions, href, mutate, useDebounced, useProjects, useSettled } from "../api";
import { announceMissionChange, versionConflict } from "../../../missions/missionClient";
import { Feedback, State, errorText, useAction } from "../ui";
import { ArchiveDialog, DeleteDialog } from "./ArchiveDialog";
import { Editor } from "./Editor";
import { LooseBars } from "./LooseBars";
import { ProjectDossier, Projects } from "./Projects";
import { TextList } from "./TextList";
import "./pen.css";

const Import = lazy(() => import("./Import"));
type Tab = "testi" | "barre" | "progetti";
/** The last page that left the Taccuino or came back: said above the list, with the way to undo it. */
type Moved = Pick<CypherText, "id" | "title" | "version" | "archivedAt"> & { deleted?: boolean };

/** 07.12 · Taccuino: Testi, Barre Sparse, Progetti, and the editor of a single text. */
export default function Pen({ rest, query }: { rest: string[]; query: URLSearchParams }) {
  const [id = "", detail = ""] = rest;
  const [moved, setMoved] = useState<Moved | null>(null);
  if (id === "new") return <NewText projectId={query.get("progetto")} />;
  if (id === "import") return <Import />;
  if (id === "barre") return <><Head tab="barre" /><LooseBars diary={query.get("tipo") === "diario"} /></>;
  if (id === "progetti") return detail ? <ProjectDossier key={detail} id={detail} /> : <><Head tab="progetti" /><Projects /></>;
  if (id) return <Editor key={id} id={id} query={query} onArchived={setMoved} />;
  return <><Head tab="testi" /><TextArchive startArchived={query.get("archived") === "true"} moved={moved} onMoved={setMoved} /></>;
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

async function setArchived(text: Pick<CypherText, "id" | "version">, archived: boolean) {
  try { return await mutate<CypherText>(`${base}/texts/${text.id}/archive`, "POST", { expectedVersion: text.version, archived }); } catch (reason) {
    if (!versionConflict(reason)) throw reason;
    announceMissionChange();
    throw new Error("La pagina è cambiata nel frattempo. L'elenco è stato aggiornato: chiudi e riprova.", { cause: reason });
  }
}

async function deleteText(text: Pick<CypherText, "id" | "version">) {
  try { await mutate(`${base}/texts/${text.id}`, "DELETE", { expectedVersion: text.version }); } catch (reason) {
    if (!versionConflict(reason)) throw reason;
    announceMissionChange();
    throw new Error("La pagina è cambiata nel frattempo e non è stata eliminata. Chiudi e riprova.", { cause: reason });
  }
}

function TextArchive({ startArchived, moved, onMoved }: { startArchived: boolean; moved: Moved | null; onMoved: (moved: Moved | null) => void }) {
  const [q, setQ] = useState("");
  const [form, setForm] = useState("");
  const [projectId, setProjectId] = useState("");
  const [archived, setShowArchived] = useState(startArchived);
  const [leaving, setLeaving] = useState<CypherTextSummary | null>(null);
  const [told, setTold] = useState(0);
  const [doomed, setDoomed] = useState<CypherTextSummary | null>(null);
  const notice = useRef<HTMLDivElement>(null);
  const action = useAction();
  const search = useDebounced(q.trim());
  const projects = useProjects();
  const params = new URLSearchParams({ limit: "60", ...(search ? { q: search } : {}), ...(form ? { form } : {}), ...(projectId ? { projectId } : {}), ...(archived ? { archived: "true" } : {}) });
  const { data, loading, error } = useSettled<WorldPage<CypherTextSummary>>(`${base}/texts?${params}`);
  const filtered = Boolean(search || form || projectId);
  /** The card is gone from this list: the focus goes to the sentence that says where the page is now. */
  function tell(text: Moved) {
    onMoved(text);
    setTold((count) => count + 1);
  }
  useEffect(() => { if (told) notice.current?.focus(); }, [told]);
  const restore = (text: Pick<CypherText, "id" | "version">) => action.run(async () => tell(await setArchived(text, false)));
  return <>
    {moved && <div className="cy-moved" role="status" ref={notice} tabIndex={-1}>
      {moved.deleted ? <p>«{moved.title}» è stato eliminato.</p> : moved.archivedAt ? <><p>«{moved.title}» è in archivio.</p>
        <button type="button" className="cy-quiet" disabled={action.busy} onClick={() => void restore(moved)}>Annulla</button>
        {!archived && <button type="button" className="cy-quiet" onClick={() => setShowArchived(true)}>Apri l'archivio</button>}</>
        : <><p>«{moved.title}» è di nuovo nel Taccuino.</p><a href={href(`pen/${moved.id}`)}>Apri la pagina</a></>}
      <button type="button" className="cy-quiet cy-moved__close" aria-label="Chiudi l'avviso" onClick={() => { onMoved(null); document.getElementById("page-title")?.focus(); }}>✕</button>
    </div>}
    <Feedback error={action.error} />
    <div className="cy-tools" role="search">
      <label className="cy-grow"><span className="sr-only">Cerca nei testi</span><input type="search" value={q} onChange={(event) => setQ(event.target.value)} placeholder="Cerca un titolo, un tema, un verso…" /></label>
      {Boolean(projects.data?.length) && <label><span className="sr-only">Progetto</span><select value={projectId} onChange={(event) => setProjectId(event.target.value)}>
        <option value="">Tutti i progetti</option>{projects.data?.map((project) => <option key={project.id} value={project.id}>{project.title}</option>)}</select></label>}
      <label className="cy-check"><input type="checkbox" role="switch" checked={archived} onChange={() => setShowArchived(!archived)} />Archivio</label>
      <div className="cy-pills cy-tools__line" role="group" aria-label="Forma">
        <button type="button" aria-pressed={!form} onClick={() => setForm("")}>Tutte</button>
        {formOptions.map((value) => <button key={value} type="button" aria-pressed={form === value} onClick={() => setForm(value)}>{formLabels[value]}</button>)}
      </div>
    </div>
    {archived && <p className="cy-note cy-archive__note">Le pagine tolte dal Taccuino restano qui, intere e con i loro commenti, finché non le ripristini o le elimini.</p>}
    <State loading={loading} error={data ? undefined : error} empty={data?.items.length === 0
      ? filtered ? "Nessun testo corrisponde alla ricerca." : archived ? "L'archivio è vuoto." : <><p>Il taccuino è ancora bianco.</p><a className="cy-button" href={href("pen/new")}>Scrivi la prima pagina</a></> : undefined}>
      <TextList items={data?.items ?? []} projectTitle={(id) => projects.data?.find((project) => project.id === id)?.title} onArchive={setLeaving} onRestore={(text) => void restore(text)} onDelete={setDoomed} />
      {data && data.total > data.items.length && <p className="cy-note">Qui vedi {data.items.length} testi su {data.total}: cerca per trovare gli altri.</p>}
    </State>
    {doomed && <DeleteDialog title={doomed.title} archived={Boolean(doomed.archivedAt)} onClose={() => setDoomed(null)} onDelete={async () => { await deleteText(doomed); setDoomed(null); tell({ ...doomed, deleted: true }); }} />}
    {leaving && <ArchiveDialog title={leaving.title} onClose={() => setLeaving(null)} onArchive={async () => { const text = await setArchived(leaving, true); setLeaving(null); tell(text); }} />}
  </>;
}
