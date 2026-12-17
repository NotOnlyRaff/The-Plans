import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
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
  useEffect(() => {
    const dialog = box.current;
    const before = document.activeElement as HTMLElement | null;
    dialog?.showModal(); // the first control, «Annulla», takes the focus
    return () => { dialog?.close(); if (document.activeElement === document.body || !document.activeElement) before?.focus(); };
  }, []);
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

export interface MenuItem { label: string; hint?: string; checked?: boolean; divider?: boolean; onSelect: () => void }

/** Small menu behind one button: arrows, Home/End, Esc; the focus goes back to the button. */
export function Menu({ label, className = "", items, children }: { label: string; className?: string; items: MenuItem[]; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const id = useId();
  const entries = () => [...box.current?.querySelectorAll<HTMLButtonElement>('[role^="menuitem"]') ?? []];
  useEffect(() => {
    if (!open) return;
    box.current?.querySelector<HTMLButtonElement>('[role^="menuitem"]')?.focus();
    const outside = (event: PointerEvent) => { if (!box.current?.contains(event.target as Node)) setOpen(false); };
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [open]);
  function keys(event: KeyboardEvent<HTMLDivElement>) {
    if (!open) return;
    if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); setOpen(false); trigger.current?.focus(); return; }
    if (event.key === "Tab") { setOpen(false); return; }
    const list = entries();
    const at = list.indexOf(document.activeElement as HTMLButtonElement);
    const next = { ArrowDown: (at + 1) % list.length, ArrowUp: (at - 1 + list.length) % list.length, Home: 0, End: list.length - 1 }[event.key];
    if (next !== undefined) { event.preventDefault(); list[next]?.focus(); }
  }
  return <div ref={box} className={`cy-menu ${className}`} onKeyDown={keys}>
    <button ref={trigger} type="button" className="cy-menu__trigger" aria-label={label} aria-haspopup="menu" aria-expanded={open} aria-controls={open ? id : undefined} onClick={() => setOpen(!open)}>{children}</button>
    {open && <div id={id} role="menu" aria-label={label} className="cy-menu__list">{items.map((item) => <button key={item.label} type="button" tabIndex={-1} data-divider={item.divider}
      role={item.checked === undefined ? "menuitem" : "menuitemcheckbox"} aria-checked={item.checked} onClick={() => { setOpen(false); trigger.current?.focus(); item.onSelect(); }}>
      <span>{item.label}</span>{item.hint && <small>{item.hint}</small>}</button>)}</div>}
  </div>;
}

/** One question, two answers, on a native dialog: Esc cancels and the focus goes back where it was. */
export function Confirm({ title, confirm, busy = false, disabled = false, error, onConfirm, onClose, children }: {
  title: string; confirm: string; busy?: boolean; disabled?: boolean; error?: string | null; onConfirm: () => void; onClose: () => void; children: ReactNode;
}) {
  const box = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    const dialog = box.current;
    const before = document.activeElement as HTMLElement | null;
    dialog?.showModal(); // the first control, «Annulla», takes the focus
    return () => { dialog?.close(); if (document.activeElement === document.body || !document.activeElement) before?.focus(); };
  }, []);
  return <dialog ref={box} className="cy-confirm" aria-labelledby={id} onCancel={(event) => { event.preventDefault(); if (!busy) onClose(); }}
    onMouseDown={(event) => { if (event.target === event.currentTarget && !busy) onClose(); }}>
    <div className="cy-confirm__inner">
      <h2 id={id}>{title}</h2>
      {children}
      {error && <p className="cy-error" role="alert">{error}</p>}
      <div className="cy-actions">
        <button type="button" disabled={busy} onClick={onClose}>Annulla</button>
        <button type="button" className="cy-primary" disabled={busy || disabled} onClick={onConfirm}>{confirm}</button>
      </div>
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
