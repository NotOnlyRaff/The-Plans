import { useEffect, useState } from "react";

const changeEvent = "the-plan:data-change";

/** A rejected request that keeps the HTTP status, so editors can recognise a 409 conflict. */
export class RequestError extends Error {
  /** details: the rest of the error body, e.g. `{ code: "VERSION", current }` on a 409 conflict (Sprint 03.4.3). */
  constructor(message: string, readonly status: number, readonly details: Record<string, unknown> = {}) { super(message); }
}

/** Sprint 03.4.3 · a save refused because the stored version is newer than the one the user worked on. */
export function versionConflict(reason: unknown): reason is RequestError {
  return reason instanceof RequestError && reason.status === 409 && reason.details.code === "VERSION";
}

export async function missionRequest<T>(path: string, init?: RequestInit): Promise<T> {
  const headers = new Headers(init?.headers);
  if (typeof init?.body === "string" && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");
  const response = await fetch("/api" + path, { ...init, headers });
  if (!response.ok) {
    const body = await response.json().catch(() => undefined) as ({ message?: string } & Record<string, unknown>) | undefined;
    throw new RequestError(body?.message || "Il servizio dati non è disponibile.", response.status, body ?? {});
  }
  if (response.status === 204) return undefined as T;
  return response.json() as Promise<T>;
}

export function announceMissionChange() {
  window.dispatchEvent(new Event(changeEvent));
}

type MissionLoad<T> = { data?: T; error?: string; loading: boolean };

export async function readPages<T extends { id: string }>(path: string, init?: RequestInit): Promise<T[]> {
  const size = 100;
  const items = new Map<string, T>();
  for (let offset = 0; ; offset += size) {
    const separator = path.includes("?") ? "&" : "?";
    const page = await missionRequest<T[]>(`${path}${separator}limit=${size}&offset=${offset}`, init);
    for (const item of page) items.set(item.id, item);
    if (page.length < size) return [...items.values()];
  }
}

export function usePagedMissions<T extends { id: string }>(path: string | null) {
  return useMissionData<T[]>(path, readPages<T>);
}

export function useMissionData<T>(path: string | null, read = missionRequest<T>): MissionLoad<T> {
  const [result, setResult] = useState<{ path: string; data?: T; error?: string }>();

  useEffect(() => {
    if (!path) return;
    let active = true;
    let request: AbortController | undefined;
    function refresh() {
      request?.abort();
      const current = new AbortController();
      request = current;
      void read(path!, { signal: current.signal }).then(
        (data) => { if (active && !current.signal.aborted) setResult({ path: path!, data }); },
        (error: unknown) => {
          if (active && !current.signal.aborted) setResult((prior) => ({ path: path!, data: prior?.path === path ? prior?.data : undefined, error: error instanceof Error ? error.message : "Caricamento non riuscito." }));
        },
      );
    }

    refresh();
    window.addEventListener(changeEvent, refresh);
    return () => {
      active = false;
      request?.abort();
      window.removeEventListener(changeEvent, refresh);
    };
  }, [path, read]);

  return { ...(result?.path === path ? result : {}), loading: Boolean(path && result?.path !== path) };
}

export async function mutateMission<T>(path: string, method: "POST" | "PUT" | "PATCH" | "DELETE", input?: unknown) {
  const result = await missionRequest<T>(path, { method, body: input === undefined ? undefined : JSON.stringify(input) });
  announceMissionChange();
  return result;
}
