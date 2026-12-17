import type { BriefcaseFinanceTotals, BriefcaseFlow, BriefcaseMovement, FinanceScope, ProjectAllocation } from "../../../../../packages/contracts/worlds/briefcase-finance.js";
import { materialize } from "../../economic/snapshot.js";

type AssignedFlow = { targetId: string; flow: BriefcaseFlow };
type Filters = { scope: FinanceScope; targetIds: string[]; from: string; to: string; category?: string; state?: string };

function projectShares(entry: BriefcaseMovement, source?: BriefcaseMovement): ProjectAllocation[] | null {
  if (entry.career) return [];
  if (entry.allocations.length) return entry.allocations;
  const direct = entry.directProjectId;
  if (direct) return [{ projectId: direct, cents: entry.cents }];
  if (entry.projectId) return [];
  if (!source || source.career) return [];
  if (source.allocations.length) return source.cents === entry.cents ? source.allocations : null;
  return source.directProjectId ? [{ projectId: source.directProjectId, cents: entry.cents }] : [];
}

export function projectFinanceFlows(entries: BriefcaseMovement[], filters: Filters) {
  const byId = new Map(entries.map((entry) => [entry.id, entry]));
  const allowed = new Set(filters.targetIds);
  const warnings: string[] = [];
  let unmatchedAllocation = false;
  const assigned: AssignedFlow[] = [];
  for (const flow of materialize(entries, filters.from, filters.to, [], warnings)) {
    if (flow.kind === "transfer" || (filters.category && flow.category !== filters.category) || (filters.state && flow.state !== filters.state)) continue;
    const entry = byId.get(flow.entryId);
    if (!entry) continue;
    const source = entry.sourceId ? byId.get(entry.sourceId) : undefined;
    const career = entry.career ?? (!entry.allocations.length && !entry.projectId ? source?.career : null);
    const scoped: BriefcaseFlow = { ...flow, sourceId: entry.sourceId,
      recurring: entry.cadence !== "once" || Boolean(source && source.cadence !== "once") || entry.category === "abbonamenti",
      grossCents: entry.career?.grossCents ?? null, workMinutes: entry.career?.workMinutes ?? null, benefit: entry.career?.benefit ?? null };
    if (filters.scope === "career") {
      if (career && allowed.has(career.experienceId)) assigned.push({ targetId: career.experienceId, flow: scoped });
    } else {
      const allocations = projectShares(entry, source);
      if (allocations === null) unmatchedAllocation = true;
      for (const part of allocations ?? []) {
        if (allowed.has(part.projectId)) assigned.push({ targetId: part.projectId, flow: { ...scoped, cents: part.cents } });
      }
    }
  }
  if (unmatchedAllocation) warnings.push("Un movimento riconciliato ha un importo diverso dalla previsione ripartita. Attribuisci esplicitamente le quote dell’effettivo.");
  return { assigned, warnings };
}

function ratio(numerator: number, denominator: number, scale: number) {
  if (denominator <= 0) return null;
  const result = Number((BigInt(numerator) * BigInt(scale)) / BigInt(denominator));
  return Number.isSafeInteger(result) ? result : null;
}

export function financeTotals(flows: BriefcaseFlow[]): BriefcaseFinanceTotals {
  const totals: BriefcaseFinanceTotals = { actualIncome: 0, actualExpense: 0, plannedIncome: 0, plannedExpense: 0,
    estimatedIncome: 0, estimatedExpense: 0, cashBalance: 0, plannedBalance: 0, salaryCents: 0, reimbursedCents: 0,
    grossCents: null, incomePerHourCents: null, investmentCents: 0, recurringCostCents: 0,
    marginBps: null, roiBps: null, breakEvenDay: null };
  const dayBalances = new Map<string, number>();
  let knownGross = 0;
  let salaries = 0;
  let missingGross = false;
  let timedIncome = 0;
  let minutes = 0;
  for (const flow of flows) {
    const income = flow.kind === "income";
    if (flow.state === "actual") {
      totals[income ? "actualIncome" : "actualExpense"] += flow.cents;
      dayBalances.set(flow.day, (dayBalances.get(flow.day) ?? 0) + (income ? flow.cents : -flow.cents));
      if (income && flow.category === "stipendio") {
        salaries += 1;
        totals.salaryCents += flow.cents;
        if (flow.grossCents == null) missingGross = true;
        else knownGross += flow.grossCents;
      }
      if (income && flow.category === "rimborsi") totals.reimbursedCents += flow.cents;
      if (income && flow.workMinutes != null) {
        timedIncome += flow.cents;
        minutes += flow.workMinutes;
      }
      if (!income && flow.category === "investimento iniziale") totals.investmentCents += flow.cents;
      if (!income && flow.recurring) totals.recurringCostCents += flow.cents;
    } else if (flow.state === "planned") totals[income ? "plannedIncome" : "plannedExpense"] += flow.cents;
    else if (flow.state === "estimated") totals[income ? "estimatedIncome" : "estimatedExpense"] += flow.cents;
  }
  totals.cashBalance = totals.actualIncome - totals.actualExpense;
  totals.plannedBalance = totals.plannedIncome + totals.estimatedIncome - totals.plannedExpense - totals.estimatedExpense;
  totals.grossCents = salaries && !missingGross ? knownGross : null;
  totals.incomePerHourCents = ratio(timedIncome, minutes, 60);
  totals.marginBps = ratio(totals.cashBalance, totals.actualIncome, 10_000);
  totals.roiBps = ratio(totals.cashBalance, totals.investmentCents, 10_000);
  let cumulative = 0;
  let deficit = false;
  for (const [day, balance] of [...dayBalances].sort(([a], [b]) => a.localeCompare(b))) {
    cumulative += balance;
    if (cumulative < 0) deficit = true;
    else if (deficit && totals.breakEvenDay === null) totals.breakEvenDay = day;
  }
  return totals;
}

export function summarizeFinance(entries: BriefcaseMovement[], filters: Filters, offset: number) {
  const { assigned, warnings } = projectFinanceFlows(entries, filters);
  const byTarget = new Map<string, BriefcaseFlow[]>();
  const consolidated = new Map<string, BriefcaseFlow>();
  const monthly = new Map<string, { month: string; actual: number; future: number }>();
  for (const { targetId, flow } of assigned) {
    const targetEntries = byTarget.get(targetId) ?? [];
    targetEntries.push(flow);
    byTarget.set(targetId, targetEntries);
    const existing = consolidated.get(flow.key);
    consolidated.set(flow.key, { ...flow, cents: (existing?.cents ?? 0) + flow.cents });
    const month = flow.day.slice(0, 7);
    const current = monthly.get(month) ?? { month, actual: 0, future: 0 };
    current[flow.state === "actual" ? "actual" : "future"] += flow.kind === "income" ? flow.cents : -flow.cents;
    monthly.set(month, current);
  }
  const flows = [...consolidated.values()];
  return {
    totals: financeTotals(flows),
    months: [...monthly.values()],
    comparison: [...byTarget].map(([targetId, records]) => ({ targetId, totals: financeTotals(records) })),
    flows: flows.slice().reverse().slice(offset, offset + 50),
    hasMore: flows.length > offset + 50,
    warnings,
  };
}
