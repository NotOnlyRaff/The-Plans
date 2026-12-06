import type { GoalRelationKind } from "../../../../packages/contracts/strategic.js";

/** Shared Italian labels for Sprint 06.4 surfaces, so every view (page and projection) names things the same way. */
export const relationLabels: Record<GoalRelationKind, string> = {
  dependency: "Dipendenza", synergy: "Sinergia", conflict: "Conflitto", "shared-resource": "Risorsa condivisa", consequence: "Conseguenza",
};
/** Dependencies and consequences have a direction; the other relations are symmetric. */
export const directedRelations = new Set<GoalRelationKind>(["dependency", "consequence"]);
export const goalActions: Record<string, string> = {
  created: "Creato", updated: "Modificato", rescheduled: "Data cambiata", suspended: "Sospeso", reactivated: "Riattivato",
  completed: "Raggiunto", archived: "Archiviato", restored: "Ripristinato", "direction-changed": "Cambio di direzione",
};
/** Indicative period of a goal without a precise date (same labels as the Personal Worlds editor). */
export const goalHorizons = { SHORT: "Breve termine", MEDIUM: "Medio termine", LONG: "Lungo termine" } as const;
export const goalTiming = (item: { targetDate: string | null; horizon?: keyof typeof goalHorizons | null }) =>
  item.targetDate ?? (item.horizon ? `${goalHorizons[item.horizon]} (indicativo)` : "Senza scadenza");
export const goalStates: Record<string, string> = { PLANNED: "Pianificato", ACTIVE: "Attivo", PAUSED: "Sospeso", COMPLETED: "Raggiunto", ARCHIVED: "Archiviato" };
export const evidenceLabels = { actual: "Dato effettivo", planned: "Dato pianificato", estimate: "Stima", hypothesis: "Ipotesi", missing: "Informazione mancante" } as const;
export const natureLabels = { activity: "Avanzamento di un’attività", result: "Risultato raggiunto" } as const;
export const operatorLabels = { lt: "minore di", lte: "al più", eq: "uguale a", gte: "almeno", gt: "maggiore di" } as const;
export const conditionLabels = { met: "Soddisfatta", unmet: "Non soddisfatta", unknown: "Non valutabile" } as const;
export const cadences = ["Settimanale", "Mensile", "Trimestrale", "Semestrale", "Annuale", "Personalizzata", "Straordinaria"] as const;
export const seasonMetrics = {
  "time-free-minutes": "Tempo libero nelle fasce dichiarate (min)", "time-occupied-minutes": "Tempo occupato (min)",
  "time-conflicts": "Sovrapposizioni nel calendario", "time-rest-overlap": "Sovrapposizione con riposo protetto (min)",
  "frequency-shortfalls": "Frequenze non raggiunte", "economic-minimum-eur": "Liquidità minima prevista (EUR)", "economic-closing-eur": "Liquidità finale prevista (EUR)",
} as const;
export const operators = [["gte", "almeno"], ["gt", "più di"], ["lte", "al più"], ["lt", "meno di"], ["eq", "esattamente"]] as const;
export const newId = () => crypto.randomUUID();
export const inDays = (days: number) => new Date(Date.now() + days * 86400000).toLocaleDateString("sv-SE", { timeZone: "Europe/Rome" });
export const romeToday = () => new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Rome" });
export const dateTime = (value: string) => new Date(value).toLocaleString("it-IT", { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/Rome" });
export const message = (reason: unknown, fallback = "Operazione non riuscita.") => reason instanceof Error ? reason.message : fallback;
