import type {
  MindCheckin,
  MindCompanionMode,
  MindCompanionResponse,
  MindDatePrecision,
  MindEntry,
} from "@the-plan/contracts/world-mind";
import { missionRequest, mutateMission, useMissionData } from "../../missions/missionClient";
import { worldHref } from "../registry";

export const base = "/world/mind";
export const href = (path = "", query?: Record<string, string | undefined>) => worldHref("mind", path, query);
export const request = missionRequest;
export function mutate<T = unknown>(url: string, opts: { method: "POST" | "PUT" | "PATCH" | "DELETE"; body?: unknown }): Promise<T> {
  return mutateMission<T>(url, opts.method, opts.body);
}
export const useData = useMissionData;

export interface SanctuaryZone {
  id: "quiet" | "observatory" | "missioni";
  path: string;
  label: string;
  cta: string;
  sculpturePart: string;
  whisper: string;
  accent: string;
  /** Natural focal coordinate (%) over the 4:3 Sanctuary artwork. */
  xPct: number;
  yPct: number;
}

export const SANCTUARY_ZONES: readonly SanctuaryZone[] = [
  {
    id: "quiet",
    path: "quiet",
    label: "Quiet Room",
    cta: "Entra in Quiet Room",
    sculpturePart: "Sfera lunare",
    whisper: "Fermati. Respira. Nessun obiettivo, solo quiete.",
    accent: "#9bb8ff",
    xPct: 50,
    yPct: 40.5,
  },
  {
    id: "observatory",
    path: "observatory",
    label: "Observatory",
    cta: "Apri Observatory",
    sculpturePart: "Anelli dell’astrolabio",
    whisper: "Ascolta il tuo equilibrio con gentilezza, senza giudicarti.",
    accent: "#b7a3f7",
    xPct: 60.5,
    yPct: 31.5,
  },
  {
    id: "missioni",
    path: "missioni",
    label: "Missioni",
    cta: "Missioni",
    sculpturePart: "Specchio d’acqua",
    whisper: "Piccoli passi intenzionali per prenderti cura di te.",
    accent: "#8ddbc9",
    xPct: 50,
    yPct: 61.5,
  },
];

export const COMPANION_MODES: readonly { id: MindCompanionMode; label: string; description: string }[] = [
  { id: "listen", label: "Listen", description: "Ti accompagna nella riflessione senza imporre soluzioni." },
  { id: "reflect", label: "Reflect", description: "Propone domande aperte per approfondire con calma." },
  { id: "organize", label: "Organize", description: "Aiuta a mettere ordine nei pensieri e suggerisce passi gentili." },
  { id: "explore", label: "Explore", description: "Apre prospettive diverse senza presentarle come verità psicologiche." },
];

export const OBSERVATORY_EMOTIONS: readonly string[] = [
  "Calma", "Chiarezza", "Curiosità", "Gratitudine", "Leggerezza",
  "Stanchezza", "Inquietudine", "Tensione", "Nostalgia", "Sovraccarico",
];

/** Pure helper for discreet mode redaction (unit-tested in apps/web/test/worlds/mind.test.ts). */
export function discreetText(value: string, discreet: boolean, placeholder = "Contenuto riservato"): string {
  if (!discreet) return value;
  return placeholder;
}

export function formatMindDate(value: string | null | undefined, precision: MindDatePrecision = "exact", label = ""): string {
  if (precision === "unknown") return label || "Data sconosciuta";
  if (precision === "approximate") {
    if (label.trim()) return `≈ ${label.trim()}`;
    if (value) {
      return `≈ ${new Intl.DateTimeFormat("it-IT", { month: "long", year: "numeric", timeZone: "Europe/Rome" }).format(new Date(value))}`;
    }
    return "Periodo approssimativo";
  }
  if (!value) return "Senza data";
  return new Intl.DateTimeFormat("it-IT", {
    day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Rome",
  }).format(new Date(value));
}

export function formatShortDay(value: string): string {
  return new Intl.DateTimeFormat("it-IT", { day: "numeric", month: "short", timeZone: "Europe/Rome" }).format(new Date(value));
}

export interface WavePoint {
  x: number;
  y: number;
}

/**
 * Pure deterministic Catmull-Rom → Cubic Bézier smooth SVG path builder for Observatory lunar waves.
 * Produces fluid, calm curves without jagged polyline angles; clamps control points within vertical bounds.
 */
export function buildSmoothWavePath(points: readonly WavePoint[], minY = 18, maxY = 148): string | null {
  if (points.length < 2) return null;
  const clampY = (y: number) => Math.max(minY, Math.min(maxY, y));
  const fmt = (n: number) => Math.round(n * 10) / 10;
  const segments: string[] = [`M ${fmt(points[0]!.x)} ${fmt(points[0]!.y)}`];

  for (let i = 0; i < points.length - 1; i += 1) {
    const p0 = points[Math.max(0, i - 1)]!;
    const p1 = points[i]!;
    const p2 = points[i + 1]!;
    const p3 = points[Math.min(points.length - 1, i + 2)]!;

    const cp1x = p1.x + (p2.x - p0.x) / 6;
    const cp1y = clampY(p1.y + (p2.y - p0.y) / 6);
    const cp2x = p2.x - (p3.x - p1.x) / 6;
    const cp2y = clampY(p2.y - (p3.y - p1.y) / 6);

    segments.push(`C ${fmt(cp1x)} ${fmt(cp1y)}, ${fmt(cp2x)} ${fmt(cp2y)}, ${fmt(p2.x)} ${fmt(p2.y)}`);
  }

  return segments.join(" ");
}

/** Builds a closed translucent gradient area path directly beneath a smooth lunar wave. */
export function buildSmoothAreaPath(points: readonly WavePoint[], baselineY = 148, minY = 18): string | null {
  const stroke = buildSmoothWavePath(points, minY, baselineY);
  if (!stroke) return null;
  const first = points[0]!;
  const last = points[points.length - 1]!;
  const fmt = (n: number) => Math.round(n * 10) / 10;
  return `${stroke} L ${fmt(last.x)} ${fmt(baselineY)} L ${fmt(first.x)} ${fmt(baselineY)} Z`;
}

export function mindExportUrl(format: "json" | "markdown", includeArchived: boolean): string {
  return `/api${base}/export?format=${format}&includeArchived=${includeArchived ? "true" : "false"}`;
}

export async function askReflectiveCompanion(payload: {
  mode: MindCompanionMode;
  prompt: string;
  entryIds?: string[];
  includeObservatory?: boolean;
}): Promise<MindCompanionResponse> {
  return mutate<MindCompanionResponse>(`${base}/companion`, { method: "POST", body: payload });
}

export type { MindCheckin, MindEntry };
