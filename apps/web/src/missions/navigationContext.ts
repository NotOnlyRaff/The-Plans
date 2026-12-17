import { sectors } from "../cosmic/sectors";

// Sprint 03.4.1: where the user opened a mission from, and how far each view was scrolled.
// Everything lives in sessionStorage, so it survives a reload of the tab but not a new tab.
const originKey = "the-plan.navigation.origin";
const scrollKey = "the-plan.navigation.scroll";
const maxPositions = 60;

export function isMissionRoute(route: string) {
  return /^#\/(task\/|mission\/new)/.test(route);
}

function normalise(route: string) {
  return route && route !== "#" ? route : "#/";
}

function read<T>(key: string, fallback: T): T {
  try { return (JSON.parse(sessionStorage.getItem(key) ?? "null") as T | null) ?? fallback; }
  catch { return fallback; }
}

function write(key: string, value: unknown) {
  try { sessionStorage.setItem(key, JSON.stringify(value)); }
  catch { /* Navigation still works without storage, only the memory is lost. */ }
}

/** The view (area section, filtered Task Matrix, Command Center) the current mission was opened from. */
export function readOrigin(): string | undefined {
  const origin = read<string | null>(originKey, null);
  return origin && !isMissionRoute(origin) ? origin : undefined;
}

const originListeners = new Set<() => void>();
export function subscribeOrigin(notify: () => void) {
  originListeners.add(notify);
  return () => { originListeners.delete(notify); };
}

const worldLabels: Record<string, string> = {
  body: "THE BODY",
  academy: "THE ACADEMY",
  briefcase: "THE BRIEFCASE",
  break: "THE BREAK",
  cypher: "THE CYPHER",
  mind: "THE MIND",
};

export function originLabel(route: string) {
  const path = route.split("?")[0];
  if (path === "#/calendar") return "Temporal Command";
  if (path === "#/tasks") return "Task Matrix";
  if (path?.startsWith("#/task/")) return "Missione";
  if (path?.startsWith("#/mondo/")) {
    const [, worldId = "", section = ""] = path.slice("#/".length).split("/");
    const worldTitle = worldLabels[worldId];
    if (worldTitle) return section === "missioni" ? `${worldTitle} · Missioni` : worldTitle;
  }
  const sector = sectors.find((entry) => path === `#/settori/${entry.id}`);
  if (sector) return sector.title;
  if (path === "#/stato") return "Stato dei servizi";
  return "Command Center";
}

const positions: Record<string, number> = read(scrollKey, {});
let order: string[] = Object.keys(positions);
let current = typeof location === "undefined" ? "#/" : normalise(location.hash);
let traversed = false;
let flush: number | undefined;

function persist() {
  flush = undefined;
  write(scrollKey, positions);
}

function remember(route: string, y: number) {
  if (!(route in positions)) {
    order.push(route);
    while (order.length > maxPositions) delete positions[order.shift()!];
  }
  positions[route] = Math.max(0, Math.round(y));
  if (flush === undefined) flush = window.setTimeout(persist, 150);
}

if (typeof window !== "undefined") {
  history.scrollRestoration = "manual";
  window.addEventListener("scroll", () => remember(current, window.scrollY), { passive: true });
  window.addEventListener("pagehide", () => { remember(current, window.scrollY); persist(); });
  // Registered when the module loads, so before useGuardedRoute stamps the entry: an entry that
  // already carries planPosition is one the user is coming back to (Back/Forward), not a new one.
  window.addEventListener("hashchange", () => {
    traversed = history.state?.planPosition !== undefined;
    // The old view is still on screen here: keep its exact position even if no scroll event was sent yet.
    remember(current, window.scrollY);
  });
}

/**
 * Sprint 03.4.4 · Holographic Mission Architect. `#/?proiezione=<id>` opens a mission as a projection of the
 * Command Center. The page it was opened from is its origin: closing the projection goes back there.
 */
const projectionParam = "proiezione";
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function projectionHref(taskId: string) {
  return `#/?${projectionParam}=${taskId}`;
}

export function projectionRouteTask(route: string): string | null {
  const [path, query = ""] = normalise(route).split("?");
  if (path !== "#/") return null;
  const id = new URLSearchParams(query).get(projectionParam);
  return id && uuid.test(id) ? id : null;
}

/** Both routes show the Command Center (Home, or Home asked to project a mission): nothing is unmounted. */
export function staysInCommandCenter(from: string, to: string) {
  return [from, to].every((route) => normalise(route).split("?")[0] === "#/");
}

let pendingProjection: { taskId: string; origin: string | null } | undefined;
let returningFromProjection = false;

/**
 * The projection the last route change asked for, with the page it came from; read once. The caller replaces the
 * request with `#/`, so a reload or Back does not reopen a projection the user may have closed since.
 */
export function takeProjectionRequest() {
  const request = pendingProjection;
  pendingProjection = undefined;
  return request;
}

/** Closing a projection opened from a page goes back to that page, at the reading position it had. */
export function returnFromProjection(origin: string) {
  if (normalise(origin) === current) return;
  returningFromProjection = true;
  location.assign(origin);
}

let cancelRestore: (() => void) | undefined;

function restore(target: number) {
  cancelRestore?.();
  window.scrollTo(0, 0);
  if (target <= 0) return;
  const started = performance.now();
  let frame = 0;
  const stop = () => {
    cancelAnimationFrame(frame);
    for (const type of ["wheel", "touchstart", "keydown", "pointerdown"]) window.removeEventListener(type, stop, true);
    if (cancelRestore === stop) cancelRestore = undefined;
  };
  // Lists arrive asynchronously: wait until the page is tall enough, but give up if the user scrolls.
  const step = () => {
    const room = document.documentElement.scrollHeight - window.innerHeight;
    if (room >= target - 1 || performance.now() - started > 4000) {
      window.scrollTo(0, Math.min(target, Math.max(room, 0)));
      stop();
      return;
    }
    frame = requestAnimationFrame(step);
  };
  for (const type of ["wheel", "touchstart", "keydown", "pointerdown"]) window.addEventListener(type, stop, true);
  cancelRestore = stop;
  frame = requestAnimationFrame(step);
}

/** First render of the tab (also after a reload): put the view back where it was. */
export function enterInitialRoute(route: string) {
  current = normalise(route);
  const taskId = projectionRouteTask(current);
  if (taskId) pendingProjection = { taskId, origin: null };
  restore(positions[current] ?? 0);
}

/**
 * Called once per committed route change, before paint. Remembers the origin of a mission and
 * restores the scroll position when the user goes back (Back/Forward, return link, parent link).
 */
export function enterRoute(previous: string, next: string) {
  const from = normalise(previous);
  const to = normalise(next);
  const wasTraversal = traversed;
  const wasReturn = returningFromProjection;
  traversed = false;
  returningFromProjection = false;
  current = to;
  const projected = projectionRouteTask(to);
  if (projected) pendingProjection = { taskId: projected, origin: projectionRouteTask(from) || from === "#/" ? null : from };
  if (isMissionRoute(to) && !isMissionRoute(from)) {
    // A new mission context starts: forget scroll positions of missions opened from a previous one.
    for (const route of Object.keys(positions)) if (isMissionRoute(route)) delete positions[route];
    order = order.filter((route) => route in positions);
    write(originKey, from);
    for (const notify of originListeners) notify();
  }
  const returning = isMissionRoute(from) && (to === readOrigin() || isMissionRoute(to));
  if (wasTraversal || returning || wasReturn) restore(positions[to] ?? 0);
  // Switching section or filter inside the same view keeps the reading position, as before.
  else if (from.split("?")[0] === to.split("?")[0]) cancelRestore?.();
  else restore(0);
}
