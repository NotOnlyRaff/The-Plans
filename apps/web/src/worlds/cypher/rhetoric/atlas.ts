import type { CypherFigure, CypherFigureState } from "@the-plan/contracts/world-cypher";

/** Sprint 07.12 · pure logic of the living atlas: categories, filters, search and cross references between figures. */
export type Category = CypherFigure["category"];
export const categories: { id: Category; label: string }[] = [
  { id: "significato", label: "Significato" }, { id: "suono", label: "Suono" }, { id: "metrica", label: "Metrica" }, { id: "struttura", label: "Struttura" },
  { id: "rap", label: "Rap" }, { id: "narrativa", label: "Narrativa" }, { id: "stile", label: "Stile" },
];
export const categoryLabel = (id: Category) => categories.find((entry) => entry.id === id)?.label ?? id;

export const stateLabels: Record<CypherFigureState, string> = { "": "Neutro", approfondire: "Da approfondire", arsenale: "★ Nel mio arsenale" };

export interface AtlasFilters { q: string; category: Category | ""; state: CypherFigureState }
export const noFilters: AtlasFilters = { q: "", category: "", state: "" };

export function fold(value: string) {
  return value.toLocaleLowerCase("it-IT").normalize("NFD").replace(/\p{Diacritic}/gu, "");
}

/** Everything a search can hit: name, definition, effect, reference examples and the owner's own bars and notes. */
function haystack(figure: CypherFigure) {
  return fold([figure.name, figure.definition, figure.howItWorks, figure.purpose, figure.rap, figure.poetry, figure.rapExample, figure.poetryExample, ...figure.examples,
    ...figure.mine.flatMap((entry) => [entry.body, entry.author, entry.context]), figure.note?.body ?? ""].join(" "));
}

/** Every word must appear; figures whose name matches come first, the rest keeps the alphabetical order. */
export function filterFigures(figures: CypherFigure[], filters: AtlasFilters) {
  const words = fold(filters.q).split(/\s+/u).filter(Boolean);
  const found = figures.filter((figure) => (!filters.category || figure.category === filters.category) && (!filters.state || figure.state === filters.state)
    && (!words.length || words.every((word) => haystack(figure).includes(word))));
  if (!words.length) return found;
  const named = (figure: CypherFigure) => (words.every((word) => fold(figure.name).includes(word)) ? 0 : 1);
  return [...found].sort((a, b) => named(a) - named(b));
}

/** Parts of a composite name that are ordinary words: linking them would be noise. */
const tooCommon = new Set(["accenti", "pause", "richiami", "punto di vista", "versi italiani"]);

/** «Climax e anticlimax» answers to both names; «Personificazione (prosopopea)» too. */
function aliases(figure: CypherFigure) {
  if (figure.source === "personale") return [figure.name];
  return figure.name.split(/\s*(?:[(),:]|\se\s)\s*/u).map((part) => part.trim().toLocaleLowerCase("it-IT")).filter((part) => part.length > 3 && !tooCommon.has(part));
}

const escape = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&");
/** Singular and plural of an Italian name: the last vowel of each longer word may change (rima interna / rime interne). */
const flexible = (name: string) => name.trim().split(/\s+/u).map((word) => (word.length > 3 && /[aeio]$/iu.test(word) ? `${escape(word.slice(0, -1))}[aeio]` : escape(word))).join("\\s+");

export type Segment = { text: string; key?: string };

/** Splits a sentence so that the names of the other figures of the atlas become links. */
export function linkFigures(text: string, figures: CypherFigure[], self: string): Segment[] {
  const names = figures.flatMap((figure) => aliases(figure).map((name) => ({ name, key: figure.key }))).sort((a, b) => b.name.length - a.name.length);
  if (!names.length) return [{ text }];
  const pattern = new RegExp(`(?<![\\p{L}])(?:${names.map(({ name }) => `(${flexible(name)})`).join("|")})(?![\\p{L}])`, "giu");
  const out: Segment[] = [];
  let cursor = 0;
  for (const match of text.matchAll(pattern)) {
    const key = names[match.slice(1).findIndex((group) => group !== undefined)]!.key;
    if (key === self) continue;
    if (match.index > cursor) out.push({ text: text.slice(cursor, match.index) });
    out.push({ text: match[0], key });
    cursor = match.index + match[0].length;
  }
  if (cursor < text.length) out.push({ text: text.slice(cursor) });
  return out;
}

/** Type of loose bar suggested by a figure, so the idea lands in the Taccuino already in its place. */
export function ideaTypeFor(figure: Pick<CypherFigure, "key">) {
  return figure.key === "metafora" ? "metafora" : figure.key === "punchline" || figure.key === "doppio-senso" ? "punchline" : "verso";
}
