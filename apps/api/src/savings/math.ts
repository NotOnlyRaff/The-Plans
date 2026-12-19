import type { SavingsGlance, SavingsPace, SavingsSummary } from "../../../../packages/contracts/strategy/savings.js";

/** Sprint 09.5.B · calcoli puri delle missioni di risparmio: nessun orologio, nessun database, solo centesimi interi. */
const dayMs = 86_400_000;
/** Giorni medi di un mese civile (365,25 / 12). */
const monthDays = 30.4375;

export interface SavingsRow {
  id: string; title: string; version: number; taskId: string | null;
  openingCents: number | null; cents: number | null; targetCents: number | null;
  due: string | null; missionDue: string | null;
}

/** Per difetto: 999,99 € su 1.000 € è ancora 99%, mai 100% prima del tempo. */
export function savingsPercent(savedCents: number, targetCents: number | null) {
  return targetCents ? Math.floor((savedCents * 100) / targetCents) : null;
}

/** Quanto serve per settimana e per mese da oggi alla scadenza, arrotondato per eccesso al centesimo. Mai oltre ciò che manca. */
export function savingsPace(remainingCents: number | null, due: string | null, today: string): SavingsPace | null {
  if (!remainingCents || !due || due <= today) return null;
  const days = Math.round((Date.parse(due) - Date.parse(today)) / dayMs);
  const per = (unit: number) => Math.min(remainingCents, Math.ceil((remainingCents * unit) / days));
  return { days, weekCents: per(7), monthCents: per(monthDays) };
}

export function summarize(row: SavingsRow, today: string): SavingsSummary {
  const saved = row.cents ?? 0;
  const target = row.targetCents || null;
  const remaining = target === null ? null : Math.max(0, target - saved);
  const due = row.due ?? row.missionDue;
  return {
    positionId: row.id, title: row.title, version: row.version, taskId: row.taskId,
    openingCents: row.openingCents ?? saved, savedCents: saved, targetCents: target, remainingCents: remaining,
    overCents: target === null ? 0 : Math.max(0, saved - target), percent: savingsPercent(saved, target),
    reached: target !== null && saved >= target, due, dueFromMission: !row.due && Boolean(row.missionDue),
    pace: savingsPace(remaining, due, today),
  };
}

export function glance(savedCents: number, targetCents: number): SavingsGlance {
  return { savedCents, targetCents, percent: savingsPercent(savedCents, targetCents) ?? 0, reached: savedCents >= targetCents };
}
