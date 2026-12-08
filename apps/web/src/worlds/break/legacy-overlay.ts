import type { BreakItem } from "@the-plan/contracts/world-break";
import type { BreakLegacyCatalog, BreakLegacyCatalogTask, BreakLegacyCatalogWeek } from "@the-plan/contracts/world-break-catalog";

export interface BreakLegacyProgress {
  checked?: boolean;
  note?: string;
}

const string = (value: unknown) => typeof value === "string" ? value : undefined;
const normalize = (value: string) => value.toLocaleLowerCase("it").normalize("NFD").replace(/\p{M}/gu, "");
const position = (row: BreakItem) => Number(string(row.data.position) ?? 0);
const sorted = (rows: BreakItem[]) => [...rows].sort((a, b) => position(a) - position(b));
const entityId = (row: BreakItem) => string(row.data.entityId) ?? row.id;

export function overlayLegacyCatalog(catalog: BreakLegacyCatalog, rows: BreakItem[]) {
  const active = rows.filter((row) => row.kind === "legacy" && !row.archivedAt);
  const legacyRows = (kind: string) => active.filter((row) => row.data.legacyKind === kind);
  const taskOverrides = new Map(legacyRows("override").filter((row) => row.data.targetKind === "task").map((row) => [entityId(row), row.data]));
  const weekOverrides = new Map(legacyRows("override").filter((row) => row.data.targetKind === "week").map((row) => [entityId(row), row.data]));
  const progress = new Map<string, BreakLegacyProgress>();
  for (const row of legacyRows("progress")) {
    const checked = typeof row.data.checked === "boolean" ? row.data.checked : undefined;
    progress.set(entityId(row), { checked, note: row.body });
  }

  type Subgroups = { contained: BreakLegacyCatalogTask[]; extra: BreakLegacyCatalogTask[] };
  const tasksByWeek = new Map<string, Subgroups>();
  for (const task of sorted(legacyRows("task"))) {
    const week = string(task.data.weekId);
    if (!week) continue;
    const groups = tasksByWeek.get(week) ?? { contained: [], extra: [] };
    const subgroup = task.data.extra === true ? groups.extra : groups.contained;
    subgroup.push({ id: entityId(task), text: task.body });
    tasksByWeek.set(week, groups);
  }

  function projectWeek(week: BreakLegacyCatalogWeek): BreakLegacyCatalogWeek {
    const changes = weekOverrides.get(week.id);
    const taskGroups = tasksByWeek.get(week.id);
    const tasks = [...week.tasks, ...(taskGroups?.contained ?? []), ...(taskGroups?.extra ?? [])].flatMap((task) => {
      const changes = taskOverrides.get(task.id);
      if (changes?.removed === true) return [];
      return [{ id: task.id, text: string(changes?.text) ?? task.text }];
    });
    return { id: week.id, title: string(changes?.title) ?? week.title, goal: string(changes?.goal) ?? week.goal, tasks };
  }

  const modules = catalog.modules.map((module) => ({ ...module, weeks: module.weeks.map(projectWeek) }));
  for (const week of sorted(legacyRows("week"))) {
    const title = string(week.data.module) || "Settimane importate";
    let module = modules.find((entry) => normalize(entry.title) === normalize(title));
    if (!module) {
      module = { id: `custom-${entityId(week)}`, title, weeks: [] };
      modules.push(module);
    }
    module.weeks.push(projectWeek({ id: entityId(week), title: week.title, goal: week.body, tasks: [] }));
  }

  const resources: BreakLegacyCatalog["resources"] = [...catalog.resources, ...legacyRows("resource").map((row) => ({
    id: entityId(row), title: row.title, description: row.body, type: string(row.data.type) ?? "",
    author: string(row.data.author) ?? "", url: string(row.data.url) ?? "", image: string(row.data.image) ?? "",
  }))];

  // Removed activities are absent in the displayed module, with their original notes
  // and completion preserved in the progress map and their source rows kept in storage.
  return { modules, resources, journal: sorted(legacyRows("journal")).reverse(), progress: Object.fromEntries(progress) };
}
