import { useEffect, useState } from "react";

const changeEvent = "the-plan:data-change";
export const serviceRecoveredEvent = "the-plan:service-recovered";

const PERMANENT_SERVICE_CODES = new Set([
  "db_auth_failed",
  "db_missing",
  "migrations_required",
  "migration_missing",
  "schema_incompatible",
  "env_mismatch",
]);

/** A rejected request that keeps the HTTP status, so editors can recognise a 409 conflict or transient outage. */
export class RequestError extends Error {
  /** details: the rest of the error body, e.g. `{ code: "VERSION", current }` on a 409 conflict (Sprint 03.4.3). */
  constructor(message: string, readonly status: number, readonly details: Record<string, unknown> = {}) {
    super(message);
  }
}

/** Sprint 03.4.3 · a save refused because the stored version is newer than the one the user worked on. */
export function versionConflict(reason: unknown): reason is RequestError {
  return reason instanceof RequestError && reason.status === 409 && reason.details.code === "VERSION";
}

export function isTransientReadError(reason: unknown): boolean {
  if (reason instanceof DOMException && reason.name === "AbortError") return false;
  if (reason instanceof RequestError) {
    const code = typeof reason.details.code === "string" ? reason.details.code : "";
    if (PERMANENT_SERVICE_CODES.has(code)) return false;
    return reason.status === 0 || reason.status === 502 || reason.status === 503 || reason.status === 504;
  }
  return reason instanceof TypeError;
}

export async function missionRequest<T>(path: string, init?: RequestInit): Promise<T> {
  const headers = new Headers(init?.headers);
  if (typeof init?.body === "string" && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");
  let response: Response;
  try {
    response = await fetch("/api" + path, { ...init, headers });
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") throw error;
    throw new RequestError("Connessione all'API locale non riuscita. Verifica che il servizio sia avviato.", 0, { code: "api_unreachable" });
  }
  if (!response.ok) {
    const body = await response.json().catch(() => undefined) as ({ message?: string; code?: string } & Record<string, unknown>) | undefined;
    const message =
      body?.message ||
      (response.status === 503 || response.status === 502 || response.status === 504
        ? "Il servizio locale è temporaneamente non disponibile."
        : "Il servizio dati non è disponibile.");
    throw new RequestError(message, response.status, body ?? {});
  }
  if (response.status === 204) return undefined as T;
  return response.json() as Promise<T>;
}

export function announceMissionChange() {
  window.dispatchEvent(new Event(changeEvent));
}

export function announceServiceRecovery() {
  window.dispatchEvent(new Event(serviceRecoveredEvent));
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

const READ_RETRY_DELAYS_MS = [1_500, 3_000, 6_000];

export function useMissionData<T>(path: string | null, read = missionRequest<T>): MissionLoad<T> {
  const [result, setResult] = useState<{ path: string; data?: T; error?: string }>();

  useEffect(() => {
    if (!path) return;
    let active = true;
    let request: AbortController | undefined;
    let retryTimer: number | undefined;
    let retryIndex = 0;

    function refresh(resetRetries = true) {
      if (resetRetries) retryIndex = 0;
      if (retryTimer !== undefined) {
        window.clearTimeout(retryTimer);
        retryTimer = undefined;
      }
      request?.abort();
      const current = new AbortController();
      request = current;
      void read(path!, { signal: current.signal }).then(
        (data) => {
          if (active && !current.signal.aborted) {
            retryIndex = 0;
            setResult({ path: path!, data });
          }
        },
        (error: unknown) => {
          if (!active || current.signal.aborted) return;
          setResult((prior) => ({
            path: path!,
            data: prior?.path === path ? prior?.data : undefined,
            error: error instanceof Error ? error.message : "Caricamento non riuscito.",
          }));
          if (isTransientReadError(error) && retryIndex < READ_RETRY_DELAYS_MS.length) {
            const delayMs = READ_RETRY_DELAYS_MS[retryIndex++]!;
            retryTimer = window.setTimeout(() => {
              if (active) refresh(false);
            }, delayMs);
          }
        },
      );
    }

    const onChange = () => refresh(true);
    const onRecover = () => refresh(true);

    refresh(true);
    window.addEventListener(changeEvent, onChange);
    window.addEventListener(serviceRecoveredEvent, onRecover);
    window.addEventListener("online", onRecover);
    return () => {
      active = false;
      request?.abort();
      if (retryTimer !== undefined) window.clearTimeout(retryTimer);
      window.removeEventListener(changeEvent, onChange);
      window.removeEventListener(serviceRecoveredEvent, onRecover);
      window.removeEventListener("online", onRecover);
    };
  }, [path, read]);

  return { ...(result?.path === path ? result : {}), loading: Boolean(path && result?.path !== path) };
}

/** Writes NEVER auto-retry on disconnect so no mission, session, or movement is duplicated. */
export async function mutateMission<T>(path: string, method: "POST" | "PUT" | "PATCH" | "DELETE", input?: unknown) {
  const result = await missionRequest<T>(path, { method, body: input === undefined ? undefined : JSON.stringify(input) });
  announceMissionChange();
  return result;
}
