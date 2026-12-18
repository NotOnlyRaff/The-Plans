import { useRef, type KeyboardEvent, type PointerEvent } from "react";
import { clampProjectionRect, type ProjectionId, type ProjectionRect, type Viewport } from "./workspaceLayout";

type GestureMode = "move" | "resize";

interface Gesture {
  id: ProjectionId;
  mode: GestureMode;
  pointer: number;
  originX: number;
  originY: number;
  lastX: number;
  lastY: number;
  targetTiltX: number;
  targetTiltY: number;
  tiltX: number;
  tiltY: number;
  rafId: number | null;
  reducedMotion: boolean;
  start: ProjectionRect;
  current: ProjectionRect;
  frame: HTMLElement;
}

const MAX_DRAG_TILT_DEG = 6;

function clampTilt(value: number) {
  return Math.max(-MAX_DRAG_TILT_DEG, Math.min(MAX_DRAG_TILT_DEG, value));
}

function adjustedRect(rect: ProjectionRect, mode: GestureMode, dx: number, dy: number, viewport: Viewport) {
  const next = mode === "move"
    ? { ...rect, x: rect.x + dx, y: rect.y + dy }
    : { ...rect, width: rect.width + dx, height: rect.height + dy };
  return clampProjectionRect(next, viewport, mode);
}

function clearPreview(frame: HTMLElement) {
  delete frame.dataset.gesture;
  for (const prop of ["x", "y", "width", "height"]) frame.style.removeProperty("--preview-" + prop);
  frame.style.removeProperty("--drag-tilt-x");
  frame.style.removeProperty("--drag-tilt-y");
}

/**
 * Sprint 08.2 · 60fps GPU-only pointer move/resize with physical 3D velocity tilt.
 * While dragging a spatial tab, velocity gently pitches/rolls the surface (±6deg max)
 * and damps smoothly toward 0deg on pause or release without triggering React re-renders.
 */
export function useProjectionGestures({
  getViewport,
  onActivate,
  onCommit,
}: {
  getViewport: () => Viewport;
  onActivate: (id: ProjectionId) => void;
  onCommit: (id: ProjectionId, rect: ProjectionRect, viewport: Viewport, mode: GestureMode) => void;
}) {
  const gesture = useRef<Gesture | null>(null);

  function scheduleTiltFrame(g: Gesture) {
    if (g.rafId !== null || g.reducedMotion || g.mode !== "move") return;
    const tick = () => {
      if (gesture.current !== g) return;
      g.rafId = null;
      // Exponential smoothing toward target tilt, then decay target toward 0 when resting.
      g.tiltX += (g.targetTiltX - g.tiltX) * 0.24;
      g.tiltY += (g.targetTiltY - g.tiltY) * 0.24;
      g.targetTiltX *= 0.82;
      g.targetTiltY *= 0.82;

      g.frame.style.setProperty("--drag-tilt-x", `${g.tiltX.toFixed(2)}deg`);
      g.frame.style.setProperty("--drag-tilt-y", `${g.tiltY.toFixed(2)}deg`);

      if (
        Math.abs(g.tiltX) > 0.05 ||
        Math.abs(g.tiltY) > 0.05 ||
        Math.abs(g.targetTiltX) > 0.05 ||
        Math.abs(g.targetTiltY) > 0.05
      ) {
        g.rafId = requestAnimationFrame(tick);
      } else {
        g.tiltX = 0;
        g.tiltY = 0;
        g.frame.style.setProperty("--drag-tilt-x", "0deg");
        g.frame.style.setProperty("--drag-tilt-y", "0deg");
      }
    };
    g.rafId = requestAnimationFrame(tick);
  }

  function start(event: PointerEvent<HTMLButtonElement>, id: ProjectionId, mode: GestureMode, rect: ProjectionRect) {
    if (event.button !== 0 || !event.isPrimary || gesture.current) return;
    const frame = event.currentTarget.closest<HTMLElement>(".cc-projection");
    if (!frame) return;
    event.preventDefault();
    event.currentTarget.focus({ preventScroll: true });
    try { event.currentTarget.setPointerCapture(event.pointerId); } catch { /* Synthetic pointer events in tests */ }
    const reducedMotion =
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    gesture.current = {
      id,
      mode,
      pointer: event.pointerId,
      originX: event.clientX,
      originY: event.clientY,
      lastX: event.clientX,
      lastY: event.clientY,
      targetTiltX: 0,
      targetTiltY: 0,
      tiltX: 0,
      tiltY: 0,
      rafId: null,
      reducedMotion,
      start: rect,
      current: rect,
      frame,
    };
    frame.dataset.gesture = mode;
    onActivate(id);
  }

  function move(event: PointerEvent<HTMLElement>) {
    const g = gesture.current;
    if (!g || event.pointerId !== g.pointer) return;
    const rect = adjustedRect(g.start, g.mode, event.clientX - g.originX, event.clientY - g.originY, getViewport());
    g.current = rect;
    for (const [key, value] of Object.entries(rect)) g.frame.style.setProperty("--preview-" + key, value + "px");

    if (g.mode === "move" && !g.reducedMotion) {
      const vx = event.clientX - g.lastX;
      const vy = event.clientY - g.lastY;
      g.lastX = event.clientX;
      g.lastY = event.clientY;
      g.targetTiltY = clampTilt(vx * 0.24);
      g.targetTiltX = clampTilt(-vy * 0.20);
      scheduleTiltFrame(g);
    }
  }

  function finish(commit: boolean, pointer?: number) {
    const g = gesture.current;
    if (!g || (pointer !== undefined && pointer !== g.pointer)) return false;
    gesture.current = null;
    if (g.rafId !== null) cancelAnimationFrame(g.rafId);
    if (commit && Object.keys(g.start).some((key) => g.start[key as keyof ProjectionRect] !== g.current[key as keyof ProjectionRect])) {
      onCommit(g.id, g.current, getViewport(), g.mode);
    }
    clearPreview(g.frame);
    return true;
  }

  function nudge(event: KeyboardEvent<HTMLButtonElement>, id: ProjectionId, mode: GestureMode, rect: ProjectionRect) {
    const directions: Record<string, [number, number]> = {
      ArrowLeft: [-1, 0], ArrowUp: [0, -1], ArrowRight: [1, 0], ArrowDown: [0, 1],
    };
    const direction = directions[event.key];
    if (!direction) return;
    event.preventDefault();
    const step = event.shiftKey ? 32 : 8;
    const viewport = getViewport();
    onActivate(id);
    onCommit(id, adjustedRect(rect, mode, direction[0] * step, direction[1] * step, viewport), viewport, mode);
  }

  return { start, move, finish, nudge };
}
