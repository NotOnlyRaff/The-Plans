export const coreProjectionIds = ["priorities", "timeline", "jarvis"] as const;
/**
 * Sprint 09.4 · proiezioni ritirate (Moduli 3D): un layout salvato che le contiene si legge scartandole, senza perdere
 * le altre finestre. Elenco esplicito: un id sconosciuto che non sta qui continua a invalidare il layout.
 */
export const retiredProjectionIds = ["modules"] as const;
/** Sprint 06.4 · strategic surfaces open as ordinary projections of the Window Manager; a layout saved before them simply has them closed. */
export const strategicProjectionIds = ["horizon", "indicators", "seasons", "reviews", "scenarios", "decision-lab", "economic"] as const;
/** Rifinitura del Reattore · la conversazione con JARVIS al centro: una proiezione a sé, chiusa nei layout salvati prima. */
export const chatProjectionIds = ["chat"] as const;
export const projectionIds = [...coreProjectionIds, ...chatProjectionIds, ...strategicProjectionIds] as const;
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
  | { type: "overview" | "reset" | "activateChat" | "enterChat" }
  | { type: "arrange"; viewport: Viewport }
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

/**
 * Direction B · Consolle continua: la conversazione JARVIS è la superficie permanente del Reattore.
 * Tutti i moduli galleggianti partono chiusi e si aprono sopra la conversazione su richiesta,
 * conservando la propria geometria salvata.
 */
export function createWorkspaceLayout(): WorkspaceLayout {
  const windows = Object.fromEntries(
    projectionIds.map((id) => [id, { status: "closed", rect: null }]),
  ) as WorkspaceLayout["windows"];
  return {
    windows,
    missions: {},
    order: [],
    active: null,
    focus: null,
  };
}

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

/** Fascia inferiore riservata su desktop al composer permanente, alla striscia chat e al Dock. */
export function reservedBottomBand(viewport: Viewport): number {
  if (viewport.width <= 850) return Math.min(120, viewport.height * 0.23);
  if (viewport.height >= 720) return 236;
  return Math.min(210, Math.max(120, viewport.height * 0.28));
}

export function clampProjectionRect(rect: ProjectionRect, viewport: Viewport, mode: RectMode = "move"): ProjectionRect {
  const left = Math.min(16, viewport.width * 0.045);
  const right = viewport.width - left;
  const top = Math.min(62, viewport.height * 0.12);
  const bottom = viewport.height - reservedBottomBand(viewport);
  const minWidth = Math.min(248, right - left);
  const minHeight = Math.min(250, Math.max(180, bottom - top));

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
  const topSafe = clamp(height * 0.072, 60, 72);
  const maxUsableH = Math.max(280, height - topSafe - reservedBottomBand(viewport));

  if (id === "priorities") {
    const panelWidth = clamp(width * 0.60, 560, 920);
    const panelHeight = Math.min(maxUsableH, clamp(height * 0.64, 400, 600));
    return { x: (width - panelWidth) / 2, y: topSafe, width: panelWidth, height: panelHeight };
  }
  if (id === "timeline") {
    const panelWidth = clamp(width * 0.56, 520, 880);
    const panelHeight = Math.min(maxUsableH, clamp(height * 0.64, 400, 590));
    return { x: width - panelWidth - Math.max(24, width * 0.04), y: topSafe + 8, width: panelWidth, height: panelHeight };
  }
  if (id === "chat") {
    const panelWidth = Math.min(width - 32, clamp(width * 0.62, 580, 960));
    const panelHeight = Math.min(maxUsableH, clamp(height * 0.64, 400, 600));
    return { x: (width - panelWidth) / 2, y: topSafe, width: panelWidth, height: panelHeight };
  }
  if (id === "jarvis") {
    // Sprint 09.4 · Connessioni: una colonna di lettura di circa 560 px (con i margini del pannello) sopra la fascia del composer.
    const panelWidth = Math.min(width - 32, clamp(width * 0.42, 480, 620));
    const panelHeight = Math.min(maxUsableH, clamp(height * 0.64, 400, 590));
    return { x: width - panelWidth - Math.max(28, width * 0.05), y: topSafe + 10, width: panelWidth, height: panelHeight };
  }

  const strategic = (strategicProjectionIds as readonly string[]).indexOf(id);
  if (strategic >= 0) {
    const step = 20 * (strategic % missionSlots);
    const panelWidth = clamp(width * 0.54, 460, 900);
    return { x: (width - panelWidth) / 2 + step, y: topSafe + step, width: panelWidth, height: Math.min(maxUsableH, height * 0.64) };
  }

  // Mission detail projection: wide, centered, cascading above the permanent composer band.
  const step = 24 * (slot % missionSlots);
  const panelWidth = clamp(width * 0.48, 440, 780);
  return { x: (width - panelWidth) / 2 + step, y: topSafe + step, width: panelWidth, height: Math.min(maxUsableH, height * 0.64) };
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

/**
 * Sprint 08.2 · Computes crisp, non-overlapping spatial grid coordinates for all open tabs.
 * 1 tab: wide centered; 2 tabs: 50/50 side-by-side; 3 tabs: 1 primary left + 2 stacked right (or 3 cols); 4+: grid.
 */
export function computeArrangedRects(openIds: readonly ProjectionId[], viewport: Viewport): Map<ProjectionId, ProjectionRect> {
  const map = new Map<ProjectionId, ProjectionRect>();
  const count = openIds.length;
  if (!count || viewport.width <= 0 || viewport.height <= 0) return map;

  const padX = Math.max(22, viewport.width * 0.028);
  const top = Math.max(62, viewport.height * 0.072);
  const bottom = viewport.height - reservedBottomBand(viewport);
  const availW = Math.max(260, viewport.width - padX * 2);
  const availH = Math.max(250, bottom - top);
  const gap = 16;

  if (count === 1) {
    const w = Math.min(availW, clamp(availW * 0.68, 560, 980));
    const rect = clampProjectionRect({ x: (viewport.width - w) / 2, y: top, width: w, height: availH }, viewport);
    map.set(openIds[0]!, rect);
    return map;
  }

  if (count === 2) {
    const w = (availW - gap) / 2;
    openIds.forEach((id, i) => {
      const rect = clampProjectionRect({ x: padX + i * (w + gap), y: top, width: w, height: availH }, viewport);
      map.set(id, rect);
    });
    return map;
  }

  if (count === 3 && availH >= 560) {
    const leftW = Math.round((availW - gap) * 0.5);
    const rightW = availW - gap - leftW;
    const halfH = (availH - gap) / 2;
    map.set(openIds[0]!, clampProjectionRect({ x: padX, y: top, width: leftW, height: availH }, viewport));
    map.set(openIds[1]!, clampProjectionRect({ x: padX + leftW + gap, y: top, width: rightW, height: halfH }, viewport));
    map.set(openIds[2]!, clampProjectionRect({ x: padX + leftW + gap, y: top + halfH + gap, width: rightW, height: halfH }, viewport));
    return map;
  }

  const cols = count <= 4 ? 2 : 3;
  const rows = Math.ceil(count / cols);
  const cellW = (availW - gap * (cols - 1)) / cols;
  const cellH = (availH - gap * (rows - 1)) / rows;
  openIds.forEach((id, index) => {
    const col = index % cols;
    const row = Math.floor(index / cols);
    const rect = clampProjectionRect({
      x: padX + col * (cellW + gap),
      y: top + row * (cellH + gap),
      width: cellW,
      height: cellH,
    }, viewport);
    map.set(id, rect);
  });
  return map;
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
    case "activateChat":
      return layout.active === null && layout.focus === null ? layout : { ...layout, active: null, focus: null };
    case "enterChat": {
      // Ingresso ordinario: porta la conversazione in primo piano, conserva le geometrie salvate dei moduli
      // e minimizza eventuali Dossier aperti così restano recuperabili dal Dock senza coprire la chat.
      const windows = Object.fromEntries(
        projectionIds.map((id) => [id, { status: "closed", rect: layout.windows[id].rect }]),
      ) as WorkspaceLayout["windows"];
      const missions = Object.fromEntries(
        Object.entries(layout.missions).map(([taskId, win]) => [taskId, { ...win, status: "minimized" }]),
      ) as Record<string, MissionWindow>;
      const order = layout.order.filter((id) => missionTaskId(id) !== null);
      return { windows, missions, order, active: null, focus: null };
    }
    case "arrange": {
      const { viewport } = action;
      const openIds = layout.order.filter((id) => projectionStatus(layout, id) === "open");
      if (!openIds.length || viewport.width <= 0 || viewport.height <= 0) return layout;
      const arranged = computeArrangedRects(openIds, viewport);
      let next: WorkspaceLayout = { ...layout, focus: null };
      for (const [id, rect] of arranged.entries()) {
        next = withWindow(next, id, {
          rect: {
            x: rect.x / viewport.width,
            y: rect.y / viewport.height,
            width: rect.width / viewport.width,
            height: rect.height / viewport.height,
          },
        });
      }
      return next;
    }
    case "open":
    case "focus": {
      const { id } = action;
      // La chat è la superficie permanente: aprirla porta in primo piano la conversazione senza creare finestre duplicate.
      if (id === "chat") return layout.active === null && layout.focus === null ? layout : { ...layout, active: null, focus: null };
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
      if (action.id === "chat") return layout.active === null && layout.focus === null ? layout : { ...layout, active: null, focus: null };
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
