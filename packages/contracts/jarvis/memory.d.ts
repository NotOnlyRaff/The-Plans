export type MemoryKind = "fact" | "preference" | "interest" | "principle" | "decision" | "habit" | "goal" | "other";
export type MemoryStatus = "proposed" | "confirmed" | "suspended" | "superseded" | "deleted";

export interface MemorySourceRef {
  kind: "conversation_message" | "personal_memory" | "task" | "goal" | "project" | "event" | "schedule" | "resource" | "document" | "manual";
  id: string;
  revision: string | null;
  title: string | null;
  location: string | null;
  observedAt: string;
  environment: import("../core/environment.js").DataEnvironment;
}

export interface PersonalMemory {
  id: string;
  kind: MemoryKind;
  content: string;
  status: MemoryStatus;
  sensitivity: "normal" | "sensitive";
  provenance: "explicit" | "extracted" | "inferred";
  source: MemorySourceRef | null;
  sharedConnectionIds: string[];
  validFrom: string | null;
  validUntil: string | null;
  supersedesId: string | null;
  version: number;
  createdAt: string;
  updatedAt: string;
}
