export const coreProjectionIds = ["priorities", "timeline", "modules", "jarvis"] as const;
/** Sprint 06.4 · strategic surfaces open as ordinary projections of the Window Manager; a layout saved before them simply has them closed. */
export const strategicProjectionIds = ["horizon", "indicators", "seasons", "reviews", "scenarios", "decision-lab", "economic"] as const;
export const projectionIds = [...coreProjectionIds, ...strategicProjectionIds] as const;
export type SystemProjectionId = (typeof projectionIds)[number];
export type StrategicProjectionId = (typeof strategicProjectionIds)[number];
/** Sprint 03.4.4 · a Mission Architect projection: one per mission, never duplicated. */
export type MissionProjectionId = `mission:${string}`;
export type ProjectionId = SystemProjectionId | MissionProjectionId;
export type ProjectionStatus = "open" | "minimized" | "closed";
export type Viewport = { width: number; height: number };
export type ProjectionRect = { x: number; y: number; width: number; height: number };
export type RectMode = "move" | "resize";
/** Where a mission projection was opened from: another projection, or a page of the app (area, Task Matrix). */
export type ProjectionOrigin = { kind: "projection"; id: ProjectionId } | { kind: "route"; route: string };

type ProjectionLayout = {
  status: ProjectionStatus;
  // Fractions of the viewport. A null rect follows the default composition.
  rect: ProjectionRect | null;
};

export type MissionWindow = {
  /** Never "closed": a closed mission projection is removed. */
  status: "open" | "minimized";
  rect: ProjectionRect | null;
  /** Last known title, shown on the dock while the mission loads or is minimized. */
  title: string;
  origin: ProjectionOrigin | null;
  /** Cascade position of the default geometry, so new projections do not cover each other exactly. */
  slot: number;
};

export type WorkspaceLayout = {
  windows: Record<SystemProjectionId, ProjectionLayout>;
  missions: Record<string, MissionWindow>;
  order: ProjectionId[];
  active: ProjectionId | null;
  focus: ProjectionId | null;
};

export type WorkspaceAction =
  | { type: "open" | "close" | "minimize" | "activate" | "focus"; id: ProjectionId }
  | { type: "overview" | "reset" }
  | { type: "setRect"; id: ProjectionId; rect: ProjectionRect; viewport: Viewport; mode?: RectMode }
  | { type: "openMission"; taskId: string; title?: string; origin: ProjectionOrigin | null }
  | { type: "missionTitle"; taskId: string; title: string };

export const missionSlots = 5;

export function missionProjectionId(taskId: string): MissionProjectionId {
  return `mission:${taskId}`;
}

export function missionTaskId(id: ProjectionId): string | null {
  return id.startsWith("mission:") ? id.slice("mission:".length) : null;
}

export function isSystemProjection(id: ProjectionId): id is SystemProjectionId {
  return (projectionIds as readonly string[]).includes(id);
}

/** Every projection the workspace knows, system modules first, then missions in opening order. */
export function allProjectionIds(layout: WorkspaceLayout): ProjectionId[] {
  return [...projectionIds, ...Object.keys(layout.missions).map(missionProjectionId)];
}

export function projectionStatus(layout: WorkspaceLayout, id: ProjectionId): ProjectionStatus {
  const taskId = missionTaskId(id);
  if (taskId !== null) return layout.missions[taskId]?.status ?? "closed";
  return layout.windows[id as SystemProjectionId].status;
}

function savedRect(layout: WorkspaceLayout, id: ProjectionId) {
  const taskId = missionTaskId(id);
  return taskId !== null ? layout.missions[taskId]?.rect ?? null : layout.windows[id as SystemProjectionId].rect;
}

function withWindow(layout: WorkspaceLayout, id: ProjectionId, change: { status?: "open" | "minimized" | "closed"; rect?: ProjectionRect | null }): WorkspaceLayout {
  const taskId = missionTaskId(id);
  if (taskId !== null) {
    const current = layout.missions[taskId];
    if (!current) return layout;
    if (change.status === "closed") {
      const missions = { ...layout.missions };
      delete missions[taskId];
      return { ...layout, missions };
    }
    return { ...layout, missions: { ...layout.missions, [taskId]: { ...current, ...change as Partial<MissionWindow> } } };
  }
  const key = id as SystemProjectionId;
  return { ...layout, windows: { ...layout.windows, [key]: { ...layout.windows[key], ...change } } };
}

export function createWorkspaceLayout(): WorkspaceLayout {
  const windows = Object.fromEntries(projectionIds.map((id) => [id, { status: id === "priorities" || id === "timeline" ? "open" : "closed", rect: null }])) as WorkspaceLayout["windows"];
  return {
    windows,
    missions: {},
    order: ["priorities", "timeline"],
    active: null,
    focus: null,
  };
}

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

export function clampProjectionRect(rect: ProjectionRect, viewport: Viewport, mode: RectMode = "move"): ProjectionRect {
  const left = Math.min(16, viewport.width * 0.045);
  const right = viewport.width - left;
  const top = Math.min(68, viewport.height * 0.14);
  const bottom = viewport.height - Math.min(120, viewport.height * 0.23);
  const minWidth = Math.min(248, right - left);
  const minHeight = Math.min(270, bottom - top);

  if (mode === "resize") {
    const x = clamp(rect.x, left, right - minWidth);
    const y = clamp(rect.y, top, bottom - minHeight);
    return {
      x,
      y,
      width: clamp(rect.width, minWidth, right - x),
      height: clamp(rect.height, minHeight, bottom - y),
    };
  }

  const width = clamp(rect.width, minWidth, right - left);
  const height = clamp(rect.height, minHeight, bottom - top);
  return {
    x: clamp(rect.x, left, right - width),
    y: clamp(rect.y, top, bottom - height),
    width,
    height,
  };
}

function defaultRect(id: ProjectionId, viewport: Viewport, slot = 0): ProjectionRect {
  const { width, height } = viewport;
  if (id === "modules") return { x: width * 0.13, y: height * 0.12, width: width * 0.31, height: height * 0.43 };
  if (id === "jarvis") return { x: width * 0.61, y: height * 0.48, width: width * 0.3, height: height * 0.4 };
  const strategic = (strategicProjectionIds as readonly string[]).indexOf(id);
  if (strategic >= 0) {
    const step = 24 * (strategic % missionSlots);
    const panelWidth = Math.min(Math.max(width * 0.5, 440), 900);
    return { x: (width - panelWidth) / 2 + step, y: height * 0.1 + step, width: panelWidth, height: height * 0.7 };
  }
  if (missionTaskId(id) !== null) {
    // Wide enough for the Architect modules, centred between Mission Control and Time Navigation, cascading.
    const step = 28 * (slot % missionSlots);
    const panelWidth = Math.min(Math.max(width * 0.42, 420), 760);
    return { x: (width - panelWidth) / 2 + step, y: height * 0.1 + step, width: panelWidth, height: height * 0.68 };
  }

  const narrow = width <= 1200;
  const short = height <= 760;
  const side = width * (narrow ? 0.03 : 0.05);
  const panelWidth = width * (narrow ? 0.27 : 0.26);
  return {
    x: id === "priorities" ? side : width - side - panelWidth,
    y: height * (short ? 0.24 : 0.26),
    width: panelWidth,
    height: short ? height * 0.53 : Math.max(340, height * 0.5),
  };
}

export function projectionRect(layout: WorkspaceLayout, id: ProjectionId, viewport: Viewport) {
  const saved = savedRect(layout, id);
  const rect = saved ? {
    x: saved.x * viewport.width,
    y: saved.y * viewport.height,
    width: saved.width * viewport.width,
    height: saved.height * viewport.height,
  } : defaultRect(id, viewport, layout.missions[missionTaskId(id) ?? ""]?.slot);
  return clampProjectionRect(rect, viewport);
}

function raise(layout: WorkspaceLayout, id: ProjectionId, focus: ProjectionId | null): WorkspaceLayout {
  if (layout.active === id && layout.focus === focus && layout.order.at(-1) === id) return layout;
  return { ...layout, active: id, focus, order: [...layout.order.filter((item) => item !== id), id] };
}

function hide(layout: WorkspaceLayout, id: ProjectionId, status: "closed" | "minimized"): WorkspaceLayout {
  const current = projectionStatus(layout, id);
  if (current === "closed" || current === status) return layout;

  const changed = withWindow(layout, id, { status });
  const order = status === "closed" ? layout.order.filter((item) => item !== id) : layout.order;
  const top = [...order].reverse().find((item) => projectionStatus(changed, item) === "open") ?? null;
  return {
    ...changed,
    order,
    active: layout.active === id ? top : layout.active,
    focus: layout.focus === id ? null : layout.focus,
  };
}

export function workspaceReducer(layout: WorkspaceLayout, action: WorkspaceAction): WorkspaceLayout {
  switch (action.type) {
    case "reset":
      return createWorkspaceLayout();
    case "overview":
      return layout.focus ? { ...layout, focus: null } : layout;
    case "open":
    case "focus": {
      const { id } = action;
      const status = projectionStatus(layout, id);
      // A mission projection that was closed has no window any more: it is reopened with openMission.
      if (status === "closed" && missionTaskId(id) !== null) return layout;
      const opened = status === "open" ? layout : withWindow(layout, id, { status: "open" });
      return raise(opened, id, action.type === "focus" || layout.focus === id ? id : null);
    }
    case "openMission": {
      const { taskId, origin } = action;
      const id = missionProjectionId(taskId);
      const current = layout.missions[taskId];
      // Already there: brought to the front (and restored), never duplicated. The latest origin wins.
      const window: MissionWindow = current
        ? { ...current, status: "open", origin: origin ?? current.origin, title: action.title || current.title }
        : { status: "open", rect: null, title: action.title ?? "", origin, slot: nextSlot(layout) };
      const opened = { ...layout, missions: { ...layout.missions, [taskId]: window } };
      return raise(opened, id, layout.focus === id ? id : null);
    }
    case "missionTitle": {
      const current = layout.missions[action.taskId];
      if (!current || current.title === action.title) return layout;
      return { ...layout, missions: { ...layout.missions, [action.taskId]: { ...current, title: action.title } } };
    }
    case "activate":
      if (projectionStatus(layout, action.id) !== "open") return layout;
      return raise(layout, action.id, layout.focus === action.id ? action.id : null);
    case "close":
      return hide(layout, action.id, "closed");
    case "minimize":
      return hide(layout, action.id, "minimized");
    case "setRect": {
      const { id, viewport } = action;
      if (projectionStatus(layout, id) !== "open" || layout.focus === id || viewport.width <= 0 || viewport.height <= 0) return layout;
      const rect = clampProjectionRect(action.rect, viewport, action.mode);
      return withWindow(layout, id, {
        rect: {
          x: rect.x / viewport.width,
          y: rect.y / viewport.height,
          width: rect.width / viewport.width,
          height: rect.height / viewport.height,
        },
      });
    }
  }
}

function nextSlot(layout: WorkspaceLayout) {
  const used = new Set(Object.values(layout.missions).map((window) => window.slot % missionSlots));
  for (let slot = 0; slot < missionSlots; slot += 1) if (!used.has(slot)) return slot;
  return Object.keys(layout.missions).length;
}
