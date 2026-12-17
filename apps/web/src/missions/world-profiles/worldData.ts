import { useEffect, useState } from "react";
import { RequestError } from "../missionClient";

type LoadState<T> = { data?: T; error?: string };

export function notifyWorldDataChanged() {
  window.dispatchEvent(new Event("the-plan:data-change"));
}

export async function worldRequest<T>(path: string, method = "GET", payload?: object, signal?: AbortSignal): Promise<T> {
  const response = await fetch(path, {
    method,
    signal,
    ...(payload ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) } : {}),
  });
  if (!response.ok) {
    const body: unknown = await response.json().catch(() => undefined);
    if (body && typeof body === "object" && "message" in body && typeof body.message === "string") {
      throw new RequestError(body.message, response.status);
    }
    if (response.status === 503) throw new RequestError("Il database locale non è disponibile.", 503);
    throw new RequestError("La richiesta non è riuscita. Riprova.", response.status);
  }
  return response.json() as Promise<T>;
}

export function useWorldRequest<T>(path: string): LoadState<T> {
  const [state, setState] = useState<{ path: string; value: LoadState<T> }>({ path, value: {} });

  useEffect(() => {
    let controller: AbortController | undefined;
    function load() {
      controller?.abort();
      const current = new AbortController();
      controller = current;
      void worldRequest<T>(path, "GET", undefined, current.signal).then(
        (data) => {
          if (!current.signal.aborted) setState({ path, value: { data } });
        },
        (reason: unknown) => {
          if (!current.signal.aborted) {
            setState({ path, value: { error: reason instanceof Error ? reason.message : "Caricamento non riuscito." } });
          }
        },
      );
    }
    load();
    window.addEventListener("the-plan:data-change", load);
    return () => {
      controller?.abort();
      window.removeEventListener("the-plan:data-change", load);
    };
  }, [path]);

  return state.path === path ? state.value : {};
}
