/**
 * Sprint 09.4 · E1 · anteprima «prima → dopo» delle modifiche proposte da JARVIS.
 * Solo presentazione: etichette italiane, date leggibili, valori attuali letti dal database al momento della proposta.
 */
import type { ProposalFieldChange, ProposedMissionFields } from "@the-plan/contracts/proposals";

const fieldLabels: Record<string, string> = {
  title: "Titolo",
  description: "Descrizione",
  notes: "Note",
  areaId: "Mondo",
  projectId: "Progetto",
  goalId: "Obiettivo",
  parentId: "Missione madre",
  priority: "Priorità",
  importance: "Importanza",
  dueOn: "Scadenza",
  scheduledOn: "Pianificata per",
  estimatedMinutes: "Durata stimata",
  status: "Stato",
};

const priorityLabels: Record<string, string> = { CRITICAL: "Critica", HIGH: "Alta", MEDIUM: "Media", LOW: "Bassa" };
const statusLabels: Record<string, string> = {
  TODO: "Da fare", IN_PROGRESS: "In corso", WAITING: "In attesa", BLOCKED: "Bloccata", COMPLETED: "Completata", CANCELLED: "Annullata",
};
const occurrenceStatusLabels: Record<string, string> = { pending: "Prevista", completed: "Completata", skipped: "Saltata" };
const months = ["gen", "feb", "mar", "apr", "mag", "giu", "lug", "ago", "set", "ott", "nov", "dic"];

/** «2026-03-12» → «12 mar 2026». Valori non riconosciuti restano invariati. */
export function italianDate(value: string | null | undefined) {
  if (!value) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  if (!match) return value;
  const month = months[Number(match[2]) - 1];
  return month ? `${Number(match[3])} ${month} ${match[1]}` : value;
}

export function fieldLabel(field: string) {
  return fieldLabels[field] ?? field;
}

export function occurrenceStatusLabel(status: string | null | undefined) {
  return status ? occurrenceStatusLabels[status] ?? status : null;
}

function minutes(value: number) {
  if (value < 60) return `${value} min`;
  const hours = Math.floor(value / 60);
  const rest = value % 60;
  return rest ? `${hours} h ${rest} min` : `${hours} h`;
}

function short(text: string, size = 60) {
  const clean = text.replace(/\s+/g, " ").trim();
  return clean.length > size ? `${clean.slice(0, size - 1)}…` : clean;
}

/** Valore leggibile di un campo di missione; `names` risolve ID di mondi, progetti, obiettivi e missioni madri. */
export function fieldValue(field: string, value: unknown, names: Map<string, string>): string | null {
  if (value === null || value === undefined || value === "") return null;
  if (field === "priority") return priorityLabels[String(value)] ?? String(value);
  if (field === "status") return statusLabels[String(value)] ?? String(value);
  if (field === "dueOn" || field === "scheduledOn") return italianDate(String(value));
  if (field === "estimatedMinutes" && typeof value === "number") return minutes(value);
  if (field === "importance") return `${String(value)}/5`;
  if (field === "areaId" || field === "projectId" || field === "goalId" || field === "parentId") return names.get(String(value)) ?? String(value);
  if (field === "description" || field === "notes" || field === "title") return short(String(value));
  return String(value);
}

/** Riga del database letta per costruire il «prima». */
export interface TaskSnapshot {
  title: string;
  description: string;
  notes: string;
  area_id: string | null;
  project_id: string | null;
  goal_id: string | null;
  parent_id: string | null;
  priority: string;
  importance: number | null;
  due_on: string | null;
  scheduled_on: string | null;
  estimated_minutes: number | null;
  status: string;
}

const snapshotKey: Record<string, keyof TaskSnapshot> = {
  title: "title", description: "description", notes: "notes", areaId: "area_id", projectId: "project_id", goalId: "goal_id",
  parentId: "parent_id", priority: "priority", importance: "importance", dueOn: "due_on", scheduledOn: "scheduled_on",
  estimatedMinutes: "estimated_minutes", status: "status",
};

/** Differenze campo per campo; i campi che non cambiano davvero sono indicati come tali (before === after). */
export function missionChanges(current: TaskSnapshot, fields: ProposedMissionFields & { parentId?: string | null }, names: Map<string, string>): ProposalFieldChange[] {
  return Object.entries(fields).map(([field, value]) => {
    const key = snapshotKey[field];
    const before = key ? fieldValue(field, current[key], names) : null;
    const after = fieldValue(field, value, names);
    return { field, label: fieldLabel(field), before, after };
  });
}

/** «Scadenza: 12 mar 2026 → 20 mar 2026 · Priorità: Media → Alta». */
export function describeChanges(changes: ProposalFieldChange[]) {
  return changes.map((change) => change.before === change.after
    ? `${change.label}: ${change.after ?? "nessuno"} (invariato)`
    : `${change.label}: ${change.before ?? "nessuno"} → ${change.after ?? "nessuno"}`).join(" · ");
}
