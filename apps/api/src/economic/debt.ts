
import type { DebtAlternative, DebtResult, EconomicPosition } from "../../../../packages/contracts/strategy/economic.js";
import { monthAt } from "./dates.js";

export function amortize(position: EconomicPosition, alternatives: DebtAlternative[] = []): DebtResult {
  const unknown = (limitation: string): DebtResult => ({
    positionId: position.id, source: "theoretical", payments: [], totalInterest: null, end: null, limitation,
  });
  const { cents, firstDue, monthlyCents, nominalBps, feesCents } = position;
  if (position.kind !== "debt" || cents === null) return unknown("Capitale residuo sconosciuto.");
  if (cents === 0) return { positionId: position.id, source: "theoretical", payments: [], totalInterest: 0, end: null, limitation: null };
  if (!firstDue || !monthlyCents || nominalBps === null || feesCents === null) {
    return unknown("Per il calcolo servono prossima rata, importo, tasso nominale e costi per rata espliciti.");
  }
  let remaining = cents;
  const payments: DebtResult["payments"] = [];
  let totalInterest = 0;
  let applied = 0;
  for (let month = 0; month < 600 && remaining > 0; month++) {
    const day = monthAt(firstDue, month);
    // Exact half-up rounding of annual nominal basis points divided across 12 months.
    const interest = Number((BigInt(remaining) * BigInt(nominalBps) + 60000n) / 120000n);
    const action = alternatives.find((entry) => entry.day === day);
    if (action) applied++;
    const ordinary = Math.max(0, monthlyCents - feesCents - interest);
    const principal = action?.payoff ? remaining : Math.min(remaining, ordinary + (action?.extraCents ?? 0));
    if (ordinary <= 0 && (principal === 0 || monthlyCents < feesCents + interest) && !action?.payoff) {
      return unknown("La rata indicata non copre interessi e costi, oppure non riduce il capitale.");
    }
    remaining -= principal;
    totalInterest += interest;
    payments.push({ day, payment: principal + interest + feesCents, principal, interest, fee: feesCents, remaining });
  }
  if (applied !== alternatives.length) return unknown("I rimborsi devono coincidere con una rata e precedere l’estinzione.");
  return { positionId: position.id, source: "theoretical", payments, totalInterest: remaining ? null : totalInterest,
    end: remaining ? null : payments.at(-1)?.day ?? null,
    limitation: remaining ? "Il piano supera 600 rate." : null };
}
