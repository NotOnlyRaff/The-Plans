/**
 * Sprint 07.F · THE MIND (Inner Operating System — Clarity. Balance. Awareness.)
 * Shared API/Web TypeScript contract for the `mind` Personal World (area `lavoro-mentale`).
 */

export type MindRoom =
  | "journal"
  | "mirror"
  | "thought"
  | "philosophy"
  | "memory"
  | "connection"
  | "quiet";

export type MindEntryKind =
  // Journal
  | "page"
  | "reflection"
  | "draft"
  // Mirror
  | "identity"
  | "desire"
  | "fear"
  | "aspiration"
  | "belief"
  | "doubt"
  | "conflict"
  | "viewpoint"
  | "change"
  // Thought Space
  | "star"
  // Philosophy Room
  | "value"
  | "principle"
  | "quote"
  | "question"
  | "contradiction"
  | "vision"
  | "dialogue"
  | "idea"
  // Memory Palace
  | "memory"
  | "dream"
  // Connection Room
  | "relationship"
  | "experience"
  | "expectation"
  | "boundary"
  | "conversation"
  // Quiet Room (strictly optional)
  | "contemplation";

export type MindDatePrecision = "exact" | "approximate" | "unknown";
export type MindSourceKind = "original" | "quote" | "book" | "experience" | "dialogue";
export type MindLinkTargetKind = "entry" | "task" | "decision" | "goal";
export type MindLinkRelation = "relates" | "echoes" | "contrasts" | "inspires" | "grounds" | "questions" | "links";
export type MindGroupKind = "constellation" | "nebula" | "orbit";
export type MindCompanionMode = "listen" | "reflect" | "organize" | "explore";

export interface MindFile {
  id: string;
  entryId: string;
  filename: string;
  mime: string;
  size: number;
  createdAt: string;
}

export interface MindLink {
  id: string;
  sourceEntryId: string;
  targetEntryId: string | null;
  targetKind: MindLinkTargetKind;
  targetExternalId: string | null;
  relation: MindLinkRelation;
  note: string;
  createdAt: string;
  /** Resolved lightweight label for UI display (never duplicates external data). */
  targetLabel?: string;
  targetRoom?: MindRoom | null;
}

export interface MindGroup {
  id: string;
  kind: MindGroupKind;
  name: string;
  description: string;
  color: string;
  centerX: number | null;
  centerY: number | null;
  version: number;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
  entryIds: string[];
}

export interface MindEntry {
  id: string;
  room: MindRoom;
  kind: MindEntryKind;
  title: string;
  body: string;
  tags: string[];
  occurredAt: string | null;
  datePrecision: MindDatePrecision;
  dateLabel: string;
  sourceKind: MindSourceKind;
  sourceAttribution: string;
  personLabel: string;
  favorite: boolean;
  inUniverse: boolean;
  universeX: number | null;
  universeY: number | null;
  privateOnly: boolean;
  shareWithJarvis: boolean;
  details: Record<string, unknown>;
  origin: "user" | "demo" | "agent";
  version: number;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
  linkCount?: number;
  fileCount?: number;
}

export interface MindEntryDetail extends MindEntry {
  links: MindLink[];
  backlinks: MindLink[];
  groups: Pick<MindGroup, "id" | "kind" | "name" | "color">[];
  files: MindFile[];
}

export interface MindUniversePayload {
  stars: MindEntry[];
  links: MindLink[];
  groups: MindGroup[];
}

export interface MindCheckin {
  id: string;
  recordedAt: string;
  emotions: string[];
  energy: number | null;
  stress: number | null;
  sleepQuality: number | null;
  focus: number | null;
  rest: number | null;
  mentalLoad: number | null;
  motivation: number | null;
  contextNote: string;
  entryId: string | null;
  entryTitle?: string | null;
  shareWithJarvis: boolean;
  version: number;
  createdAt: string;
  updatedAt: string;
}

export interface MindObservatoryMetricSummary {
  key: "energy" | "stress" | "sleepQuality" | "focus" | "rest" | "mentalLoad" | "motivation";
  label: string;
  count: number;
  average: number | null;
  min: number | null;
  max: number | null;
}

export interface MindCrossWorldSignal {
  world: "temporal" | "body" | "academy" | "briefcase" | "strategic";
  label: string;
  summary: string;
  count: number;
}

export interface MindObservatoryReport {
  days: number;
  totalCheckins: number;
  checkins: MindCheckin[];
  metrics: MindObservatoryMetricSummary[];
  emotionDistribution: { emotion: string; count: number }[];
  recurrences: string[];
  crossWorldAuthorized: boolean;
  crossWorldSignals: MindCrossWorldSignal[];
  note: string;
}

export interface MindQuietDefaults {
  inhaleSec: number;
  holdSec: number;
  exhaleSec: number;
  ambientSound: boolean;
}

export interface MindVaultSettings {
  discreetModeDefault: boolean;
  hidePreviews: boolean;
  allowCrossWorldSignals: boolean;
  uiLockEnabled: boolean;
  hasPin: boolean;
  quietDefaults: MindQuietDefaults;
  version: number;
  updatedAt: string;
  sharedEntryCount: number;
  sharedCheckinCount: number;
  totalEntryCount: number;
  /** Honest architectural disclosure of actual protection boundaries. */
  protections: {
    uiDiscreetMode: string;
    uiLock: string;
    accessControl: string;
    databaseEncryption: string;
  };
}

export interface MindOverview {
  countsByRoom: Record<MindRoom, number>;
  universeStars: number;
  checkinCount: number;
  latestCheckin: MindCheckin | null;
  recentEntries: Pick<MindEntry, "id" | "room" | "kind" | "title" | "occurredAt" | "updatedAt" | "favorite" | "shareWithJarvis" | "tags">[];
  vault: Pick<MindVaultSettings, "discreetModeDefault" | "hidePreviews" | "allowCrossWorldSignals" | "uiLockEnabled" | "hasPin" | "sharedEntryCount" | "sharedCheckinCount">;
}

export interface MindExternalTargets {
  tasks: { id: string; title: string; status: string; areaId: string }[];
  decisions: { id: string; title: string; status: string }[];
  goals: { id: string; title: string; status: string }[];
}

export interface MindCompanionRequest {
  mode: MindCompanionMode;
  prompt: string;
  entryIds?: string[];
  includeObservatory?: boolean;
}

export interface MindCompanionResponse {
  mode: MindCompanionMode;
  safetyNotice: boolean;
  response: string;
  questions: string[];
  suggestedLinks: { sourceId: string; targetId: string; reason: string }[];
  consultedEntryIds: string[];
  providerMode: "local-reflective";
  disclaimer: string;
}
