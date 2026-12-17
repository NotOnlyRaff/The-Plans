import type { Pool } from "pg";
import type { TimeAnalysis } from "../../../../packages/contracts/strategy/strategic-time.js";
import type { EconomicAnalysis } from "../../../../packages/contracts/strategy/economic.js";
import { evaluateEconomy } from "../economic/projection.js";
import { captureEconomicSnapshot } from "../economic/snapshot.js";
import { plusDay } from "../mission/planning.js";
import { captureTimeSnapshot } from "../strategic/timeSnapshot.js";
import { evaluateTime } from "../strategic/timeAnalysis.js";

/** Current time situation of a period, from the Temporal Intelligence engine with no hypothetical change. */
export async function timeSituation(pool: Pool, from: string, to: string): Promise<TimeAnalysis> {
  const selection = { calendar: true, preferences: true, recurrences: true, seasonId: null };
  const snapshot = await captureTimeSnapshot(pool, from, to, selection);
  return evaluateTime(snapshot, { mode: "macro", grouping: "month", selection, changes: [], allocations: [], constraints: [] });
}

/** Current economic situation of a period, from the Economic Intelligence engine with no hypothetical change. */
export async function economicSituation(pool: Pool, from: string, to: string): Promise<EconomicAnalysis> {
  const selection = { ledger: true, positions: true, accountIds: [] };
  const snapshot = await captureEconomicSnapshot(pool, from, to, selection);
  return evaluateEconomy(snapshot, { selection, opening: null, reserveCents: null, mode: "macro", grouping: "month", changes: [], debts: [], links: [] });
}

export const clipPeriod = (from: string, to: string, days = 365) => {
  const limit = plusDay(from, days);
  return to > limit ? { from, to: limit, clipped: true } : { from, to, clipped: false };
};

export const euros = (cents: number | null) => cents === null ? null : Math.round(cents) / 100;
