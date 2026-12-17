import type { WorldStatus } from "@the-plan/contracts";
import type { BriefcaseKind } from "@the-plan/contracts/world-briefcase";
import { worldHref } from "../registry";

export const href = (path = "") => worldHref("briefcase", path);
export const base = "/world/briefcase";
export const area = "/worlds/lavoro";

/** The mission sheet opens over the Missioni list of this world, never on the old `#/task/:id` page. */
export const missionHref = (taskId: string) => worldHref("briefcase", "missioni", { task: taskId });
/** `project` is the public name of the parameter; `progetto` is the one the shared WorldHost reads to bind the new mission. */
export const newMissionHref = (projectId: string) => worldHref("briefcase", "missioni", { task: "new", project: projectId, progetto: projectId });

export type Tone = "active" | "done" | "planned" | "quiet";
export const projectStates: Record<WorldStatus, { label: string; plural: string; tone: Tone }> = {
  ACTIVE: { label: "Attivo", plural: "Attivi", tone: "active" },
  PLANNED: { label: "Pianificato", plural: "Pianificati", tone: "planned" },
  PAUSED: { label: "Sospeso", plural: "Sospesi", tone: "quiet" },
  COMPLETED: { label: "Completato", plural: "Completati", tone: "done" },
};
export const phaseStates = ["Da pianificare", "In corso", "Completata"] as const;

export function recordTone(state: string): Tone {
  if (state === "Attiva" || state === "In corso") return "active";
  if (state === "Completata" || state === "Conclusa") return "done";
  return state === "Da pianificare" ? "planned" : "quiet";
}

/** Search that ignores case and accents. */
export function fold(value: string) {
  return value.toLocaleLowerCase("it-IT").normalize("NFD").replace(/\p{Diacritic}/gu, "");
}

const civil = (day: string) => new Date(`${day}T12:00:00Z`);
export const dayLabel = (day: string) => civil(day).toLocaleDateString("it-IT", { timeZone: "UTC", day: "numeric", month: "short", year: "numeric" });
export const monthLabel = (day: string) => civil(day).toLocaleDateString("it-IT", { timeZone: "UTC", month: "short", year: "numeric" });

export function periodLabel(start: string | null | undefined, end: string | null | undefined, format = dayLabel, open = "") {
  if (start && end) return `${format(start)} – ${format(end)}`;
  if (start) return open ? `${format(start)} – ${open}` : `Dal ${format(start)}`;
  return end ? `Entro ${format(end)}` : "";
}

const storagePrefix = "the-plan.briefcase.";
export function readPreference(key: string) {
  try { return window.sessionStorage.getItem(storagePrefix + key); }
  catch { return null; }
}
export function savePreference(key: string, value: string) {
  try { window.sessionStorage.setItem(storagePrefix + key, value); }
  catch { /* Navigation remains available when session storage is disabled. */ }
}

export type EditableKind = Extract<BriefcaseKind, "experience" | "role" | "progress" | "phase" | "project-profile">;
export interface DetailField {
  name: string;
  label: string;
  type?: "date" | "url" | "long" | readonly string[];
  /** Kept for the records that already use it, never proposed on new ones. */
  legacy?: boolean;
}
interface RecordForm {
  add: string;
  edit: string;
  title?: string;
  body?: string;
  date?: string;
  states?: readonly string[];
  experience?: "required" | "optional";
  fields: readonly DetailField[];
  more?: readonly DetailField[];
}

/** Only the useful fields are in sight; whatever else a record already holds is preserved when it is saved. */
export const forms: Record<EditableKind, RecordForm> = {
  experience: {
    add: "Nuova esperienza", edit: "Modifica esperienza", title: "Ruolo o titolo", body: "Note e risultati principali", date: "Inizio",
    states: ["Attiva", "Conclusa"],
    fields: [
      { name: "endDate", label: "Fine", type: "date" },
      { name: "company", label: "Organizzazione" },
      { name: "type", label: "Tipo di rapporto", type: ["Dipendente", "Autonomo", "Tirocinio", "Collaborazione", "Volontariato", "Altro"] },
      { name: "workMode", label: "Modalità", type: ["In sede", "Ibrida", "Da remoto"] },
    ],
    more: [
      { name: "responsibilities", label: "Responsabilità", type: "long" },
      { name: "stack", label: "Tecnologie" },
      { name: "url", label: "Link", type: "url" },
      { name: "terms", label: "Condizioni contrattuali", type: "long", legacy: true },
      { name: "hours", label: "Orari di riferimento", legacy: true },
      { name: "days", label: "Giorni di lavoro", legacy: true },
    ],
  },
  role: {
    add: "Nuovo ruolo", edit: "Modifica ruolo", title: "Ruolo", body: "Note", date: "Inizio", experience: "required",
    fields: [{ name: "endDate", label: "Fine", type: "date" }, { name: "responsibilities", label: "Responsabilità", type: "long" }],
    more: [{ name: "stack", label: "Tecnologie" }],
  },
  progress: {
    add: "Nuovo progresso", edit: "Modifica progresso", title: "Risultato o progresso", body: "Note", date: "Data", experience: "optional",
    fields: [
      { name: "type", label: "Tipo", type: ["Risultato", "Automazione", "Feedback", "Formazione", "Certificazione", "Responsabilità", "Altro"] },
      { name: "result", label: "Che cosa è cambiato", type: "long" },
    ],
    more: [{ name: "situation", label: "Situazione di partenza", type: "long" }, { name: "action", label: "Che cosa hai fatto", type: "long" }],
  },
  phase: {
    add: "Nuova tappa", edit: "Modifica tappa", title: "Tappa", body: "Descrizione", date: "Inizio indicativo", states: phaseStates,
    fields: [
      { name: "endDate", label: "Fine indicativa", type: "date" },
      { name: "type", label: "Tipo", type: ["Fase", "Sprint", "Release"] },
      { name: "dependency", label: "Dipende da", legacy: true },
    ],
  },
  "project-profile": {
    add: "Riferimenti del progetto", edit: "Riferimenti del progetto",
    fields: [
      { name: "type", label: "Tipologia", type: ["Software", "Personale", "Professionale", "Freelance", "Prodotto digitale", "Imprenditoriale", "Creativo", "Sperimentale", "Altro"] },
      { name: "release", label: "Versione" },
      { name: "stack", label: "Stack" },
      { name: "repository", label: "Repository" },
      { name: "url", label: "Link", type: "url" },
      { name: "purpose", label: "Finalità", type: "long" },
    ],
    more: [
      { name: "priority", label: "Priorità", type: ["Alta", "Media", "Bassa"] },
      { name: "branch", label: "Branch" },
      { name: "environment", label: "Ambiente" },
      { name: "checkpoint", label: "Checkpoint" },
      { name: "localPath", label: "Percorso locale" },
    ],
  },
};
