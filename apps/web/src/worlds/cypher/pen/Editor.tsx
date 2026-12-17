import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { CypherAnnotation, CypherRecord, CypherSection, CypherSectionKind, CypherText } from "@the-plan/contracts/world-cypher";
import { announceMissionChange, RequestError } from "../../../missions/missionClient";
import { base, href, mutate, request, useData } from "../api";
import { errorText } from "../ui";
import { changes, modeOf, modes, pick, type Draft } from "./draft";
import { addSection, sectionKinds, sectionName } from "./notebook";

const Analysis = lazy(() => import("./Analysis"));
const Revisions = lazy(() => import("./Revisions"));
const DeskDrawer = lazy(() => import("./DeskDrawer"));
const Performance = lazy(() => import("./Performance"));

export interface EditorApi {
  text: CypherText;
  draft: Draft;
  readOnly: boolean;
  update: (patch: Partial<Draft>) => void;
  setSections: (sections: CypherSection[]) => void;
  /** Section the owner is writing in: where a loose bar lands. */
  activeSection: string;
  setActiveSection: (id: string) => void;
  annotations: CypherAnnotation[];
  reloadAnnotations: () => void;
  /** Writes what is pending; false when the text could not be saved (the draft stays open). */
  saveNow: (snapshot?: { note: string }) => Promise<boolean>;
  insertBar: (bar: CypherRecord, again: boolean) => Promise<void>;
  restore: (revisionId: string) => Promise<void>;
  archive: () => Promise<void>;
}

type Page = "carta" | "notte";
const pageKey = "the-plan:cypher:page";
function storedPage(): Page {
  try { return window.localStorage.getItem(pageKey) === "notte" ? "notte" : "carta"; } catch { return "carta"; }
}

/**
 * Editor of a text: local draft, automatic save 1.5 s after the last change with the expected version, 409 conflicts that
 * never lose the draft. The four modes share the same draft.
 */
export function Editor({ id, query }: { id: string; query: URLSearchParams }) {
  const mode = modeOf(query.get("mode"));
  const loaded = useData<CypherText>(`${base}/texts/${id}`);
  const [server, setServer] = useState<CypherText | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [status, setStatus] = useState<"saved" | "dirty" | "saving" | "error">("saved");
  const [message, setMessage] = useState<string | null>(null);
  const [conflict, setConflict] = useState<CypherText | null>(null);
  const [showRevisions, setShowRevisions] = useState(false);
  const [annotations, setAnnotations] = useState<CypherAnnotation[]>([]);
  const [focused, setFocused] = useState("");
  const [locked, setLocked] = useState(false);
  const [page, setPage] = useState<Page>(storedPage);
  const timer = useRef<number | undefined>(undefined);
  const inFlight = useRef<Promise<unknown> | null>(null);
  const preserve = useRef(false);
  const latest = useRef<{ server: CypherText | null; draft: Draft | null }>({ server: null, draft: null });
  useLayoutEffect(() => { latest.current = { server, draft }; });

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

  const reloadAnnotations = useCallback(() => {
    void request<{ items: CypherAnnotation[] }>(`${base}/texts/${id}/annotations`).then((result) => setAnnotations(result.items), () => undefined);
  }, [id]);
  useEffect(() => { reloadAnnotations(); }, [reloadAnnotations]);

  const saveNow = useCallback(async (snapshot?: { note: string }): Promise<boolean> => {
    // one write at a time: a second request waits, then works on the version the first one produced
    while (inFlight.current) await inFlight.current;
    const { server: current, draft: next } = latest.current;
    if (!current || !next) return false;
    const patch = changes(next, current);
    if (!Object.keys(patch).length && !snapshot) { setStatus("saved"); return true; }
    setStatus("saving");
    const write = request<CypherText>(`${base}/texts/${id}`, { method: "PATCH", body: JSON.stringify({ expectedVersion: current.version, patch, snapshot: snapshot ?? null, preserve: preserve.current }) })
      .then((saved) => {
        preserve.current = false;
        latest.current.server = saved;
        setServer(saved);
        setConflict(null);
        setStatus(latest.current.draft === next ? "saved" : "dirty");
        setMessage(snapshot ? `Versione salvata${snapshot.note ? `: «${snapshot.note}»` : ""}.` : null);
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
    try { adopt(await action(latest.current.server!)); } finally { setLocked(false); }
  }
  const api: EditorApi = {
    text: server, draft, update, setSections, annotations, reloadAnnotations, saveNow,
    readOnly: locked || Boolean(server.archivedAt),
    activeSection: draft.sections.some((section) => section.id === focused) ? focused : draft.sections.at(-1)?.id ?? "",
    setActiveSection: setFocused,
    insertBar: (bar, again) => onServer(async (current) => (await mutate<{ text: CypherText }>(`${base}/ideas/${bar.id}/insert`, "POST", { textId: id, sectionId: api.activeSection, expectedVersion: current.version, again })).text),
    restore: (revisionId) => onServer((current) => mutate<CypherText>(`${base}/texts/${id}/revisions/${revisionId}/restore`, "POST", { expectedVersion: current.version })),
    archive: () => onServer((current) => mutate<CypherText>(`${base}/texts/${id}/archive`, "POST", { expectedVersion: current.version, archived: !current.archivedAt })),
  };
  const statusLabel = server.archivedAt ? "Archiviato" : { saved: "Salvato", dirty: "Da salvare", saving: "Salvataggio…", error: "Non salvato" }[status];
  function togglePage() {
    const next: Page = page === "carta" ? "notte" : "carta";
    setPage(next);
    try { window.localStorage.setItem(pageKey, next); } catch { /* the choice lasts until the page is closed */ }
  }

  return <div className={`cy-editor is-${mode}`} data-page={page}>
    <header className="cy-editor__bar">
      <a className="cy-quiet cy-editor__back" href={href("pen")}>← Taccuino</a>
      <h1 id="page-title" tabIndex={-1} className="sr-only">{draft.title || "Senza titolo"}</h1>
      <input aria-label="Titolo" className="cy-editor__title" value={draft.title} maxLength={160} readOnly={api.readOnly}
        onChange={(event) => update({ title: event.target.value })} onFocus={(event) => { if (event.target.value === "Senza titolo") event.target.select(); }}
        onBlur={() => { if (!draft.title.trim()) update({ title: server.title }); }} />
      <span className={`cy-editor__status is-${status}`} role="status" title={`Versione ${server.version}`}>{statusLabel}</span>
      {status === "error" && !conflict && <button type="button" onClick={() => void saveNow()}>Riprova</button>}
      <nav className="cy-editor__modes" aria-label="Modalità">
        {modes.map((entry) => <a key={entry.id} href={href(`pen/${id}`, entry.id === "write" ? {} : { mode: entry.id })} aria-current={entry.id === mode ? "page" : undefined} title={entry.hint}>{entry.label}</a>)}
      </nav>
      <span className="cy-editor__tools">
        <button type="button" className="cy-quiet" onClick={togglePage} aria-label={`Pagina: ${page === "carta" ? "Carta" : "Notte"}. Passa a ${page === "carta" ? "Notte" : "Carta"}`}>
          <span data-on={page === "carta"}>Carta</span> / <span data-on={page === "notte"}>Notte</span></button>
        <button type="button" className="cy-quiet" onClick={() => setShowRevisions(true)}>Revisioni</button>
      </span>
    </header>
    {message && <p className={status === "error" ? "cy-error" : "cy-done"} role={status === "error" ? "alert" : "status"}>{message}</p>}
    {server.archivedAt && <p className="cy-note">Questo testo è in archivio, in sola lettura. <button type="button" onClick={() => void api.archive().catch((reason: unknown) => setMessage(errorText(reason)))}>Ripristina</button></p>}
    {conflict && <div className="cy-conflict" role="alert">
      <p>Questo testo è stato salvato altrove (versione {conflict.version}). La tua bozza è ancora qui.</p>
      <div className="cy-actions">
        <button type="button" onClick={() => { preserve.current = true; setServer(conflict); setConflict(null); setStatus("dirty"); }}>Mantieni la mia bozza come nuova versione</button>
        <button type="button" onClick={() => adopt(conflict)}>Usa la versione salvata</button>
      </div>
    </div>}
    <Suspense fallback={<p className="cy-state" role="status">Caricamento…</p>}>
      {showRevisions && <Revisions api={api} onClose={() => setShowRevisions(false)} />}
      {mode === "write" && <DeskDrawer api={api}><Sheet api={api} /></DeskDrawer>}
      {mode === "focus" && <Sheet api={api} minimal />}
      {mode === "analysis" && <Analysis api={api} />}
      {mode === "performance" && <Performance api={api} />}
    </Suspense>
  </div>;
}

/** The page. Section names stay quiet above the verses; in Concentrazione only the verses remain. */
export function Sheet({ api, minimal = false }: { api: EditorApi; minimal?: boolean }) {
  const { sections } = api.draft;
  const blank = sections.every((section) => section.lines.every((line) => !line.trim()));
  const change = (id: string, patch: Partial<CypherSection>) => api.setSections(sections.map((section) => (section.id === id ? { ...section, ...patch } : section)));
  return <div className={`cy-sheet cy-paper ${minimal ? "is-minimal" : ""}`}>
    {sections.map((section, index) => <section key={section.id} className="cy-sheet__section" aria-label={sectionName(sections, section.id)} onFocus={() => api.setActiveSection(section.id)}>
      {!minimal && <div className="cy-sheet__head">
        <input aria-label="Nome della sezione" value={section.label} maxLength={80} readOnly={api.readOnly} placeholder={sectionName(sections, section.id)} onChange={(event) => change(section.id, { label: event.target.value })} />
        <select aria-label="Tipo di sezione" value={section.kind} disabled={api.readOnly} onChange={(event) => change(section.id, { kind: event.target.value as CypherSectionKind })}>
          {sectionKinds.map((kind) => <option key={kind.id} value={kind.id}>{kind.label}</option>)}
        </select>
      </div>}
      <Lines value={section.lines} label={`Versi di ${sectionName(sections, section.id)}`} readOnly={api.readOnly} autoFocus={blank && index === 0} onChange={(lines) => change(section.id, { lines })} />
    </section>)}
    {!api.readOnly && <button type="button" className="cy-sheet__add" onClick={() => api.setSections(addSection(sections))}>+ Sezione</button>}
  </div>;
}

function Lines({ value, onChange, label, readOnly, autoFocus }: { value: string[]; onChange: (lines: string[]) => void; label: string; readOnly: boolean; autoFocus: boolean }) {
  const text = useMemo(() => value.join("\n"), [value]);
  return <textarea className="cy-sheet__lines" aria-label={label} spellCheck lang="it" value={text} rows={Math.max(4, value.length + 1)} readOnly={readOnly} autoFocus={autoFocus}
    placeholder={autoFocus ? "Scrivi il primo verso…" : undefined} onChange={(event) => onChange(event.target.value.split("\n").map((line) => line.slice(0, 500)))} />;
}
