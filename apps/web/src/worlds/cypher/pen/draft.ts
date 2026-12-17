import type { CypherText } from "@the-plan/contracts/world-cypher";

/** Two ways of looking at the same page: `free` is the name used by links saved before Sprint 07.12. */
export const isFocus = (mode: string | null) => mode === "focus" || mode === "free";

/** Tempo, backing track and the corrections of the old analysis stay on the stored text, untouched: this editor neither shows nor sends them. */
const fields = ["title", "form", "concept", "theme", "genre", "mood", "pointOfView", "projectId", "sections", "notes"] as const;
type Field = typeof fields[number];
export type Draft = Pick<CypherText, Field>;
export const pick = (text: CypherText) => Object.fromEntries(fields.map((key) => [key, text[key]])) as Draft;
/** The API trims names and free fields: spaces at the edges are not a change waiting to be saved. */
const comparable = (value: Draft[Field]) => JSON.stringify(Array.isArray(value) ? value.map((section) => ({ ...section, label: section.label.trim(), note: section.note.trim() })) : typeof value === "string" ? value.trim() : value);
/** Only what differs from the stored text; an empty title is never sent. */
export function changes(draft: Draft, server: CypherText) {
  return Object.fromEntries(fields.filter((key) => comparable(draft[key]) !== comparable(server[key]) && (key !== "title" || draft.title.trim())).map((key) => [key, draft[key]])) as Partial<Draft>;
}
