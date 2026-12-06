
import { date, id, invalid, object, text } from "./validation.js";
import { romeOccurrenceInstant } from "../mission/recurrence.js";
import { plusDay } from "../mission/planning.js";

function integer(value: unknown, min: number, max: number): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < min || value > max) invalid("Valore numerico fuori intervallo.");
  return value;
}
type Estimate = { low: number; expected: number; high: number };
function estimate(value: unknown, min: number, max: number): Estimate | null {
  if (value === null || value === undefined) return null;
  if (typeof value === "number") {
    const exact = integer(value, min, max);
    return { low: exact, expected: exact, high: exact };
  }
  const input = object(value);
  const low = integer(input.low, min, max), expected = integer(input.expected, min, max), high = integer(input.high, min, max);
  if (low > expected || expected > high) invalid("L’intervallo deve contenere il valore centrale.");
  return { low, expected, high };
}

export function simulateScenario(value: unknown, maxDays = 366) {
  const input = object(value);
  const from = date(input.from), to = date(input.to);
  const days = (Date.parse(to) - Date.parse(from)) / 86400000 + 1;
  if (days < 1 || days > maxDays) invalid(`Scegli un periodo da 1 a ${maxDays} giorni per le dimensioni selezionate.`);
  const capacity = (Date.parse(romeOccurrenceInstant(plusDay(to, 1), "00:00"))
    - Date.parse(romeOccurrenceInstant(from, "00:00"))) / 60000;
  const assumptions = text(input.assumptions ?? "", 8000);
  const risks = (input.risks ?? []) as unknown;
  if (!Array.isArray(risks) || risks.length > 30) invalid("Sono ammessi al massimo 30 rischi.");
  const riskEntries = risks.map((entry) => {
    const risk = object(entry);
    return {
      cause: text(risk.cause, 300, true),
      consequence: text(risk.consequence, 500, true),
      impact: integer(risk.impact, 1, 3),
      probability: risk.probability == null ? null : integer(risk.probability, 0, 100),
      prevention: text(risk.prevention ?? "", 500),
      contingency: text(risk.contingency ?? "", 500),
      stopCondition: text(risk.stopCondition ?? "", 500),
    };
  });
  const rawTime = input.temporal == null ? null : object(input.temporal);
  const rawMoney = input.economic == null ? null : object(input.economic);
  const rawStrategy = input.strategic == null ? null : object(input.strategic);
  if (!rawTime && !rawMoney && !rawStrategy) invalid("Attiva almeno una dimensione.");
  const temporal = rawTime && {
    available: estimate(rawTime.available, 0, capacity),
    fixed: estimate(rawTime.fixed, 0, capacity),
    flexible: estimate(rawTime.flexible, 0, capacity),
    rest: estimate(rawTime.rest, 0, capacity),
    travel: estimate(rawTime.travel, 0, capacity),
    buffer: estimate(rawTime.buffer, 0, capacity),
  };
  if (rawMoney && rawMoney.currency !== "EUR") invalid("La valuta supportata è EUR.");
  const economic = rawMoney && {
    currency: "EUR", opening: estimate(rawMoney.opening, -1e12, 1e12),
    income: estimate(rawMoney.income, 0, 1e12), expense: estimate(rawMoney.expense, 0, 1e12),
    reserve: estimate(rawMoney.reserve, 0, 1e12),
  };
  const strategic = rawStrategy && {
    change: text(rawStrategy.change, 4000, true),
    goalId: rawStrategy.goalId ? id(text(rawStrategy.goalId, 36, true)) : null,
    opportunity: text(rawStrategy.opportunity ?? "", 2000),
    constraint: text(rawStrategy.constraint ?? "", 2000),
  };
  const margin = (supply: Estimate | null, demands: (Estimate | null)[]) => {
    if (!supply || demands.some((item) => item === null)) return null;
    const values = demands.filter((item): item is Estimate => item !== null);
    return {
      adverse: supply.low - values.reduce((sum, item) => sum + item.high, 0),
      central: supply.expected - values.reduce((sum, item) => sum + item.expected, 0),
      favorable: supply.high - values.reduce((sum, item) => sum + item.low, 0),
    };
  };
  const balance = economic?.opening && economic.income && {
    low: economic.opening.low + economic.income.low,
    expected: economic.opening.expected + economic.income.expected,
    high: economic.opening.high + economic.income.high,
  };
  return {
    from, to, assumptions, temporal, economic, strategic, risks: riskEntries,
    limitations: ["Le cifre inserite sono ipotesi o stime dichiarate.",
      ...(rawMoney ? ["I totali economici rappresentano il saldo a fine periodo, senza proiezione delle scadenze intermedie."] : [])],
    results: {
      timeMinutes: temporal && margin(temporal.available, [temporal.fixed, temporal.flexible, temporal.rest, temporal.travel, temporal.buffer]),
      endingCents: economic && margin(balance ?? null, [economic.expense]),
      reserveMarginCents: economic && margin(balance ?? null, [economic.expense, economic.reserve]),
    },
  };
}

export type ScenarioData = ReturnType<typeof simulateScenario>;
