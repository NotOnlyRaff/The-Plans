import type { EconomicEntry, EconomicFlow } from "../strategy/economic.js";

export type FinanceScope = "career" | "project";
export type FinanceTarget = { id: string; title: string; company?: string };
export type CareerAttribution = { experienceId: string; grossCents: number | null; workMinutes: number | null; benefit: string | null };
export type ProjectAllocation = { projectId: string; cents: number };
export type FinanceAttribution = { career: CareerAttribution | null; allocations: ProjectAllocation[]; directProjectId: string | null };
export type BriefcaseMovement = EconomicEntry & FinanceAttribution;
export type BriefcaseFlow = EconomicFlow & {
  grossCents: number | null;
  workMinutes: number | null;
  benefit: string | null;
  recurring: boolean;
  sourceId: string | null;
};
export interface BriefcaseFinanceTotals {
  actualIncome: number;
  actualExpense: number;
  plannedIncome: number;
  plannedExpense: number;
  estimatedIncome: number;
  estimatedExpense: number;
  cashBalance: number;
  plannedBalance: number;
  salaryCents: number;
  reimbursedCents: number;
  grossCents: number | null;
  incomePerHourCents: number | null;
  investmentCents: number;
  recurringCostCents: number;
  marginBps: number | null;
  roiBps: number | null;
  breakEvenDay: string | null;
}
export interface BriefcaseFinanceSummary {
  totals: BriefcaseFinanceTotals;
  months: { month: string; actual: number; future: number }[];
  comparison: { targetId: string; totals: BriefcaseFinanceTotals }[];
  flows: BriefcaseFlow[];
  hasMore: boolean;
  warnings: string[];
}
