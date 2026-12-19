import { useCallback, useEffect, useState } from "react";
import type { FocusMission, FocusPage } from "@the-plan/contracts";
import { romeDate } from "../temporal/dates";
import { missionRequest, useMissionData } from "./missionClient";

/** Giorno civile Europe/Rome, aggiornato a mezzanotte e quando la scheda torna visibile. */
export function useRomeToday() {
  const [today, setToday] = useState(() => romeDate());
  useEffect(() => {
    const tick = () => { if (!document.hidden) setToday(romeDate()); };
    const id = window.setInterval(tick, 30_000);
    document.addEventListener("visibilitychange", tick);
    return () => { window.clearInterval(id); document.removeEventListener("visibilitychange", tick); };
  }, []);
  return today;
}

const pageSize = 100;

/**
 * L'elenco canonico fino a `limit` principali, più quelle necessarie a raggiungere `includeId` (missione appena creata).
 * Mentre arriva un altro ambito resta leggibile il precedente, dichiarato `stale`: il conteggio usa sempre `data.scope`.
 */
export function useFocusList({ areaId, q, limit, today, includeId }: { areaId: string | null; q: string; limit: number; today: string; includeId: string | null }) {
  const path = `/missions/focus?${new URLSearchParams({ asOf: today, limit: String(limit), ...(areaId ? { areaId } : {}), ...(q ? { q } : {}) })}`;
  const read = useCallback(async (request: string, init?: RequestInit): Promise<FocusPage> => {
    const [base, query] = request.split("?");
    const items: FocusMission[] = [];
    const seen = new Set<string>();
    for (;;) {
      const params = new URLSearchParams(query);
      params.set("limit", String(items.length < limit ? Math.min(pageSize, limit - items.length) : pageSize));
      params.set("offset", String(items.length));
      const page = await missionRequest<FocusPage>(`${base}?${params}`, init);
      const before = items.length;
      for (const item of page.items) if (!seen.has(item.id)) { seen.add(item.id); items.push(item); }
      const enough = items.length >= limit && (!includeId || seen.has(includeId));
      if (!page.hasMore || enough || items.length === before) return { ...page, items, offset: 0 };
    }
  }, [limit, includeId]);
  const result = useMissionData<FocusPage>(path, read);
  const [last, setLast] = useState<FocusPage>();
  if (result.data && result.data !== last) setLast(result.data);
  const data = result.data ?? (result.error ? undefined : last);
  return { data, error: result.error, loading: result.loading, stale: !result.data && Boolean(data) };
}
