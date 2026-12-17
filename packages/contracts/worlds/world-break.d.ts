export type BreakKind =
  | "module" | "week" | "activity" | "practice" | "root" | "listening" | "release"
  | "analysis" | "library" | "collection" | "technique" | "production" | "version" | "journal" | "glossary"
  | "settings" | "pattern" | "progression" | "sample" | "attempt" | "preset" | "legacy";

export interface BreakInput {
  title: string;
  body?: string;
  date?: string | null;
  state?: string;
  data?: Record<string, unknown>;
  projectId?: string | null;
  goalId?: string | null;
  taskId?: string | null;
  resourceId?: string | null;
}

export interface BreakItem extends Required<BreakInput> {
  id: string;
  kind: BreakKind;
  version: number;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface BreakAudio {
  id: string;
  title: string;
  filename: string;
  mime: string;
  size: number;
  provenance: string;
  createdAt: string;
}

export interface BreakCover {
  id: string;
  filename: string;
  mime: string;
  size: number;
  createdAt: string;
}

export interface BreakHistory {
  version: number;
  snapshot: BreakItem;
  savedAt: string;
}
