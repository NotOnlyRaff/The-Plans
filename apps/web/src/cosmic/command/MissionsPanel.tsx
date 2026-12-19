import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type MouseEvent, type ReactNode } from "react";
import type { FocusBranch, FocusMission, FocusStep, TaskPriority, TaskStatus, TaskSummary } from "@the-plan/contracts";
import { ChevronRight, CircleDashed, Ellipsis, Plus, Repeat, Search, X } from "lucide-react";
import { InlineChildComposer, InlinePriorityPill, InlineStatusPill, ParentCompletePrompt } from "../../missions/MissionInlineControls";
import { isTaskActive, MISSION_PRIORITY_LABELS } from "../../missions/missionHierarchy";
import { missionRequest, mutateMission, readPages, RequestError, useMissionData } from "../../missions/missionClient";
import { savedLabel } from "../../savings/format";
import { focusSavings, focusStep, mainMissions, openSteps, priorityLevel, reasonLabel, scopeLabel, shortDay, stateLabel, worldMeta, worldsLabel } from "../../missions/focusLabels";
import { useFocusList, useRomeToday } from "../../missions/useFocus";
import { QuickMission } from "./QuickMission";
import { loadPanelView, savePanelView } from "./missionsPanelView";
import "./missions-panel.css";

/** Il Dossier appena chiuso: il pannello rimette il fuoco sulla riga da cui era partito. */
export type PanelReturn = { taskId: string; tick: number };

type OpenMission = (taskId: string, occurrenceKey?: string) => void;
const pageStep = 20;

function Priority({ value }: { value: TaskPriority }) {
  return (
    <span className="mp-priority" data-priority={value}>
      <svg width="15" height="11" aria-hidden="true">
        {[0, 1, 2, 3].map((bar) => <rect key={bar} x={bar * 4} y={8 - bar * 2.6} width="3" height={3 + bar * 2.6} rx="1" fill="currentColor" opacity={bar < priorityLevel[value] ? 1 : .22} />)}
      </svg>
      <span className="sr-only">Priorità </span>{MISSION_PRIORITY_LABELS[value]}
    </span>
  );
}

function MissionLink({ id, mark = id, className, occurrenceKey, onOpen, children }: { id: string; /** Distingue i passi di una seduta, che aprono tutti il Dossier della serie. */ mark?: string; className: string; occurrenceKey?: string; onOpen: OpenMission; children: ReactNode }) {
  function open(event: MouseEvent<HTMLAnchorElement>) {
    if (event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    onOpen(id, occurrenceKey);
  }
  return <a className={className} href={`#/task/${id}`} data-open-mission={mark} onClick={open}>{children}</a>;
}

type Row = { id: string; title: string; status: TaskStatus; priority: TaskPriority; version: number };
type Confirm = { id: string; title: string } & (
  | { kind: "branch"; version: number; descendantIds: string[] }
  | { kind: "session"; key: string; version: number; open: number });

export function MissionsPanel({ onOpenMission, returnTo }: { onOpenMission: OpenMission; returnTo?: PanelReturn | null }) {
  const [saved] = useState(loadPanelView);
  const [areaId, setAreaId] = useState<string | null>(saved.areaId);
  const [query, setQuery] = useState(saved.query);
  const [term, setTerm] = useState(saved.query.trim());
  const [limit, setLimit] = useState(saved.limit);
  const [openBranches, setOpenBranches] = useState<ReadonlySet<string>>(() => new Set(saved.open));
  /** Solo il ramo aperto adesso dalla persona si anima: mai quelli ricaricati o spostati da un aggiornamento. */
  const [justOpened, setJustOpened] = useState<string | null>(null);
  const [toolsFor, setToolsFor] = useState<string | null>(null);
  const [addingTo, setAddingTo] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<Confirm | null>(null);
  const [failure, setFailure] = useState<{ id: string; message: string; needsDetail: boolean } | null>(null);
  const [composerOpen, setComposerOpen] = useState(false);
  const [hasDraft, setHasDraft] = useState(false);
  const [recentId, setRecentId] = useState<string | null>(null);
  const [showId, setShowId] = useState<string | null>(null);
  const today = useRomeToday();
  const { data, error, loading, stale } = useFocusList({ areaId, q: term, limit, today, includeId: recentId });

  const rootRef = useRef<HTMLDivElement>(null);
  const summaryRef = useRef<HTMLHeadingElement>(null);
  const newButtonRef = useRef<HTMLButtonElement>(null);
  const composerId = useId();

  useEffect(() => {
    const timer = window.setTimeout(() => setTerm(query.trim()), 180);
    return () => window.clearTimeout(timer);
  }, [query]);

  // La vista (mondo, ricerca, rami, posizione) sopravvive alla chiusura del pannello e al ricaricamento della scheda.
  const scroll = useRef(saved.scroll);
  const view = useRef({ areaId, query, limit, open: [...openBranches] });
  useEffect(() => {
    view.current = { areaId, query, limit, open: [...openBranches] };
    savePanelView({ ...view.current, scroll: scroll.current });
  }, [areaId, query, limit, openBranches]);
  useEffect(() => {
    const body = rootRef.current?.closest<HTMLElement>(".cc-projection__body");
    if (!body) return;
    let timer: number | undefined;
    const remember = () => {
      scroll.current = body.scrollTop;
      window.clearTimeout(timer);
      timer = window.setTimeout(() => savePanelView({ ...view.current, scroll: scroll.current }), 150);
    };
    body.addEventListener("scroll", remember, { passive: true });
    return () => {
      body.removeEventListener("scroll", remember);
      window.clearTimeout(timer);
      savePanelView({ ...view.current, scroll: scroll.current });
    };
  }, []);
  const restored = useRef(saved.scroll === 0);
  useLayoutEffect(() => {
    if (restored.current || !data) return;
    const target = saved.scroll;
    const body = rootRef.current?.closest<HTMLElement>(".cc-projection__body");
    if (!body) return;
    // I rami riaperti arrivano dopo l'elenco: si riprova finché c'è spazio o finché la persona non scorre.
    let tries = 0;
    let timer: number | undefined;
    const stop = () => { restored.current = true; window.clearTimeout(timer); };
    const place = () => {
      body.scrollTop = target;
      if (Math.abs(body.scrollTop - target) < 2 || ++tries > 20) stop();
      else timer = window.setTimeout(place, 60);
    };
    place();
    for (const type of ["wheel", "touchstart", "keydown", "pointerdown"]) body.addEventListener(type, stop, { once: true, passive: true });
    return () => window.clearTimeout(timer);
  }, [data, saved.scroll]);

  // «Mostra nell'elenco»: la riga può arrivare solo dopo aver letto altre pagine.
  useEffect(() => {
    if (!showId) return;
    const link = rootRef.current?.querySelector<HTMLElement>(`[data-row="${showId}"] [data-open-mission]`);
    if (!link) return;
    link.focus({ preventScroll: true });
    link.scrollIntoView({ block: "center" });
    setShowId(null);
  }, [showId, data]);

  function resetList() {
    setLimit(pageStep);
    setRecentId(null);
    setToolsFor(null);
    setConfirm(null);
    setFailure(null);
    const body = rootRef.current?.closest(".cc-projection__body");
    if (body) body.scrollTop = 0;
  }
  function search(value: string) { setQuery(value); resetList(); }
  function showAll() { setAreaId(null); setQuery(""); setTerm(""); resetList(); }

  // Il fuoco segue la riga quando un aggiornamento la sposta; se la riga esce dall'elenco passa a quella rimasta al suo posto.
  const lastFocus = useRef<{ row: string; index: number; target: string } | null>(null);
  const rowsOf = () => [...rootRef.current?.querySelectorAll<HTMLElement>("[data-row]") ?? []];
  function rememberPlace(control: Element) {
    const row = control.closest<HTMLElement>("[data-row]");
    if (!row) { lastFocus.current = null; return; }
    const mission = control.getAttribute("data-open-mission");
    const toolId = control.getAttribute("data-tools");
    lastFocus.current = {
      row: row.dataset.row!, index: rowsOf().indexOf(row),
      target: mission ? `[data-open-mission="${mission}"]` : toolId ? `[data-tools="${toolId}"]` : control.classList.contains("mp-expand") ? ".mp-expand" : ".mp-check",
    };
  }
  const focusFallback = useCallback((index: number) => {
    const rows = [...rootRef.current?.querySelectorAll<HTMLElement>("[data-row]") ?? []];
    (rows[Math.min(index, rows.length - 1)]?.querySelector<HTMLElement>("[data-open-mission]") ?? summaryRef.current)?.focus({ preventScroll: rows.length === 0 });
  }, []);
  useLayoutEffect(() => {
    const last = lastFocus.current;
    if (!last || busy || document.activeElement !== document.body || rootRef.current?.closest("[inert]")) return;
    const row = rootRef.current?.querySelector<HTMLElement>(`[data-row="${last.row}"]`);
    const same = row?.querySelector<HTMLElement>(last.target);
    if (same) same.focus({ preventScroll: true });
    else if (row) row.querySelector<HTMLElement>("[data-open-mission]")?.focus({ preventScroll: true });
    else focusFallback(last.index);
  }, [data, busy, confirm, focusFallback]);

  // Ritorno dal Dossier: la riga (o il passo) di partenza, altrimenti un punto vicino che esiste ancora.
  const returned = useRef(0);
  useEffect(() => {
    if (!returnTo || returned.current === returnTo.tick) return;
    returned.current = returnTo.tick;
    const frame = requestAnimationFrame(() => {
      const last = lastFocus.current;
      const link = (last && rootRef.current?.querySelector<HTMLElement>(`[data-row="${last.row}"] ${last.target}`))
        ?? rootRef.current?.querySelector<HTMLElement>(`[data-open-mission="${returnTo.taskId}"]`);
      if (!link) { focusFallback(last?.index ?? 0); return; }
      link.focus({ preventScroll: true });
      link.scrollIntoView({ block: "nearest" });
    });
    return () => cancelAnimationFrame(frame);
  }, [returnTo, focusFallback]);

  async function act(id: string, run: () => Promise<unknown>, fallback: string) {
    if (busy) return;
    setBusy(id);
    setFailure(null);
    try { await run(); } catch (reason) {
      setFailure({
        id, message: reason instanceof Error ? reason.message : fallback,
        needsDetail: reason instanceof RequestError && reason.status === 409 && reason.details.code === "OPEN_DEPENDENCIES",
      });
      // Una versione superata altrove: si rilegge l'elenco, così il prossimo tentativo parte dal dato vero.
      if (reason instanceof RequestError && reason.status === 409) window.dispatchEvent(new Event("the-plan:data-change"));
    } finally { setBusy(null); }
  }

  const patch = (row: Row, change: { status?: TaskStatus; priority?: TaskPriority }) =>
    act(row.id, () => mutateMission(`/tasks/${row.id}`, "PATCH", { ...change, version: row.version }), "Aggiornamento non riuscito.");

  function toggle(row: Row) {
    if (row.status === "COMPLETED") { void patch(row, { status: "TODO" }); return; }
    void act(row.id, async () => {
      const branch = await readPages<{ id: string; status: TaskStatus }>(`/tasks/${row.id}/tree`);
      const descendantIds = branch.filter((item) => item.id !== row.id && isTaskActive(item.status)).map((item) => item.id);
      if (descendantIds.length) { setConfirm({ kind: "branch", id: row.id, title: row.title, version: row.version, descendantIds }); return; }
      await mutateMission(`/tasks/${row.id}/complete`, "POST", { descendantIds: [], version: row.version });
    }, "Completamento non riuscito.");
  }

  function completeBranch(withSteps: boolean) {
    if (confirm?.kind !== "branch") return;
    const { id, version, descendantIds } = confirm;
    void act(id, () => mutateMission(`/tasks/${id}/complete`, "POST", { descendantIds: withSteps ? descendantIds : [], version }), "Completamento non riuscito.")
      .then(() => setConfirm(null));
  }

  const closeSession = (id: string, key: string, version: number) =>
    mutateMission(`/tasks/${id}/occurrences/${encodeURIComponent(key)}`, "PATCH", { status: "completed", expectedVersion: version });

  /** La spunta di una serie conclude la seduta di oggi: mai l'intera serie. */
  function completeSession(mission: FocusMission) {
    void act(mission.id, async () => {
      const branch = await missionRequest<FocusBranch>(`/missions/focus/${mission.id}/steps?asOf=${today}`);
      if (!branch.session) throw new Error("Oggi non c'è una seduta da concludere.");
      const open = branch.steps.filter((step) => step.status !== "COMPLETED").length;
      if (open) { setConfirm({ kind: "session", id: mission.id, title: mission.title, key: branch.session.key, version: branch.session.version, open }); return; }
      await closeSession(mission.id, branch.session.key, branch.session.version);
    }, "La seduta non è stata conclusa.");
  }

  const toggleSessionStep = (rootId: string, session: NonNullable<FocusBranch["session"]>, step: FocusStep) =>
    act(step.id, () => mutateMission(`/tasks/${rootId}/occurrences/${encodeURIComponent(session.key)}/steps/${step.id}`, "PATCH", {
      completed: step.status !== "COMPLETED", expectedVersion: session.version,
    }), "Aggiornamento del passo non riuscito.");

  function addStep(parentId: string, title: string) {
    void act(parentId, async () => {
      const parent = await missionRequest<TaskSummary>(`/tasks/${parentId}`);
      await mutateMission("/tasks", "POST", { title, parentId, areaId: parent.areaId, ...(parent.projectId ? { projectId: parent.projectId } : {}) });
      setAddingTo(null);
    }, "Il passo non è stato aggiunto.");
  }

  function setBranch(id: string, open: boolean) {
    setJustOpened(open ? id : null);
    setOpenBranches((previous) => {
      const next = new Set(previous);
      if (open) next.add(id); else next.delete(id);
      return next;
    });
  }

  function tools(row: Row, rootId: string) {
    const open = toolsFor === row.id;
    return {
      button: (
        <button type="button" className="mp-more" data-tools={row.id} aria-expanded={open} aria-label={`Azioni rapide per ${row.title}`} title="Azioni rapide"
          onClick={() => { setToolsFor(open ? null : row.id); setAddingTo(null); }}>
          <Ellipsis size={17} aria-hidden="true" />
        </button>
      ),
      strip: open && (
        <div className="mp-tools" role="group" aria-label={`Azioni rapide per ${row.title}`}>
          <InlineStatusPill status={row.status} taskTitle={row.title} disabled={busy !== null} compact onChange={(status) => void patch(row, { status })} />
          <InlinePriorityPill priority={row.priority} taskTitle={row.title} disabled={busy !== null} compact onChange={(priority) => void patch(row, { priority })} />
          <button type="button" className="mp-text" aria-expanded={addingTo === row.id} onClick={() => { setAddingTo(addingTo === row.id ? null : row.id); setBranch(rootId, true); }}>
            <Plus size={14} aria-hidden="true" /> Passo
          </button>
        </div>
      ),
      extra: (
        <>
          {addingTo === row.id && (
            <InlineChildComposer parentTitle={row.title} busy={busy === row.id} compact onSubmit={(title) => addStep(row.id, title)} onCancel={() => setAddingTo(null)} />
          )}
          {failure?.id === row.id && (
            <div className="cc-mission__row-error" role="alert"><span>{failure.message}</span>
              {failure.needsDetail && <button type="button" onClick={() => onOpenMission(row.id)}>Apri</button>}</div>
          )}
          {confirm?.id === row.id && confirm.kind === "branch" && (
            <ParentCompletePrompt taskTitle={row.title} activeCount={confirm.descendantIds.length} busy={busy !== null} compact
              onCompleteParentOnly={() => completeBranch(false)} onCompleteWithChildren={() => completeBranch(true)} onCancel={() => setConfirm(null)} />
          )}
          {confirm?.id === row.id && confirm.kind === "session" && (
            <div className="mp-confirm" role="alertdialog" aria-label={`Concludere la seduta di ${row.title}?`}>
              <p>{confirm.open === 1 ? "Resta un passo aperto" : `Restano ${confirm.open} passi aperti`} nella seduta di oggi. La serie continua comunque.</p>
              <button type="button" autoFocus className="mp-primary" disabled={busy !== null}
                onClick={() => void act(confirm.id, () => closeSession(confirm.id, confirm.key, confirm.version), "La seduta non è stata conclusa.").then(() => setConfirm(null))}>Concludi la seduta</button>
              <button type="button" className="mp-text" onClick={() => setConfirm(null)}>Annulla</button>
            </div>
          )}
        </>
      ),
    };
  }

  function renderMission(mission: FocusMission) {
    const { lead, progress } = mission;
    const step = focusStep(mission);
    const savings = focusSavings(mission);
    const open = openBranches.has(mission.id);
    const state = stateLabel(lead.status, lead.inProgress);
    const session = progress?.of === "session" || lead.reason.kind === "session-today" || lead.reason.kind === "rescheduled-today";
    const key = !lead.isStep ? lead.reason.occurrenceKey : undefined;
    const done = mission.status === "COMPLETED";
    const controls = tools(mission, mission.id);
    const extraMatches = mission.matches.filter((match) => match.taskId !== mission.id && match.taskId !== step?.id);
    return (
      <li key={mission.id} className="mp-item" data-row={mission.id} data-recent={recentId === mission.id || undefined}>
        <div className="mp-row">
          {mission.stepCount > 0 ? (
            <button type="button" className="mp-expand" aria-expanded={open} aria-label={`${open ? "Richiudi" : "Mostra"} i passi di ${mission.title}`} onClick={() => setBranch(mission.id, !open)}>
              <ChevronRight size={16} aria-hidden="true" />
            </button>
          ) : <span />}
          {mission.isSeries && !session ? (
            <span className="mp-series" title="Serie senza seduta oggi"><Repeat size={15} aria-hidden="true" /><span className="sr-only">Serie</span></span>
          ) : (
            <button type="button" className="cc-mission__check mp-check" aria-pressed={done} disabled={busy !== null}
              aria-label={mission.isSeries ? `Concludi la seduta di oggi di ${mission.title}` : `${done ? "Riapri" : "Completa"} ${mission.title}`}
              onClick={() => mission.isSeries ? completeSession(mission) : toggle(mission)}>{done ? "✓" : ""}</button>
          )}
          <MissionLink id={mission.id} className="cc-mission__task-title mp-title" occurrenceKey={key} onOpen={onOpenMission}>{mission.title}</MissionLink>
          <span className="mp-world">
            {mission.areaIds.map((id) => <i key={id} style={{ background: worldMeta[id]?.accent }} aria-hidden="true" />)}
            {worldsLabel(mission.areaIds)}{mission.contextOnly && " · contesto"}
          </span>
          {controls.button}
          <p className="mp-why">
            <span data-kind={lead.reason.kind}>{reasonLabel(lead.reason, data?.today)}</span>
            {step && <>{lead.isStep ? ": " : " · prossimo passo: "}
              <MissionLink id={session && !lead.isStep ? mission.id : step.id} mark={step.id} className="mp-step-link" occurrenceKey={session ? key : undefined} onOpen={onOpenMission}>{step.title}</MissionLink></>}
            {lead.path.length > 0 && <span className="mp-path"> in {lead.path.map((item) => item.title).join(" › ")}</span>}
          </p>
          <p className="mp-meta">
            <Priority value={lead.priority} />
            {state && <span className="mp-state" data-state={state}><CircleDashed size={13} aria-hidden="true" />{state}</span>}
            {savings && <span className="mp-progress mp-savings"><i style={{ "--done": `${Math.min(100, savings.percent)}%` } as CSSProperties} aria-hidden="true" /><span className="sr-only">Messi da parte </span>{savedLabel(savings)}</span>}
            {progress && <span className="mp-progress"><i style={{ "--done": `${100 * progress.done / progress.total}%` } as CSSProperties} aria-hidden="true" />{progress.done}/{progress.total} {progress.of === "session" ? "nella seduta" : "passi"}</span>}
          </p>
          {extraMatches.length > 0 && (
            <p className="mp-why">Trovato anche: {extraMatches.slice(0, 3).map((match, index) => (
              <span key={match.taskId}>{index > 0 && ", "}<MissionLink id={match.taskId} className="mp-step-link" onOpen={onOpenMission}>{match.title}</MissionLink></span>))}
              {extraMatches.length > 3 && ` e altri ${extraMatches.length - 3}`}</p>
          )}
        </div>
        {controls.strip}
        {controls.extra}
        {open && mission.stepCount > 0 && (
          <BranchSteps rootId={mission.id} title={mission.title} today={today} animate={justOpened === mission.id}>
            {(branch) => branch.steps.map((entry) => renderStep(entry, branch, lead.isStep ? lead.taskId : mission.nextStep?.taskId, mission))}
          </BranchSteps>
        )}
      </li>
    );
  }

  function renderStep(step: FocusStep, branch: FocusBranch, leadId: string | undefined, mission: FocusMission) {
    const done = step.status === "COMPLETED";
    const own = branch.of === "steps" && !step.isSeries;
    const controls = own ? tools(step, mission.id) : null;
    const state = done ? null : stateLabel(step.status, step.status === "IN_PROGRESS");
    const dated = step.reason.kind !== "undated";
    return (
      <li key={step.id} className="mp-step" data-done={done || undefined} data-lead={step.id === leadId || undefined} style={{ "--depth": Math.min(step.depth, 4) - 1 } as CSSProperties}>
        <div className="mp-step__row">
          {branch.of === "template" || step.isSeries ? <span className="mp-series">{step.isSeries ? <Repeat size={14} aria-label="Serie" /> : <i aria-hidden="true" />}</span> : (
            <button type="button" className="cc-mission__check mp-check" data-done={done || undefined} aria-pressed={done} disabled={busy !== null}
              aria-label={`${done ? "Riapri" : "Completa"} ${step.title}`}
              onClick={() => branch.session ? void toggleSessionStep(branch.id, branch.session, step) : toggle(step)}>{done ? "✓" : ""}</button>
          )}
          <MissionLink id={branch.session ? branch.id : step.id} mark={step.id} className="mp-step__title" occurrenceKey={branch.session?.key} onOpen={onOpenMission}>{step.title}</MissionLink>
          <span className="mp-step__meta">
            {done ? "Completato" : branch.of !== "steps" ? null : <>
              {dated && <span data-kind={step.reason.kind}>{reasonLabel(step.reason, data?.today)}</span>}
              {state && <span className="mp-state" data-state={state}>{state}</span>}
              <Priority value={step.priority} /></>}
          </span>
          {controls?.button}
        </div>
        {controls?.strip}
        {controls ? controls.extra : failure?.id === step.id && <div className="cc-mission__row-error" role="alert"><span>{failure.message}</span></div>}
      </li>
    );
  }

  const todayRows = data?.items.filter((item) => item.band === "today") ?? [];
  const otherRows = data?.items.filter((item) => item.band === "other") ?? [];
  const remaining = data ? Math.max(0, data.counts.main - data.items.length) : 0;
  const scope = data?.scope ?? { areaId, q: term };
  const filtered = areaId !== null || Boolean(query.trim());
  const createArea = areaId === "none" ? null : areaId;

  return (
    <div className="cc-mission mp" ref={rootRef}
      onFocusCapture={(event) => rememberPlace(event.target)}
      // Non tutti i browser danno il fuoco a un link o a un pulsante toccato.
      onClickCapture={(event) => { const control = (event.target as Element).closest("a,button"); if (control) rememberPlace(control); }}
      onPointerDownCapture={(event) => { if (!(event.target as Element).closest("a,button,input,select")) lastFocus.current = null; }}>
      <header className="cc-mission__head">
        <div className="mp-summary">
          <h3 ref={summaryRef} tabIndex={-1} className="cc-mission__heading">
            {data ? scope.q ? `${mainMissions(data.counts.main)} ${data.counts.main === 1 ? "trovata" : "trovate"}` : mainMissions(data.counts.main) : "Missioni principali"}
          </h3>
          {data && <span>{openSteps(data.counts.openSteps)} {scopeLabel(scope.areaId)}</span>}
        </div>
        <div className="cc-mission__toolbar">
          <div className="cc-mission__search">
            <Search size={15} strokeWidth={1.7} className="cc-mission__search-icon" aria-hidden="true" />
            <input type="search" value={query} aria-label="Cerca missione o passo" placeholder="Cerca missione o passo…" maxLength={200}
              onChange={(event) => search(event.target.value)}
              onKeyDown={(event) => {
                if (event.key !== "Escape" || !query) return;
                event.preventDefault();
                event.stopPropagation();
                search("");
              }} />
            {query && <button type="button" className="cc-mission__search-clear" aria-label="Pulisci ricerca" onClick={() => search("")}><X size={14} strokeWidth={1.8} aria-hidden="true" /></button>}
          </div>
          <select className="mp-scope" aria-label="Mondo" value={areaId ?? ""} onChange={(event) => { setAreaId(event.target.value || null); resetList(); }}>
            <option value="">Tutti i mondi</option>
            {Object.entries(worldMeta).map(([id, world]) => <option key={id} value={id}>{world.title}</option>)}
            <option value="none">Senza mondo</option>
          </select>
          <button ref={newButtonRef} type="button" className={`cc-new-trigger ${composerOpen ? "is-open" : ""} ${hasDraft && !composerOpen ? "has-draft" : ""}`}
            aria-expanded={composerOpen} aria-controls={composerId} aria-label={hasDraft && !composerOpen ? "Nuova missione (bozza non salvata)" : undefined}
            onClick={() => setComposerOpen((previous) => !previous)}>
            <Plus size={16} strokeWidth={2.1} aria-hidden="true" /><span>Nuova missione</span>
            {hasDraft && !composerOpen && <span className="cc-new-trigger__draft" aria-hidden="true">bozza</span>}
          </button>
        </div>
        <QuickMission id={composerId} open={composerOpen} areaId={createArea} areaLabel={createArea ? worldMeta[createArea]?.title : undefined}
          onClose={() => { setComposerOpen(false); requestAnimationFrame(() => newButtonRef.current?.focus({ preventScroll: true })); }}
          onOpenMission={onOpenMission} onCreated={(task) => setRecentId(task.id)} onDraftChange={setHasDraft}
          onShow={(id) => { setRecentId(id); setShowId(id); }}
          searchQuery={query} onClearSearch={() => { setAreaId(null); setQuery(""); setTerm(""); }}
          isHiddenByWorld={(created) => areaId !== null && areaId !== (created ?? "none")} />
      </header>

      {error && <p role="alert" className="mp-note">{error}{data && " L'elenco mostrato può non essere aggiornato."}</p>}
      {!data && loading && <p role="status" className="mp-note">Caricamento elenco…</p>}

      <div className="mp-lists" aria-busy={stale} data-stale={stale || undefined}>
        {data && !data.items.length && (
          <div className="cc-mission__empty">
            <p>{scope.q ? `Nessuna missione o passo corrisponde a «${scope.q}» ${scopeLabel(scope.areaId)}.` : `Nessuna missione attiva ${scopeLabel(scope.areaId)}.`}</p>
            {filtered && <button type="button" className="mp-text" onClick={showAll}>Mostra tutte le missioni</button>}
          </div>
        )}
        {data && data.items.length > 0 && (
          <section aria-label="Oggi">
            <h4>Oggi <span>{data.counts.mainToday}</span></h4>
            {todayRows.length ? <ul>{todayRows.map(renderMission)}</ul> : <p className="mp-note">Niente da seguire oggi {scopeLabel(scope.areaId)}.</p>}
          </section>
        )}
        {data && otherRows.length > 0 && (
          <section aria-label="Altre attive">
            <h4>Altre attive <span>{data.counts.main - data.counts.mainToday}</span></h4>
            <ul>{otherRows.map(renderMission)}</ul>
          </section>
        )}
      </div>

      {data && remaining > 0 && (
        <div className="cc-mission__pager">
          <button type="button" onClick={() => setLimit(data.items.length + pageStep)}>Mostra altre ({remaining} rimanenti)</button>
          <button type="button" onClick={() => setLimit(data.counts.main)}>Mostra tutte</button>
        </div>
      )}
      <a className="cc-mission__note" href="#/tasks">Apri Task Matrix ↗</a>
    </div>
  );
}

function BranchSteps({ rootId, title, today, animate, children }: { rootId: string; title: string; today: string; animate: boolean; children: (branch: FocusBranch) => ReactNode }) {
  const { data, error } = useMissionData<FocusBranch>(`/missions/focus/${rootId}/steps?asOf=${today}`);
  if (!data) return <p className="mp-note mp-note--branch" role={error ? "alert" : "status"}>{error ?? "Caricamento dei passi…"}</p>;
  const moved = data.session?.originalDate && data.session.originalDate !== today ? data.session.originalDate : null;
  return (
    <div className="mp-branch" data-animate={animate || undefined}>
      {data.of === "session" && <p className="mp-note">Passi della seduta di oggi{moved ? `, prevista in origine il ${shortDay(moved, today)}` : ""}.</p>}
      {data.of === "template" && <p className="mp-note">Passi previsti nelle prossime sedute. Si spuntano nel giorno della seduta.</p>}
      {data.steps.length ? <ol aria-label={`Passi di ${title}`}>{children(data)}</ol> : <p className="mp-note">Nessun passo.</p>}
    </div>
  );
}
