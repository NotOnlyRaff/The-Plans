
import type { Cadence } from "../../../../packages/contracts/strategy/economic.js";
import { date, invalid } from "../strategic/validation.js";

const dayMs = 86400000;
export const timestamp = (day: string) => Date.parse(day + "T00:00:00Z");
export const civil = (ms: number) => new Date(ms).toISOString().slice(0, 10);
export const nextDay = (day: string, offset = 1) => civil(timestamp(day) + offset * dayMs);
export function range(from: unknown, to: unknown, max = 1830) {
  const start = date(from), end = date(to);
  if (end < start || (timestamp(end) - timestamp(start)) / dayMs >= max) invalid("Periodo economico fuori limite.");
  return [start, end] as const;
}

export function monthAt(anchor: string, offset: number) {
  const value = new Date(timestamp(anchor));
  const day = value.getUTCDate();
  value.setUTCDate(1);
  value.setUTCMonth(value.getUTCMonth() + offset);
  const end = new Date(value);
  end.setUTCMonth(end.getUTCMonth() + 1, 0);
  value.setUTCDate(Math.min(day, end.getUTCDate()));
  return civil(+value);
}

export function* occurrences(day: string, cadence: Cadence, until: string | null, from: string, to: string) {
  const stop = until && until < to ? until : to;
  if (day > stop || from > stop) return;
  if (cadence === "once") { if (day >= from) yield day; return; }
  if (cadence === "weekly") {
    const week = dayMs * 7;
    const base = timestamp(day);
    for (let ms = base + Math.max(0, Math.ceil((timestamp(from) - base) / week)) * week; ms <= timestamp(stop); ms += week) yield civil(ms);
    return;
  }
  const stride = cadence === "yearly" ? 12 : 1;
  const delta = (Number(from.slice(0, 4)) - Number(day.slice(0, 4))) * 12 + Number(from.slice(5, 7)) - Number(day.slice(5, 7));
  for (let offset = Math.max(0, Math.floor(delta / stride)) * stride; ; offset += stride) {
    const current = monthAt(day, offset);
    if (current > stop) break;
    if (current >= from) yield current;
  }
}
