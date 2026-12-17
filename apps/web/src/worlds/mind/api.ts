import type {
  MindCheckin,
  MindCompanionMode,
  MindCompanionResponse,
  MindDatePrecision,
  MindEntry,
  MindEntryKind,
  MindGroupKind,
  MindLinkRelation,
  MindRoom,
  MindSourceKind,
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

export interface MindRoomMeta {
  id: string;
  dataRoom?: MindRoom;
  path: string;
  title: string;
  subtitle: string;
  essence: string;
  accent: string;
  /** Position on the 800×460 Mind Palace architectural map. */
  x: number;
  y: number;
}

export const MIND_PALACE_ROOMS: readonly MindRoomMeta[] = [
  {
    id: "observatory", path: "observatory", title: "The Observatory",
    subtitle: "Osservazione del tuo equilibrio", essence: "Annotazioni volontarie, andamenti descrittivi e contesto.",
    accent: "#93c5fd", x: 185, y: 105,
  },
  {
    id: "mirror", dataRoom: "mirror", path: "mirror", title: "The Mirror",
    subtitle: "Conoscenza di sé", essence: "Identità, desideri, dubbi, paure e cambiamenti personali.",
    accent: "#c4b5fd", x: 400, y: 74,
  },
  {
    id: "journal", dataRoom: "journal", path: "journal", title: "The Journal",
    subtitle: "Diario personale", essence: "Scrittura libera e immersiva, bozze, archivio e allegati.",
    accent: "#a5b4fc", x: 615, y: 105,
  },
  {
    id: "universe", dataRoom: "thought", path: "universe", title: "The Thought Space",
    subtitle: "Thought Universe", essence: "Stelle, costellazioni, nebulose, orbite e collegamenti manuali.",
    accent: "#7dd3fc", x: 675, y: 245,
  },
  {
    id: "philosophy", dataRoom: "philosophy", path: "philosophy", title: "The Philosophy Room",
    subtitle: "Biblioteca interiore", essence: "Valori, principi, citazioni con fonte e domande esistenziali.",
    accent: "#d8b4fe", x: 580, y: 375,
  },
  {
    id: "memory", dataRoom: "memory", path: "memory", title: "The Memory Palace",
    subtitle: "Memoria e sogni", essence: "Ricordi significativi, date approssimative e archivio dei sogni.",
    accent: "#99f6e4", x: 400, y: 402,
  },
  {
    id: "quiet", dataRoom: "quiet", path: "quiet", title: "The Quiet Room",
    subtitle: "Spazio di silenzio", essence: "Silenzio, respiro regolabile, presenza e pausa senza obiettivi.",
    accent: "#cbd5e1", x: 220, y: 375,
  },
  {
    id: "connection", dataRoom: "connection", path: "connection", title: "The Connection Room",
    subtitle: "Relazioni e confini", essence: "Riflessioni volontarie su relazioni, aspettative e conversazioni.",
    accent: "#f0abfc", x: 125, y: 245,
  },
];

export const ROOM_LABELS: Record<MindRoom, string> = {
  journal: "The Journal",
  mirror: "The Mirror",
  thought: "Thought Universe",
  philosophy: "Philosophy Room",
  memory: "Memory Palace",
  connection: "Connection Room",
  quiet: "Quiet Room",
};

export const KIND_LABELS: Record<MindEntryKind, string> = {
  page: "Pagina",
  reflection: "Riflessione",
  draft: "Bozza",
  identity: "Identità",
  desire: "Desiderio",
  fear: "Paura",
  aspiration: "Aspirazione",
  belief: "Convinzione",
  doubt: "Dubbio",
  conflict: "Conflitto interiore",
  viewpoint: "Punto di vista",
  change: "Cambiamento",
  star: "Pensiero",
  value: "Valore",
  principle: "Principio",
  quote: "Citazione",
  question: "Domanda esistenziale",
  contradiction: "Contraddizione",
  vision: "Visione della vita",
  dialogue: "Dialogo interiore",
  idea: "Idea da libro o esperienza",
  memory: "Ricordo",
  dream: "Sogno",
  relationship: "Relazione",
  experience: "Esperienza condivisa",
  expectation: "Aspettativa",
  boundary: "Confine personale",
  conversation: "Conversazione",
  contemplation: "Contemplazione",
};

export const SOURCE_KIND_LABELS: Record<MindSourceKind, string> = {
  original: "Riflessione originale",
  quote: "Citazione",
  book: "Libro o lettura",
  experience: "Esperienza vissuta",
  dialogue: "Dialogo",
};

export const DATE_PRECISION_LABELS: Record<MindDatePrecision, string> = {
  exact: "Data esatta",
  approximate: "Periodo approssimativo",
  unknown: "Data sconosciuta",
};

export const LINK_RELATION_LABELS: Record<MindLinkRelation, string> = {
  relates: "In relazione con",
  echoes: "Richiama",
  contrasts: "Contrasta con",
  inspires: "Ispira",
  grounds: "Radica in",
  questions: "Mette in domanda",
  links: "Collegato a",
};

export const GROUP_KIND_LABELS: Record<MindGroupKind, { label: string; meaning: string }> = {
  constellation: { label: "Costellazione", meaning: "Gruppo di pensieri correlati" },
  nebula: { label: "Nebulosa", meaning: "Argomento ancora in esplorazione" },
  orbit: { label: "Orbita", meaning: "Tema ricorrente definito da te" },
};

export const COMPANION_MODES: readonly { id: MindCompanionMode; label: string; description: string }[] = [
  { id: "listen", label: "Listen", description: "Ti accompagna nella riflessione senza imporre soluzioni." },
  { id: "reflect", label: "Reflect", description: "Propone domande aperte per approfondire con calma." },
  { id: "organize", label: "Organize", description: "Aiuta a mettere ordine nei pensieri e suggerisce collegamenti." },
  { id: "explore", label: "Explore", description: "Apre prospettive diverse senza presentarle come verità psicologiche." },
];

export const MIRROR_PROMPTS: readonly string[] = [
  "Che cosa stai proteggendo con più cura in questo periodo?",
  "Quale convinzione di qualche anno fa oggi senti diversa?",
  "C'è un desiderio che rimandi non per mancanza di tempo, ma per esitazione?",
  "In quali momenti ti riconosci più fedele a te stesso?",
  "Quale dubbio merita di restare aperto ancora un po', senza risposta forzata?",
];

export const OBSERVATORY_EMOTIONS: readonly string[] = [
  "Calma", "Chiarezza", "Curiosità", "Gratitudine", "Stanchezza",
  "Inquietudine", "Tensione", "Nostalgia", "Leggerezza", "Sovraccarico",
];

/** Pure helper for discreet mode redaction (tested in apps/web/test/worlds/mind.test.ts). */
export function discreetText(value: string, discreet: boolean, placeholder = "Contenuto riservato"): string {
  if (!discreet) return value;
  return placeholder;
}

export function discreetPreview(body: string, discreet: boolean, hidePreviews: boolean): string {
  if (discreet) return "Modalità discreta attiva — testo oscurato.";
  if (hidePreviews) return "Anteprima nascosta (Inner Vault). Apri la voce per leggere.";
  const compact = body.replace(/\s+/gu, " ").trim();
  return compact.length > 150 ? `${compact.slice(0, 150)}…` : compact || "(Nessun testo)";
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

export function toDatetimeLocalValue(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function parseTagsInput(raw: string): string[] {
  return raw
    .split(/[,;]+/u)
    .map((t) => t.trim().replace(/^#/u, ""))
    .filter(Boolean)
    .slice(0, 24);
}

/** Deterministic circular fallback coordinates for stars without saved x/y (never uses psychological importance). */
export function computeStarPosition(entry: Pick<MindEntry, "id" | "universeX" | "universeY">, index: number, total: number): { x: number; y: number } {
  if (typeof entry.universeX === "number" && typeof entry.universeY === "number") {
    return { x: entry.universeX, y: entry.universeY };
  }
  const safeTotal = Math.max(1, total);
  const ring = Math.floor(index / 10);
  const posInRing = index % 10;
  const countInRing = Math.min(10, safeTotal - ring * 10);
  const angle = (posInRing / Math.max(1, countInRing)) * Math.PI * 2 - Math.PI / 2 + ring * 0.45;
  const radius = 140 + ring * 95;
  return {
    x: Math.round((450 + Math.cos(angle) * radius) * 10) / 10,
    y: Math.round((270 + Math.sin(angle) * radius * 0.72) * 10) / 10,
  };
}

export async function uploadMindFile(entryId: string, file: File): Promise<{ id: string; filename: string; mime: string; size: number }> {
  const bytes = await file.arrayBuffer();
  const res = await fetch(`/api${base}/entries/${entryId}/files`, {
    method: "POST",
    headers: {
      "Content-Type": "application/octet-stream",
      "X-File-Name": encodeURIComponent(file.name),
      "X-The-Plan-Client": "web",
    },
    body: bytes,
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ message: "Caricamento allegato non riuscito." })) as { message?: string };
    throw new Error(err.message || "Caricamento allegato non riuscito.");
  }
  return res.json() as Promise<{ id: string; filename: string; mime: string; size: number }>;
}

export function mindFileDownloadUrl(entryId: string, fileId: string): string {
  return `/api${base}/entries/${entryId}/files/${fileId}`;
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
