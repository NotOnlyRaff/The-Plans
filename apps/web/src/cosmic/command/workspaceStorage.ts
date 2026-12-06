import { coreProjectionIds, createWorkspaceLayout, missionProjectionId, projectionIds, projectionStatus } from "./workspaceLayout";
import type { MissionWindow, ProjectionId, ProjectionOrigin, ProjectionRect, WorkspaceLayout } from "./workspaceLayout";

type WorkspaceStorage = Pick<Storage, "getItem" | "setItem">;

const storageKey = "the-plan.workspace-layout.v1";

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isProjectionId(value: unknown): value is ProjectionId {
  return projectionIds.some((id) => id === value) || (typeof value === "string" && value.startsWith("mission:") && uuid.test(value.slice(8)));
}

function readOrigin(value: unknown): ProjectionOrigin | null | undefined {
  if (value === null) return null;
  if (!isRecord(value)) return undefined;
  if (value.kind === "projection" && isProjectionId(value.id)) return { kind: "projection", id: value.id };
  if (value.kind === "route" && typeof value.route === "string" && value.route.startsWith("#/")) return { kind: "route", route: value.route };
  return undefined;
}

/** Sprint 03.4.4 · mission projections; a layout saved before them simply has none. */
function readMissions(value: unknown): Record<string, MissionWindow> | undefined {
  if (value === undefined) return {};
  if (!isRecord(value)) return;
  const missions: Record<string, MissionWindow> = {};
  for (const [taskId, stored] of Object.entries(value)) {
    if (!uuid.test(taskId) || !isRecord(stored)) return;
    const { status, rect, title, slot } = stored;
    const origin = readOrigin(stored.origin);
    if (status !== "open" && status !== "minimized") return;
    if (rect !== null && !isStoredRect(rect)) return;
    if (typeof title !== "string" || origin === undefined || typeof slot !== "number" || !Number.isInteger(slot) || slot < 0) return;
    missions[taskId] = { status, rect, title, origin, slot };
  }
  return missions;
}

function isFraction(value: unknown): value is number {
  return typeof value === "number" && value >= 0 && value <= 1;
}

function isStoredRect(value: unknown): value is ProjectionRect {
  return isRecord(value)
    && isFraction(value.x) && isFraction(value.y)
    && isFraction(value.width) && value.width > 0
    && isFraction(value.height) && value.height > 0;
}

function readLayout(payload: unknown): WorkspaceLayout | undefined {
  if (!isRecord(payload) || payload.version !== 1 || !isRecord(payload.layout)) return;
  const { windows: storedWindows, order: storedOrder, active, focus } = payload.layout;
  if (!isRecord(storedWindows) || !Array.isArray(storedOrder)) return;

  const windows = createWorkspaceLayout().windows;
  for (const id of projectionIds) {
    const stored = storedWindows[id];
    // Projections added after a layout was saved are not required: they start closed.
    if (stored === undefined && !(coreProjectionIds as readonly string[]).includes(id)) continue;
    if (!isRecord(stored)) return;
    const { status, rect } = stored;
    if (status !== "open" && status !== "minimized" && status !== "closed") return;
    if (rect !== null && !isStoredRect(rect)) return;
    windows[id] = { status, rect };
  }

  const missions = readMissions(payload.layout.missions);
  if (!missions) return;
  const order = storedOrder.filter(isProjectionId);
  if (order.length !== storedOrder.length || new Set(order).size !== order.length) return;
  const layout = { windows, missions, order, active: null, focus: null } as WorkspaceLayout;
  const known = [...projectionIds, ...Object.keys(missions).map(missionProjectionId)];
  if (order.some((id) => !known.includes(id))) return;
  if (known.some((id) => order.includes(id) !== (projectionStatus(layout, id) !== "closed"))) return;
  if (active !== null && (!isProjectionId(active) || projectionStatus(layout, active) !== "open" || active !== order.filter((id) => projectionStatus(layout, id) === "open").at(-1))) return;
  if (focus !== null && (!isProjectionId(focus) || focus !== active)) return;
  return { windows, missions, order, active, focus };
}

export function loadWorkspaceLayout(storage?: WorkspaceStorage): WorkspaceLayout {
  try {
    const json = (storage ?? window.localStorage).getItem(storageKey);
    if (json) {
      const layout = readLayout(JSON.parse(json));
      if (layout) return layout;
    }
  } catch {
    // The workspace can still run when storage is corrupt or unavailable.
  }
  return createWorkspaceLayout();
}

export function saveWorkspaceLayout(layout: WorkspaceLayout, storage?: WorkspaceStorage): void {
  try {
    (storage ?? window.localStorage).setItem(storageKey, JSON.stringify({ version: 1, layout }));
  } catch {
    // Storage restrictions must not interfere with in-memory window actions.
  }
}
