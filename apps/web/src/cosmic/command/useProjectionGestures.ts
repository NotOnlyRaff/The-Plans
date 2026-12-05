import { useRef, type KeyboardEvent, type PointerEvent } from "react";
import { clampProjectionRect, type ProjectionId, type ProjectionRect, type Viewport } from "./workspaceLayout";

type GestureMode = "move" | "resize";

interface Gesture {
  id: ProjectionId;
  mode: GestureMode;
  pointer: number;
  originX: number;
  originY: number;
  start: ProjectionRect;
  current: ProjectionRect;
  frame: HTMLElement;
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
}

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

  function start(event: PointerEvent<HTMLButtonElement>, id: ProjectionId, mode: GestureMode, rect: ProjectionRect) {
    if (event.button !== 0 || !event.isPrimary || gesture.current) return;
    const frame = event.currentTarget.closest<HTMLElement>(".cc-projection");
    if (!frame) return;
    event.preventDefault();
    event.currentTarget.focus({ preventScroll: true });
    event.currentTarget.setPointerCapture(event.pointerId);
    gesture.current = {
      id, mode, pointer: event.pointerId, originX: event.clientX, originY: event.clientY,
      start: rect, current: rect, frame,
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
  }

  function finish(commit: boolean, pointer?: number) {
    const g = gesture.current;
    if (!g || (pointer !== undefined && pointer !== g.pointer)) return false;
    gesture.current = null;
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
