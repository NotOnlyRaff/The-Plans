import { worldMeta } from "../../missions/focusLabels";

/** Sprint 09.2 · la vista del pannello Missioni: resta com'era dopo un Dossier, una chiusura o un ricaricamento della scheda. */
export type PanelView = { areaId: string | null; query: string; limit: number; open: string[]; scroll: number };

const storageKey = "the-plan.missions-panel.v1";
const empty: PanelView = { areaId: null, query: "", limit: 20, open: [], scroll: 0 };

export function readPanelView(value: unknown): PanelView {
  if (!value || typeof value !== "object") return empty;
  const { areaId, query, limit, open, scroll } = value as Record<string, unknown>;
  return {
    areaId: typeof areaId === "string" && (areaId === "none" || Object.hasOwn(worldMeta, areaId)) ? areaId : null,
    query: typeof query === "string" ? query.slice(0, 200) : "",
    limit: typeof limit === "number" && Number.isInteger(limit) && limit >= 20 && limit <= 2000 ? limit : 20,
    open: Array.isArray(open) ? open.filter((id): id is string => typeof id === "string").slice(0, 100) : [],
    scroll: typeof scroll === "number" && scroll > 0 ? scroll : 0,
  };
}

export function loadPanelView(): PanelView {
  try { return readPanelView(JSON.parse(sessionStorage.getItem(storageKey) ?? "null")); } catch { return empty; }
}

export function savePanelView(view: PanelView) {
  try { sessionStorage.setItem(storageKey, JSON.stringify(view)); } catch { /* Senza memoria il pannello funziona, riparte solo dalla vista iniziale. */ }
}
