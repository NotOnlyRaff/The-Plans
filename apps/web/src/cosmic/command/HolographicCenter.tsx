import { lazy, Suspense, useCallback, useEffect, useMemo, useReducer, useRef, useState, type CSSProperties, type PointerEvent } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { X } from "lucide-react";
import type { FocusCounts } from "@the-plan/contracts";
import { mainMissions } from "../../missions/focusLabels";
import type { PanelReturn } from "./MissionsPanel";
import { leaveEditor } from "../../missions/draftGuard";
import { projectionRouteTask, returnFromProjection, takeProjectionRequest } from "../../missions/navigationContext";
import { replaceRoute } from "../../missions/useGuardedRoute";
import { hasJarvisRequest, jarvisRequestEvent } from "../../jarvis/jarvisBridge";
import type { JarvisTool, JarvisToolRequest } from "../../jarvis/jarvisTools";
import "./plancia.css";
import { CommandDock } from "./CommandDock";
import { OrbitalField } from "./OrbitalField";
import { ProjectionContent, ProjectionFrame, projectionMeta, type JarvisSlots, type OccurrenceRequest } from "./Projections";
import { useProjectionGestures } from "./useProjectionGestures";
import {
  allProjectionIds,
  missionProjectionId,
  missionTaskId,
  projectionRect,
  projectionStatus,
  workspaceReducer,
  type ProjectionId,
  type ProjectionOrigin,
  type ProjectionRect,
  type Viewport,
} from "./workspaceLayout";
import { loadWorkspaceLayout, saveWorkspaceLayout } from "./workspaceStorage";
import { ComposerDrafts } from "../../jarvis/composerDrafts";

// Una sola sessione JARVIS (stato, stream, bozza) mostrata nella Chat e in Connessioni: caricata alla prima apertura.
const JarvisAiPanel = lazy(() => import("../../jarvis/JarvisAiPanel").then((module) => ({ default: module.JarvisAiPanel })));

function focusRect(viewport: Viewport): ProjectionRect {
  const top = Math.max(70, viewport.height * 0.095);
  const width = Math.min(viewport.width * 0.82, 1140);
  const height = Math.max(320, viewport.height - top - 114);
  return {
    x: (viewport.width - width) / 2,
    y: top,
    width,
    height,
  };
}

function frameStyle(rect: ProjectionRect, stack: number, bgAngleDeg: number): CSSProperties {
  return {
    "--frame-x": rect.x + "px",
    "--frame-y": rect.y + "px",
    "--frame-width": rect.width + "px",
    "--frame-height": rect.height + "px",
    "--bg-angle": `${bgAngleDeg}deg`,
    "--cc-stack": stack,
    zIndex: 10 + stack,
  } as CSSProperties;
}

/**
 * Sprint 08.2 · 3D Spatial Holographic HUD for the Open Reactor.
 * Apple Vision Pro × minimalist Stark HUD: clean top strip, GPU 3D spatial tabs,
 * velocity drag tilt, specular pointer rim light, and a single floating glass dock.
 */
export function HolographicCenter({
  open,
  onOpen,
  onClose,
  route,
  counts,
}: {
  open: boolean;
  onOpen: () => void;
  onClose: () => void;
  route: string;
  counts?: FocusCounts;
}) {
  const [layout, dispatch] = useReducer(workspaceReducer, undefined, loadWorkspaceLayout);
  const [occurrences, setOccurrences] = useState<Record<string, OccurrenceRequest>>({});
  const [panelReturn, setPanelReturn] = useState<PanelReturn | null>(null);
  // Sprint 09.4 · F · le bozze del composer sopravvivono alla ricarica (per conversazione e per account).
  const [chatDrafts] = useState(() => new ComposerDrafts());
  const [jarvisTargets, setJarvisTargets] = useState<{ chat: HTMLElement | null; connections: HTMLElement | null }>({ chat: null, connections: null });
  const bindChatSlot = useCallback((element: HTMLElement | null) => {
    setJarvisTargets((value) => value.chat === element ? value : { ...value, chat: element });
  }, []);
  const bindConnectionsSlot = useCallback((element: HTMLElement | null) => {
    setJarvisTargets((value) => value.connections === element ? value : { ...value, connections: element });
  }, []);
  const jarvisSlots = useMemo<JarvisSlots>(() => ({
    chat: bindChatSlot,
    connections: bindConnectionsSlot,
  }), [bindChatSlot, bindConnectionsSlot]);
  const [jarvisStarted, setJarvisStarted] = useState(false);
  // Sprint 09.4 · strumento di JARVIS chiesto dal Dock o da un riquadro della chat: si apre nella finestra Connessioni.
  const [toolRequest, setToolRequest] = useState<JarvisToolRequest | null>(null);
  const [rawKeyboardOpen, setRawKeyboardOpen] = useState(false);
  const [viewport, setViewport] = useState<Viewport>(() => ({
    width: window.innerWidth, height: window.innerHeight,
  }));
  const reducedMotion = useReducedMotion();
  const sceneRef = useRef<HTMLDivElement>(null);
  const resetRef = useRef<HTMLDialogElement>(null);
  const resetCancelRef = useRef<HTMLButtonElement>(null);
  const prevOpenRef = useRef(false);
  const explicitRequestRef = useRef(false);
  const compact = viewport.width <= 850;
  const keyboardOpen = open && compact && rawKeyboardOpen;
  const ids = allProjectionIds(layout).filter((id) => id !== "chat");
  const openTabs = open ? ids.filter((id) => projectionStatus(layout, id) === "open") : [];
  const openCount = openTabs.length;
  const chatInFront = layout.active === null;
  const visibleMobile = chatInFront ? null : (layout.focus ?? layout.active ?? openTabs[0] ?? null);

  // Monta la singola sessione JARVIS alla prima apertura del Reattore e la mantiene viva per tutta la permanenza.
  if (open && !jarvisStarted) setJarvisStarted(true);

  useEffect(() => {
    const scene = sceneRef.current;
    const screen = window.visualViewport;
    if (!scene || !screen || !open || !compact) return;
    function fit() {
      if (!screen || !scene) return;
      const keyboard = screen.scale === 1 && screen.height < window.innerHeight - 90;
      setRawKeyboardOpen(keyboard);
      scene.style.height = keyboard ? `${screen.height}px` : "";
      scene.style.top = keyboard ? `${screen.offsetTop}px` : "";
    }
    fit();
    screen.addEventListener("resize", fit);
    screen.addEventListener("scroll", fit);
    return () => {
      screen.removeEventListener("resize", fit);
      screen.removeEventListener("scroll", fit);
      scene.style.height = "";
      scene.style.top = "";
      setRawKeyboardOpen(false);
    };
  }, [open, compact]);

  const gestures = useProjectionGestures({
    getViewport: () => viewport,
    onActivate: (id) => dispatch({ type: "activate", id }),
    onCommit: (id, rect, size, mode) => dispatch({ type: "setRect", id, rect, viewport: size, mode }),
  });

  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene) return;
    const observer = new ResizeObserver(([entry]) => {
      if (!entry || !entry.contentRect.width) return;
      const { width, height } = entry.contentRect;
      setViewport((previous) => previous.width === width && previous.height === height ? previous : { width, height });
    });
    observer.observe(scene);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    saveWorkspaceLayout(layout);
  }, [layout]);

  // A ogni apertura ordinaria del Reattore porta la conversazione permanente in primo piano,
  // conservando le geometrie salvate dei moduli. Le azioni esplicite (#/?proiezione=<id>) raggiungono la destinazione.
  useEffect(() => {
    const wasOpen = prevOpenRef.current;
    prevOpenRef.current = open;
    if (!open || wasOpen) return;
    if (explicitRequestRef.current) {
      explicitRequestRef.current = false;
      return;
    }
    dispatch({ type: "enterChat" });
    if (compact) {
      // Sul telefono mostra prima la scena senza sollevare subito la tastiera.
      sceneRef.current?.focus({ preventScroll: true });
    }
  }, [open, compact]);

  // Sprint 09.0 · il fuoco verso la chat parte dopo il commit della stessa transizione e solo se la chat è ancora davanti:
  // un modulo aperto subito dopo non viene rimandato dietro (il composer, ricevendo il fuoco, riporterebbe avanti la chat).
  const [chatFocus, setChatFocus] = useState<{ selector: string; tick: number } | null>(null);
  const requestChatFocus = useCallback((selector: string) => setChatFocus((value) => ({ selector, tick: (value?.tick ?? 0) + 1 })), []);
  // Ogni richiesta vale una volta sola (per numero): le transizioni successive non la ripetono.
  const handledChatFocus = useRef(0);
  useEffect(() => {
    if (!chatFocus || handledChatFocus.current === chatFocus.tick) return;
    handledChatFocus.current = chatFocus.tick;
    if (layout.active !== null) return;
    const target = sceneRef.current?.querySelector<HTMLElement>(chatFocus.selector);
    if (target && !(target as HTMLTextAreaElement).disabled) target.focus({ preventScroll: true });
  }, [chatFocus, layout.active]);

  // Ordine stratificato di Escape: dialog / menu / popover locali -> drag -> Focus -> modulo in primo piano -> chiudi Reattore.
  useEffect(() => {
    if (!open) return;
    function onWindowKeyDown(event: KeyboardEvent) {
      if (event.key !== "Escape" || event.defaultPrevented || document.querySelector("dialog[open], [role='listbox']")) return;
      if (event.target instanceof Element) {
        if (event.target.closest(".mic-pill-wrap[data-open='true']")) return;
        const menu = event.target.closest("details[open]");
        if (menu instanceof HTMLDetailsElement) { menu.open = false; menu.querySelector("summary")?.focus(); return; }
      }
      if (document.querySelector("[data-jv-popover='open']")) return;
      event.preventDefault();
      event.stopPropagation();
      if (gestures.finish(false)) return;
      if (layout.focus) { dispatch({ type: "overview" }); return; }
      if (layout.active) {
        // Sprint 09.3 · un Dossier aperto dalla Timeline torna alla Timeline (giorno, settimana e scorrimento restano);
        // dalle Missioni e dalla chat resta il ritorno alla chat delle Sprint 09.0/09.2.
        const fromTask = missionTaskId(layout.active);
        const origin = fromTask !== null ? layout.missions[fromTask]?.origin ?? null : null;
        if (origin?.kind === "projection" && origin.id === "timeline" && projectionStatus(layout, origin.id) !== "closed") {
          dispatch({ type: "open", id: origin.id });
          requestAnimationFrame(() => sceneRef.current?.querySelector<HTMLElement>(`[data-projection="${origin.id}"]`)?.focus({ preventScroll: true }));
          return;
        }
        // Sprint 09.0 · il fuoco non resta nel modulo ormai inerte: su desktop torna nel composer, sul telefono sul
        // pulsante JARVIS del Dock (senza aprire la tastiera).
        dispatch({ type: "activateChat" });
        requestChatFocus(compact ? "[data-dock-module=\"chat\"]" : "#jarvis-ai-input");
        return;
      }
      onClose();
    }
    window.addEventListener("keydown", onWindowKeyDown);
    return () => window.removeEventListener("keydown", onWindowKeyDown);
  }, [open, compact, layout, gestures, onClose, requestChatFocus]);

  function focusAfterUpdate(selector: string) {
    requestAnimationFrame(() => {
      const target = sceneRef.current?.querySelector<HTMLElement>(selector);
      if (target && !target.contains(document.activeElement)) target.focus({ preventScroll: true });
    });
  }

  const activateChat = useCallback((focusComposer = false) => {
    dispatch({ type: "activateChat" });
    if (focusComposer) requestChatFocus("#jarvis-ai-input");
  }, [requestChatFocus]);

  // Sprint 09.4 · «/» riporta alla conversazione con il fuoco nel composer, se il fuoco non è già in un campo di testo.
  useEffect(() => {
    if (!open) return;
    function onSlash(event: KeyboardEvent) {
      if (event.key !== "/" || event.ctrlKey || event.metaKey || event.altKey || event.defaultPrevented || event.isComposing) return;
      const target = event.target as HTMLElement | null;
      if (target?.closest("input, textarea, select, [contenteditable=''], [contenteditable='true']") || document.querySelector("dialog[open]")) return;
      event.preventDefault();
      activateChat(true);
    }
    window.addEventListener("keydown", onSlash);
    return () => window.removeEventListener("keydown", onSlash);
  }, [open, activateChat]);

  const openTool = useCallback((tool: JarvisTool | null, options: { connectionId?: string | null; highlight?: string[] } = {}) => {
    setToolRequest((value) => ({ tool, ...options, tick: (value?.tick ?? 0) + 1 }));
    dispatch({ type: "open", id: "jarvis" });
    requestAnimationFrame(() => sceneRef.current?.querySelector<HTMLElement>('[data-projection="jarvis"]')?.focus({ preventScroll: true }));
  }, []);

  function openProjection(id: ProjectionId, mode: "open" | "focus" = "open", moveFocus = true) {
    if (id === "chat") {
      activateChat(moveFocus && !compact);
      return;
    }
    dispatch({ type: compact && id === "timeline" ? "focus" : mode, id });
    if (moveFocus) focusAfterUpdate(`[data-projection="${id}"]`);
  }

  // Sprint 06.5 · un'altra superficie (es. Analisi guidata) chiede JARVIS: apre il Reattore e porta la chat davanti.
  useEffect(() => {
    const show = () => { onOpen(); dispatch({ type: "activateChat" }); };
    const listener = (event: Event) => { event.preventDefault(); show(); };
    window.addEventListener(jarvisRequestEvent, listener);
    if (hasJarvisRequest()) show();
    return () => window.removeEventListener(jarvisRequestEvent, listener);
    // onOpen only expands the workspace; the listener is registered once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** Sprint 03.4.4 · opens a mission as a projection, or brings it to the front if it is already there. */
  const openMission = useCallback((taskId: string, origin: ProjectionOrigin | null) => {
    dispatch({ type: "openMission", taskId, origin });
    focusAfterUpdate(`[data-projection="${missionProjectionId(taskId)}"]`);
  }, []);
  const titleMission = useCallback((taskId: string, title: string) => dispatch({ type: "missionTitle", taskId, title }), []);

  // A mission asked from a page (`#/?proiezione=<id>`, e.g. from an area or the Task Matrix): opened with that page as origin.
  useEffect(() => {
    const request = takeProjectionRequest();
    if (!request) return;
    explicitRequestRef.current = true;
    onOpen();
    openMission(request.taskId, request.origin ? { kind: "route", route: request.origin } : null);
    if (projectionRouteTask(location.hash)) replaceRoute("#/");
    // onOpen is read when a request arrives, not a reason to look for one.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [route, openMission]);

  function dismissProjection(id: ProjectionId, type: "close" | "minimize") {
    const projection = sceneRef.current?.querySelector(`[data-projection="${id}"]`);
    const taskId = missionTaskId(id);
    const origin = taskId !== null && type === "close" ? layout.missions[taskId]?.origin ?? null : null;
    // Only the drafts of this projection are asked about: other missions open beside it keep theirs.
    void leaveEditor(() => {
      dispatch({ type, id });
      if (origin?.kind === "route") returnFromProjection(origin.route);
      else if (origin?.kind === "projection" && origin.id === "chat") {
        dispatch({ type: "activateChat" });
        const draftBtn = taskId ? sceneRef.current?.querySelector<HTMLElement>(`.jv-draft [data-task-id="${taskId}"]`) : null;
        requestChatFocus(draftBtn ? `.jv-draft [data-task-id="${taskId}"]` : "#jarvis-ai-input");
      }
      else if (origin?.kind === "projection" && projectionStatus(layout, origin.id) !== "closed") {
        openProjection(origin.id);
        // Sprint 09.2 · l'elenco riprende dalla riga da cui era partito il Dossier.
        if (origin.id === "priorities" && taskId) setPanelReturn((value) => ({ taskId, tick: (value?.tick ?? 0) + 1 }));
      }
      else focusAfterUpdate(type === "minimize" || taskId === null ? `[data-dock-module="${id}"]` : `[data-dock-module="chat"]`);
    }, projection ?? document);
  }

  function requestReset() {
    resetRef.current?.showModal();
    resetCancelRef.current?.focus();
  }

  function handleArrange() {
    dispatch({ type: "arrange", viewport });
  }

  function handleCardPointerMove(event: PointerEvent<HTMLDivElement>) {
    if (reducedMotion || event.pointerType !== "mouse") return;
    const el = event.currentTarget;
    const bounds = el.getBoundingClientRect();
    if (!bounds.width || !bounds.height) return;
    const px = ((event.clientX - bounds.left) / bounds.width) * 100;
    const py = ((event.clientY - bounds.top) / bounds.height) * 100;
    el.style.setProperty("--pointer-x", `${px.toFixed(1)}%`);
    el.style.setProperty("--pointer-y", `${py.toFixed(1)}%`);
  }

  return (
    <div
      ref={sceneRef}
      id="holographic-workspace"
      tabIndex={-1}
      className="cc-scene"
      data-open={open}
      data-focus={layout.focus ?? "overview"}
      data-chat-front={chatInFront}
      data-has-overlays={openCount > 0}
      data-keyboard={keyboardOpen}
      aria-hidden={!open}
      inert={!open}
      onPointerMove={(event) => {
        gestures.move(event);
        if (reducedMotion || event.pointerType !== "mouse" || event.buttons) return;
        const scene = event.currentTarget;
        scene.style.setProperty("--cc-parallax-x", `${((event.clientX / window.innerWidth) - 0.5) * 10}px`);
        scene.style.setProperty("--cc-parallax-y", `${((event.clientY / window.innerHeight) - 0.5) * 7}px`);
      }}
      onPointerLeave={(event) => {
        event.currentTarget.style.removeProperty("--cc-parallax-x");
        event.currentTarget.style.removeProperty("--cc-parallax-y");
      }}
      onPointerUp={(event) => {
        gestures.move(event);
        gestures.finish(true, event.pointerId);
      }}
      onPointerCancel={(event) => gestures.finish(false, event.pointerId)}
      onLostPointerCapture={(event) => gestures.finish(false, event.pointerId)}
    >
      <div className="cc-scene__veil" aria-hidden="true" />
      <div className="cc-scene__beam" aria-hidden="true" />
      <OrbitalField />

      {/* Minimal Authoritative Top HUD Strip */}
      <header className="cc-topbar" aria-label="Barra di stato del Reattore">
        <div className="cc-topbar__left">
          <button
            type="button"
            className="cc-topbar__core"
            onClick={onClose}
            aria-label="Chiudi Reattore e torna all'Universo"
            title="Torna all'Universo"
          >
            <span className="cc-topbar__orb" aria-hidden="true" />
            <span className="cc-topbar__brand">THE PLAN</span>
          </button>
          {counts && (
            <span className="cc-topbar__stat">
              <i aria-hidden="true" />
              {mainMissions(counts.main)}
            </span>
          )}
        </div>

        {compact && Object.keys(layout.missions).length > 0 && <select className="cc-stack" value={layout.active?.startsWith("mission:") ? layout.active : ""} aria-label="Dossier aperti" onChange={event => openProjection(event.target.value as ProjectionId)}>
          <option value="" disabled>Dossier ({Object.keys(layout.missions).length})</option>
          {Object.entries(layout.missions).map(([id, win]) => <option key={id} value={missionProjectionId(id)}>{win.title ?? "Missione"}</option>)}
        </select>}
        <button
          type="button"
          className="cc-topbar__close"
          onClick={onClose}
          aria-label="Chiudi Reattore"
        >
          <span>Chiudi</span>
          <kbd aria-hidden="true">ESC</kbd>
          <X size={14} strokeWidth={1.8} aria-hidden="true" />
        </button>
      </header>

      {/* Permanent JARVIS Surface (Direction B · Consolle continua) */}
      <section
        className="cc-jarvis-stage"
        aria-label="Conversazione permanente con JARVIS"
        data-front={chatInFront}
        data-under-overlay={!chatInFront && openCount > 0}
        aria-hidden={compact && !chatInFront}
        inert={compact && !chatInFront}
      >
        <div className="cc-jarvis-stage__slot" ref={bindChatSlot} />
      </section>

      {/* Spatial 3D Movable Modules above the permanent JARVIS conversation */}
      <AnimatePresence>
        {openTabs.map((id) => {
          const mission = missionTaskId(id) !== null;
          const maximized = layout.focus === id;
          const active = !chatInFront && layout.active === id;
          const dimmed = chatInFront || (layout.focus !== null && !maximized);
          const hiddenOnCompact = compact && visibleMobile !== id;
          const rect = projectionRect(layout, id, viewport);
          const effectiveRect = maximized && !compact ? focusRect(viewport) : rect;
          const centerX = effectiveRect.x + effectiveRect.width / 2;
          const bgAngle = active || maximized || compact ? 0 : (centerX < viewport.width / 2 ? 2 : -2);
          const activate = () => dispatch({ type: "activate", id });

          return (
            <motion.section
              key={id}
              tabIndex={-1}
              className={mission ? "cc-projection cc-projection--mission" : `cc-projection cc-projection--${id}`}
              aria-labelledby={`cc-${id}-title`}
              data-projection={id}
              data-active={active}
              data-focused={maximized}
              data-dimmed={dimmed}
              data-parked={chatInFront}
              data-compact-hidden={hiddenOnCompact}
              aria-hidden={chatInFront || hiddenOnCompact}
              inert={dimmed || hiddenOnCompact}
              style={frameStyle(effectiveRect, layout.order.indexOf(id), bgAngle)}
              initial={reducedMotion ? { opacity: 1 } : { opacity: 0, scale: 0.965, y: 12 }}
              animate={{ opacity: chatInFront ? 0 : dimmed ? 0.16 : 1, scale: chatInFront ? 0.97 : 1, y: 0 }}
              exit={reducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.96, y: 10 }}
              transition={reducedMotion ? { duration: 0 } : { type: "spring", stiffness: 320, damping: 30, mass: 0.85 }}
              onFocusCapture={(event) => {
                if (event.target.matches(":focus-visible") || event.target === event.currentTarget) activate();
              }}
              onClickCapture={activate}
            >
              <div
                className="cc-projection__surface"
                onPointerMove={handleCardPointerMove}
              >
                <ProjectionFrame
                  id={id}
                  meta={projectionMeta(layout, id)}
                  active={active}
                  maximized={maximized}
                  movable={!compact && !maximized}
                  onMoveStart={(event) => gestures.start(event, id, "move", rect)}
                  onResizeStart={(event) => gestures.start(event, id, "resize", rect)}
                  onMoveKeyDown={(event) => gestures.nudge(event, id, "move", rect)}
                  onResizeKeyDown={(event) => gestures.nudge(event, id, "resize", rect)}
                  onMinimize={() => dismissProjection(id, "minimize")}
                  onClose={() => dismissProjection(id, "close")}
                  onToggleMaximize={() => maximized ? dispatch({ type: "overview" }) : openProjection(id, "focus", false)}
                >
                  <ProjectionContent
                    id={id}
                    jarvisSlots={jarvisSlots}
                    occurrence={mission ? occurrences[missionTaskId(id)!] : undefined}
                    panelReturn={panelReturn}
                    onOpen={openProjection}
                    onOpenMission={(taskId, occurrenceKey) => {
                      if (occurrenceKey) setOccurrences((value) => ({ ...value, [taskId]: { key: occurrenceKey, tick: (value[taskId]?.tick ?? 0) + 1 } }));
                      openMission(taskId, { kind: "projection", id });
                    }}
                    onMissionTitle={titleMission}
                    onDismiss={() => dismissProjection(id, "close")}
                  />
                </ProjectionFrame>
              </div>
            </motion.section>
          );
        })}
      </AnimatePresence>

      {jarvisStarted && (
        <Suspense fallback={null}>
          <JarvisAiPanel
            drafts={chatDrafts}
            chatTarget={jarvisTargets.chat}
            connectionsTarget={jarvisTargets.connections}
            chatActive={open && chatInFront}
            compact={compact}
            keyboardOpen={keyboardOpen}
            toolRequest={toolRequest}
            onShow={(view) => view === "chat" ? activateChat(!compact) : openProjection("jarvis")}
            onOpenTool={openTool}
            onFocusChat={() => { if (!chatInFront) dispatch({ type: "activateChat" }); }}
            onOpenMission={(taskId) => openMission(taskId, { kind: "projection", id: "chat" })}
          />
        </Suspense>
      )}

      {/* Single Floating Glass Dock */}
      <CommandDock
        layout={layout}
        compact={compact}
        chatInFront={chatInFront}
        onClose={onClose}
        onActivateChat={() => activateChat(!compact || chatInFront)}
        onOpen={(id) => {
          // Sprint 09.4 · «Connessioni» nel Dock mostra sempre gli account, anche se la finestra aveva aperto uno strumento.
          if (id === "jarvis") setToolRequest((value) => ({ tool: null, tick: (value?.tick ?? 0) + 1 }));
          openProjection(id);
        }}
        onTool={(tool) => openTool(tool)}
        onArrange={handleArrange}
        onReset={requestReset}
      />

      <dialog
        ref={resetRef}
        className="cc-reset"
        aria-labelledby="cc-reset-title"
        aria-describedby="cc-reset-description"
        onKeyDown={(event) => event.stopPropagation()}
      >
        <form onSubmit={(event) => {
          event.preventDefault();
          void leaveEditor(() => dispatch({ type: "reset" }), sceneRef.current ?? document);
          resetRef.current?.close();
        }}>
          <h2 id="cc-reset-title">Ripristina plancia</h2>
          <p id="cc-reset-description">Ripristinare posizione, dimensioni e tab della composizione iniziale? Le proiezioni di dettaglio missione verranno chiuse.</p>
          <div className="cc-reset__actions">
            <button type="button" ref={resetCancelRef} onClick={() => resetRef.current?.close()}>Annulla</button>
            <button type="submit" className="cc-reset__confirm">Ripristina</button>
          </div>
        </form>
      </dialog>
    </div>
  );
}
