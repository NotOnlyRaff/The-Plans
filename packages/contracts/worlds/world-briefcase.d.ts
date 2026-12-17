export type BriefcaseKind =
  | "experience" | "role" | "progress" | "career-settings" | "project-profile"
  | "phase" | "skill" | "evidence" | "knowledge" | "tool" | "opportunity" | "portfolio" | "idea";

export interface BriefcaseInput {
  title: string;
  body?: string;
  date?: string | null;
  state?: string;
  details?: Record<string, string>;
  projectId?: string | null;
  experienceId?: string | null;
  parentId?: string | null;
  prerequisiteId?: string | null;
  goalId?: string | null;
  taskId?: string | null;
  resourceId?: string | null;
  milestoneId?: string | null;
  economicEntryId?: string | null;
}

export interface BriefcaseRecord extends Required<BriefcaseInput> {
  id: string;
  kind: BriefcaseKind;
  version: number;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface BriefcaseRevision {
  version: number;
  snapshot: BriefcaseRecord;
  savedAt: string;
}
