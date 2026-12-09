import type { BreakAudio, BreakInput, BreakItem, BreakKind } from "@the-plan/contracts/world-break";
import type { BreakLegacyCatalog } from "@the-plan/contracts/world-break-catalog";
import type { WorldPage } from "@the-plan/contracts/world-registry";
import { announceMissionChange, missionRequest, mutateMission, useMissionData } from "../../missions/missionClient";
import { worldHref } from "../registry";

export const breakBase = "/world/break";
export const musicArea = "/worlds/musica";
export const breakHref = (path = "", query?: Record<string, string | undefined>) => worldHref("break", path, query);
export const audioUrl = (id: string) => `/api${breakBase}/audio/${encodeURIComponent(id)}`;

export function useCatalog() {
  return useMissionData<BreakLegacyCatalog>(`${breakBase}/catalog`);
}

export function recordsPath(kind: BreakKind, params?: Record<string, string>) {
  const search = params ? new URLSearchParams(params).toString() : "";
  return `${breakBase}/records/${kind}${search ? `?${search}` : ""}`;
}

export function useBreakPage(kind: BreakKind, params?: Record<string, string>) {
  return useMissionData<WorldPage<BreakItem>>(recordsPath(kind, params));
}

async function readAllBreakRows(path: string, init?: RequestInit): Promise<BreakItem[]> {
  const items = new Map<string, BreakItem>();
  const separator = path.includes("?") ? "&" : "?";
  for (let offset = 0; ; offset += 100) {
    const page = await missionRequest<WorldPage<BreakItem>>(`${path}${separator}limit=100&offset=${offset}`, init);
    for (const entry of page.items) items.set(entry.id, entry);
    if (offset + page.items.length >= page.total || page.items.length === 0 || offset >= 10000) break;
  }
  return [...items.values()];
}

export function useBreakRows(kind: BreakKind, params?: Record<string, string>, enabled = true) {
  return useMissionData<BreakItem[]>(enabled ? recordsPath(kind, params) : null, readAllBreakRows);
}

export const addBreak = (kind: BreakKind, input: BreakInput) => mutateMission<BreakItem>(recordsPath(kind), "POST", input);
export const changeBreak = (row: BreakItem, input: Partial<BreakInput> & { archived?: boolean }) =>
  mutateMission<BreakItem>(`${breakBase}/record/${row.id}`, "PATCH", { ...input, expectedVersion: row.version });
export const asText = (value: unknown) => typeof value === "string" ? value : typeof value === "number" ? String(value) : "";
export const browserDate = () => new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Rome" }).format(new Date());

export async function uploadBreakAudio(file: File, title: string, provenance: string) {
  const params = new URLSearchParams({ title, provenance });
  const result = await missionRequest<BreakAudio>(`${breakBase}/audio?${params}`, {
    method: "POST", body: file, headers: { "Content-Type": "application/octet-stream", "X-File-Name": encodeURIComponent(file.name) },
  });
  announceMissionChange();
  return result;
}

export function missionMusicHref(input?: { projectId?: string | null; goalId?: string | null }) {
  const params = new URLSearchParams({ area: "musica" });
  if (input?.projectId) params.set("project", input.projectId);
  if (input?.goalId) params.set("goal", input.goalId);
  return `#/mission/new?${params}`;
}
