import type { CalendarRange } from "@the-plan/contracts";

export function dayPreview(data: CalendarRange | undefined, today: string) {
  if (!data) return [];
  const entries = [
    ...data.blocks.filter(b => b.status !== "CANCELLED").map(b => ({ key: b.taskId, title: b.taskTitle, at: b.startsAt })),
    ...data.events.filter(e => e.status !== "CANCELLED").map(e => ({ key: e.taskId ?? e.id, title: e.title, at: e.allDay ? null : e.startsAt })),
    ...data.occurrences.filter(o => o.scheduledDate === today).map(o => ({ key: o.taskId, title: o.taskTitle, at: o.scheduledAt })),
    ...data.deadlines.filter(d => !["CANCELLED", "COMPLETED"].includes(d.status)).map(d => ({ key: d.id, title: d.title, at: d.dueAt })),
  ];
  const byTime = (a: typeof entries[number], b: typeof entries[number]) => (a.at ?? "z").localeCompare(b.at ?? "z");
  const unique = new Map<string, typeof entries[number]>();
  for (const item of entries.sort(byTime)) if (!unique.has(item.key)) unique.set(item.key, item);
  return [...unique.values()];
}
