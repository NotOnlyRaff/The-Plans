import { useEffect, useRef, useState, type CSSProperties } from "react";
import { leaveEditor, useDraftForm } from "./draftGuard";
import { announceMissionChange, mutateMission, readPages, usePagedMissions, versionConflict } from "./missionClient";
import { ConflictPanel } from "./ConflictPanel";
import { changedFields, type FieldReaders } from "./conflict";
import { ProjectionLink } from "./ProjectionLink";
import { describeDeadline, statusLabels } from "./missionProperties";
import "./architect.css";
import "./mission-experience.css";

export interface MissionBranch {
  id: string;
  parentId: string | null;
  title: string;
  status: "TODO" | "IN_PROGRESS" | "WAITING" | "BLOCKED" | "COMPLETED" | "CANCELLED";
  priority: "CRITICAL" | "HIGH" | "MEDIUM" | "LOW";
  sortOrder: number;
  depth: number;
  nextScheduledDate?: string | null;
  plannedSessionCount?: number;
  dueOn?: string | null;
  dueAt?: string | null;
  overdue?: boolean;
  childCount?: number;
  completedChildren?: number;
  /** Sprint 03.4.3 · version shown in the tree, sent back with every inline change. */
  version?: number;
}

type Change = (version: number | undefined) => Promise<unknown>;
const treeFields: FieldReaders<Pick<MissionBranch, "title" | "status" | "priority" | "sortOrder" | "parentId">> = {
  Titolo: (row) => row.title, Stato: (row) => row.status, "Priorità": (row) => row.priority, Ordine: (row) => row.sortOrder, Genitore: (row) => row.parentId,
};

const priorityLabels = { CRITICAL: "Critica", HIGH: "Alta", MEDIUM: "Media", LOW: "Bassa" } as const;

export function MissionTree({ rootId, tasks, areaId, compact = false, viewKey }: {
  rootId?: string;
  tasks?: readonly (Omit<MissionBranch, "depth"> & { areaId?: string | null })[];
  areaId?: string | null;
  compact?: boolean;
  viewKey?: string;
}) {
  const { data, error, loading } = usePagedMissions<MissionBranch>(rootId ? `/tasks/${rootId}/tree` : null);
  const treeRef = useRef<HTMLElement>(null);
  const storageKey = `the-plan.mission-tree.${rootId ?? areaId ?? "global"}`;
  const [closed, setClosed] = useState<Set<string>>(() => {
    try { return new Set(JSON.parse(sessionStorage.getItem(storageKey) ?? "[]") as string[]); }
    catch { return new Set(); }
  });
  const [adding, setAdding] = useState<string>();
  const [title, setTitle] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [completing, setCompleting] = useState<string>();
  const [candidates, setCandidates] = useState<MissionBranch[]>([]);
  const limitsKey = `${storageKey}.visible.${viewKey ?? "default"}`;
  const [limits, setLimits] = useState<Record<string, number>>(() => {
    try { return JSON.parse(sessionStorage.getItem(limitsKey) ?? "{}") as Record<string, number> ?? {}; }
    catch { return {}; }
  });
  const [menu, setMenu] = useState<string>();
  const [selectedCompletion, setSelectedCompletion] = useState<Set<string>>(() => new Set());
  // Sprint 03.4.3 · an inline change refused for a newer version waits here until the user chooses.
  const [conflict, setConflict] = useState<{ row: MissionBranch; current?: MissionBranch; send: Change }>();
  useEffect(() => {
    try { sessionStorage.setItem(storageKey, JSON.stringify([...closed])); }
    catch { /* The tree stays usable when storage is disabled. */ }
  }, [storageKey, closed]);
  useEffect(() => {
    if (!compact) return;
    try { sessionStorage.setItem(limitsKey, JSON.stringify(limits)); }
    catch { /* Optional reading position. */ }
  }, [compact, limitsKey, limits]);
  const rows: MissionBranch[] = tasks ? tasks.map((task) => ({ ...task, depth: 0 })) : data ?? [];
  const taskAreas = new Map(tasks?.map((task) => [task.id, task.areaId]));
  const ids = new Set(rows.map((row) => row.id));
  const roots = rows.filter((row) => !row.parentId || !ids.has(row.parentId));
  const byParent = new Map<string, MissionBranch[]>();
  for (const row of rows) {
    if (!row.parentId) continue;
    const siblings = byParent.get(row.parentId) ?? [];
    siblings.push(row);
    byParent.set(row.parentId, siblings);
  }
  for (const siblings of byParent.values()) siblings.sort((a, b) => a.sortOrder - b.sortOrder || a.title.localeCompare(b.title));

  function descendantsOf(id: string) {
    const found = new Set([id]);
    const queue = [id];
    for (let index = 0; index < queue.length; index += 1) {
      for (const child of byParent.get(queue[index]!) ?? []) {
        if (found.has(child.id)) continue;
        found.add(child.id); queue.push(child.id);
      }
    }
    return found;
  }

  async function change(action: () => Promise<unknown>) {
    setBusy(true); setMessage("");
    try { await action(); return true; }
    catch (reason) { setMessage(reason instanceof Error ? reason.message : "Operazione non riuscita."); return false; }
    finally { setBusy(false); }
  }

  /** Sends an inline change with the version shown in the tree; a newer stored version opens the conflict panel. */
  function guarded(row: MissionBranch, send: Change) {
    return change(async () => {
      try { await send(row.version); setConflict(undefined); }
      catch (reason) {
        if (!versionConflict(reason)) throw reason;
        setConflict({ row, current: reason.details.current as MissionBranch | undefined, send });
        throw new Error(`«${row.title}» è stata modificata altrove: la modifica non è stata salvata.`, { cause: reason });
      }
    });
  }

  const draft = useDraftForm(async () => {
    const parent = rows.find((row) => row.id === adding);
    const name = title.trim();
    if (!name || !parent) return false;
    return change(async () => {
      await mutateMission("/tasks", "POST", { title: name, parentId: parent.id, areaId: areaId ?? taskAreas.get(parent.id) ?? null });
      setTitle("");
      setClosed((old) => { const next = new Set(old); next.delete(parent.id); return next; });
    });
  });

  function startAdding(id?: string) {
    const open = () => { setAdding(id); setTitle(""); };
    const form = treeRef.current?.querySelector(".mission-tree__inline");
    if (form) void leaveEditor(open, form);
    else open();
  }

  const branchTasks = rootId && data ? data.filter((row) => row.id !== rootId && row.status !== "CANCELLED") : undefined;
  const branchDone = branchTasks?.filter((row) => row.status === "COMPLETED").length ?? 0;

  function render(row: MissionBranch, depth: number, ancestry: Set<string>): React.ReactNode {
    if (ancestry.has(row.id)) return null;
    const next = new Set(ancestry); next.add(row.id);
    const children = byParent.get(row.id) ?? [];
    const forbiddenParents = menu === row.id ? descendantsOf(row.id) : new Set<string>();
    const total = row.childCount ?? children.filter((child) => child.status !== "CANCELLED").length;
    const done = row.completedChildren ?? children.filter((child) => child.status === "COMPLETED").length;
    const expanded = !closed.has(row.id);
    const status = statusLabels[row.status];
    const add = <button type="button" className="mission-tree__add" onClick={() => {
      startAdding(row.id);
    }}>+ Sottotask</button>;
    const titleLink = <a href={`#/task/${row.id}`} className="mission-tree__title">{row.title}</a>;
    const projectionLink = <ProjectionLink id={row.id} title={row.title} />;
    return <li key={row.id} className="mission-tree__branch" data-depth={depth} data-completed={row.status === "COMPLETED"}>
      <div className="mission-tree__row" style={{ "--level": Math.min(depth, 7) } as CSSProperties}>
        {children.length ? <button type="button" className="mission-tree__expand" aria-label={`${expanded ? "Richiudi" : "Espandi"} ${row.title}`} aria-expanded={expanded} onClick={(event) => void leaveEditor(() => setClosed((old) => {
          const nextSet = new Set(old); if (expanded) nextSet.add(row.id); else nextSet.delete(row.id); return nextSet;
        }), event.currentTarget.closest("li")!)}>{expanded ? "⌄" : "›"}</button> : <span className="mission-tree__stem" aria-hidden="true">·</span>}
        <button type="button" className="mission-tree__complete" disabled={busy} aria-label={`${row.status === "COMPLETED" ? "Riapri" : "Completa"} ${row.title}`} onClick={() => {
          if (row.status === "COMPLETED") void guarded(row, (version) => mutateMission(`/tasks/${row.id}`, "PATCH", { status: "TODO", version }));
          else void change(async () => {
            const branch = await readPages<MissionBranch>(`/tasks/${row.id}/tree`);
            const active = branch.filter((item) => item.id !== row.id && item.status !== "CANCELLED" && item.status !== "COMPLETED");
            if (!active.length) {
              try { await mutateMission(`/tasks/${row.id}/complete`, "POST", { descendantIds: [], version: row.version }); }
              catch (reason) {
                if (!versionConflict(reason)) throw reason;
                setConflict({ row, current: reason.details.current as MissionBranch | undefined, send: (version) => mutateMission(`/tasks/${row.id}/complete`, "POST", { descendantIds: [], version }) });
                throw new Error(`«${row.title}» è stata modificata altrove: non è stata completata.`, { cause: reason });
              }
              return;
            }
            setCandidates(active);
            setCompleting(row.id);
            setSelectedCompletion(new Set());
          });
        }}>{row.status === "COMPLETED" ? "✓" : "○"}</button>
        {compact ? <div className="mission-tree__body">
          {titleLink}
          <div className="mission-tree__meta">
            {row.id === rootId && <span className="mission-tree__kind">Missione principale</span>}
            {row.parentId && depth === 0 && row.id !== rootId && <span className="mission-tree__kind">Sottotask</span>}
            {depth > 0 && <span className="mission-tree__level">Livello {depth + 1}</span>}
            <span className="mission-tree__state">{status}</span>
            <span className="mission-tree__priority" data-priority={row.priority}>{priorityLabels[row.priority]}</span>
            {(row.dueOn || row.dueAt) && <time dateTime={row.dueOn ?? row.dueAt ?? undefined} data-overdue={row.overdue}>
              {row.overdue ? "Scaduta" : "Scade"} · {describeDeadline({ dueOn: row.dueOn ?? null, dueAt: row.dueAt ?? null })}
            </time>}
            {row.nextScheduledDate && <a href={`#/calendar?task=${row.id}&date=${row.nextScheduledDate}`}>Prossima · {new Date(row.nextScheduledDate+"T12:00Z").toLocaleDateString("it-IT")} {(row.plannedSessionCount??0)>1 ? `(+${row.plannedSessionCount!-1})` : ""}</a>}
            {total > 0 && <span className="mission-tree__progress">{done}/{total} figli</span>}
          </div>
        </div> : <>
          {titleLink}
          {projectionLink}
          <span className="mission-tree__meta"><span className="mission-tree__level">Livello {depth + 1} · </span>{priorityLabels[row.priority]} · {statusLabels[row.status]}{total ? ` · ${done}/${total} figli` : ""}</span>
        </>}
        {(!compact || row.id === rootId) && add}
        <details className="mission-tree__more" open={menu === row.id} onToggle={(event) => {
          if (event.currentTarget.open) setMenu(row.id);
          else setMenu((current) => current === row.id ? undefined : current);
        }}><summary aria-label={`Altre azioni per ${row.title}`}>⋯</summary>
          {compact && <div className="mission-tree__actions">
            {row.id !== rootId && add}
            <a href={`#/task/${row.id}`}>Modifica missione</a>
            {projectionLink}
            <a href={`#/calendar?task=${row.id}`}>Pianifica nel calendario</a>
          </div>}
          <label>Priorità<select value={row.priority} disabled={busy} onChange={(event) => { const priority = event.target.value; void guarded(row, (version) => mutateMission(`/tasks/${row.id}`, "PATCH", { priority, version })); }}>
            <option value="CRITICAL">Critica</option><option value="HIGH">Alta</option><option value="MEDIUM">Media</option><option value="LOW">Bassa</option>
          </select></label>
          <label>Sposta sotto<select key={`${row.id}:${row.parentId ?? "root"}`} value={row.parentId ?? ""} disabled={busy} onChange={(event) => { const parentId = event.target.value || null; void guarded(row, (version) => mutateMission(`/tasks/${row.id}`, "PATCH", { parentId, version })); }}>
            <option value="">Nessun genitore</option>
            {row.parentId && !ids.has(row.parentId) && <option value={row.parentId}>Genitore fuori da questa vista</option>}
            {menu === row.id && rows.filter((candidate) => !forbiddenParents.has(candidate.id)).map((candidate) => <option key={candidate.id} value={candidate.id}>{candidate.title}</option>)}
          </select></label>
          {!compact && <><small>Area e progetto restano invariati.</small>
            <a href={`#/task/${row.id}`}>Gestisci eliminazione e ripristino →</a></>}
        </details>
      </div>
      {completing === row.id && <div className="mission-tree__completion" role="group" aria-label={`Completa ${row.title}`}>
        <strong>Completa «{row.title}»</strong>
        <p>La missione può essere completata da sola. Seleziona eventuali discendenti da completare insieme; gli altri restano invariati.</p>
        <div className="mission-tree__completion-list">{candidates.map((entry) => <label key={entry.id}><input type="checkbox" checked={selectedCompletion.has(entry.id)} onChange={(event) => setSelectedCompletion((current) => { const next = new Set(current); if (event.target.checked) next.add(entry.id); else next.delete(entry.id); return next; })} />{entry.title}</label>)}</div>
        <div className="mission-tree__completion-actions">
          <button type="button" disabled={busy} onClick={() => void guarded(row, (version) => mutateMission(`/tasks/${row.id}/complete`, "POST", { descendantIds: [], version })).then((ok) => { if (ok) setCompleting(undefined); })}>Solo la missione</button>
          <button type="button" disabled={busy || selectedCompletion.size === 0} onClick={() => { const descendantIds = [...selectedCompletion]; void guarded(row, (version) => mutateMission(`/tasks/${row.id}/complete`, "POST", { descendantIds, version })).then((ok) => { if (ok) setCompleting(undefined); }); }}>Missione e {selectedCompletion.size} selezionati</button>
          <button type="button" onClick={() => setCompleting(undefined)}>Annulla</button>
        </div>
      </div>}
      {adding === row.id && <form className="mission-tree__inline" style={{ "--level": Math.min(depth + 1, 7) } as CSSProperties} {...draft} onKeyDown={(event) => { if (event.key === "Escape") { event.preventDefault(); startAdding(); } }}>
        <label>Nuovo sottotask<input autoFocus value={title} onChange={(event) => setTitle(event.target.value)} required /></label>
        <button disabled={busy}>Aggiungi</button><button type="button" onClick={() => startAdding()}>Annulla</button>
      </form>}
      {expanded && children.length > 0 && <ul>{renderPage(children, row.id, depth + 1, next)}</ul>}
    </li>;
  }

  function renderPage(items: MissionBranch[], key: string, depth: number, ancestry: Set<string>) {
    const limit = limits[key] ?? 50;
    return <>{items.slice(0, limit).map((child) => render(child, depth, ancestry))}
      {items.length > limit && <li><button type="button" onClick={() => setLimits((prior) => ({ ...prior, [key]: limit + 50 }))}>
        Mostra altre missioni ({items.length - limit} rimanenti)
      </button></li>}</>;
  }

  return <section ref={treeRef} className={compact ? "mission-tree mission-tree--compact" : "mission-tree"} aria-label="Gerarchia della missione">
    {rootId && loading && <p role="status">Caricamento gerarchia…</p>}
    {error && <p role="alert">{error}</p>}
    {message && <p role="alert">{message}</p>}
    {conflict && <ConflictPanel title={`«${conflict.row.title}» è cambiata mentre la modificavi`} busy={busy}
      fields={conflict.current ? changedFields(conflict.row, conflict.current, treeFields) : undefined}
      overwriteLabel="Applica comunque la mia modifica" discardLabel="Lascia stare e carica la versione attuale"
      onOverwrite={conflict.current ? () => { const { send, current } = conflict; void change(async () => { await send(current!.version); setConflict(undefined); setMessage(""); }); } : undefined}
      onDiscard={() => { setConflict(undefined); setMessage(""); announceMissionChange(); }} onContinue={() => setConflict(undefined)} />}
    {compact && branchTasks && branchTasks.length > 0 && <div className="mission-tree__branch-progress">
      <span>Progresso del ramo <strong>{branchDone}/{branchTasks.length} completati</strong></span>
      <progress aria-label="Sottotask del ramo completati" value={branchDone} max={branchTasks.length} />
    </div>}
    {roots.length > 0 && <ul>{renderPage(roots, "roots", 0, new Set())}</ul>}
  </section>;
}
