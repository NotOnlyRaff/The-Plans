import { describe, expect, it } from "vitest";
import type { BriefcaseMovement } from "@the-plan/contracts/briefcase-finance";
import { summarizeFinance } from "../../src/worlds/briefcase/finance-projection.js";

function entry(input: Partial<BriefcaseMovement> & Pick<BriefcaseMovement, "id">): BriefcaseMovement {
  return {
    title: "Test sintetico", kind: "income", state: "actual", cents: 10000, day: "2040-01-02",
    category: "vendite", cadence: "once", until: null, accountId: "account", toAccountId: null,
    sourceId: null, occurrenceDay: null, goalId: null, positionId: null, projectId: null, taskId: null, version: 1,
    career: null, directProjectId: null, allocations: [], ...input,
  };
}
const interval = { from: "2040-01-01", to: "2040-02-29" };

describe("Briefcase · attribuzioni economiche", () => {
  it("raggruppa una spesa ripartita al centesimo senza moltiplicare il consolidato", () => {
    const cost = entry({ id: "cost", kind: "expense", cents: 3001,
      allocations: [{ projectId: "A", cents: 2001 }, { projectId: "B", cents: 1000 }] });
    const direct = entry({ id: "direct", directProjectId: "A", cents: 5023 });
    const transfer = entry({ id: "transfer", kind: "transfer", cents: 4000, directProjectId: "A", toAccountId: "other" });
    const { totals, flows, comparison } = summarizeFinance([cost, direct, transfer], { ...interval, scope: "project", targetIds: ["A", "B"] }, 0);
    expect(totals).toMatchObject({ actualIncome: 5023, actualExpense: 3001, cashBalance: 2022 });
    expect(flows.filter((item) => item.entryId === "cost").map((item) => item.cents)).toEqual([3001]);
    expect(comparison.find((item) => item.targetId === "A")?.totals.actualExpense).toBe(2001);
    expect(comparison.find((item) => item.targetId === "B")?.totals.actualExpense).toBe(1000);
  });

  it("sostituisce una sola occorrenza della previsione e conserva l’attribuzione del progetto", () => {
    const plan = entry({ id: "plan", day: "2040-01-31", cadence: "monthly", state: "planned", cents: 10001, directProjectId: "A" });
    const realized = entry({ id: "realized", day: "2040-02-01", sourceId: plan.id, occurrenceDay: "2040-01-31", cents: 10002 });
    const { totals, flows } = summarizeFinance([plan, realized], { ...interval, scope: "project", targetIds: ["A"] }, 0);
    expect(totals).toMatchObject({ actualIncome: 10002, plannedIncome: 10001 });
    expect(flows.map((item) => item.day)).toEqual(["2040-02-29", "2040-02-01"]);
  });

  it("richiede quote esplicite quando l’effettivo ripartito differisce dalla previsione", () => {
    const plan = entry({ id: "split", kind: "expense", state: "planned", cents: 3000,
      allocations: [{ projectId: "A", cents: 2000 }, { projectId: "B", cents: 1000 }] });
    const paid = entry({ id: "paid", kind: "expense", sourceId: "split", occurrenceDay: plan.day, cents: 3500 });
    const { totals, warnings } = summarizeFinance([plan, paid], { ...interval, scope: "project", targetIds: ["A", "B"] }, 0);
    expect(totals).toMatchObject({ actualExpense: 0, plannedExpense: 0 });
    expect(warnings).toHaveLength(1);
  });

  it("tiene lordo, rimborsi e minuti separati dal netto incassato", () => {
    const career = { experienceId: "experience", grossCents: 160003, workMinutes: 9600, benefit: "Pasto" };
    const salary = entry({ id: "salary", cents: 100005, category: "stipendio", career });
    const expense = entry({ id: "expense", kind: "expense", cents: 2005, career: { ...career, grossCents: null, workMinutes: null } });
    const reimbursement = entry({ id: "claim", category: "rimborsi", cents: 2005, career: { ...career, grossCents: null, workMinutes: null } });
    const filters = { ...interval, scope: "career" as const, targetIds: ["experience"] };
    expect(summarizeFinance([salary, expense, reimbursement], filters, 0).totals)
      .toMatchObject({ actualIncome: 102010, salaryCents: 100005, grossCents: 160003, actualExpense: 2005, reimbursedCents: 2005,
        cashBalance: 100005, incomePerHourCents: 625 });
    const extraSalary = entry({ id: "extra", category: "stipendio", career: { ...career, grossCents: null } });
    expect(summarizeFinance([salary, extraSalary], filters, 0).totals.grossCents).toBeNull();
  });
});
