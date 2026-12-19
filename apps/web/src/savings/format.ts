import type { SavingsContribution, SavingsGlance, SavingsPace, SavingsSummary } from "@the-plan/contracts/savings";
import { parseMoney } from "../economic/money";

/** Sprint 09.5.B · importi e parole delle missioni di risparmio, uguali in Dossier, mondi, Home, pannello e chat. */
// «always»: il raggruppamento italiano predefinito comincerebbe da cinque cifre («1000»), qui serve «1.000».
const options = (digits: number) => ({ minimumFractionDigits: digits, maximumFractionDigits: digits, useGrouping: "always" }) as unknown as Intl.NumberFormatOptions;
const whole = new Intl.NumberFormat("it-IT", options(0));
const exact = new Intl.NumberFormat("it-IT", options(2));

/** «1.000», «1.234,50»: i decimali compaiono solo quando servono. */
export const plainAmount = (cents: number) => (cents % 100 ? exact : whole).format(cents / 100);
export const euro = (cents: number) => `${plainAmount(cents)}\u00a0€`;

/** «1.000», «1.000,50», «1000.5» e «100 €» sono importi validi; il punto davanti a tre cifre separa le migliaia. */
export function parseAmount(value: string): number {
  const raw = value.replace(/[€\s]/gu, "");
  const cents = parseMoney(/^\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?$/u.test(raw) ? raw.replaceAll(".", "") : raw);
  if (cents === null || cents <= 0) throw Error("Scrivi un importo maggiore di zero, per esempio 100 oppure 49,90.");
  return cents;
}

export const savedLabel = (savings: Pick<SavingsGlance, "savedCents" | "targetCents">) => `${plainAmount(savings.savedCents)} / ${euro(savings.targetCents)}`;

const dayFormat = new Intl.DateTimeFormat("it-IT", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
export const dayLabel = (day: string) => dayFormat.format(new Date(`${day.slice(0, 10)}T12:00:00Z`));

/** Un calcolo su ciò che manca, mai una previsione. Sotto una settimana o un mese resta solo l'unità utile. */
export function paceLabel(pace: SavingsPace) {
  if (pace.days <= 7) return `Per arrivarci ${pace.days === 1 ? "manca un giorno" : `mancano ${pace.days} giorni`}`;
  const week = `${euro(pace.weekCents)} a settimana`;
  return pace.days <= 31 ? `Per arrivarci servono ${week}` : `Per arrivarci servono ${week}, circa ${euro(pace.monthCents)} al mese`;
}

export function balanceLabel(savings: SavingsSummary) {
  if (savings.remainingCents === null) return "Nessuna cifra obiettivo";
  if (savings.overCents) return `${euro(savings.overCents)} oltre l’obiettivo`;
  return savings.reached ? "Cifra raggiunta" : `${savings.remainingCents === 100 ? "Manca" : "Mancano"} ${euro(savings.remainingCents)}`;
}

/** «Corretto il 19 dic 2026 da 100 € a 120 €», con data e nota quando sono loro a cambiare. */
export function correctionLabels(item: SavingsContribution) {
  return item.corrections.map((change) => {
    const parts = [
      change.fromCents !== change.toCents && `da ${euro(change.fromCents)} a ${euro(change.toCents)}`,
      change.fromDay !== change.toDay && `data dal ${dayLabel(change.fromDay)} al ${dayLabel(change.toDay)}`,
      change.fromNote !== change.toNote && "nota",
    ].filter(Boolean);
    return `Corretto il ${new Date(change.at).toLocaleDateString("it-IT", { day: "numeric", month: "short", year: "numeric", timeZone: "Europe/Rome" })}: ${parts.join(", ")}`;
  });
}
