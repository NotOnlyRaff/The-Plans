import type { CypherText } from "@the-plan/contracts/world-cypher";

export type Mode = "write" | "focus" | "analysis" | "performance";
export const modes: { id: Mode; label: string; hint: string }[] = [
  { id: "write", label: "Scrittura", hint: "La pagina con il cassetto degli strumenti" },
  { id: "focus", label: "Concentrazione", hint: "Solo la pagina" },
  { id: "analysis", label: "Analisi", hint: "Sillabe, rime, figure" },
  { id: "performance", label: "Performance", hint: "Lettura a voce alta" },
];
/** `free` and `workshop` are the names used by links saved before Sprint 07.12. */
export const modeOf = (value: string | null): Mode => (value === "free" ? "focus" : modes.find((entry) => entry.id === value)?.id ?? "write");

/** Tempo and backing track stay on the stored text, untouched: this editor neither shows nor sends them. */
const fields = ["title", "form", "concept", "theme", "genre", "mood", "pointOfView", "projectId", "sections", "notes", "overrides"] as const;
type Field = typeof fields[number];
export type Draft = Pick<CypherText, Field>;
export const pick = (text: CypherText) => Object.fromEntries(fields.map((key) => [key, text[key]])) as Draft;
/** The API trims names and free fields: spaces at the edges are not a change waiting to be saved. */
const comparable = (value: Draft[Field]) => JSON.stringify(Array.isArray(value) ? value.map((section) => ({ ...section, label: section.label.trim(), note: section.note.trim() })) : typeof value === "string" ? value.trim() : value);
/** Only what differs from the stored text; an empty title is never sent. */
export function changes(draft: Draft, server: CypherText) {
  return Object.fromEntries(fields.filter((key) => comparable(draft[key]) !== comparable(server[key]) && (key !== "title" || draft.title.trim())).map((key) => [key, draft[key]])) as Partial<Draft>;
}
