import { lazy, Suspense, useCallback, useEffect, useMemo, useReducer, useRef, useState, type CSSProperties, type PointerEvent } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { X } from "lucide-react";
import type { AreaTaskStats, GlobalTaskStats } from "@the-plan/contracts";
import { leaveEditor } from "../../missions/draftGuard";
import { projectionRouteTask, returnFromProjection, takeProjectionRequest } from "../../missions/navigationContext";
import { replaceRoute } from "../../missions/useGuardedRoute";
import { hasJarvisRequest, jarvisRequestEvent } from "../../jarvis/jarvisBridge";
import "./plancia.css";
import { CommandDock } from "./CommandDock";
import { OrbitalField } from "./OrbitalField";
import { ProjectionContent, ProjectionFrame, projectionMeta, type JarvisSlots } from "./Projections";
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
  globalStats,
  areaStats,
}: {
  open: boolean;
  onOpen: () => void;
  onClose: () => void;
  route: string;
  globalStats?: GlobalTaskStats;
  areaStats?: Record<string, AreaTaskStats>;
}) {
  const [layout, dispatch] = useReducer(workspaceReducer, undefined, loadWorkspaceLayout);
  const [chatDrafts] = useState(() => new Map<string,string>());
  const [jarvisTargets, setJarvisTargets] = useState<{ chat: HTMLElement | null; connections: HTMLElement | null }>({ chat: null, connections: null });
  const jarvisSlots = useMemo<JarvisSlots>(() => ({
    chat: (element) => setJarvisTargets((value) => value.chat === element ? value : { ...value, chat: element }),
    connections: (element) => setJarvisTargets((value) => value.connections === element ? value : { ...value, connections: element }),
  }), []);
  const [jarvisStarted, setJarvisStarted] = useState(false);
  const [viewport, setViewport] = useState<Viewport>(() => ({
    width: window.innerWidth, height: window.innerHeight,
  }));
  const reducedMotion = useReducedMotion();
  const sceneRef = useRef<HTMLDivElement>(null);
  const resetRef = useRef<HTMLDialogElement>(null);
  const resetCancelRef = useRef<HTMLButtonElement>(null);
  const compact = viewport.width <= 850;
  const ids = allProjectionIds(layout);
  const visibleMobile = layout.focus ?? layout.active ?? ids.find((id) => projectionStatus(layout, id) === "open");

  useEffect(() => {
    const scene=sceneRef.current;
    const screen=window.visualViewport;
    if (!scene || !screen || !open || !compact) return;
    function fit() {
      if (!screen || !scene) return;
      const keyboard = screen.scale === 1 && screen.height < window.innerHeight - 80;
      scene.style.height = keyboard ? screen.height+"px" : "";
      scene.style.top = keyboard ? screen.offsetTop+"px" : "";
    }
    fit();
    screen.addEventListener("resize", fit);
    screen.addEventListener("scroll", fit);
    return () => {
      screen.removeEventListener("resize", fit);
      screen.removeEventListener("scroll", fit);
      scene.style.height = ""; scene.style.top = "";
    };
  },[open,compact]);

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

  // Riaprendo il Reattore si ritrova l'ultima vista usata: il focus va lì, non sulla scena vuota.
  useEffect(() => {
    if (!open) return;
    const scene = sceneRef.current;
    const target = scene?.querySelector<HTMLElement>("[data-projection][data-focused=true], [data-projection][data-active=true]:not([data-compact-hidden=true])");
    (target ?? scene)?.focus({ preventScroll: true });
  }, [open]);

  // Global Escape handler while Reactor is open: always exits Focus mode first before closing the Reactor.
  useEffect(() => {
    if (!open) return;
    function onWindowKeyDown(event: KeyboardEvent) {
      if (event.key !== "Escape" || event.defaultPrevented || document.querySelector("dialog[open], [role='listbox']")) return;
      if (event.target instanceof Element) {
        if (event.target.closest(".mic-pill-wrap[data-open='true']")) return;
        const menu = event.target.closest("details[open]");
        if (menu instanceof HTMLDetailsElement) { menu.open=false; menu.querySelector("summary")?.focus(); return; }

      }
      event.preventDefault();
      event.stopPropagation();
      if (gestures.finish(false)) return;
      if (layout.focus) dispatch({ type: "overview" });
      else onClose();
    }
    window.addEventListener("keydown", onWindowKeyDown);
    return () => window.removeEventListener("keydown", onWindowKeyDown);
  }, [open, layout.focus, gestures, onClose]);

  function focusAfterUpdate(selector: string) {
    requestAnimationFrame(() => {
      const target = sceneRef.current?.querySelector<HTMLElement>(selector);
      if (target && !target.contains(document.activeElement)) target.focus({ preventScroll: true });
    });
  }

  function openProjection(id: ProjectionId, mode: "open" | "focus" = "open", moveFocus = true) {
    dispatch({ type: compact && id === "timeline" ? "focus" : mode, id });
    if (moveFocus) focusAfterUpdate(`[data-projection="${id}"]`);
  }

  // Sprint 06.5 · another surface (e.g. a Guided Analysis) asks for the JARVIS console: open the same projection.
  useEffect(() => {
    const show = () => { onOpen(); dispatch({ type: "open", id: "chat" }); };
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
      else if (origin?.kind === "projection" && projectionStatus(layout, origin.id) !== "closed") openProjection(origin.id);
      else focusAfterUpdate(type === "minimize" || taskId === null ? `[data-dock-module="${id}"]` : ".cc-dock__item--universe");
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

  const openTabs = open ? ids.filter((id) => projectionStatus(layout, id) === "open") : [];
  const openCount = openTabs.length;
  const jarvisShown = openTabs.includes("chat") || openTabs.includes("jarvis");
  // Una volta aperta, la sessione JARVIS resta viva finché c'è il Reattore: chiudere Chat o Connessioni non ferma la risposta.
  if (jarvisShown && !jarvisStarted) setJarvisStarted(true);

  return (
    <div
      ref={sceneRef}
      id="holographic-workspace"
      tabIndex={-1}
      className="cc-scene"
      data-open={open}
      data-focus={layout.focus ?? "overview"}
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
          {globalStats && (
            <span className="cc-topbar__stat" aria-label={`${globalStats.totalActive} missioni attive`}>
              <i aria-hidden="true" />
              {globalStats.totalActive} {globalStats.totalActive === 1 ? "missione attiva" : "missioni attive"}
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

      {/* Spatial 3D Movable Tabs */}
      <AnimatePresence>
        {openTabs.map((id) => {
          const mission = missionTaskId(id) !== null;
          const maximized = layout.focus === id;
          const active = layout.active === id || (layout.active === null && openCount === 1);
          const dimmed = layout.focus !== null && !maximized;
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
              data-compact-hidden={hiddenOnCompact}
              inert={dimmed || hiddenOnCompact}
              style={frameStyle(effectiveRect, layout.order.indexOf(id), bgAngle)}
              initial={reducedMotion ? { opacity: 1 } : { opacity: 0, scale: 0.965, y: 12 }}
              animate={{ opacity: dimmed ? 0.16 : 1, scale: 1, y: 0 }}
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
                    areaStats={areaStats}
                    onOpen={openProjection}
                    onOpenMission={(taskId) => openMission(taskId, { kind: "projection", id })}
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
            onShow={(view) => openProjection(view === "chat" ? "chat" : "jarvis")}
            onOpenMission={(taskId) => openMission(taskId, { kind: "projection", id: "chat" })}
          />
        </Suspense>
      )}

      {/* Single Floating Glass Dock */}
      <CommandDock
        layout={layout}
        compact={compact}
        onClose={onClose}
        onOpen={openProjection}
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
