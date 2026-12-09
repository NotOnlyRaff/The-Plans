import { useState, type ReactNode } from "react";
import { versionConflict } from "../../missions/missionClient";

export function Heading({ title, intro, children }: { title: string; intro?: string; children?: ReactNode }) {
  return <header className="cy-heading"><div><h1 id="page-title" tabIndex={-1}>{title}</h1>{intro && <p>{intro}</p>}</div>{children && <div className="cy-actions">{children}</div>}</header>;
}

export function Panel({ title, children, className = "", actions }: { title?: string; children: ReactNode; className?: string; actions?: ReactNode }) {
  return <section className={`cy-panel ${className}`}>{(title || actions) && <div className="cy-panel__head">{title && <h2>{title}</h2>}{actions}</div>}{children}</section>;
}

export function State({ loading, error, empty, children }: { loading?: boolean; error?: string; empty?: string | false; children?: ReactNode }) {
  if (error) return <p className="cy-state" role="alert">{error}</p>;
  if (loading) return <p className="cy-state" role="status">Caricamento…</p>;
  if (empty) return <p className="cy-state cy-state--empty">{empty}</p>;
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

export function Tags({ items }: { items: string[] }) {
  if (!items.length) return null;
  return <ul className="cy-tags" aria-label="Etichette">{items.map((t) => <li key={t}>{t}</li>)}</ul>;
}

export function splitList(value: string) {
  return value.split(",").map((v) => v.trim()).filter(Boolean);
}
