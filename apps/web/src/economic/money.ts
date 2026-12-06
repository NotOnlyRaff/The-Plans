
const euro = new Intl.NumberFormat("it-IT", { style: "currency", currency: "EUR" });
export const formatMoney = (cents: number | null | undefined) => cents == null ? "Sconosciuto" : euro.format(cents / 100);
export const inputMoney = (cents: number | null | undefined) => cents == null ? "" : (cents / 100).toFixed(2);
export function parseMoney(value: unknown): number | null {
  const raw = String(value ?? "").trim().replace(",", ".");
  if (!raw) return null;
  if (!/^-?\d+(?:\.\d{1,2})?$/u.test(raw)) throw Error("Inserisci un importo in EUR con al massimo due decimali.");
  const [whole, fraction = ""] = raw.replace(/^-/, "").split(".");
  const cents = (Number(whole) * 100 + Number(fraction.padEnd(2, "0"))) * (raw.startsWith("-") ? -1 : 1);
  if (!Number.isSafeInteger(cents)) throw Error("Importo fuori limite.");
  return cents;
}
export function parseEstimate(value: string) {
  const parts = value.split("/").map(parseMoney);
  if (parts.length === 1) return parts[0] ?? null;
  if (parts.length !== 3 || parts.some((item) => item === null)) throw Error("Usa un valore oppure minimo / centrale / massimo.");
  const [low, central, high] = parts as number[];
  if (low! > central! || central! > high!) throw Error("Ordina l’intervallo da minimo a massimo.");
  return { low: low!, central: central!, high: high! };
}
