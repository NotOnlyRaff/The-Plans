
import type { StrategicKind, StrategicStatus } from "../../../../packages/contracts/strategy/strategic.js";

export class StrategicError extends Error {
  constructor(readonly status: number, message: string) { super(message); }
}
export function invalid(message: string): never { throw new StrategicError(400, message); }
export function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) invalid("Dati non validi.");
  return value as Record<string, unknown>;
}
export function text(value: unknown, limit: number, required = false): string {
  if (typeof value !== "string" || value.includes("\0") || value.length > limit || (required && !value.trim())) invalid("Testo mancante o troppo lungo.");
  return value.trim();
}
export function choice<T extends string>(value: unknown, options: readonly T[]): T {
  if (!options.includes(value as T)) invalid("Opzione non valida.");
  return value as T;
}
export function date(value: unknown): string {
  if (typeof value !== "string" || !/^[1-9]\d{3}-\d{2}-\d{2}$/u.test(value) || value > "9998-12-31") invalid("Data non valida.");
  const instant = new Date(value + "T00:00:00Z");
  if (!Number.isFinite(+instant) || instant.toISOString().slice(0, 10) !== value) invalid("Data non valida.");
  return value;
}
export function id(value: string) {
  if (!/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/iu.test(value)) invalid("Identificativo non valido.");
  return value;
}
export function version(value: unknown) {
  if (typeof value !== "number" || !Number.isInteger(value) || value < 1 || value >= 2147483647) invalid("Versione non valida.");
  return value;
}
export const kinds = ["vision", "scenario", "season", "review", "decision", "indicator", "dossier", "review-plan", "analysis"] as const satisfies readonly StrategicKind[];
export const statuses = ["active", "paused", "archived"] as const satisfies readonly StrategicStatus[];

export function indicator(value: unknown) {
  const data = object(value);
  const mode = choice(data.mode, ["quantitative", "qualitative", "milestones", "frequency"]);
  if (mode === "qualitative") return { mode, observation: text(data.observation, 8000, true) };
  if (mode !== "quantitative") return { mode };
  function number(value: unknown) {
    if (typeof value !== "number" || !Number.isFinite(value) || Math.abs(value) > 1e12) invalid("Valore numerico non valido.");
    return value;
  }
  return { mode, initial: number(data.initial), current: number(data.current), target: number(data.target), unit: text(data.unit, 30, true) };
}

/** Sprint 06.4 · goals a vision item orients: canonical references only, at most 20, no duplicates. */
function visionGoals(value: unknown): string[] {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value) || value.length > 20) invalid("Collega al massimo 20 obiettivi.");
  return [...new Set(value.map((entry) => id(text(entry, 36, true)).toLowerCase()))];
}

export function vision(value: unknown) {
  const data = object(value);
  const time = object(data.time);
  const kind = choice(time.kind, ["open", "date", "period"]);
  let normalized: Record<string, unknown> = { kind };
  if (kind === "date") normalized = { kind, date: date(time.date) };
  if (kind === "period") {
    const horizon = choice(time.horizon, ["1m", "3m", "6m", "1y", "3y", "5y", "custom"]);
    const from = date(time.from);
    const start = new Date(from + "T00:00:00Z");
    const months = { "1m": 1, "3m": 3, "6m": 6, "1y": 12, "3y": 36, "5y": 60 };
    const day = start.getUTCDate();
    let to: string;
    if (horizon === "custom") {
      to = date(time.to);
    } else {
      start.setUTCDate(1);
      start.setUTCMonth(start.getUTCMonth() + months[horizon]);
      const last = new Date(start);
      last.setUTCMonth(last.getUTCMonth() + 1, 0);
      start.setUTCDate(Math.min(day, last.getUTCDate()));
      to = date(start.toISOString().slice(0, 10));
    }
    if (to < from) invalid("La fine precede l’inizio.");
    normalized = { kind, horizon, from, to };
  }
  return {
    category: choice(data.category, ["vision", "value", "principle", "aspiration", "direction", "priority", "constraint"]),
    text: text(data.text, 8000), time: normalized,
    goalIds: visionGoals(data.goalIds),
  };
}
