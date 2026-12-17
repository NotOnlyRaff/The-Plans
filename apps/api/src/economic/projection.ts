
import type { EconomicAnalysis, EconomicEstimate, EconomicFlow, EconomicHypotheses, EconomicPath, EconomicPeriod, EconomicSnapshot } from "../../../../packages/contracts/strategy/economic.js";
import { invalid } from "../strategic/validation.js";
import { monthAt, nextDay, occurrences } from "./dates.js";
import { amortize } from "./debt.js";

type Choice = "favorable" | "prudent" | "adverse";
function signed(flow: EconomicFlow, members: Set<string>) {
  if (flow.kind === "income") return flow.cents;
  if (flow.kind === "expense") return -flow.cents;
  return (Number(members.has(flow.toAccountId ?? "")) - Number(members.has(flow.accountId ?? ""))) * flow.cents;
}
function checked(value: number) {
  if (!Number.isSafeInteger(value)) invalid("Il risultato supera la precisione supportata.");
  return value;
}
function selectAmount(value: EconomicEstimate, path: Choice, direction: EconomicFlow["kind"] = "income") {
  if (path === "prudent") return value.central;
  return (path === "favorable") === (direction === "income") ? value.high : value.low;
}
function curve(snapshot: EconomicSnapshot, input: EconomicHypotheses, flows: EconomicFlow[], opening: number | null, reserve: number | null): EconomicPath {
  const members = new Set(snapshot.accounts.map((item) => item.id));
  const map = new Map<string, EconomicFlow[]>();
  for (const row of flows) {
    const items = map.get(row.day) ?? [];
    items.push(row);
    map.set(row.day, items);
  }
  const categories = new Map<string, { income: number; expense: number }>();
  const periods: EconomicPeriod[] = [];
  let closing = opening, minimum = opening, firstBelowReserve = opening !== null && reserve !== null && opening < reserve ? snapshot.from : null;
  let firstNegative = opening !== null && opening < 0 ? snapshot.from : null;
  let possibleIntradayShortfall: string | null = null;
  let actualIncome = 0, actualExpense = 0, expectedIncome = 0, expectedExpense = 0;
  let start = snapshot.from, inflow = 0, outflow = 0, low = opening, net = 0;
  const periodKey = (day: string) => input.grouping === "day" ? day : day.slice(0, input.grouping === "month" ? 7 : 4);
  for (let day = snapshot.from; day <= snapshot.to; day = nextDay(day)) {
    let plus = 0, minus = 0;
    for (const row of map.get(day) ?? []) {
      const delta = signed(row, members);
      if (delta > 0) plus = checked(plus + delta); else minus = checked(minus - delta);
      if (row.kind === "transfer") continue;
      const group = categories.get(row.category) ?? { income: 0, expense: 0 };
      if (row.kind === "income") {
        inflow = checked(inflow + row.cents);
        group.income = checked(group.income + row.cents);
        if (row.state === "actual") actualIncome = checked(actualIncome + row.cents); else expectedIncome = checked(expectedIncome + row.cents);
      } else {
        outflow = checked(outflow + row.cents);
        group.expense = checked(group.expense + row.cents);
        if (row.state === "actual") actualExpense = checked(actualExpense + row.cents); else expectedExpense = checked(expectedExpense + row.cents);
      }
      categories.set(row.category, group);
    }
    net = checked(net + plus - minus);
    if (closing !== null) {
      const prior = closing;
      closing = checked(closing + plus - minus);
      if (!possibleIntradayShortfall && prior >= 0 && closing >= 0 && prior - minus < 0) possibleIntradayShortfall = day;
      minimum = Math.min(minimum!, closing);
      low = Math.min(low!, closing);
      if (!firstNegative && closing < 0) firstNegative = day;
      if (!firstBelowReserve && reserve !== null && closing < reserve) firstBelowReserve = day;
    }
    const tomorrow = nextDay(day);
    if (day === snapshot.to || periodKey(tomorrow) !== periodKey(day)) {
      periods.push({ from: start, to: day, net, inflow, outflow, closing, low });
      start = tomorrow; low = closing; inflow = 0; outflow = 0; net = 0;
    }
  }
  return { opening, closing, minimum, firstBelowReserve, firstNegative, possibleIntradayShortfall, actualIncome, actualExpense,
    expectedIncome, expectedExpense, byCategory: Object.fromEntries(categories), periods };
}
function hypothetical(snapshot: EconomicSnapshot, input: EconomicHypotheses, variant: Choice): EconomicFlow[] {
  let flows = [...snapshot.flows];
  for (const [index, change] of input.changes.entries()) {
    if (change.kind === "add") {
      for (const day of occurrences(change.day, change.cadence, change.until, snapshot.from, snapshot.to)) {
        const key = "hypothesis:" + index + ":" + day;
        flows.push({ key, entryId: key, title: change.title, day, cents: selectAmount(change.amount, variant, change.direction), kind: change.direction,
          category: "ipotesi", state: "hypothesis", accountId: null, toAccountId: null, positionId: null });
        if (flows.length > 12000) invalid("Troppe occorrenze simulate nel periodo.");
      }
      continue;
    }
    if (change.kind === "delay") {
      const target = flows.find((row) => row.key === change.key && row.state !== "actual" && !row.periodStart && !row.positionId);
      if (!target) invalid("Una previsione da rinviare non è disponibile.");
      flows = flows.map((row) => row.key === target.key ? { ...row, day: change.day, state: "hypothesis" } : row);
      continue;
    }
    const matching = new Set(flows.filter((row) => row.entryId === change.entryId && row.state !== "actual" && !row.periodStart &&
      !row.positionId && row.day >= change.from && row.day <= change.to).map((row) => row.key));
    if (!matching.size) invalid("Nessuna previsione modificabile nel periodo indicato.");
    if (change.kind === "suspend") flows = flows.filter((row) => !matching.has(row.key));
    else flows = flows.map((row) => matching.has(row.key) ? { ...row, cents: selectAmount(change.amount!, variant, row.kind), state: "hypothesis" } : row);
  }
  return flows;
}
function savings(snapshot: EconomicSnapshot): EconomicAnalysis["savings"] {
  return snapshot.positions.filter((item) => item.kind === "savings").map((item) => {
    const { cents, targetCents, monthlyCents, firstDue, due } = item;
    const reached = cents === null || targetCents === null ? null : cents >= targetCents;
    let firstTarget: string | null = null, nextContribution: number | null = null;
    if (cents !== null && targetCents !== null) {
      const remaining = Math.max(0, targetCents - cents);
      if (!remaining) nextContribution = 0;
      else if (firstDue && firstDue >= snapshot.from) {
        if (monthlyCents) {
          const months = Math.ceil(remaining / monthlyCents);
          if (months <= 600) {
            const reached = monthAt(firstDue, months - 1);
            if (reached <= snapshot.to) firstTarget = reached;
          }
        }
        if (due && due >= firstDue && due <= snapshot.to) {
          const contributions = [...occurrences(firstDue, "monthly", due, firstDue, due)].length;
          if (contributions) nextContribution = Math.ceil(remaining / contributions);
        }
      }
    }
    const late = reached ? false : due && firstTarget ? firstTarget > due : due && due <= snapshot.to && cents !== null && targetCents !== null && monthlyCents !== null && firstDue !== null && firstDue >= snapshot.from
      ? cents + [...occurrences(firstDue, "monthly", due, snapshot.from, due)].length * monthlyCents < targetCents : null;
    return { id: item.id, title: item.title, earmarked: cents, target: targetCents, firstTarget, nextContribution, late, reached };
  });
}
export function evaluateEconomy(snapshot: EconomicSnapshot, input: EconomicHypotheses): EconomicAnalysis {
  if (input.mode === "micro" && snapshot.to > nextDay(snapshot.from, 92)) invalid("Micro Analysis supporta fino a 93 giorni.");
  const warnings = [...snapshot.warnings];
  const savedReserves = snapshot.positions.filter((row) => row.kind === "reserve").map((row) => row.targetCents ?? row.cents);
  const knownReserves = savedReserves.filter((value): value is number => value !== null);
  const reserveCents = input.reserveCents ?? (knownReserves.length && knownReserves.length === savedReserves.length ? Math.max(...knownReserves) : null);
  const basePayments: EconomicFlow[] = [], alternativePayments: EconomicFlow[] = [];
  const debts: EconomicAnalysis["debts"] = [];
  const debtIds = new Set(input.debts.map((item) => item.positionId));
  const replacedDebtIds = new Set<string>();
  for (const id of debtIds) {
    const position = snapshot.positions.find((row) => row.id === id && row.kind === "debt");
    if (!position || !position.firstDue || position.firstDue < snapshot.from) invalid("Serve la prossima rata del debito all’interno o dopo l’inizio della fotografia.");
    if (snapshot.flows.some((row) => row.positionId === id && row.state === "actual")) invalid("Il debito ha rate effettive nel periodo. Usa una fotografia che inizi dopo l’ultimo rimborso registrato.");
    const actions = input.debts.filter((row) => row.positionId === id);
    const linked = snapshot.flows.some((row) => row.positionId === id && row.state !== "actual");
    if (linked && !actions.some((item) => item.replaceLinked)) invalid("Il debito ha già rate previste. Autorizzane la sostituzione nella sola simulazione.");
    if (linked) replacedDebtIds.add(id);
    if (new Set(actions.map((row) => row.day)).size !== actions.length) invalid("Un solo rimborso straordinario per rata.");
    const baseline = amortize(position), alternative = amortize(position, actions);
    debts.push({ baseline, alternative });
    if (baseline.limitation || alternative.limitation) invalid(alternative.limitation ?? baseline.limitation!);
    for (const [result, list, status] of [[baseline, basePayments, "estimated"], [alternative, alternativePayments, "hypothesis"]] as const) {
      for (const item of result.payments) {
        if (item.day < snapshot.from || item.day > snapshot.to || (linked && list === basePayments)) continue;
        const key = id + ":debt:" + item.day;
        list.push({ key, entryId: id, title: position.title, day: item.day, cents: item.payment, kind: "expense", category: "rate teoriche",
          state: status, accountId: null, toAccountId: null, positionId: id });
      }
    }
  }
  function project(variant: Choice) {
    const flows = [...hypothetical(snapshot, input, variant).filter((row) => !row.positionId || !replacedDebtIds.has(row.positionId)),
      ...alternativePayments].sort((a, b) => a.day.localeCompare(b.day) || a.key.localeCompare(b.key));
    const opening = input.opening === null ? snapshot.openingCents : selectAmount(input.opening, variant);
    return { flows, result: curve(snapshot, input, flows, opening, reserveCents) };
  }
  const middle = project("prudent");
  if (input.opening) warnings.push("Le alternative usano un saldo iniziale ipotetico dichiarato.");
  if (middle.result.possibleIntradayShortfall) warnings.push("Il saldo giornaliero può mascherare una carenza infragiornaliera. L’ordine dei movimenti non è noto.");
  if (debts.length) warnings.push("Rate teoriche a periodicità mensile. Non sono incluse penali o spese di estinzione non dichiarate.");
  if (replacedDebtIds.size) warnings.push("La variante sostituisce le rate previste collegate ai debiti selezionati. La fotografia conserva i flussi originali.");
  if (snapshot.positions.some((row) => row.kind === "debt" && row.cents !== 0 && !debtIds.has(row.id) &&
    !snapshot.flows.some((flow) => flow.positionId === row.id))) warnings.push("Alcuni debiti non hanno rate associate nel periodo; la sola registrazione del debito non genera uscite.");
  if (!input.selection.ledger) warnings.push("La proiezione usa solo le ipotesi e le posizioni eventualmente selezionate.");
  if (snapshot.positions.some((item) => item.kind === "savings")) warnings.push("I contributi al risparmio sono un piano di accantonamento, senza movimenti automatici. Verifica la liquidità necessaria.");
  return { version: 1, input, snapshot, original: curve(snapshot, input, [...snapshot.flows, ...basePayments], snapshot.openingCents, reserveCents),
    favorable: project("favorable").result, prudent: middle.result, adverse: project("adverse").result,
    flows: middle.flows, warnings, reserveCents, debts, savings: savings(snapshot) };
}
