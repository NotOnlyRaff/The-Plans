import type { BodyExerciseSummary } from "@the-plan/contracts/world-body";
import { equipmentLabel } from "../api";
import { groupForExercise, groupsOf, regionOf, regions, type MuscleGroup, type MuscleGroupId, type RegionId } from "../muscleGroups";

/** Case and accent insensitive text. */
export const fold = (value: string) => value.normalize("NFD").replace(/\p{M}/gu, "").toLocaleLowerCase("it");

/** `q` is already folded. The exercise answers to its names and to the muscle it belongs to: «addominali» finds the crunch. */
export function answersTo(exercise: BodyExerciseSummary, q: string) {
  const group = groupForExercise(exercise);
  return fold(`${exercise.nameIt}|${exercise.nameEn}|${group?.name ?? ""}|${regionOf(group?.region ?? null)?.name ?? ""}`).includes(q);
}

export interface EquipmentFamily { id: string; label: string; kinds: string[] }

/** The five ways of training behind the twenty equipment kinds of the catalog. */
export const equipmentFamilies: readonly EquipmentFamily[] = [
  { id: "corpo-libero", label: "Corpo libero", kinds: ["bodyweight", "mat", "pullup-bar", "box", "step", "bench", "trx", "ball", "foam-roller"] },
  { id: "bilanciere", label: "Bilanciere", kinds: ["barbell", "landmine", "plate"] },
  { id: "manubri", label: "Manubri", kinds: ["dumbbell"] },
  { id: "macchine", label: "Macchine / Cavi", kinds: ["machine", "cable", "sled", "rope"] },
  { id: "elastici", label: "Kettlebell / Elastici", kinds: ["kettlebell", "band"] },
];

/** Accepts a family or a single equipment kind (older links). */
export const equipmentFamily = (value: string | null) => equipmentFamilies.find((family) => family.id === value || (value !== null && family.kinds.includes(value))) ?? null;

/** A bench or a mat alone is still «corpo libero»; with a barbell beside it, it is not. */
export function usesEquipment(exercise: Pick<BodyExerciseSummary, "equipment">, family: EquipmentFamily) {
  return family.id === "corpo-libero" ? exercise.equipment.every((kind) => family.kinds.includes(kind)) : exercise.equipment.some((kind) => family.kinds.includes(kind));
}

export function equipmentText(exercise: Pick<BodyExerciseSummary, "equipment">) {
  return exercise.equipment.map((kind) => equipmentLabel[kind] ?? kind).join(", ") || "Corpo libero";
}

export interface GroupSection { group: MuscleGroup; items: BodyExerciseSummary[] }
export interface RegionSection { id: RegionId; name: string; total: number; groups: GroupSection[] }

/** Region → group → exercises, in anatomical order; empty groups are left out. */
export function byMuscle(items: readonly BodyExerciseSummary[]): RegionSection[] {
  const owned = new Map<MuscleGroupId, BodyExerciseSummary[]>();
  for (const item of items) { const id = groupForExercise(item)?.id; if (id) owned.set(id, [...(owned.get(id) ?? []), item]); }
  return regions.map((region) => {
    const groups = groupsOf(region.id).flatMap((group) => { const list = owned.get(group.id); return list ? [{ group, items: list }] : []; });
    return { id: region.id, name: region.name, total: groups.reduce((sum, section) => sum + section.items.length, 0), groups };
  }).filter((region) => region.total > 0);
}
