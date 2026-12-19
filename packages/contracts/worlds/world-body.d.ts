/**
 * Sprint 07 · THE BODY (WORLD 01) API contract. Owned by the BODY branch; routes under `/world/body`.
 */

export type BodySide = "left" | "right" | "bilateral" | "none" | "unknown";
export type BodyDatePrecision = "day" | "month" | "year" | "unknown";
export type StructureKind = "region" | "group" | "muscle" | "head" | "portion" | "joint" | "ligament" | "tendon" | "meniscus" | "cartilage" | "bone" | "fascia";

export interface BodyStructureSummary {
  id: string;
  kind: StructureKind;
  parentId: string | null;
  nameIt: string;
  nameEn: string;
  /** Mesh ids of the 3D model and 2D atlas. Empty: not represented in the model. */
  meshes: string[];
}

export interface BodyStructure extends BodyStructureSummary {
  latin?: string;
  synonyms?: string[];
  summary: string;
  origin?: string;
  insertion?: string;
  actions?: string[];
  innervation?: string;
  synergists?: string[];
  antagonists?: string[];
  stability?: string;
  sport?: string;
  deep?: string;
  caution?: string;
  joints?: string[];
  movements?: string[];
  sources?: string[];
}

export interface BodyStructureDetail {
  structure: BodyStructure;
  ancestors: BodyStructureSummary[];
  children: BodyStructureSummary[];
  /** Exercises that list this structure (or one of its descendants), by role. */
  exercises: { id: string; nameIt: string; role: "primary" | "secondary" | "stabilizer"; via: string }[];
  /** Personal records linked to this structure: only returned when the caller may read health data. */
  injuries: { id: string; title: string; status: string }[];
}

export interface BodyMovement { id: string; nameIt: string; nameEn: string; plane: string; jointId: string }
export interface BodySource { id: string; title: string; publisher: string; year: number; url: string; license: string; use: string }

export interface BodyAnatomy {
  catalogVersion: string;
  structures: BodyStructureSummary[];
  movements: BodyMovement[];
  sources: BodySource[];
}

export interface BodyMedia {
  id: string;
  title: string;
  mime: string;
  author: string;
  license: string;
  sourceUrl: string | null;
  origin: "upload" | "import";
  url: string;
}

export interface BodyExerciseSummary {
  id: string;
  origin: "catalog" | "personal" | "import";
  nameIt: string;
  nameEn: string;
  pattern: string;
  level: "base" | "intermedio" | "avanzato";
  laterality: "bilateral" | "unilateral" | "alternating";
  equipment: string[];
  purposes: string[];
  primary: string[];
  hasMedia: boolean;
  archived: boolean;
}

export interface BodyExercise extends BodyExerciseSummary {
  aliases: string[];
  secondary: string[];
  stabilizers: string[];
  movements: string[];
  summary: string;
  setup: string;
  execution: string[];
  cues: string[];
  errors: string[];
  regressions: string[];
  progressions: string[];
  note?: string;
  /** Personal notes (imported or written by the owner): private, never part of the public catalog. */
  personalNotes?: string;
  media: BodyMedia[];
  version: number;
  /** Catalog alternatives with the same pattern and overlapping primary muscles. */
  alternatives: { id: string; nameIt: string; shared: string[] }[];
  /** Italian names of the ids in regressions/progressions (an id missing here is shown as is). */
  variantNames: Record<string, string>;
}

export interface BodyExerciseInput {
  nameIt: string;
  nameEn?: string;
  pattern: string;
  level: BodyExercise["level"];
  laterality: BodyExercise["laterality"];
  equipment: string[];
  purposes: string[];
  primary: string[];
  secondary?: string[];
  stabilizers?: string[];
  movements?: string[];
  summary?: string;
  setup?: string;
  execution?: string[];
  personalNotes?: string;
  version?: number;
}

/** Coverage: how many exercises of the catalog train each structure, by role (counts, never percentages). */
export interface BodyCoverageRow { structureId: string; nameIt: string; kind: StructureKind; primary: number; secondary: number; stabilizer: number }

// ── Programs ────────────────────────────────────────────────────────────────

export interface BodyPrescription {
  sets?: number | null;
  repsMin?: number | null;
  repsMax?: number | null;
  loadKg?: number | null;
  /** Free text load, e.g. "70% 1RM" or "elastico verde". */
  loadNote?: string;
  durationSeconds?: number | null;
  distanceMeters?: number | null;
  restSeconds?: number | null;
  tempo?: string;
  rpe?: number | null;
  rir?: number | null;
  side?: "both" | "left" | "right" | "alternating";
  rom?: string;
  notes?: string;
}

export interface BodyPlanExercise { exerciseId: string; prescription: BodyPrescription }
export interface BodyPlanBlock { label: string; kind: "warmup" | "main" | "accessory" | "conditioning" | "cooldown" | "superset" | "circuit"; exercises: BodyPlanExercise[] }
export interface BodyPlanSession { key: string; title: string; blocks: BodyPlanBlock[] }
export interface BodyPlanDay { key: string; label: string; weekday?: number | null; sessions: BodyPlanSession[] }
export interface BodyPlanWeek { key: string; label: string; days: BodyPlanDay[] }
export interface BodyPlanPhase { key: string; label: string; weeks: BodyPlanWeek[] }
/** Program → Phase → Week → Day → Session → Block → Exercise. A single workout is one phase/week/day with one session. */
export interface BodyProgramStructure { phases: BodyPlanPhase[] }

export interface BodyProgramSummary {
  id: string;
  title: string;
  kind: "single" | "weekly" | "progressive";
  status: "draft" | "active" | "completed" | "archived";
  currentVersion: number;
  goalId: string | null;
  taskId: string | null;
  sessions: number;
  updatedAt: string;
  version: number;
}

export interface BodyProgram extends BodyProgramSummary {
  notes: string;
  structure: BodyProgramStructure;
  versions: { number: number; note: string; createdAt: string }[];
}

export interface BodyProgramInput {
  title: string;
  kind: BodyProgramSummary["kind"];
  notes?: string;
  goalId?: string | null;
  taskId?: string | null;
  structure: BodyProgramStructure;
  versionNote?: string;
  /** Required on update: optimistic concurrency. */
  version?: number;
}

export interface BodyVersionDiff {
  from: number;
  to: number;
  changes: { path: string; kind: "added" | "removed" | "changed"; before?: string; after?: string }[];
}

// ── Sessions (Live Workout) ─────────────────────────────────────────────────

export interface BodySetLog {
  id: string;
  setNumber: number;
  side: BodySide;
  reps: number | null;
  loadKg: number | null;
  durationSeconds: number | null;
  distanceMeters: number | null;
  rpe: number | null;
  rir: number | null;
  kind: "work" | "warmup" | "drop" | "failure";
  notes: string;
  loggedAt: string;
}

export interface BodySessionExercise {
  id: string;
  position: number;
  blockLabel: string;
  exerciseId: string;
  nameIt: string;
  planned: BodyPrescription;
  substitutedFrom: string | null;
  status: "pending" | "done" | "skipped";
  notes: string;
  sets: BodySetLog[];
}

export interface BodySessionSummary {
  id: string;
  title: string;
  status: "planned" | "in_progress" | "paused" | "completed" | "abandoned" | "skipped";
  programId: string | null;
  programVersion: number | null;
  plannedFor: string | null;
  calendarEventId: string | null;
  startedAt: string | null;
  endedAt: string | null;
  activeSeconds: number;
  version: number;
}

export interface BodySession extends BodySessionSummary {
  sessionKey: string | null;
  pausedAt: string | null;
  perceivedEffort: number | null;
  notes: string;
  exercises: BodySessionExercise[];
  /** Active restrictions that mention an exercise, movement or structure of this session (shown, never enforced). */
  restrictions: { id: string; description: string; limitText: string; source: string }[];
}

export interface BodySetInput {
  setNumber: number;
  side?: BodySide;
  reps?: number | null;
  loadKg?: number | null;
  durationSeconds?: number | null;
  distanceMeters?: number | null;
  rpe?: number | null;
  rir?: number | null;
  kind?: BodySetLog["kind"];
  notes?: string;
}

// ── Health (Injury & Recovery) ──────────────────────────────────────────────

export interface BodyInjurySummary {
  id: string;
  title: string;
  side: BodySide;
  status: "active" | "recovering" | "resolved" | "chronic" | "unknown";
  onsetOn: string | null;
  onsetPrecision: BodyDatePrecision;
  structures: string[];
  events: number;
  archived: boolean;
  version: number;
}

export interface BodyInjuryEvent {
  id: string;
  kind: "onset" | "diagnosis" | "procedure" | "revision" | "visit" | "imaging" | "therapy" | "milestone" | "setback" | "note";
  title: string;
  occurredOn: string | null;
  precision: BodyDatePrecision;
  side: BodySide;
  details: string;
  professional: string;
  supersedes: string | null;
  supersededBy: string | null;
  createdAt: string;
  files: BodyMedia[];
}

export interface BodyRecoveryPhase { id: string; position: number; title: string; goals: string; criteria: string; status: "planned" | "active" | "completed"; startedOn: string | null; endedOn: string | null; version: number }
export interface BodyRestriction { id: string; phaseId: string | null; description: string; structureId: string | null; movementId: string | null; exerciseId: string | null; limitText: string; validFrom: string | null; validTo: string | null; source: string; liftedAt: string | null }
export interface BodyJourney { id: string; injuryId: string; title: string; status: "active" | "paused" | "completed" | "archived"; indicatedBy: string; startedOn: string | null; notes: string; version: number; phases: BodyRecoveryPhase[]; restrictions: BodyRestriction[] }

export interface BodyMeasurement {
  id: string;
  injuryId: string | null;
  measuredOn: string;
  kind: "rom" | "circumference" | "strength" | "pain" | "hop" | "balance" | "bodyweight" | "other";
  label: string;
  side: BodySide;
  value: number;
  unit: string;
  method: string;
  source: "self" | "professional" | "device" | "import";
  context: string;
  supersedes: string | null;
  supersededBy: string | null;
}

export interface BodyJournalEntry { id: string; injuryId: string | null; entryOn: string; pain: number | null; swelling: "none" | "mild" | "moderate" | "marked" | null; sleep: string | null; notes: string; version: number }

export interface BodyInjury extends BodyInjurySummary {
  notes: string;
  timeline: BodyInjuryEvent[];
  journeys: BodyJourney[];
  measurements: BodyMeasurement[];
}

// ── Performance history ─────────────────────────────────────────────────────

export interface BodyHistoryPoint {
  date: string;
  sessionId: string;
  /** Real values logged. */
  bestLoadKg: number | null;
  bestReps: number | null;
  volumeKg: number | null;
  sets: number;
  /** Estimated 1RM (Epley), only from real sets with load and 1–10 reps; always labelled as an estimate. */
  estimated1rmKg: number | null;
}

export interface BodyExerciseHistory {
  exerciseId: string;
  nameIt: string;
  points: BodyHistoryPoint[];
  /** Planned sessions with this exercise that have no logged set: shown as missing, never as zero. */
  missing: { sessionId: string; date: string | null; status: string }[];
}

export interface BodyOverview {
  sessions: { completed: number; planned: number; inProgress: BodySessionSummary | null };
  nextSessions: BodySessionSummary[];
  /** Weekly counts of completed sessions and work sets per region in the last 8 weeks (real data only). */
  weeks: { week: string; sessions: number; sets: number }[];
  regionSets: { regionId: string; nameIt: string; sets: number }[];
  activeInjuries: number;
  activeRestrictions: number;
}

// ── Notion import ───────────────────────────────────────────────────────────

export interface BodyImportFile { path: string; content: string }

export interface BodyImportPreview {
  runId: string;
  exercises: { externalId: string; name: string; action: "create" | "update" | "unchanged" | "duplicate"; matchedId: string | null; muscleGroups: string[]; mappedStructures: string[]; unmapped: string[]; level: string | null; purposes: string[]; hasPrivateNotes: boolean; files: string[] }[];
  muscleGroups: { name: string; mappedTo: string[] }[];
  warnings: string[];
  /** Notion attachment links are temporary: they are never stored as permanent references. */
  temporaryLinks: number;
}

export interface BodyImportResult { runId: string; created: number; updated: number; unchanged: number; skipped: number }

// ── Sprint 09.5.A · bozza di JARVIS ─────────────────────────────────────────

/** Esito di un nome chiesto a JARVIS, ricalcolato dal server sul catalogo e sugli esercizi personali. */
export interface BodyDraftRequest {
  name: string;
  status: "found" | "ambiguous" | "missing" | "new";
  exerciseId: string | null;
  exerciseName: string | null;
  /** Fino a tre candidati vicini (per «ambiguous» sono le scelte da proporre). */
  candidates: { id: string; nameIt: string }[];
}

export interface BodyDraftExercise {
  exerciseId: string;
  name: string;
  /** Esercizio personale creato dalla stessa bozza. */
  isNew: boolean;
  /** Prescrizione leggibile: «4 × 6–8 · 90 s · RPE 8». Vuota se non indicata. */
  prescription: string;
}

export interface BodyDraftSession { title: string; blocks: { label: string; exercises: BodyDraftExercise[] }[] }

export interface BodyDraftDay { label: string; weekday: number | null; weekdayLabel: string | null; sessions: BodyDraftSession[] }

export interface BodyDraftProgram {
  title: string;
  kind: BodyProgramSummary["kind"];
  kindLabel: string;
  notes: string;
  /** Fasi e settimane solo se più di una: «Fase 1 · Settimana 2». */
  groups: { label: string | null; days: BodyDraftDay[] }[];
  sessionCount: number;
  exerciseCount: number;
}

/** Missione collegata proposta insieme alla scheda (F6): una seduta per ogni giorno della scheda, progresso per seduta. */
export interface BodyDraftMission {
  title: string;
  /** «Lun, Mer, Ven dal 21 dic 2026 al 10 gen 2027». */
  schedule: string;
  weekdays: number[];
  startsOn: string;
  endsOn: string | null;
  maxOccurrences: number | null;
  /** Una sessione: i passi sono gli esercizi. Più sessioni: una figlia ricorrente per sessione. */
  layout: "single" | "per-session";
  series: { title: string; weekdays: string; steps: string[] }[];
}

export interface BodyDraftView {
  requests: BodyDraftRequest[];
  programs: (BodyDraftProgram & { mission: BodyDraftMission | null })[];
  sessions: { title: string; plannedFor: string | null; exercises: BodyDraftExercise[] }[];
  plans: { programTitle: string; path: string; plannedFor: string | null }[];
  newExercises: { ref: string; nameIt: string; pattern: string }[];
}
