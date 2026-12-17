import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import type { CypherRecord, CypherSection, CypherText } from "@the-plan/contracts/world-cypher";
import { announceMissionChange, RequestError } from "../../../missions/missionClient";
import { base, href, mutate, request, useData } from "../api";
import { Menu, errorText, type MenuItem } from "../ui";
import { ArchiveDialog, DeleteDialog } from "./ArchiveDialog";
import { useComments } from "./Comments";
import { toolLabels, type Tool } from "./DeskTools";
import { changes, isFocus, pick, type Draft } from "./draft";
import { Sheet } from "./Sheet";

const Comments = lazy(() => import("./Comments"));
const DeskTools = lazy(() => import("./DeskTools"));

export interface EditorApi {
  text: CypherText;
  draft: Draft;
  readOnly: boolean;
  update: (patch: Partial<Draft>) => void;
  setSections: (sections: CypherSection[]) => void;
  /** Section the owner is writing in: where a loose bar lands. */
  activeSection: string;
  setCaret: (caret: { sectionId: string; line: number }) => void;
  /** Verse a new comment would go to: the one under the cursor, or the one picked from the list. */
  chosenLine: string;
  chooseLine: (lineId: string) => void;
  /** Writes what is pending; false when the text could not be saved (the draft stays open). */
  saveNow: () => Promise<boolean>;
  insertBar: (bar: CypherRecord, again: boolean) => Promise<void>;
}

type Page = "carta" | "notte";
const pageKey = "the-plan:cypher:page";
function storedPage(): Page {
  try { return window.localStorage.getItem(pageKey) === "notte" ? "notte" : "carta"; } catch { return "carta"; }
}

/** Room taken by the on-screen keyboard: the panel of a phone stays above it instead of ending underneath. */
function useKeyboardRoom() {
  const [room, setRoom] = useState({ bottom: 0, height: 0 });
  useEffect(() => {
    const view = window.visualViewport;
    if (!view) return;
    const measure = () => setRoom({ bottom: Math.max(0, Math.round(window.innerHeight - view.height - view.offsetTop)), height: Math.round(view.height) });
    measure();
    view.addEventListener("resize", measure);
    view.addEventListener("scroll", measure);
    return () => { view.removeEventListener("resize", measure); view.removeEventListener("scroll", measure); };
  }, []);
  return room;
}

/**
 * Editor of a text: local draft, automatic save 1.5 s after the last change with the expected version, 409 conflicts that
 * never lose the draft. One bar (state, comments, menu of the page); every other tool opens on request beside the page.
 */
export function Editor({ id, query, onArchived }: { id: string; query: URLSearchParams; onArchived: (text: CypherText & { deleted?: boolean }) => void }) {
  const focus = isFocus(query.get("mode"));
  const loaded = useData<CypherText>(`${base}/texts/${id}`);
  const [server, setServer] = useState<CypherText | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [status, setStatus] = useState<"saved" | "dirty" | "saving" | "error">("saved");
  const [message, setMessage] = useState<string | null>(null);
  const [conflict, setConflict] = useState<CypherText | null>(null);
  const [panel, setPanel] = useState<Tool | "commenti" | null>(null);
  const [caret, setCaret] = useState({ sectionId: "", line: 0 });
  const [picked, setPicked] = useState<string | null>(null);
  const [archiving, setArchiving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [locked, setLocked] = useState(false);
  const [page, setPage] = useState<Page>(storedPage);
  const comments = useComments(id, server?.version);
  const keyboard = useKeyboardRoom();
  const bar = useRef<HTMLElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const timer = useRef<number | undefined>(undefined);
  const inFlight = useRef<Promise<unknown> | null>(null);
  const preserve = useRef(false);
  const latest = useRef<{ server: CypherText | null; draft: Draft | null }>({ server: null, draft: null });
  useLayoutEffect(() => { latest.current = { server, draft }; });
  useEffect(() => {
    if (!panel) return;
    heading.current?.focus({ preventScroll: true });
    // on a phone the panel takes the lower half: the page moves up under its bar, so its verses stay in sight
    const top = bar.current?.getBoundingClientRect().top ?? 0;
    if (top > 0 && window.matchMedia("(max-width: 1000px)").matches) window.scrollBy(0, top);
  }, [panel]);

  // a newer version from the server is adopted only when nothing is waiting to be saved (update during render)
  const [seen, setSeen] = useState<CypherText | undefined>(undefined);
  if (loaded.data && loaded.data !== seen) {
    setSeen(loaded.data);
    if ((!server || loaded.data.version > server.version) && status === "saved" && !locked) { setServer(loaded.data); setDraft(pick(loaded.data)); }
  }

  const adopt = useCallback((text: CypherText) => {
    latest.current = { server: text, draft: pick(text) };
    setServer(text); setDraft(pick(text)); setConflict(null); setStatus("saved");
  }, []);

  const saveNow = useCallback(async (): Promise<boolean> => {
    // one write at a time: a second request waits, then works on the version the first one produced
    while (inFlight.current) await inFlight.current;
    const { server: current, draft: next } = latest.current;
    if (!current || !next) return false;
    const patch = changes(next, current);
    if (!Object.keys(patch).length) { setStatus("saved"); return true; }
    setStatus("saving");
    const write = request<CypherText>(`${base}/texts/${id}`, { method: "PATCH", body: JSON.stringify({ expectedVersion: current.version, patch, preserve: preserve.current }) })
      .then((saved) => {
        preserve.current = false;
        latest.current.server = saved;
        setServer(saved);
        setConflict(null);
        setStatus(latest.current.draft === next ? "saved" : "dirty");
        setMessage(null);
        return true;
      }, (reason: unknown) => {
        setStatus("error");
        if (reason instanceof RequestError && reason.status === 409 && reason.details.current) setConflict(reason.details.current as CypherText);
        else setMessage(errorText(reason));
        return false;
      });
    inFlight.current = write;
    try { return await write; } finally { inFlight.current = null; }
  }, [id]);

  useEffect(() => {
    if (status !== "dirty" || conflict || locked) return;
    timer.current = window.setTimeout(() => { void saveNow(); }, 1500);
    return () => window.clearTimeout(timer.current);
  }, [draft, status, conflict, locked, saveNow]);

  // leaving: what is pending is saved, then the lists are told; closing the window asks first
  useEffect(() => {
    const pending = () => { const { server: current, draft: next } = latest.current; return Boolean(current && next && !current.archivedAt && Object.keys(changes(next, current)).length); };
    const warn = (event: BeforeUnloadEvent) => { if (pending()) event.preventDefault(); };
    const keys = (event: KeyboardEvent) => { if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") { event.preventDefault(); void saveNow(); } };
    window.addEventListener("beforeunload", warn);
    window.addEventListener("keydown", keys);
    return () => {
      window.removeEventListener("beforeunload", warn);
      window.removeEventListener("keydown", keys);
      if (pending() || inFlight.current) void saveNow().then(announceMissionChange);
    };
  }, [saveNow]);

  const update = useCallback((patch: Partial<Draft>) => { setDraft((current) => (current ? { ...current, ...patch } : current)); setStatus("dirty"); }, []);
  const setSections = useCallback((sections: CypherSection[]) => update({ sections }), [update]);

  if (loaded.error && !server) return <p className="cy-error" role="alert">{loaded.error} <a href={href("pen")}>Torna al Taccuino</a></p>;
  if (!server || !draft) return <p className="cy-state" role="status">Apertura del testo…</p>;

  /** Operations computed by the API on the stored text: save first, hold the page for a moment, then show the result. */
  async function onServer(action: (current: CypherText) => Promise<CypherText>) {
    if (!await saveNow()) throw new Error("Prima di continuare serve salvare il testo: controlla l'avviso in alto.");
    setLocked(true);
    try { const result = await action(latest.current.server!); adopt(result); return result; } finally { setLocked(false); }
  }
  const setArchived = (archived: boolean) => onServer((current) => mutate<CypherText>(`${base}/texts/${id}/archive`, "POST", { expectedVersion: current.version, archived }));
  async function archive() {
    const text = await setArchived(true);
    onArchived(text);
    window.location.hash = href("pen");
  }
  async function remove() {
    window.clearTimeout(timer.current);
    await inFlight.current;
    const current = latest.current.server!;
    await mutate(`${base}/texts/${id}`, "DELETE", { expectedVersion: current.version });
    latest.current = { server: null, draft: null }; // nothing is left to save on the way out
    onArchived({ ...current, deleted: true });
    window.location.hash = href("pen");
  }
  const restore = () => setArchived(false).then(() => setMessage("La pagina è di nuovo nel Taccuino."), (reason: unknown) => setMessage(errorText(reason)));
  const chosenLine = picked ?? `${caret.sectionId}:${caret.line}`;
  const api: EditorApi = {
    text: server, draft, update, setSections, saveNow,
    readOnly: locked || Boolean(server.archivedAt),
    activeSection: draft.sections.some((section) => section.id === caret.sectionId) ? caret.sectionId : draft.sections.at(-1)?.id ?? "",
    setCaret: (next) => { setPicked(null); if (next.sectionId !== caret.sectionId || next.line !== caret.line) setCaret(next); },
    chosenLine,
    chooseLine: setPicked,
    insertBar: async (entry, again) => { await onServer(async (current) => (await mutate<{ text: CypherText }>(`${base}/ideas/${entry.id}/insert`, "POST", { textId: id, sectionId: api.activeSection, expectedVersion: current.version, again })).text); },
  };
  const statusLabel = server.archivedAt ? "In archivio" : { saved: "Salvato", dirty: "Da salvare", saving: "Salvataggio…", error: "Non salvato" }[status];
  function togglePage() {
    const next: Page = page === "carta" ? "notte" : "carta";
    setPage(next);
    try { window.localStorage.setItem(pageKey, next); } catch { /* the choice lasts until the page is closed */ }
  }
  function closePanel() {
    const opener = panel === "commenti" ? ".cy-editor__comments" : ".cy-editor__menu > button";
    setPanel(null);
    bar.current?.querySelector<HTMLButtonElement>(opener)?.focus();
  }
  const tool = (entry: Tool): MenuItem => ({ label: toolLabels[entry], onSelect: () => setPanel(entry) });
  const menu: MenuItem[] = [
    tool("struttura"), tool("dettagli"), tool("barre"), tool("retorica"),
    { label: "Pagina scura", checked: page === "notte", divider: true, onSelect: togglePage },
    { label: "Concentrazione", checked: focus, onSelect: () => { window.location.hash = href(`pen/${id}`, focus ? {} : { mode: "focus" }); } },
    server.archivedAt ? { label: "Ripristina nel Taccuino", divider: true, onSelect: () => void restore() } : { label: "Archivia pagina…", hint: "Si può ripristinare", divider: true, onSelect: () => setArchiving(true) },
    { label: "Elimina…", hint: "Per sempre", onSelect: () => setDeleting(true) },
  ];
  const count = comments.personal?.length ?? 0;
  const showing = panel === "commenti";
  const marked = new Set(showing ? comments.personal?.flatMap((entry) => (entry.lineId ? [entry.lineId] : [])) : []);

  return <div className={`cy-editor ${focus ? "is-focus" : ""}`} data-page={page} data-tight={keyboard.height > 0 && keyboard.height < 560 ? true : undefined} style={{ "--kb": `${keyboard.bottom}px`, ...(keyboard.height ? { "--view": `${keyboard.height}px` } : {}) } as CSSProperties}>
    <h1 id="page-title" tabIndex={-1} className="sr-only">{draft.title || "Senza titolo"}</h1>
    <header className="cy-editor__bar" ref={bar}>
      <a className="cy-quiet cy-editor__back" href={href("pen")}>← Taccuino</a>
      <span className={`cy-editor__status is-${status}`} role="status">{statusLabel}</span>
      {status === "error" && !conflict && <button type="button" onClick={() => void saveNow()}>Riprova</button>}
      <button type="button" className="cy-quiet cy-editor__comments" aria-expanded={showing} onClick={() => (showing ? closePanel() : setPanel("commenti"))}>Commenti{count > 0 && <span className="cy-count">{count}</span>}</button>
      <Menu label="Menu della pagina" className="cy-editor__menu" items={menu}>Pagina <span aria-hidden="true">⋯</span></Menu>
    </header>
    {message && <p className={status === "error" ? "cy-error" : "cy-done"} role={status === "error" ? "alert" : "status"}>{message}</p>}
    {server.archivedAt && <p className="cy-note cy-editor__archived">Questa pagina è in archivio, in sola lettura. <button type="button" onClick={() => void restore()}>Ripristina nel Taccuino</button></p>}
    {conflict && <div className="cy-conflict" role="alert">
      <p>Questo testo è stato salvato altrove (versione {conflict.version}). La tua bozza è ancora qui.</p>
      <div className="cy-actions">
        <button type="button" onClick={() => { preserve.current = true; setServer(conflict); setConflict(null); setStatus("dirty"); }}>Mantieni la mia bozza come nuova versione</button>
        <button type="button" onClick={() => adopt(conflict)}>Usa la versione salvata</button>
      </div>
    </div>}
    <div className="cy-workdesk" data-open={Boolean(panel)}>
      <Sheet api={api} marked={marked} target={showing && comments.draft.on === "line" && !server.archivedAt ? chosenLine : null} />
      {panel && <aside className="cy-tray" aria-labelledby="cy-tray-title" onKeyDown={(event) => { if (event.key === "Escape") closePanel(); }}>
        <header><h2 id="cy-tray-title" ref={heading} tabIndex={-1}>{showing ? "Commenti" : toolLabels[panel as Tool]}</h2>
          <button type="button" className="cy-quiet" aria-label="Chiudi il pannello" onClick={closePanel}>✕</button></header>
        <div className="cy-tray__body"><Suspense fallback={<p className="cy-state" role="status">Caricamento…</p>}>
          {showing ? <Comments api={api} comments={comments} /> : <DeskTools key={panel} tool={panel as Tool} api={api} />}
        </Suspense></div>
      </aside>}
    </div>
    {deleting && <DeleteDialog title={draft.title.trim() || server.title} archived={Boolean(server.archivedAt)} blocked={Boolean(conflict)} onDelete={remove} onClose={() => setDeleting(false)} />}
    {archiving && <ArchiveDialog title={draft.title.trim() || server.title} pending={status !== "saved"} blocked={Boolean(conflict)} onArchive={archive} onClose={() => setArchiving(false)} />}
  </div>;
}
