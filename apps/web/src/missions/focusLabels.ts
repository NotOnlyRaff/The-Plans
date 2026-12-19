import type { FocusMission, FocusReason, TaskPriority, TaskStatus } from "@the-plan/contracts";
import { savedLabel } from "../savings/format";

/** Sprint 09.2 · parole della lettura «che cosa conta oggi», uguali in Home, anteprime dei mondi e pannello Missioni. */
export const worldMeta: Record<string, { title: string; accent: string }> = {
  universita: { title: "THE ACADEMY", accent: "#439eff" },
  lavoro: { title: "THE BRIEFCASE", accent: "#f3b35d" },
  musica: { title: "THE BREAK", accent: "#dfb860" },
  rap: { title: "THE CYPHER", accent: "#eb64c2" },
  "allenamento-fisico": { title: "THE BODY", accent: "#61dcbc" },
  "lavoro-mentale": { title: "THE MIND", accent: "#93e6fa" },
};

const dayFormatter = new Intl.DateTimeFormat("it-IT", { day: "numeric", month: "short", timeZone: "UTC" });
const yearFormatter = new Intl.DateTimeFormat("it-IT", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

/** «14 dic»; l'anno compare solo quando non è quello di riferimento e potrebbe confondere (oltre sei mesi). */
export function shortDay(date: string, today?: string) {
  const value = new Date(`${date}T12:00:00Z`);
  const far = today ? Math.abs(value.getTime() - Date.parse(`${today}T12:00:00Z`)) > 183 * 86_400_000 : false;
  return (far ? yearFormatter : dayFormatter).format(value);
}

export function reasonLabel(reason: FocusReason, today?: string): string {
  const day = reason.date ? shortDay(reason.date, today) : "";
  const at = reason.time ? ` alle ${reason.time}` : "";
  switch (reason.kind) {
    case "overdue": return `Scaduta il ${day}`;
    case "due-today": return `Scade oggi${at}`;
    case "rescheduled-today": return reason.originalDate ? `Ripianificata per oggi${at}, era il ${shortDay(reason.originalDate, today)}` : `Ripianificata per oggi${at}`;
    case "session-today": return `Seduta di oggi${at}`;
    case "planned-today": return `Prevista oggi${at}`;
    case "planned-past": return `Pianificata il ${day}, non svolta`;
    case "due-later": return `Scade il ${day}${at}`;
    case "session-later": return `Prossima seduta il ${day}${at}`;
    case "planned-later": return `Pianificata il ${day}${at}`;
    case "undated": return "Senza data";
  }
}

/** Versione breve per gli spazi stretti (sfera su telefono). */
export function shortReasonLabel(reason: FocusReason, today?: string) {
  if (reason.kind === "rescheduled-today") return "Ripianificata per oggi";
  if (reason.kind === "planned-past") return "Non svolta";
  return reasonLabel({ ...reason, time: null }, today);
}

/** Il passo da fare: quello che spiega il posto, oppure il prossimo della principale. */
export function focusStep(mission: FocusMission): { id: string; title: string } | null {
  if (mission.lead.isStep) return { id: mission.lead.taskId, title: mission.lead.title };
  return mission.nextStep ? { id: mission.nextStep.taskId, title: mission.nextStep.title } : null;
}

/** «Scade oggi: Inviare la bozza» quando la ragione è del passo; altrimenti la ragione e il prossimo passo restano distinti. */
export function focusSentence(mission: FocusMission, today?: string) {
  const reason = reasonLabel(mission.lead.reason, today);
  const step = focusStep(mission);
  if (!step) return reason;
  return mission.lead.isStep ? `${reason}: ${step.title}` : `${reason} · prossimo passo: ${step.title}`;
}

/** Sprint 09.5.B · «150 / 1.000 €» della principale o, se non ne ha, del passo che spiega il posto. Mai insieme ai passi. */
export const focusSavings = (mission: FocusMission) => mission.savings ?? mission.lead.savings ?? null;
export function savingsLabel(mission: FocusMission) {
  const savings = focusSavings(mission);
  return savings && savedLabel(savings);
}

export function worldsLabel(areaIds: readonly string[]) {
  return areaIds.map((id) => worldMeta[id]?.title ?? id).join(" e ") || "Senza mondo";
}

export const mainMissions = (count: number) => `${count} ${count === 1 ? "missione principale" : "missioni principali"}`;
export const openSteps = (count: number) => `${count} ${count === 1 ? "passo aperto" : "passi aperti"}`;
export function scopeLabel(areaId: string | null) {
  return areaId === null ? "in tutti i mondi" : areaId === "none" ? "senza mondo" : `in ${worldMeta[areaId]?.title ?? areaId}`;
}

export const priorityLevel: Record<TaskPriority, number> = { LOW: 1, MEDIUM: 2, HIGH: 3, CRITICAL: 4 };

/** Gli stati che cambiano che cosa fare; «Da fare» non aggiunge informazione. */
export function stateLabel(status: TaskStatus, inProgress: boolean) {
  if (status === "BLOCKED") return "Bloccata";
  if (status === "WAITING") return "In attesa";
  return inProgress ? "In corso" : null;
}
