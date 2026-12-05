export type AreaId = "universita" | "lavoro" | "musica" | "rap" | "allenamento-fisico" | "lavoro-mentale";
export type WorldEntity = "goals" | "projects" | "topics" | "resources" | "records" | "milestones";
export type WorldStatus = "PLANNED" | "ACTIVE" | "PAUSED" | "COMPLETED";
export type GoalHorizon = "SHORT" | "MEDIUM" | "LONG";
export type RecordKindField = "date" | "durationMinutes" | "actualMinutes" | "progress" | "subject" | "principleKey" | "text";

export interface WorldArea {
  id: AreaId;
  title: string;
  accent: string;
}

export interface WorldItem {
  id: string;
  title: string;
  description: string | null;
  notes: string | null;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface WorldGoal extends WorldItem {
  areaIds: AreaId[];
  status: WorldStatus;
  horizon: GoalHorizon | null;
  targetDate: string | null;
  progress: number | null;
}

export interface WorldProject extends WorldItem {
  areaIds: AreaId[];
  goalIds: string[];
  status: WorldStatus;
  startDate: string | null;
  targetDate: string | null;
  progress: number | null;
  bpm: number | null;
  musicalKey: string | null;
  genre: string | null;
  daw: string | null;
}

export interface WorldTopic extends WorldItem {
  areaId: AreaId;
  parentId: string | null;
  projectId: string | null;
}

export interface WorldResource extends WorldItem {
  areaId: AreaId;
  url: string | null;
  topicId: string | null;
  projectId: string | null;
  goalId: string | null;
  recordId: string | null;
  taskIds: string[];
}

export interface WorldRecord extends WorldItem {
  areaId: AreaId;
  kind: string;
  status: WorldStatus;
  date: string | null;
  durationMinutes: number | null;
  actualMinutes: number | null;
  progress: number | null;
  subject: string | null;
  principleKey: string | null;
  topicId: string | null;
  projectId: string | null;
  goalId: string | null;
  taskIds: string[];
  text: string | null;
}

export interface WorldMilestone extends WorldItem {
  goalId: string | null;
  projectId: string | null;
  targetDate: string | null;
  completed: boolean;
}

export interface WorldRecordKind {
  id: string;
  label: string;
  fields: RecordKindField[];
}

export interface WorldHistory {
  id: string;
  entity: WorldEntity;
  entityId: string;
  action: "CREATED" | "UPDATED" | "ARCHIVED" | "RESTORED";
  title: string;
  createdAt: string;
}

export interface WorldDetail {
  area: WorldArea;
  goals: WorldGoal[];
  projects: WorldProject[];
  topics: WorldTopic[];
  resources: WorldResource[];
  records: WorldRecord[];
  milestones: WorldMilestone[];
  history: WorldHistory[];
  recordKinds: WorldRecordKind[];
}

export interface WorldSearchResult {
  id: string;
  entity: WorldEntity;
  areaId: AreaId;
  title: string;
}
