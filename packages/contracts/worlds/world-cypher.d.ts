/**
 * Sprint 07 · THE CYPHER contracts (`@the-plan/contracts/world-cypher`). Prefix `/world/cypher`.
 * Analysis results are computed in the browser by the deterministic engine and never stored: only the artist's
 * corrections (`overrides`), annotations and the documents themselves persist.
 */
import type { ContentProvenance } from "./world-registry.js";

export type CypherForm = "rap" | "poesia" | "spoken-word" | "monologo" | "canzone" | "libero";
export type CypherSectionKind = "strofa" | "ritornello" | "intro" | "outro" | "bridge" | "barre" | "verso-libero" | "monologo" | "altro";

export interface CypherSection {
  id: string;
  kind: CypherSectionKind;
  label: string;
  lines: string[];
  note: string;
}

export interface CypherOverrides {
  stress?: Record<string, string>;
  lineSyllables?: Record<string, number>;
  families?: Record<string, string | null>;
}

export interface CypherText {
  id: string;
  title: string;
  form: CypherForm;
  concept: string;
  theme: string;
  genre: string;
  mood: string;
  pointOfView: string;
  bpm: number | null;
  beatRef: string;
  projectId: string | null;
  sections: CypherSection[];
  notes: string;
  overrides: CypherOverrides;
  origin: ContentProvenance["origin"] | "agent";
  version: number;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export type CypherTextSummary = Pick<CypherText, "id" | "title" | "form" | "theme" | "projectId" | "version" | "archivedAt" | "updatedAt"> & { lines: number; /** First two written lines, separated by a line break. */ excerpt: string };

export interface CypherTextSave {
  expectedVersion: number;
  /** Named snapshot (always stored); otherwise a checkpoint is kept at most every few minutes. */
  snapshot?: { note: string } | null;
  /** After a conflict resolved in favour of the local draft: keep the overwritten version in the history. */
  preserve?: boolean;
  patch: Partial<Omit<CypherText, "id" | "version" | "origin" | "archivedAt" | "createdAt" | "updatedAt">>;
}

export interface CypherRevision {
  id: string;
  version: number;
  reason: "checkpoint" | "snapshot" | "restore" | "import";
  note: string;
  savedAt: string;
  snapshot?: Pick<CypherText, "title" | "sections" | "notes" | "concept" | "theme">;
}

export type CypherAnnotationKind = "nota" | "figura" | "rima" | "accento" | "flow" | "revisione";
export interface CypherAnnotation {
  id: string;
  textId: string;
  /** `line`: on a verse; `page`: on the whole page; `lost`: its verse cannot be found any more (the quotation stays). */
  anchor: "line" | "page" | "lost";
  /** «section:position»; null unless `anchor` is `line`. */
  lineId: string | null;
  /** The verse as it was when the comment was written. */
  quote: string;
  /** Personal comments on a verse: the verse as it is now in the saved text. */
  currentLine: string | null;
  kind: CypherAnnotationKind;
  label: string;
  body: string;
  status: "accepted" | "hypothesis" | "rejected";
  origin: "user" | "analysis" | "agent";
  version: number;
  createdAt: string;
  updatedAt: string;
}

export type CypherRecordKind = "idea" | "lexeme" | "collection" | "journal" | "artist" | "work" | "analysis" | "identity"
  | "project-profile" | "exercise-attempt" | "path-step" | "technique-note";

export interface CypherRecord {
  id: string;
  kind: CypherRecordKind;
  title: string;
  body: string;
  details: Record<string, string | string[] | number | boolean | null>;
  tags: string[];
  state: string;
  textId: string | null;
  projectId: string | null;
  takeId: string | null;
  sessionId: string | null;
  recordId: string | null;
  flashcardId: string | null;
  resourceId: string | null;
  technique: string | null;
  portfolio: boolean;
  origin: "user" | "import" | "demo" | "agent";
  version: number;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
  /** Idea Bank: texts where the idea was inserted. */
  usedIn?: { textId: string; title: string; lineId: string }[];
}

export interface CypherFlowCell { bar: number; step: number; syllable: string; lineId: string; accent: boolean; pause: boolean; note?: string }
export interface CypherFlow {
  id: string;
  textId: string;
  textVersion: number | null;
  name: string;
  bpm: number;
  beatsPerBar: number;
  stepsPerBeat: number;
  bars: number;
  cells: CypherFlowCell[];
  lineIds: string[];
  notes: string;
  beatRef: string;
  takeId: string | null;
  version: number;
  archivedAt: string | null;
  updatedAt: string;
}

export type CypherSessionKind = "freestyle" | "scrittura" | "voce" | "esercizio";
export interface CypherSession {
  id: string;
  kind: CypherSessionKind;
  mode: string;
  title: string;
  config: Record<string, unknown>;
  seed: number | null;
  words: { word: string; at: number }[];
  status: "active" | "completed" | "abandoned";
  startedAt: string;
  endedAt: string | null;
  notes: string;
  reflection: string;
  textId: string | null;
  calendarEventId: string | null;
  version: number;
}

export interface CypherTake {
  id: string;
  title: string;
  textId: string | null;
  textVersion: number | null;
  flowId: string | null;
  sessionId: string | null;
  mime: string;
  bytes: number;
  durationMs: number;
  peak: number | null;
  rmsDb: number | null;
  silence: { fromMs: number; toMs: number }[];
  silenceThresholdDb: number | null;
  beatRef: string;
  offsetMs: number;
  notes: string;
  favorite: boolean;
  version: number;
  archivedAt: string | null;
  createdAt: string;
}

export interface CypherTechnique {
  slug: string;
  name: string;
  category: "significato" | "struttura" | "suono" | "narrativa" | "metrica" | "rap" | "stile";
  definition: string;
  howItWorks: string;
  purpose: string;
  examples: string[];
  differences: string;
  pitfalls: string;
  poetry: string;
  rap: string;
  exercises: { prompt: string; open: boolean; check?: string }[];
  sources: string[];
}

/** Sprint 07.12 · personal state of a figure: neutral, to study, or part of the owner's arsenal. */
export type CypherFigureState = "" | "approfondire" | "arsenale";
export interface CypherFigureExample { id: string; version: number; body: string; author: string; context: string; updatedAt: string }

/** One entry of the living atlas: reference technique or personal figure, with the owner's state, notes and examples. */
export interface CypherFigure extends Omit<CypherTechnique, "slug" | "exercises"> {
  /** Catalog slug, or `mia-<record id>` for a personal figure. */
  key: string;
  source: "catalogo" | "personale";
  record: { id: string; version: number } | null;
  rapExample: string;
  poetryExample: string;
  state: CypherFigureState;
  note: { id: string; version: number; body: string } | null;
  mine: CypherFigureExample[];
}

export interface CypherPathStep { slug: string; order: number; title: string; summary: string; techniques: string[]; practice: string[] }

export interface CypherDashboard {
  recentTexts: CypherTextSummary[];
  ideas: number;
  lexemes: number;
  activeProjects: { id: string; title: string; status: string }[];
  recentSessions: Pick<CypherSession, "id" | "kind" | "mode" | "startedAt" | "endedAt" | "status">[];
  takes: number;
  plannedSessions: { id: string; title: string; date: string | null; startsAt: string | null }[];
  journal: Pick<CypherRecord, "id" | "title" | "updatedAt">[];
}

export interface CypherImportPreview {
  format: "txt" | "markdown" | "csv" | "json";
  items: { externalId: string; kind: "text" | "idea" | "lexeme"; title: string; lines: number; duplicate: boolean; warnings: string[] }[];
  warnings: string[];
}
