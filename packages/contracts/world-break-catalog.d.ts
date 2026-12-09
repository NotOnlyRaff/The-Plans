export interface BreakLegacyCatalogEntry {
  id: string;
  title: string;
  description: string;
}

export interface BreakLegacyCatalogTask {
  id: string;
  text: string;
}
export interface BreakLegacyCatalogWeek {
  id: string;
  title: string;
  goal: string;
  tasks: BreakLegacyCatalogTask[];
}

export interface BreakLegacyCatalogRecording extends BreakLegacyCatalogEntry {
  artist: string;
  year: number;
}

export interface BreakLegacyCatalog {
  source: "THE_BREAK_v1.2.html";
  disciplines: BreakLegacyCatalogEntry[];
  modules: { id: string; title: string; weeks: BreakLegacyCatalogWeek[] }[];
  periods: (BreakLegacyCatalogEntry & { period: string })[];
  resources: (BreakLegacyCatalogEntry & { type: string; author: string; url: string; image: string })[];
  albums: BreakLegacyCatalogRecording[];
  assignments: BreakLegacyCatalogRecording[];
  workflow: { title: string; tools: string }[];
  glossary: { id: string; category: string; term: string; definition: string }[];
  routes: BreakLegacyCatalogEntry[];
}

export type BreakLegacyKind = "progress" | "week" | "task" | "resource" | "journal" | "override";
export interface BreakLegacyRecord {
  legacyId: string;
  kind: BreakLegacyKind;
  title: string;
  body: string;
  data: Record<string, string | boolean>;
}

export interface BreakLegacyImportReport {
  source: "json" | "html";
  digest: string;
  counts: Record<BreakLegacyKind, number>;
  insert: number;
  unchanged: number;
  conflicts: { legacyId: string; kind: BreakLegacyKind }[];
  warnings: string[];
}
