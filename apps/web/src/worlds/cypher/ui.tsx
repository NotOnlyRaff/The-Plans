import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import type { TaskSummary } from "@the-plan/contracts";
import { versionConflict } from "../../missions/missionClient";
import { href, mutate } from "./api";

export function State({ loading, error, empty, children }: { loading?: boolean; error?: string; empty?: ReactNode; children?: ReactNode }) {
  if (error) return <p className="cy-state cy-error" role="alert">{error}</p>;
  if (loading) return <p className="cy-state" role="status">Caricamento…</p>;
  if (empty) return <div className="cy-empty">{empty}</div>;
  return <>{children}</>;
}

/** Messaggio d'errore leggibile; sui 409 ricorda che la bozza resta aperta. */
export function errorText(reason: unknown) {
  if (versionConflict(reason)) return "Il contenuto è stato modificato altrove: la tua bozza è ancora qui. Ricarica la versione aggiornata prima di salvare.";
  return reason instanceof Error ? reason.message : "Operazione non riuscita.";
}

export function useAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  async function run<T>(action: () => Promise<T>, success?: string) {
    setBusy(true); setError(null); setDone(null);
    try { const result = await action(); if (success) setDone(success); return result; }
    catch (reason) { setError(errorText(reason)); return undefined; }
    finally { setBusy(false); }
  }
  return { busy, error, done, run, setError };
}

export function Feedback({ error, done }: { error: string | null; done?: string | null }) {
  return <>{error && <p className="cy-error" role="alert">{error}</p>}{done && <p className="cy-done" role="status">{done}</p>}</>;
}

/** Side sheet on a native dialog: focus stays inside, Esc closes, unsaved changes are never dropped in silence. */
export function Drawer({ title, eyebrow, dirty = false, onClose, children }: { title: string; eyebrow: string; dirty?: boolean; onClose: () => void; children: ReactNode }) {
  const box = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => { const dialog = box.current; dialog?.showModal(); return () => dialog?.close(); }, []);
  const leave = () => { if (!dirty || window.confirm("Chiudere senza salvare le modifiche?")) onClose(); };
  return <dialog ref={box} className="cy-drawer" aria-labelledby={id} onCancel={(event) => { event.preventDefault(); leave(); }}
    onMouseDown={(event) => { if (event.target === event.currentTarget) leave(); }}>
    <div className="cy-drawer__inner">
      <header><div><p className="cy-kicker">{eyebrow}</p><h2 id={id}>{title}</h2></div>
        <button type="button" className="cy-quiet" aria-label="Chiudi" onClick={leave}>✕</button></header>
      {children}
    </div>
  </dialog>;
}

/**
 * «+ Crea Missione» from a figure, a text or a project. The title is prepared and stays editable; Enter creates the
 * canonical task of the rap area without leaving the page.
 */
export function MissionComposer({ label, title: suggested, projectId, description }: { label: string; title: string; projectId?: string | null; description?: string }) {
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState(suggested);
  const [created, setCreated] = useState<TaskSummary | null>(null);
  const action = useAction();
  async function create() {
    const task = await action.run(() => mutate<TaskSummary>("/tasks", "POST", {
      title: title.trim(), areaId: "rap", ...(projectId ? { projectId } : {}), ...(description ? { description } : {}),
    }));
    if (task) { setCreated(task); setOpen(false); }
  }
  return <div className="cy-mission">
    {!open && <button type="button" className="cy-button" onClick={() => { setTitle(suggested); setCreated(null); setOpen(true); }}>{label}</button>}
    {open && <form className="cy-inline" onSubmit={(event) => { event.preventDefault(); if (title.trim()) void create(); }}
      onKeyDown={(event) => { if (event.key === "Escape") { event.stopPropagation(); setOpen(false); } }}>
      <label className="cy-grow"><span className="sr-only">Titolo della Missione</span>
        <input autoFocus value={title} maxLength={200} onChange={(event) => setTitle(event.target.value)} /></label>
      <button type="submit" className="cy-primary" disabled={action.busy || !title.trim()}>Crea Missione</button>
      <a className="cy-quiet" href={href("missioni", { titolo: title.trim(), progetto: projectId ?? undefined })}>Continua in Missioni</a>
      <button type="button" className="cy-quiet" onClick={() => setOpen(false)}>Annulla</button>
    </form>}
    {created && <p className="cy-done" role="status">Missione creata: «{created.title}». <a href={href("missioni")}>Vedi in Missioni</a> · <a href={`#/task/${created.id}`}>Apri i dettagli</a></p>}
    <Feedback error={action.error} />
  </div>;
}
