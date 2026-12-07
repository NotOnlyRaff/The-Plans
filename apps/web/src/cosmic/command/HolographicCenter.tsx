import { useCallback, useEffect, useReducer, useRef, useState, type CSSProperties } from "react";
import {temporalCommandEvent} from "../../temporal/Calendar";
import { leaveEditor } from "../../missions/draftGuard";
import { projectionRouteTask, returnFromProjection, takeProjectionRequest } from "../../missions/navigationContext";
import { replaceRoute } from "../../missions/useGuardedRoute";
import { CommandDock } from "./CommandDock";
import { hasJarvisRequest, jarvisRequestEvent } from "../../jarvis/jarvisBridge";
import { JarvisConsole } from "./JarvisConsole";
import { OrbitalField } from "./OrbitalField";
import { ProjectionContent, ProjectionFrame, projectionMeta, type TimePeriod } from "./Projections";
import type { CommandAction } from "./localCommands";
import { useProjectionGestures } from "./useProjectionGestures";
import { allProjectionIds, missionProjectionId, missionTaskId, projectionRect, projectionStatus, workspaceReducer, type ProjectionId, type ProjectionOrigin, type ProjectionRect, type Viewport } from "./workspaceLayout";
import { loadWorkspaceLayout, saveWorkspaceLayout } from "./workspaceStorage";

function focusRect(viewport: Viewport): ProjectionRect {
  const y = Math.max(70, viewport.height * 0.18);
  return {
    x: viewport.width * 0.09,
    y,
    width: viewport.width * 0.58,
    height: Math.min(viewport.height * 0.64, viewport.height - y - 120),
  };
}

function frameStyle(rect: ProjectionRect, stack: number): CSSProperties {
  return {
    "--frame-x": rect.x + "px",
    "--frame-y": rect.y + "px",
    "--frame-width": rect.width + "px",
    "--frame-height": rect.height + "px",
    zIndex: 10 + stack,
  } as CSSProperties;
}

export function HolographicCenter({ open, onOpen, onClose, route }: { open: boolean; onOpen: () => void; onClose: () => void; route: string }) {
  const [layout, dispatch] = useReducer(workspaceReducer, undefined, loadWorkspaceLayout);
  const [period, setPeriod] = useState<TimePeriod>("week");
  const [viewport, setViewport] = useState<Viewport>(() => ({
    width: window.innerWidth, height: window.innerHeight,
  }));
  const sceneRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const resetRef = useRef<HTMLDialogElement>(null);
  const resetCancelRef = useRef<HTMLButtonElement>(null);
  const compact = viewport.width <= 850;
  const ids = allProjectionIds(layout);
  const visibleMobile = layout.focus ?? layout.active ?? ids.find((id) => projectionStatus(layout, id) === "open");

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

  useEffect(() => {
    if (open) sceneRef.current?.focus({ preventScroll: true });
  }, [open]);

  function focusAfterUpdate(selector: string) {
    requestAnimationFrame(() => sceneRef.current?.querySelector<HTMLElement>(selector)?.focus({ preventScroll: true }));
  }

  function openProjection(id: ProjectionId, mode: "open" | "focus" = "open", moveFocus = true) {
    dispatch({ type: compact && id==="timeline" ? "focus" : mode, id });
    if (moveFocus) focusAfterUpdate(`[data-projection="${id}"]`);
  }

  // Sprint 06.5 · another surface (e.g. a Guided Analysis) asks for the JARVIS console: open the same projection.
  useEffect(() => {
    const show = () => { onOpen(); dispatch({ type: "open", id: "jarvis" }); };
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
      else focusAfterUpdate(type === "minimize" || taskId === null ? `[data-dock-module="${id}"]` : "#jarvis-command");
    }, projection ?? document);
  }

  function requestReset() {
    resetRef.current?.showModal();
    resetCancelRef.current?.focus();
  }

  function focusConsole() {
    inputRef.current?.focus({ preventScroll: true });
  }

  function runCommand(action: CommandAction) {
    switch (action.kind) {
      case "open":
      case "focus":
        openProjection(action.projection, action.kind, false);
        break;
      case "temporal":
        openProjection("timeline","focus",false);
        requestAnimationFrame(()=>window.dispatchEvent(new CustomEvent(temporalCommandEvent,{detail:action.view})));
        break;
      case "overview":
        dispatch({ type: "overview" });
        break;
      case "home":
        onClose();
        break;
      case "reset":
        requestReset();
        break;
    }
  }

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
        if (event.pointerType !== "mouse" || event.buttons) return;
        const scene = event.currentTarget;
        scene.style.setProperty("--cc-parallax-x", `${(event.clientX / window.innerWidth - 0.5) * 7}px`);
        scene.style.setProperty("--cc-parallax-y", `${(event.clientY / window.innerHeight - 0.5) * 5}px`);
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
      onKeyDown={(event) => {
        if (event.key !== "Escape" || resetRef.current?.open) return;
        // Escape inside a mission editor field belongs to the field (closing a picker), not to the workspace.
        if (event.target instanceof Element && event.target.closest(".cc-architect") && event.target.matches("input, select, textarea")) return;
        event.stopPropagation();
        if (gestures.finish(false)) return;
        if (layout.focus) dispatch({ type: "overview" });
        else onClose();
      }}
    >
      <div className="cc-scene__veil" aria-hidden="true" />
      <div className="cc-scene__beam" aria-hidden="true" />
      <OrbitalField />
      <div className="cc-scene__caption" aria-hidden="true"><span>COMMAND SYSTEM</span><span>LOCAL / 02B</span></div>
      {ids.map((id) => {
        if (projectionStatus(layout, id) !== "open") return null;
        const mission = missionTaskId(id) !== null;
        const maximized = layout.focus === id;
        const dimmed = layout.focus !== null && !maximized;
        const hiddenOnCompact = compact && visibleMobile !== id;
        const rect = projectionRect(layout, id, viewport);
        const activate = () => dispatch({ type: "activate", id });
        return (
          <section
            key={id}
            tabIndex={-1}
            className={mission ? "cc-projection cc-projection--mission" : `cc-projection cc-projection--${id}`}
            aria-labelledby={`cc-${id}-title`}
            data-projection={id}
            data-active={layout.active === id}
            data-focused={maximized}
            data-dimmed={dimmed}
            data-compact-hidden={hiddenOnCompact}
            inert={dimmed || hiddenOnCompact}
            style={frameStyle(maximized && !compact ? focusRect(viewport) : rect, layout.order.indexOf(id))}
            onFocusCapture={(event) => {
              if (event.target.matches(":focus-visible") || event.target === event.currentTarget) activate();
            }}
            onClickCapture={activate}
          >
            <div className="cc-projection__surface">
              <ProjectionFrame
                id={id}
                meta={projectionMeta(layout, id)}
                active={layout.active === id}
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
                <ProjectionContent id={id} focused={maximized} period={period} onPeriod={setPeriod} onOpen={openProjection} onCommand={focusConsole}
                  onOpenMission={(taskId) => openMission(taskId, { kind: "projection", id })} onMissionTitle={titleMission} />
              </ProjectionFrame>
            </div>
          </section>
        );
      })}
      <JarvisConsole inputRef={inputRef} onAction={runCommand} />
      <CommandDock layout={layout} onClose={onClose} onOpen={openProjection} onReset={requestReset} onCommand={focusConsole} />
      <dialog ref={resetRef} className="cc-reset" aria-labelledby="cc-reset-title" aria-describedby="cc-reset-description" onKeyDown={(event) => event.stopPropagation()}>
        <form onSubmit={(event) => {
          event.preventDefault();
          void leaveEditor(() => dispatch({ type: "reset" }), sceneRef.current ?? document);
          resetRef.current?.close();
        }}>
          <h2 id="cc-reset-title">Reset Workspace</h2>
          <p id="cc-reset-description">Ripristinare posizione, dimensioni e finestre della composizione iniziale? Le missioni aperte come proiezione vengono chiuse.</p>
          <div className="cc-reset__actions">
            <button type="button" ref={resetCancelRef} onClick={() => resetRef.current?.close()}>Annulla</button>
            <button type="submit">Ripristina layout</button>
          </div>
        </form>
      </dialog>
    </div>
  );
}
