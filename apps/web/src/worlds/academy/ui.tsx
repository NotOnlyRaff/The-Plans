import { useState, type FormEvent, type ReactNode } from "react";
import { worldHref } from "../registry";
import { Fleuron } from "./book/Ornaments";
import { errorText } from "./api";

/** Sprint 07 · small shared pieces of the book's pages (headings, fields, actions with their own error line). */
export const href = (path: string, query?: Record<string, string | undefined>) => worldHref("academy", path, query);

export function PageTitle({ children, kicker, id }: { children: ReactNode; kicker?: ReactNode; id?: string }) {
  return (
    <header className="pt">
      {kicker && <p className="pt__kicker">{kicker}</p>}
      <h2 className="pt__title" id={id} tabIndex={id ? -1 : undefined}>{children}</h2>
      <Fleuron className="pt__rule" />
    </header>
  );
}

export function Section({ title, children, actions }: { title: ReactNode; children: ReactNode; actions?: ReactNode }) {
  return (
    <section className="sec">
      <div className="sec__head"><h3>{title}</h3>{actions}</div>
      {children}
    </section>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="empty">{children}</p>;
}

export function Loading({ error }: { error?: string }) {
  return error ? <p className="form-error" role="alert">{error}</p> : <p className="muted" role="status">Caricamento…</p>;
}

/** A button that runs an async action, disables itself while running and shows the error under it. */
export function Action({ label, run, className, confirm, disabled }: { label: ReactNode; run: () => Promise<unknown>; className?: string; confirm?: string; disabled?: boolean }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <span className="action">
      <button type="button" className={className} disabled={busy || disabled} onClick={async () => {
        if (confirm && !window.confirm(confirm)) return;
        setBusy(true); setError(null);
        try { await run(); } catch (e) { setError(errorText(e)); } finally { setBusy(false); }
      }}>{label}</button>
      {error && <span className="form-error" role="alert">{error}</span>}
    </span>
  );
}

/** A form whose submit runs an async action; errors stay next to it, fields keep their values on failure. */
export function Form({ onSubmit, children, submit, className, reset = true }: { onSubmit: (data: FormData) => Promise<unknown>; children: ReactNode; submit: string; className?: string; reset?: boolean }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const handle = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    setBusy(true); setError(null);
    try { await onSubmit(new FormData(form)); if (reset) form.reset(); } catch (e) { setError(errorText(e)); } finally { setBusy(false); }
  };
  return (
    <form className={`form ${className ?? ""}`} onSubmit={handle}>
      {children}
      <div className="form__actions"><button type="submit" className="primary" disabled={busy}>{busy ? "Attendere…" : submit}</button></div>
      {error && <p className="form-error" role="alert">{error}</p>}
    </form>
  );
}

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return <label className="field"><span className="field__label">{label}</span>{children}{hint && <span className="field__hint">{hint}</span>}</label>;
}

export function Select({ name, options, defaultValue, label, required }: { name: string; options: Record<string, string> | [string, string][]; defaultValue?: string; label: string; required?: boolean }) {
  const entries = Array.isArray(options) ? options : Object.entries(options);
  return <Field label={label}><select name={name} defaultValue={defaultValue} required={required}>{entries.map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>;
}

/** Form value helpers: empty strings become undefined so the API keeps its defaults. */
export const val = (data: FormData, name: string) => { const v = data.get(name); return typeof v === "string" && v.trim() !== "" ? v.trim() : undefined; };
export const num = (data: FormData, name: string) => { const v = val(data, name); return v === undefined ? undefined : Number(v.replace(",", ".")); };

export function Disclosure({ summary, children, open }: { summary: ReactNode; children: ReactNode; open?: boolean }) {
  return <details className="disclosure" open={open}><summary>{summary}</summary><div className="disclosure__body">{children}</div></details>;
}

export function Pill({ children, tone }: { children: ReactNode; tone?: "gold" | "wine" | "ink" | "muted" | "warn" }) {
  return <span className={`pill${tone ? ` pill--${tone}` : ""}`}>{children}</span>;
}
