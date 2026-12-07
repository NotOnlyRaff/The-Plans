/** Sprint 07 · authoring helpers for the public exercise catalog (original texts written for THE PLAN). */
export const exercisePatterns = ["squat", "hinge", "lunge", "push-horizontal", "push-vertical", "pull-horizontal", "pull-vertical", "carry", "core", "rotation", "isolation", "jump", "locomotion", "mobility", "balance", "unclassified"] as const;
export const exercisePurposes = ["strength", "hypertrophy", "power", "endurance", "mobility", "stability", "control", "balance", "conditioning", "prehab", "recovery", "health"] as const;
export const equipmentKinds = ["bodyweight", "barbell", "dumbbell", "kettlebell", "cable", "machine", "band", "bench", "pullup-bar", "box", "trx", "ball", "foam-roller", "sled", "rope", "mat", "step", "landmine", "plate"] as const;

export type ExercisePattern = (typeof exercisePatterns)[number];
export type ExercisePurpose = (typeof exercisePurposes)[number];
export type EquipmentKind = (typeof equipmentKinds)[number];
export type ExerciseLevel = "base" | "intermedio" | "avanzato";
export type Laterality = "bilateral" | "unilateral" | "alternating";

export interface ExerciseEntry {
  id: string;
  nameIt: string;
  nameEn: string;
  aliases: string[];
  pattern: ExercisePattern;
  purposes: ExercisePurpose[];
  equipment: EquipmentKind[];
  level: ExerciseLevel;
  laterality: Laterality;
  /** Structure ids from the anatomical taxonomy. Primary = main movers, secondary = assistants, stabilizers = isometric control. */
  primary: string[];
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
  /** Plain educational note; never a clinical prescription. */
  note?: string;
}

type Opt = Partial<Pick<ExerciseEntry, "aliases" | "secondary" | "stabilizers" | "regressions" | "progressions" | "note" | "cues" | "errors">>;

export const ex = (
  id: string, nameIt: string, nameEn: string, pattern: ExercisePattern, level: ExerciseLevel, laterality: Laterality,
  equipment: EquipmentKind[], purposes: ExercisePurpose[], primary: string[], movements: string[],
  summary: string, setup: string, execution: string[], opt: Opt = {},
): ExerciseEntry => ({
  id, nameIt, nameEn, pattern, level, laterality, equipment, purposes, primary, movements, summary, setup, execution,
  aliases: opt.aliases ?? [], secondary: opt.secondary ?? [], stabilizers: opt.stabilizers ?? [], cues: opt.cues ?? [], errors: opt.errors ?? [],
  regressions: opt.regressions ?? [], progressions: opt.progressions ?? [], ...(opt.note ? { note: opt.note } : {}),
});
