import { coreExercises } from "./exercises-core.js";
import { lowerExercises } from "./exercises-lower.js";
import { upperExercises } from "./exercises-upper.js";
import { lowerLimb } from "./anatomy-lower.js";
import { trunk } from "./anatomy-trunk.js";
import { upperBody } from "./anatomy-upper.js";
import { movements } from "./movements.js";
import { sources } from "./sources.js";
import type { ExerciseEntry } from "./exercise-define.js";
import type { StructureEntry } from "./define.js";

export type { ExerciseEntry } from "./exercise-define.js";
export type { StructureEntry, StructureKind } from "./define.js";
export type { MovementEntry } from "./movements.js";
export type { SourceEntry } from "./sources.js";
export { exercisePatterns, exercisePurposes, equipmentKinds } from "./exercise-define.js";

/** Bump when catalog content changes: the sync stores it and only rewrites rows when it differs. */
export const catalogVersion = "2026.12.07-1";

export const structures: StructureEntry[] = [...upperBody, ...trunk, ...lowerLimb];
export const exercises: ExerciseEntry[] = [...lowerExercises, ...upperExercises, ...coreExercises];
export { movements, sources };

/** Returns every broken reference in the catalog; the test suite requires an empty list. */
export function catalogProblems(): string[] {
  const problems: string[] = [];
  const ids = new Map<string, StructureEntry>();
  for (const item of structures) {
    if (ids.has(item.id)) problems.push(`struttura duplicata: ${item.id}`);
    ids.set(item.id, item);
  }
  const movementIds = new Set(movements.map((m) => m.id));
  const sourceIds = new Set(sources.map((s) => s.id));
  const structureRefs = (owner: string, list: string[] | undefined, label: string) => {
    for (const ref of list ?? []) if (!ids.has(ref)) problems.push(`${owner}: ${label} sconosciuto ${ref}`);
  };
  for (const item of structures) {
    if (item.parentId && !ids.has(item.parentId)) problems.push(`${item.id}: parent sconosciuto ${item.parentId}`);
    structureRefs(item.id, item.joints, "joint");
    structureRefs(item.id, item.synergists, "sinergico");
    structureRefs(item.id, item.antagonists, "antagonista");
    for (const ref of item.movements ?? []) if (!movementIds.has(ref)) problems.push(`${item.id}: movimento sconosciuto ${ref}`);
    for (const ref of item.sources ?? []) if (!sourceIds.has(ref)) problems.push(`${item.id}: fonte sconosciuta ${ref}`);
  }
  for (const movement of movements) if (!ids.has(movement.jointId)) problems.push(`${movement.id}: articolazione sconosciuta ${movement.jointId}`);
  const exerciseIds = new Set<string>();
  for (const item of exercises) {
    if (exerciseIds.has(item.id)) problems.push(`esercizio duplicato: ${item.id}`);
    exerciseIds.add(item.id);
  }
  for (const item of exercises) {
    structureRefs(item.id, [...item.primary, ...item.secondary, ...item.stabilizers], "muscolo");
    for (const ref of item.movements) if (!movementIds.has(ref)) problems.push(`${item.id}: movimento sconosciuto ${ref}`);
    for (const ref of [...item.regressions, ...item.progressions]) if (!exerciseIds.has(ref)) problems.push(`${item.id}: esercizio collegato sconosciuto ${ref}`);
    if (item.primary.length === 0) problems.push(`${item.id}: nessun muscolo principale`);
  }
  return problems;
}

/** Ids of a structure plus all its descendants (region → group → muscle → head). */
export function descendants(id: string): string[] {
  const out = [id];
  for (let index = 0; index < out.length; index += 1) for (const item of structures) if (item.parentId === out[index]) out.push(item.id);
  return out;
}

/** Ancestors up to the region, nearest first. */
export function ancestors(id: string): string[] {
  const byId = new Map(structures.map((s) => [s.id, s]));
  const out: string[] = [];
  let current = byId.get(id)?.parentId ?? null;
  while (current) { out.push(current); current = byId.get(current)?.parentId ?? null; }
  return out;
}
