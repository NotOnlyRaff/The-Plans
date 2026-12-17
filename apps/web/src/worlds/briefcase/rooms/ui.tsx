import { useEffect, useId, useRef, type ReactNode } from "react";
import { leaveEditor } from "../../../missions/draftGuard";
import type { Tone } from "../config";

export function Badge({ tone, children }: { tone: Tone; children: ReactNode }) {
  return <span className="bc-badge" data-tone={tone}>{children}</span>;
}

export function Pills<T extends string>({ label, options, value, onChange }: {
  label: string; options: readonly { id: T; label: string; count?: number }[]; value: T; onChange: (value: T) => void;
}) {
  return <div className="bc-pills" role="group" aria-label={label}>{options.map((option) => (
    <button key={option.id} type="button" aria-pressed={option.id === value} onClick={() => onChange(option.id)}>
      {option.label}{option.count !== undefined && <span>{option.count}</span>}
    </button>
  ))}</div>;
}

export function Tabs({ label, items }: { label: string; items: readonly { href: string; label: string; active: boolean }[] }) {
  const navRef = useRef<HTMLElement>(null);
  const active = items.find((item) => item.active)?.href;
  // On narrow screens the row scrolls: bring the open tab fully into sight without moving the page.
  useEffect(() => {
    const nav = navRef.current, tab = nav?.querySelector<HTMLElement>("[aria-current]");
    if (!nav || !tab) return;
    const row = nav.getBoundingClientRect(), box = tab.getBoundingClientRect();
    if (box.right > row.right || box.left < row.left) nav.scrollLeft += box.left - row.left - (row.width - box.width) / 2;
  }, [active]);
  return <nav ref={navRef} className="bc-tabs" aria-label={label}>{items.map((item) => (
    <a key={item.href} href={item.href} aria-current={item.active ? "page" : undefined}>{item.label}</a>
  ))}</nav>;
}

export function SearchField({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  return <label className="bc-search"><span className="sr-only">{label}</span>
    <input type="search" value={value} placeholder={label} onChange={(event) => onChange(event.target.value)} /></label>;
}

/**
 * Side panel for creating and editing. A native modal dialog, so focus stays inside and returns to the trigger;
 * every way out asks first when a form inside has unsaved changes.
 */
export function Drawer({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const titleId = useId();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const latestClose = useRef(onClose);
  useEffect(() => { latestClose.current = onClose; });

  useEffect(() => {
    const dialog = dialogRef.current!;
    const ask = (event: Event) => {
      if (event.target !== dialog) return;
      event.preventDefault();
      void leaveEditor(() => latestClose.current(), dialog);
    };
    // The browser may force the dialog shut after repeated Esc: keep the page state aligned. The event arrives late,
    // so one fired by an earlier close() (effects run twice in StrictMode) finds the dialog open again and is ignored.
    const closed = (event: Event) => { if (event.target === dialog && !dialog.open) latestClose.current(); };
    dialog.addEventListener("cancel", ask);
    dialog.addEventListener("close", closed);
    dialog.showModal();
    dialog.querySelector<HTMLElement>("[data-autofocus]")?.focus();
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      dialog.removeEventListener("cancel", ask);
      dialog.removeEventListener("close", closed);
      dialog.close();
      document.body.style.overflow = previousOverflow;
    };
  }, []);

  const leave = () => { void leaveEditor(onClose, dialogRef.current ?? document); };
  return <dialog ref={dialogRef} className="bc-drawer" aria-labelledby={titleId}
    onMouseDown={(event) => { if (event.target === event.currentTarget) leave(); }}>
    <div className="bc-drawer__sheet">
      <header><h2 id={titleId}>{title}</h2>
        <button type="button" className="bc-icon" aria-label="Chiudi pannello" onClick={leave}>✕</button></header>
      <div className="bc-drawer__body">{children}</div>
    </div>
  </dialog>;
}
