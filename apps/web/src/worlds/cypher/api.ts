import type { CypherRecord, CypherRecordKind } from "@the-plan/contracts/world-cypher";
import type { WorldPage } from "@the-plan/contracts/world-registry";
import { missionRequest, mutateMission, useMissionData } from "../../missions/missionClient";
import { worldHref } from "../registry";

export const base = "/world/cypher";
export const href = (path = "", query?: Record<string, string | undefined>) => worldHref("cypher", path, query);
export const request = missionRequest;
export const mutate = mutateMission;
export const useData = useMissionData;

export function useRecords(kind: CypherRecordKind, query = "") {
  return useMissionData<WorldPage<CypherRecord>>(`${base}/records/${kind}${query ? `?${query}` : ""}`);
}

/** Ripresa dell'ultima posizione: preferenza di interfaccia non critica (sessionStorage, mai dati artistici). */
const key = "the-plan.cypher.last";
export function rememberLocation(path: string) {
  try { if (path) window.sessionStorage.setItem(key, path); } catch { /* storage disabled: nothing to resume */ }
}
export function lastLocation() {
  try { return window.sessionStorage.getItem(key); } catch { return null; }
}

export function formatDate(value: string | null | undefined) {
  if (!value) return "";
  return new Intl.DateTimeFormat("it-IT", { day: "numeric", month: "short", year: "numeric", timeZone: "Europe/Rome" }).format(new Date(value));
}

export function formatDuration(ms: number) {
  const s = Math.round(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}
