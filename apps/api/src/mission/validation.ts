import { MissionError } from "./db.js";

export const statuses = ["TODO", "IN_PROGRESS", "WAITING", "BLOCKED", "COMPLETED", "CANCELLED"] as const;
export const priorities = ["CRITICAL", "HIGH", "MEDIUM", "LOW"] as const;
export const areaIds = ["universita", "lavoro", "musica", "rap", "allenamento-fisico", "lavoro-mentale"] as const;

export function invalid(message: string): never { throw new MissionError(400, message); }

export function objectValue(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) invalid("È richiesto un oggetto JSON.");
  return value as Record<string, unknown>;
}

export function stringValue(value: unknown, name: string, max: number, required = false): string {
  if (typeof value !== "string" || value.length > max || value.includes("\0") || (required && !value.trim())) {
    invalid(`Valore non valido per ${name} (massimo ${max} caratteri).`);
  }
  return value.trim();
}

export function choice<T extends string>(value: unknown, allowed: readonly T[], name: string): T {
  if (typeof value !== "string" || !allowed.includes(value as T)) invalid(`Valore non valido per ${name}.`);
  return value as T;
}

export function uuidValue(value: unknown): string {
  if (typeof value !== "string" || !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(value)) invalid("Identificativo non valido.");
  return value.toLowerCase();
}

export function intValue(value: unknown, name: string, min: number, max: number): number {
  if (typeof value !== "number" || !Number.isInteger(value) || value < min || value > max) invalid(`Valore non valido per ${name}.`);
  return value;
}

export function boolValue(value: unknown, name: string): boolean {
  if (typeof value !== "boolean") invalid(`Valore non valido per ${name}.`);
  return value;
}

export function dateValue(value: unknown): string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith("0000")) invalid("Data non valida.");
  const date = new Date(value + "T00:00:00Z");
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== value) invalid("Data non valida.");
  return value;
}

export function instantValue(value: unknown): string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2})$/.test(value)) invalid("Usa un orario ISO con fuso esplicito.");
  dateValue(value.slice(0, 10));
  const time = new Date(value);
  if (!Number.isFinite(time.getTime())) invalid("Orario non valido.");
  return time.toISOString();
}

export function arrayValue<T>(value: unknown, map: (entry: unknown) => T, max = 50): T[] {
  if (!Array.isArray(value) || value.length > max) invalid(`Elenco non valido (massimo ${max} elementi).`);
  return [...new Set(value.map(map))];
}

export function webUrl(value: unknown): string {
  const url = URL.parse(stringValue(value, "link", 2048, true));
  if (!url || !["http:", "https:"].includes(url.protocol) || url.username || url.password) invalid("Usa un collegamento HTTP o HTTPS.");
  return url.href;
}
