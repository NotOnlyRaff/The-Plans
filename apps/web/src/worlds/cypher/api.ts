import { useEffect, useState } from "react";
import type { WorldProject } from "@the-plan/contracts";
import type { CypherFigure, CypherRecord, CypherRecordKind } from "@the-plan/contracts/world-cypher";
import type { WorldPage } from "@the-plan/contracts/world-registry";
import { missionRequest, mutateMission, useMissionData } from "../../missions/missionClient";
import { worldHref } from "../registry";

export const base = "/world/cypher";
export const href = (path = "", query?: Record<string, string | undefined>) => worldHref("cypher", path, query);
export const request = missionRequest;
/** Every write announces the change, so the lists on screen refresh by themselves. */
export const mutate = mutateMission;
export const useData = useMissionData;

/** Like `useData`, but keeps the previous rows on screen while a new filter is loading (no flicker while typing). */
export function useSettled<T>(path: string | null) {
  const result = useMissionData<T>(path);
  const [last, setLast] = useState<T | undefined>(undefined);
  if (result.data !== undefined && result.data !== last) setLast(result.data);
  return { data: result.data ?? last, error: result.error, loading: result.loading && last === undefined };
}

export function useRecords(kind: CypherRecordKind, query = "") {
  return useSettled<WorldPage<CypherRecord>>(`${base}/records/${kind}${query ? `?${query}` : ""}`);
}

export const useFigures = () => useSettled<{ items: CypherFigure[] }>(`${base}/rhetoric`);

/** Canonical projects of the rap area, without the archived ones. */
export function useProjects() {
  const result = useSettled<WorldProject[]>("/worlds/rap/projects");
  return { ...result, data: result.data?.filter((project) => !project.archivedAt) };
}

export function useDebounced(value: string, delay = 220) {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = window.setTimeout(() => setSettled(value), delay);
    return () => window.clearTimeout(timer);
  }, [value, delay]);
  return settled;
}

export function formatDate(value: string | null | undefined) {
  if (!value) return "";
  return new Intl.DateTimeFormat("it-IT", { day: "numeric", month: "short", year: "numeric", timeZone: "Europe/Rome" }).format(new Date(value));
}

export const formLabels: Record<string, string> = {
  rap: "Rap", canzone: "Canzone", "spoken-word": "Spoken word", poesia: "Poesia", libero: "Libero", monologo: "Monologo",
};
/** Forms offered to the owner; «monologo» stays readable on the texts that already use it. */
export const formOptions = ["rap", "canzone", "spoken-word", "poesia", "libero"] as const;

export const linesLabel = (count: number) => (count === 1 ? "1 riga" : `${count} righe`);
