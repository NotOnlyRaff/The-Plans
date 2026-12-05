export interface ScheduleBlock {
  id: string;
  taskId: string;
  occurrenceKey: string | null;
  startsAt: string;
  endsAt: string;
  flexibility: "FIXED" | "FLEXIBLE";
  taskTitle: string;
  areaId: string | null;
}

export interface CalendarEvent {
  id: string;
  title: string;
  notes: string;
  taskId: string | null;
  projectId: string | null;
  startsAt: string;
  endsAt: string;
  flexibility: "FIXED" | "FLEXIBLE";
}

export interface CalendarRange {
  blocks: ScheduleBlock[];
  events: CalendarEvent[];
  conflicts: { first: string; second: string }[];
}
