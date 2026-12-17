import type { WorldPage } from "@the-plan/contracts/world-registry";
import type { BriefcaseKind, BriefcaseRecord } from "@the-plan/contracts/world-briefcase";
import { missionRequest, useMissionData } from "../../../missions/missionClient";
import { base } from "../config";

async function readAll(path: string, init?: RequestInit) {
  const items: BriefcaseRecord[] = [];
  for (;;) {
    const page = await missionRequest<WorldPage<BriefcaseRecord>>(`${path}&limit=100&offset=${items.length}`, init);
    items.push(...page.items);
    if (!page.items.length || items.length >= page.total) return items;
  }
}

/** Every record of a kind (the API pages by 100): lists filter it live, with no silent cut. */
export function useRecords(kind: BriefcaseKind, { archived = false, projectId }: { archived?: boolean; projectId?: string } = {}) {
  const query = new URLSearchParams({ archived: String(archived), ...(projectId && { projectId }) });
  return useMissionData<BriefcaseRecord[]>(`${base}/records/${kind}?${query}`, readAll);
}

export const message = (reason: unknown, fallback = "Operazione non riuscita.") => reason instanceof Error ? reason.message : fallback;
