/** BUSY occupa tempo; INFO è solo informativo; REST è riposo protetto: non conta come occupato e non è disponibile. */
export type EventOccupancy = "BUSY" | "INFO" | "REST";
export interface TemporalInput {
  /** Solo eventi. */
  occupancy?: EventOccupancy;
  taskId: string | null;
  projectId?: string | null;
  title?: string;
  notes?: string;
  areaId?: string | null;
  occurrenceKey?: string | null;
  occurrenceVersion?: number;
  date: string | null;
  endDate?: string | null;
  allDay?: boolean;
  startsAt: string | null;
  endsAt: string | null;
  flexibility: "FIXED" | "FLEXIBLE";
  status?: "PLANNED" | "COMPLETED" | "CANCELLED";
  version?: number;
}
export interface ScheduleBlock extends TemporalInput {
  id: string;
  taskId: string;
  occurrenceKey: string | null;
  taskTitle: string;
  taskStatus?: string;
  areaId: string | null;
  /** Sprint 09.3 · stima della missione collegata, per non contarla due volte accanto al blocco. */
  estimatedMinutes?: number | null;
  version: number;
}
export interface CalendarEvent extends TemporalInput {
  id: string;
  title: string;
  notes: string;
  projectId: string | null;
  version: number;
}
/** `GET /calendar?from&to`: `from` incluso, `to` escluso (giorni civili Europe/Rome o istanti).
 * Con `sessions=1` ogni seduta porta `sessionState`, `stepCount`, `completedStepCount` della propria data; `asOf` fissa l'orologio. */
export interface CalendarRange {
  blocks: ScheduleBlock[];
  events: CalendarEvent[];
  conflicts: { first: string; second: string }[];
  occupiedMinutes: number;
  busyIntervals: {id:string;startsAt:string;endsAt:string}[];
  frequencies: {taskId:string;title:string;windowStart:string;windowEnd:string;required:number;completed:number;planned:number;unplanned:number}[];
  occurrences: (import("./recurrence.js").RecurrenceOccurrence & {taskId:string;taskTitle:string;areaId:string|null;estimatedMinutes:number|null})[];
  deadlines: {id:string;title:string;areaId:string|null;dueOn:string|null;dueAt:string|null;status:string}[];
}
