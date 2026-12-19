import type { CalendarRange } from "@the-plan/contracts";

export type Commitment = { key: string; title: string; at: string | null };

/**
 * Gli impegni di oggi che non sono missioni: le missioni pianificate, in scadenza o in seduta arrivano già ordinate dalla
 * lettura canonica (Sprint 09.2). Prima quelli di tutto il giorno e quelli in corso, poi i prossimi; i conclusi escono.
 */
export function dayCommitments(data: CalendarRange | undefined, now: number): Commitment[] {
  if (!data) return [];
  return data.events
    .filter((event) => event.status !== "CANCELLED" && event.status !== "COMPLETED")
    .filter((event) => event.allDay || !event.endsAt || Date.parse(event.endsAt) > now)
    .map((event) => ({ key: event.id, title: event.title, at: event.allDay ? null : event.startsAt ?? null }))
    .sort((a, b) => (a.at ?? "").localeCompare(b.at ?? "") || a.title.localeCompare(b.title, "it") || a.key.localeCompare(b.key));
}
