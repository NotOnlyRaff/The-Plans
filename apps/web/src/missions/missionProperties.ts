import type { TaskDetail, TaskInput, TaskSummary } from "@the-plan/contracts";

// Sprint 03.4.2 · Mission Properties: time, label and dependency helpers of the Mission Architect.
// The API already owns the rules (tasks.due_on/due_at, scheduled_on/starts_at/ends_at, estimated_minutes,
// task_dependencies); these helpers only translate form values and never decide on their own.

/** Deadline: when the mission must be done by. Either a day, or a day and time, never both. */
export type DeadlineMode = "none" | "date" | "time";
/** Planning: when the user intends to work on it. Either a day, or a time interval, never both. */
export type ScheduleMode = "none" | "day" | "interval";

export const statusLabels = { TODO: "Da fare", IN_PROGRESS: "In corso", WAITING: "In attesa", BLOCKED: "Bloccato", COMPLETED: "Completato", CANCELLED: "Annullato" } as const;

type TimeFields = Pick<TaskSummary, "dueOn" | "dueAt" | "scheduledOn" | "startsAt" | "endsAt">;

export function deadlineMode(task: TimeFields): DeadlineMode {
  return task.dueAt ? "time" : task.dueOn ? "date" : "none";
}

export function scheduleMode(task: TimeFields): ScheduleMode {
  return task.startsAt || task.endsAt ? "interval" : task.scheduledOn ? "day" : "none";
}

const pad = (value: number) => String(value).padStart(2, "0");

/** Stored instant → value for <input type="datetime-local">, in the browser's time zone. */
export function toLocalInput(instant: string | null | undefined): string {
  if (!instant) return "";
  const time = new Date(instant);
  if (!Number.isFinite(time.getTime())) return "";
  return `${time.getFullYear()}-${pad(time.getMonth() + 1)}-${pad(time.getDate())}T${pad(time.getHours())}:${pad(time.getMinutes())}`;
}

/** <input type="datetime-local"> value, read in the browser's time zone → ISO instant, or null when empty. */
export function fromLocalInput(value: string): string | null {
  const text = value.trim();
  if (!text) return null;
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2})?$/.test(text)) return invalidInstant();
  const time = new Date(text);
  return Number.isFinite(time.getTime()) ? time.toISOString() : invalidInstant();
}
function invalidInstant(): never { throw new TimeError("Data e ora non valide."); }

export class TimeError extends Error {}

export type TimeFormValues = {
  deadlineMode: DeadlineMode; dueOn: string; dueAt: string;
  scheduleMode: ScheduleMode; scheduledOn: string; startsAt: string; endsAt: string;
};

/**
 * Reads the Time module. Only the fields of the chosen mode are kept, the others are cleared,
 * so the saved mission never holds both forms the API rejects. Throws TimeError with a message for the user.
 */
export function readTimeFields(values: TimeFormValues): TimeFields {
  const dueOn = values.deadlineMode === "date" ? values.dueOn.trim() || null : null;
  const dueAt = values.deadlineMode === "time" ? fromLocalInput(values.dueAt) : null;
  if (values.deadlineMode !== "none" && !dueOn && !dueAt) throw new TimeError("Indica la scadenza oppure scegli «Nessuna scadenza».");
  const scheduledOn = values.scheduleMode === "day" ? values.scheduledOn.trim() || null : null;
  const startsAt = values.scheduleMode === "interval" ? fromLocalInput(values.startsAt) : null;
  const endsAt = values.scheduleMode === "interval" ? fromLocalInput(values.endsAt) : null;
  if (values.scheduleMode === "day" && !scheduledOn) throw new TimeError("Indica il giorno pianificato oppure scegli «Non pianificata».");
  if (values.scheduleMode === "interval" && !startsAt) throw new TimeError("L'intervallo orario richiede almeno l'inizio.");
  if (startsAt && endsAt && Date.parse(endsAt) <= Date.parse(startsAt)) throw new TimeError("La fine dell'intervallo deve seguire l'inizio.");
  return { dueOn, dueAt, scheduledOn, startsAt, endsAt };
}

/** Planned interval length in minutes, or null when there is no closed interval. */
export function intervalMinutes(startsAt: string | null, endsAt: string | null): number | null {
  if (!startsAt || !endsAt) return null;
  const minutes = Math.round((Date.parse(endsAt) - Date.parse(startsAt)) / 60000);
  return Number.isFinite(minutes) && minutes > 0 ? minutes : null;
}

export function formatMinutes(minutes: number | null | undefined): string {
  if (minutes == null) return "—";
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (!hours) return `${rest} min`;
  return rest ? `${hours} h ${rest} min` : `${hours} h`;
}

const dateTime = new Intl.DateTimeFormat("it-IT", { dateStyle: "medium", timeStyle: "short" });
const dateOnly = new Intl.DateTimeFormat("it-IT", { dateStyle: "medium", timeZone: "UTC" });

export function describeDeadline(task: Pick<TimeFields, "dueOn" | "dueAt">): string {
  if (task.dueAt) return dateTime.format(new Date(task.dueAt));
  if (task.dueOn) return dateOnly.format(new Date(task.dueOn + "T00:00:00Z"));
  return "Nessuna";
}

export function describeSchedule(task: TimeFields & Pick<TaskSummary,"nextScheduledDate"|"plannedSessionCount">): string {
  if(task.plannedSessionCount && task.nextScheduledDate)return `${dateOnly.format(new Date(task.nextScheduledDate+"T12:00Z"))}${task.plannedSessionCount>1?` · ${task.plannedSessionCount} sessioni`:""}`;
  if(task.plannedSessionCount && !task.startsAt && !task.scheduledOn)return `${task.plannedSessionCount} sessioni nel calendario`;
  if (task.startsAt) return task.endsAt ? `${dateTime.format(new Date(task.startsAt))} → ${dateTime.format(new Date(task.endsAt))}` : `Dalle ${dateTime.format(new Date(task.startsAt))}`;
  if (task.scheduledOn) return dateOnly.format(new Date(task.scheduledOn + "T00:00:00Z"));
  return "Non pianificata";
}

/**
 * Fields that the API checks together (one deadline form, one planning form). When a save over a newer
 * version keeps one of them, it must keep the whole group, or the stored value of the other half could
 * combine with the user's into a pair the API rejects.
 */
export const exclusiveTimeGroups: readonly (readonly (keyof TaskInput)[])[] = [["dueOn", "dueAt"], ["scheduledOn", "startsAt", "endsAt"]];

export type DependencyOption = { task: TaskSummary; reason?: string };

/**
 * Search results offered as prerequisites. The obvious refusals are shown in advance (itself, already a
 * prerequisite, a mission that already depends on this one); deeper cycles are refused by the API.
 */
export function dependencyOptions(results: readonly TaskSummary[], task: Pick<TaskDetail, "id" | "blocking" | "dependents"> & Partial<Pick<TaskDetail, "parentId" | "children">>): DependencyOption[] {
  const blocking = new Set(task.blocking.map((item) => item.id));
  const dependents = new Set(task.dependents.map((item) => item.id));
  const children = new Set(task.children?.map((item) => item.id));
  return results.filter((item) => !item.deletedAt).map((item) => ({
    task: item,
    reason: item.id === task.id ? "è questa missione"
      : blocking.has(item.id) ? "già prerequisito"
        : dependents.has(item.id) ? "dipende già da questa missione: creerebbe un ciclo"
          // Sprint 03.4.3 · no dependency inside the same hierarchy (deeper levels are checked by the API).
          : item.id === task.parentId ? "contiene questa missione: stessa gerarchia"
            : children.has(item.id) || item.parentId === task.id ? "sottotask di questa missione: stessa gerarchia"
              : undefined,
  }));
}

/** Sprint 03.4.3 · a dependency created before the hierarchy rule, shown but no longer allowed. */
export function hierarchyNote(relation: "ancestor" | "descendant" | null | undefined) {
  return relation === "ancestor" ? "non più ammessa: contiene questa missione"
    : relation === "descendant" ? "non più ammessa: è un sottotask di questa missione"
      : undefined;
}
