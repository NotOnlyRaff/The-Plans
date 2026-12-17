import type { CypherRecord, CypherSection, CypherSectionKind } from "@the-plan/contracts/world-cypher";

/** Sprint 07.12 · pure rules of the Taccuino: structure of a text, loose bars, project formats. */
export const sectionKinds: { id: CypherSectionKind; label: string }[] = [
  { id: "strofa", label: "Strofa" }, { id: "ritornello", label: "Ritornello" }, { id: "intro", label: "Intro" }, { id: "outro", label: "Outro" },
  { id: "bridge", label: "Bridge" }, { id: "barre", label: "Barre" }, { id: "verso-libero", label: "Versi liberi" }, { id: "monologo", label: "Monologo" }, { id: "altro", label: "Altro" },
];

/** Name given by the owner, otherwise the kind with its position among the sections of the same kind. */
export function sectionName(sections: CypherSection[], id: string) {
  const section = sections.find((entry) => entry.id === id);
  if (!section) return "";
  if (section.label.trim()) return section.label;
  const label = sectionKinds.find((entry) => entry.id === section.kind)?.label ?? section.kind;
  const alike = sections.filter((entry) => entry.kind === section.kind);
  return alike.length > 1 ? `${label} ${alike.indexOf(section) + 1}` : label;
}

let counter = 0;
export function newSectionId(existing: CypherSection[]) {
  let id = "";
  do { counter += 1; id = `s${Date.now().toString(36).slice(-4)}${counter}`; } while (existing.some((entry) => entry.id === id));
  return id;
}

export function addSection(sections: CypherSection[], kind: CypherSectionKind = "strofa"): CypherSection[] {
  return [...sections, { id: newSectionId(sections), kind, label: "", lines: [""], note: "" }];
}

export function moveSection(sections: CypherSection[], id: string, delta: -1 | 1) {
  const from = sections.findIndex((entry) => entry.id === id);
  const to = from + delta;
  if (from < 0 || to < 0 || to >= sections.length) return sections;
  const next = [...sections];
  [next[from], next[to]] = [next[to]!, next[from]!];
  return next;
}

export function duplicateSection(sections: CypherSection[], id: string) {
  return sections.flatMap((entry) => (entry.id === id
    ? [entry, { ...entry, id: newSectionId(sections), label: entry.label ? `${entry.label} (copia)`.slice(0, 80) : "" }] : [entry]));
}

/** A line moves to the end of another section; a blank last line is filled instead of leaving a gap. */
export function moveLine(sections: CypherSection[], from: string, line: number, to: string) {
  const text = sections.find((entry) => entry.id === from)?.lines[line];
  if (text === undefined || from === to || !sections.some((entry) => entry.id === to)) return sections;
  return sections.map((entry) => {
    let lines = entry.lines;
    if (entry.id === from) lines = lines.filter((_, index) => index !== line);
    if (entry.id === to) lines = [...(lines.at(-1)?.trim() ? lines : lines.slice(0, -1)), text];
    return lines === entry.lines ? entry : { ...entry, lines: lines.length ? lines : [""] };
  });
}

/** Kinds offered for a new loose bar; older kinds keep their own label on the records that use them. */
export const barTypes = [
  { id: "punchline", label: "Punchline" }, { id: "verso", label: "Verso" }, { id: "quartina", label: "Quartina" },
  { id: "metafora", label: "Metafora" }, { id: "concetto", label: "Concetto" }, { id: "titolo", label: "Titolo" },
] as const;
const olderTypes: Record<string, string> = { frase: "Frase", rima: "Rima", immagine: "Immagine", tema: "Tema", frammento: "" };
export function barTypeLabel(record: Pick<CypherRecord, "details">) {
  const type = typeof record.details.type === "string" ? record.details.type : "";
  return barTypes.find((entry) => entry.id === type)?.label ?? olderTypes[type] ?? type;
}

export const splitTags = (value: string) => value.split(",").map((entry) => entry.trim()).filter(Boolean);

/** One field is enough: the first written line becomes the title of the record. */
export function barPayload(body: string, type: string, tags: string) {
  const clean = body.trim();
  return { title: clean.split(/\r?\n/u)[0]!.trim().slice(0, 200), body: clean, tags: splitTags(tags), details: { type: type || null } };
}

/** What is worth reading on a card: the body, or the title when an older record has nothing else. */
export const barText = (record: Pick<CypherRecord, "title" | "body">) => record.body.trim() || record.title;
/** An older title that adds something the body does not already say. */
export function barHeading(record: Pick<CypherRecord, "title" | "body">) {
  const body = record.body.trim();
  return body && !body.startsWith(record.title) ? record.title : "";
}

export const projectFormats = [
  { id: "singolo", label: "Singolo" }, { id: "EP", label: "EP" }, { id: "album", label: "Album" }, { id: "mixtape", label: "Mixtape" }, { id: "raccolta", label: "Raccolta" },
] as const;
export const formatLabel = (type: unknown) => (typeof type === "string" && type ? projectFormats.find((entry) => entry.id === type)?.label ?? type.charAt(0).toLocaleUpperCase("it-IT") + type.slice(1) : "");
