
export type EconomicState = "actual" | "planned" | "estimated" | "cancelled";
export type EconomicKind = "observation" | "income" | "expense" | "transfer" | "aggregate-income" | "aggregate-expense";
export type Cadence = "once" | "weekly" | "monthly" | "yearly";
export interface EconomicAccount {
  id: string; title: string; kind: "account" | "cash"; version: number;
}
export interface EconomicEntry {
  id: string; title: string; kind: EconomicKind; state: EconomicState; cents: number;
  day: string; until: string | null; cadence: Cadence; category: string;
  accountId: string | null; toAccountId: string | null;
  sourceId: string | null; occurrenceDay: string | null;
  goalId: string | null; projectId: string | null; taskId: string | null; positionId: string | null;
  version: number;
}
export interface EconomicPosition {
  id: string; title: string; kind: "debt" | "receivable" | "savings" | "reserve";
  goalId: string | null; cents: number | null; targetCents: number | null; due: string | null;
  datePrecision: "exact" | "indicative"; initialCents: number | null; monthlyCents: number | null;
  firstDue: string | null; nominalBps: number | null; aprBps: number | null; feesCents: number | null; version: number;
  /** Sprint 09.5.B · presenti solo negli elenchi: apertura del registro versamenti e missione di risparmio collegata. */
  openingCents?: number | null; taskId?: string | null; taskTitle?: string | null;
}
export interface EconomicFlow {
  key: string; entryId: string; title: string; day: string; state: EconomicState | "hypothesis";
  kind: "income" | "expense" | "transfer"; cents: number; category: string;
  accountId: string | null; toAccountId: string | null; positionId: string | null; periodStart?: string;
}
export interface EconomicSelection { ledger: boolean; positions: boolean; accountIds: string[] }
export interface EconomicSnapshot {
  version: 1; from: string; to: string; currency: "EUR"; fingerprint: string; capturedAt: string;
  selection: EconomicSelection; accounts: (EconomicAccount & { openingCents: number | null })[];
  openingCents: number | null; flows: EconomicFlow[]; positions: EconomicPosition[]; warnings: string[];
}
export type EconomicEstimate = { low: number; central: number; high: number };
export type EconomicChange =
  | { kind: "add"; title: string; direction: "income" | "expense"; day: string; until: string | null; cadence: Cadence; amount: EconomicEstimate }
  | { kind: "replace" | "suspend"; entryId: string; from: string; to: string; amount?: EconomicEstimate }
  | { kind: "delay"; key: string; day: string };
export interface DebtAlternative { positionId: string; day: string; extraCents: number; payoff: boolean; replaceLinked?: boolean }
export interface EconomicHypotheses {
  selection: EconomicSelection; opening: EconomicEstimate | null; reserveCents: number | null;
  mode: "macro" | "micro" | "dynamic"; grouping: "day" | "month" | "year";
  changes: EconomicChange[]; debts: DebtAlternative[];
  links: { timeChange: number; economicChange: number; explanation: string }[];
}
export interface EconomicPeriod {
  from: string; to: string; inflow: number; outflow: number; net: number;
  closing: number | null; low: number | null;
}
export interface EconomicPath {
  opening: number | null; closing: number | null; minimum: number | null;
  firstBelowReserve: string | null; firstNegative: string | null;
  actualIncome: number; actualExpense: number; expectedIncome: number; expectedExpense: number;
  byCategory: Record<string, { income: number; expense: number }>; periods: EconomicPeriod[];
  possibleIntradayShortfall: string | null;
}
export interface DebtPayment { day: string; payment: number; principal: number; interest: number; fee: number; remaining: number }
export interface DebtResult {
  source: "theoretical"; positionId: string; payments: DebtPayment[]; totalInterest: number | null;
  end: string | null; limitation: string | null;
}
export interface EconomicAnalysis {
  version: 1; snapshot: EconomicSnapshot; input: EconomicHypotheses;
  original: EconomicPath; favorable: EconomicPath; prudent: EconomicPath; adverse: EconomicPath;
  flows: EconomicFlow[]; warnings: string[]; reserveCents: number | null;
  debts: { baseline: DebtResult; alternative: DebtResult }[];
  savings: { id: string; title: string; earmarked: number | null; target: number | null; firstTarget: string | null; nextContribution: number | null; late: boolean | null; reached: boolean | null }[];
}
