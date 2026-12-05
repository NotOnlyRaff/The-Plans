import { useEffect, useId, useState } from "react";
import type { TaskDetail, TaskSummary } from "@the-plan/contracts";
import { announceMissionChange, missionRequest, mutateMission, versionConflict } from "./missionClient";
import { dependencyOptions, hierarchyNote, statusLabels as statuses } from "./missionProperties";
import { ConflictPanel } from "./ConflictPanel";

/**
 * Sprint 03.4.2 · prerequisites of a mission (task_dependencies, kind BLOCKED_BY). Each change is saved at once
 * through the existing API, which refuses self-dependencies and cycles; it does not touch the open draft.
 */
export function TaskDependencies({ task }: { task: TaskDetail }) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<{ query: string; tasks: TaskSummary[] }>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  // Sprint 03.4.3 · each change carries the dependencies token of this mission; a newer one opens the conflict panel.
  const [conflict, setConflict] = useState<{ token: string; send: (token: string) => Promise<unknown>; success: string }>();
  const locked = busy || !!task.deletedAt;
  const term = query.trim();
  const heading = useId();

  useEffect(() => {
    if (term.length < 2) return;
    const request = new AbortController();
    const timer = window.setTimeout(() => {
      missionRequest<TaskSummary[]>(`/tasks?q=${encodeURIComponent(term)}&limit=20`, { signal: request.signal })
        .then((tasks) => setResults({ query: term, tasks }), (reason: unknown) => {
          if (!request.signal.aborted) setError(reason instanceof Error ? reason.message : "Ricerca non riuscita.");
        });
    }, 250);
    return () => { window.clearTimeout(timer); request.abort(); };
  }, [term]);

  async function attempt(send: (token: string) => Promise<unknown>, token: string, success: string) {
    setBusy(true); setError(""); setMessage("");
    try { await send(token); setConflict(undefined); setMessage(success); }
    catch (reason) {
      if (versionConflict(reason)) setConflict({ token: String(reason.details.current), send, success });
      else setError(reason instanceof Error ? reason.message : "Operazione non riuscita.");
    }
    finally { setBusy(false); }
  }

  function change(path: string, method: "PUT" | "DELETE", success: string) {
    const send = (token: string) => mutateMission(`${path}?for=${encodeURIComponent(task.id)}&token=${encodeURIComponent(token)}`, method);
    return attempt(send, task.dependenciesToken, success);
  }

  const options = results && results.query === term && term.length >= 2 ? dependencyOptions(results.tasks, task) : undefined;
  return <section className="architect-dependencies" aria-labelledby={heading}>
    <h2 id={heading}>Prerequisiti</h2>

    {conflict && <ConflictPanel title="Le dipendenze sono cambiate mentre le modificavi" busy={busy}
      overwriteLabel="Applica comunque la mia modifica" discardLabel="Lascia stare e carica le dipendenze attuali"
      onOverwrite={() => void attempt(conflict.send, conflict.token, conflict.success)}
      onDiscard={() => { setConflict(undefined); announceMissionChange(); }} onContinue={() => setConflict(undefined)}>
      <p>Un'altra scheda o un'altra vista ha aggiunto o tolto un prerequisito di questa missione. La tua modifica non è stata salvata: scegli se applicarla sopra lo stato attuale (i controlli su cicli e gerarchia vengono ripetuti) o rinunciare.</p>
    </ConflictPanel>}
    {task.blocking.length === 0 ? <p>Nessun prerequisito.</p> : <ul>{task.blocking.map((item) => <li key={item.id}>
      <a href={`#/task/${item.id}`}>{item.title}</a><span>{statuses[item.status]}{item.deletedAt ? " · nel cestino" : ""}</span>
      {hierarchyNote(item.hierarchy) && <em>{hierarchyNote(item.hierarchy)}</em>}
      <button type="button" disabled={locked} aria-label={`Rimuovi il prerequisito ${item.title}`}
        onClick={() => void change(`/tasks/${task.id}/dependencies/${item.id}`, "DELETE", `Prerequisito «${item.title}» rimosso.`)}>Rimuovi</button>
    </li>)}</ul>}
    {task.dependents.length > 0 && <details className="architect-disclosure">
      <summary>Missioni che dipendono da questa · {task.dependents.length}</summary><ul>{task.dependents.map((item) => <li key={item.id}>
      <a href={`#/task/${item.id}`}>{item.title}</a><span>{statuses[item.status]}{item.deletedAt ? " · nel cestino" : ""}</span>
      {hierarchyNote(item.hierarchy) && <em>{hierarchyNote(item.hierarchy)}</em>}
      <button type="button" disabled={locked || !!item.deletedAt} aria-label={`Scollega ${item.title}`}
        onClick={() => void change(`/tasks/${item.id}/dependencies/${task.id}`, "DELETE", `«${item.title}» non dipende più da questa missione.`)}>Scollega</button>
    </li>)}</ul></details>}
    {!task.deletedAt && <details className="architect-disclosure">
      <summary>Aggiungi prerequisito</summary>
      <label>Cerca per titolo<input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Almeno 2 caratteri" /></label>
      {options && (options.length === 0 ? <p>Nessuna missione trovata.</p> : <ul aria-label="Risultati per i prerequisiti">{options.map(({ task: item, reason }) => <li key={item.id}>
        <span>{item.title}{item.parentId ? " · sottotask" : ""} · {statuses[item.status]}</span>
        {reason ? <em>{reason}</em> : <button type="button" disabled={locked}
          onClick={() => void change(`/tasks/${task.id}/dependencies/${item.id}`, "PUT", `«${item.title}» aggiunto come prerequisito.`)}>Aggiungi come prerequisito</button>}
      </li>)}</ul>)}
      <small>Il collegamento si salva subito.</small>
    </details>}
    {error && <p role="alert">{error}</p>}{message && <p role="status">{message}</p>}
  </section>;
}
