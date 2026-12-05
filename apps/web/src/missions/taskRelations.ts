import type { TaskInput } from "@the-plan/contracts";

export type RelationField = "parentId" | "projectId" | "goalId" | "topicId";

export const relationFields: readonly RelationField[] = ["parentId", "projectId", "goalId", "topicId"];

export type RelationValues = Record<RelationField, string | null>;

/**
 * True when the select must show an extra option for the saved value, because
 * the list loaded for the current area does not contain it.
 */
export function needsCurrentOption(currentId: string | null, optionIds: readonly string[] | undefined) {
  return Boolean(currentId && optionIds && !optionIds.includes(currentId));
}

/**
 * Returns only the relation fields the user actually changed. A field whose
 * options were not loaded (undefined) is never sent, so a save cannot clear
 * a relation the form could not represent.
 */
export function changedRelations(current: RelationValues, submitted: Partial<Record<RelationField, string | null | undefined>>) {
  const changes: Partial<RelationValues> = {};
  for (const field of relationFields) {
    const value = submitted[field];
    if (value === undefined) continue;
    if (value !== current[field]) changes[field] = value;
  }
  return changes;
}

/**
 * Resource links: keeps linked resources that the current area list does not
 * show, and returns undefined when the final set equals the saved one.
 */
export function changedResourceIds(
  currentIds: readonly string[],
  visibleIds: readonly string[] | undefined,
  checkedIds: readonly string[],
): TaskInput["resourceIds"] {
  if (!visibleIds) return undefined;
  const visible = new Set(visibleIds);
  const next = [...new Set([...currentIds.filter((id) => !visible.has(id)), ...checkedIds.filter((id) => visible.has(id))])];
  const before = new Set(currentIds);
  if (next.length === before.size && next.every((id) => before.has(id))) return undefined;
  return next;
}
