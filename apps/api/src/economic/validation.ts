
import type { EconomicEntry, EconomicEstimate, EconomicHypotheses, EconomicPosition, EconomicSelection } from "../../../../packages/contracts/strategy/economic.js";
import { choice, date, id, invalid, object, text } from "../strategic/validation.js";
import { range } from "./dates.js";

export const maxCents = 100_000_000_000;
export function integer(value: unknown, min: number, max: number) {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < min || value > max) invalid("Importo o numero fuori intervallo.");
  return value;
}
export function money(value: unknown, min = 0) { return integer(value, min, maxCents); }
const optionalMoney = (value: unknown) => value == null ? null : money(value);
const optionalDate = (value: unknown) => value == null || value === "" ? null : date(value);
const optionalId = (value: unknown) => value == null || value === "" ? null : id(text(value, 36, true)).toLowerCase();
const cadences = ["once", "weekly", "monthly", "yearly"] as const;
function list(value: unknown, max: number) {
  if (!Array.isArray(value) || value.length > max) invalid("Troppi elementi o elenco non valido.");
  return value;
}

export function account(value: unknown) {
  const body = object(value);
  return { title: text(body.title, 160, true), kind: choice(body.kind, ["account", "cash"]) };
}
export function entry(value: unknown): Omit<EconomicEntry, "id" | "version"> {
  const body = object(value);
  const kind = choice(body.kind, ["observation", "income", "expense", "transfer", "aggregate-income", "aggregate-expense"]);
  const state = choice(body.state, ["actual", "planned", "estimated", "cancelled"]);
  const cadence = choice(body.cadence ?? "once", cadences);
  const day = date(body.day), until = optionalDate(body.until);
  const aggregate = kind === "aggregate-income" || kind === "aggregate-expense";
  const accountId = optionalId(body.accountId), toAccountId = optionalId(body.toAccountId);
  const sourceId = optionalId(body.sourceId), occurrenceDay = optionalDate(body.occurrenceDay);
  if (aggregate === Boolean(accountId) || (kind === "transfer") !== Boolean(toAccountId) || (toAccountId && accountId === toAccountId)) invalid("Conti del movimento non validi.");
  if ((state === "actual" || aggregate || sourceId) && cadence !== "once") invalid("La ricorrenza è riservata ai flussi futuri.");
  if (kind === "observation" && (!["actual", "cancelled"].includes(state) || cadence !== "once")) invalid("Una rilevazione è un saldo osservato.");
  if (aggregate && !until) invalid("Indica la fine del periodo aggregato.");
  if (until && (until < day || (!aggregate && cadence === "once"))) invalid("Fine del periodo non valida.");
  if (Boolean(sourceId) !== Boolean(occurrenceDay) || (sourceId && (aggregate || kind === "observation"))) invalid("Riconciliazione non valida.");
  return {
    title: text(body.title, 160, true), kind, state, cadence, day, until,
    cents: money(body.cents, kind === "observation" ? -maxCents : 1),
    category: kind === "observation" || kind === "transfer" ? "" : text(body.category, 60, true).toLocaleLowerCase("it-IT"),
    accountId, toAccountId, sourceId, occurrenceDay, goalId: optionalId(body.goalId), projectId: optionalId(body.projectId),
    taskId: optionalId(body.taskId), positionId: optionalId(body.positionId),
  };
}
export function position(value: unknown): Omit<EconomicPosition, "id" | "version"> {
  const body = object(value);
  const kind = choice(body.kind, ["debt", "receivable", "savings", "reserve"]);
  const debt = kind === "debt";
  return { kind, title: text(body.title, 160, true), goalId: kind === "savings" || kind === "reserve" ? optionalId(body.goalId) : null,
    cents: optionalMoney(body.cents), targetCents: kind === "reserve" || kind === "savings" ? optionalMoney(body.targetCents) : null, due: optionalDate(body.due),
    firstDue: debt || kind === "savings" ? optionalDate(body.firstDue) : null,
    monthlyCents: debt || kind === "savings" ? optionalMoney(body.monthlyCents) : null,
    initialCents: debt ? optionalMoney(body.initialCents) : null, feesCents: debt ? optionalMoney(body.feesCents) : null,
    nominalBps: debt && body.nominalBps != null ? integer(body.nominalBps, 0, 100000) : null,
    aprBps: debt && body.aprBps != null ? integer(body.aprBps, 0, 100000) : null,
    datePrecision: choice(body.datePrecision ?? "exact", ["exact", "indicative"]),
  };
}
export function selection(value: unknown): EconomicSelection {
  const body = object(value);
  if (typeof body.ledger !== "boolean" || typeof body.positions !== "boolean") invalid("Scegli le fonti economiche.");
  const accountIds = [...new Set(list(body.accountIds ?? [], 100).map((value) => id(text(value, 36, true)).toLowerCase()))].sort();
  return { ledger: body.ledger, positions: body.positions, accountIds };
}
function estimate(value: unknown, min = 0): EconomicEstimate {
  if (typeof value === "number") {
    const cents = money(value, min);
    return { low: cents, central: cents, high: cents };
  }
  const row = object(value);
  const low = money(row.low, min), central = money(row.central, min), high = money(row.high, min);
  if (low > central || central > high) invalid("Intervallo monetario non ordinato.");
  return { low, central, high };
}
export function hypotheses(value: unknown, from: string, to: string): EconomicHypotheses {
  const body = object(value);
  function inside(value: unknown) {
    const day = date(value);
    if (day < from || day > to) invalid("La data deve rientrare nello scenario.");
    return day;
  }
  return {
    selection: selection(body.selection), opening: body.opening == null ? null : estimate(body.opening, -maxCents),
    reserveCents: optionalMoney(body.reserveCents),
    mode: choice(body.mode, ["macro", "micro", "dynamic"]), grouping: choice(body.grouping, ["day", "month", "year"]),
    changes: list(body.changes, 150).map((value) => {
      const row = object(value), kind = choice(row.kind, ["add", "replace", "suspend", "delay"]);
      if (kind === "delay") return { kind, key: text(row.key, 100, true), day: inside(row.day) };
      if (kind === "add") {
        const day = inside(row.day), until = row.until ? inside(row.until) : null;
        if (until && until < day) invalid("Il termine precede l’inizio.");
        return { kind, day, until, cadence: choice(row.cadence ?? "once", cadences), title: text(row.title, 160, true),
          direction: choice(row.direction, ["income", "expense"]), amount: estimate(row.amount, 1) };
      }
      const [begin, end] = range(inside(row.from), inside(row.to));
      return { kind, entryId: id(text(row.entryId, 36, true)), from: begin, to: end, amount: kind === "replace" ? estimate(row.amount, 1) : undefined };
    }),
    debts: list(body.debts ?? [], 60).map((value) => {
      const row = object(value);
      if (typeof row.payoff !== "boolean") invalid("Seleziona il tipo di rimborso.");
      if (row.replaceLinked !== undefined && typeof row.replaceLinked !== "boolean") invalid("Scelta sulle rate collegate non valida.");
      return { positionId: id(text(row.positionId, 36, true)), day: inside(row.day), payoff: row.payoff,
        extraCents: row.payoff ? 0 : money(row.extraCents, 1), replaceLinked: row.replaceLinked === true };
    }),
    links: list(body.links ?? [], 50).map((value) => {
      const row = object(value);
      return { timeChange: integer(row.timeChange, 0, 149), economicChange: integer(row.economicChange, 0, 149), explanation: text(row.explanation, 500, true) };
    }),
  };
}
