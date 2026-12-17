import type { BreakCover, BreakInput, BreakItem, BreakKind } from "@the-plan/contracts/world-break";
import type { BreakLegacyCatalog } from "@the-plan/contracts/world-break-catalog";
import type { WorldPage } from "@the-plan/contracts/world-registry";
import { announceMissionChange, missionRequest, mutateMission, useMissionData } from "../../missions/missionClient";
import { worldHref } from "../registry";

export const breakBase = "/world/break";
export const breakHref = (path = "", query?: Record<string, string | undefined>) => worldHref("break", path, query);
export const audioUrl = (id: string) => `/api${breakBase}/audio/${encodeURIComponent(id)}`;
export const coverUrl = (id: string) => `/api${breakBase}/covers/${encodeURIComponent(id)}`;

export function useCatalog() {
  return useMissionData<BreakLegacyCatalog>(`${breakBase}/catalog`);
}

export function recordsPath(kind: BreakKind, params?: Record<string, string>) {
  const search = params ? new URLSearchParams(params).toString() : "";
  return `${breakBase}/records/${kind}${search ? `?${search}` : ""}`;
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

export const bootstrapBookCollections = () => mutateMission<BreakItem[]>(`${breakBase}/collections/bootstrap`, "POST");
export const reorderBookCollections = (ids: string[]) => mutateMission<BreakItem[]>(`${breakBase}/collections/reorder`, "POST", { ids });

export async function uploadBreakCover(file: File): Promise<BreakCover> {
  const result = await missionRequest<BreakCover>(`${breakBase}/covers`, {
    method: "POST",
    body: file,
    headers: { "Content-Type": "application/octet-stream", "X-File-Name": encodeURIComponent(file.name) },
  });
  announceMissionChange();
  return result;
}

export const asText = (value: unknown) => typeof value === "string" ? value : typeof value === "number" ? String(value) : "";

export const asStringArray = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((entry): entry is string => typeof entry === "string" && entry.length > 0) : [];

export function resolveCoverSrc(data?: Record<string, unknown>, fallbackImage?: string): string {
  const coverId = asText(data?.coverId);
  if (coverId) return coverUrl(coverId);
  const external = asText(data?.coverUrl) || fallbackImage || "";
  return external;
}
