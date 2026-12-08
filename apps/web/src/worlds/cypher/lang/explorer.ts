/**
 * THE CYPHER · indice delle rime e generatore di parole.
 *
 * L'indice è costruito una sola volta (corpus di base + Lessico personale + parole scelte dall'artista) e interrogato per
 * chiavi fonetiche: nessuna scansione dell'ortografia finale. I risultati sono limitati al corpus disponibile, che il
 * Rhyme Explorer dichiara sempre.
 */
import { corpusWords, type PartOfSpeech } from "./corpus";
import { analyzeWord, registerStressForms, stripInnerAccents, type Ending, type WordAnalysis } from "./phonetics";
import { compareWords, rhymeKeys, type RhymeKind } from "./rhyme";

export interface IndexedWord {
  display: string;
  form: string;
  field: string | null;
  pos: PartOfSpeech | null;
  source: "corpus" | "personale";
  analysis: WordAnalysis;
  perfect: string;
  vowels: string;
  loose: string;
  consonants: string;
}

export interface RhymeIndex {
  words: IndexedWord[];
  byPerfect: Map<string, IndexedWord[]>;
  byVowels: Map<string, IndexedWord[]>;
  byLoose: Map<string, IndexedWord[]>;
  byConsonants: Map<string, IndexedWord[]>;
  size: number;
  /** Millisecondi impiegati per costruire l'indice (misura locale, mostrata nella documentazione delle prestazioni). */
  buildMs: number;
}

export interface PersonalWord { word: string; stressForm?: string | null; pos?: string | null; field?: string | null }

function add(map: Map<string, IndexedWord[]>, key: string, value: IndexedWord) {
  if (!key) return;
  const list = map.get(key);
  if (list) list.push(value); else map.set(key, [value]);
}

export function buildIndex(personal: PersonalWord[] = []): RhymeIndex {
  const started = performance.now();
  const base = corpusWords();
  registerStressForms(base.map((w) => w.word));
  registerStressForms(personal.map((p) => p.stressForm ?? "").filter(Boolean));
  const seen = new Map<string, IndexedWord>();
  const entries: IndexedWord[] = [];
  const push = (display: string, form: string, field: string | null, pos: PartOfSpeech | null, source: IndexedWord["source"]) => {
    const key = display.toLocaleLowerCase("it-IT");
    if (seen.has(key)) return;
    const analysis = analyzeWord(form);
    const keys = rhymeKeys(analysis);
    const entry: IndexedWord = { display, form, field, pos, source, analysis, perfect: keys.perfect, vowels: keys.vowels, loose: keys.loose, consonants: keys.consonants };
    seen.set(key, entry);
    entries.push(entry);
  };
  for (const word of personal) {
    const pos = (["nome", "verbo", "aggettivo", "avverbio"] as const).find((p) => p === word.pos) ?? null;
    push(word.word.trim(), word.stressForm?.trim() || word.word.trim(), word.field ?? null, pos, "personale");
  }
  for (const word of base) push(word.display, word.word, word.field, word.pos, "corpus");
  const index: RhymeIndex = { words: entries, byPerfect: new Map(), byVowels: new Map(), byLoose: new Map(), byConsonants: new Map(), size: entries.length, buildMs: 0 };
  for (const entry of entries) {
    add(index.byPerfect, entry.perfect, entry);
    add(index.byVowels, entry.vowels, entry);
    add(index.byLoose, entry.loose, entry);
    add(index.byConsonants, entry.consonants, entry);
  }
  index.buildMs = performance.now() - started;
  return index;
}

export interface RhymeFilters {
  kinds?: RhymeKind[];
  syllables?: { min?: number; max?: number };
  ending?: Ending | null;
  pos?: PartOfSpeech | null;
  field?: string | null;
  source?: "corpus" | "personale" | null;
  limit?: number;
}

export interface RhymeResult { word: IndexedWord; kind: RhymeKind; reason: string }

const rank: Record<RhymeKind, number> = { identica: 9, ricca: 0, perfetta: 1, imperfetta: 2, approssimativa: 3, assonanza: 4, consonanza: 5 };

/** Ricerca per parola: rime, assonanze, consonanze e rime approssimative, ordinate per vicinanza fonetica. */
export function findRhymes(index: RhymeIndex, query: string, filters: RhymeFilters = {}) {
  const target = analyzeWord(query);
  const keys = rhymeKeys(target);
  const candidates = new Set<IndexedWord>([
    ...(index.byPerfect.get(keys.perfect) ?? []), ...(index.byVowels.get(keys.vowels) ?? []),
    ...(index.byLoose.get(keys.loose) ?? []), ...(keys.consonants ? index.byConsonants.get(keys.consonants) ?? [] : []),
  ]);
  const results: RhymeResult[] = [];
  for (const word of candidates) {
    if (word.display.toLocaleLowerCase("it-IT") === stripInnerAccents(target.key)) continue;
    const match = compareWords(target, word.analysis);
    if (!match || match.kind === "identica") continue;
    if (filters.kinds?.length && !filters.kinds.includes(match.kind)) continue;
    const count = word.analysis.syllables.length;
    if (filters.syllables?.min && count < filters.syllables.min) continue;
    if (filters.syllables?.max && count > filters.syllables.max) continue;
    if (filters.ending && word.analysis.ending !== filters.ending) continue;
    if (filters.pos && word.pos !== filters.pos) continue;
    if (filters.field && word.field !== filters.field) continue;
    if (filters.source && word.source !== filters.source) continue;
    results.push({ word, ...match });
  }
  results.sort((a, b) => rank[a.kind] - rank[b.kind] || a.word.analysis.syllables.length - b.word.analysis.syllables.length || a.word.display.localeCompare(b.word.display, "it"));
  return { target, keys, results: results.slice(0, filters.limit ?? 200), total: results.length };
}

/** Rime multisillabiche: parole del corpus la cui coda vocalica coincide con quella di una frase per almeno `min` sillabe. */
export function findMultis(index: RhymeIndex, phrase: string, min = 3) {
  const words = phrase.split(/\s+/u).filter(Boolean).map((w) => analyzeWord(w));
  const tail = words.flatMap((w) => w.syllables.map((s) => s.nucleus)).join("");
  if (tail.length < min) return { tail, results: [] as { word: IndexedWord; length: number }[] };
  const results: { word: IndexedWord; length: number }[] = [];
  for (const word of index.words) {
    const own = word.analysis.syllables.map((s) => s.nucleus).join("");
    let n = 0;
    while (n < own.length && n < tail.length && own[own.length - 1 - n] === tail[tail.length - 1 - n]) n += 1;
    if (n >= min) results.push({ word, length: n });
  }
  results.sort((a, b) => b.length - a.length || a.word.display.localeCompare(b.word.display, "it"));
  return { tail, results: results.slice(0, 120) };
}

/** Generatore pseudo-casuale riproducibile (mulberry32): una sessione conserva il seme e può essere rivista. */
export function seeded(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export type Difficulty = "facile" | "media" | "impegnativa";

export interface GeneratorOptions {
  seed: number;
  count: number;
  fields?: string[];
  pos?: PartOfSpeech | null;
  difficulty?: Difficulty | null;
  /** Parola di cui cercare la famiglia di rime. */
  rhymeWith?: string | null;
  /** Parole scelte o del vocabolario personale (prevalgono su campi e difficoltà). */
  pool?: string[];
  source?: "corpus" | "personale" | "tutte";
}

/** Difficoltà indicativa: lunghezza in sillabe e terminazione (le sdrucciole e le tronche sono meno frequenti in rima). */
function difficultyOf(word: IndexedWord): Difficulty {
  const count = word.analysis.syllables.length;
  if (count <= 2 && word.analysis.ending === "piana") return "facile";
  if (count >= 4 || word.analysis.ending !== "piana") return "impegnativa";
  return "media";
}

export function generateWords(index: RhymeIndex, options: GeneratorOptions) {
  const random = seeded(options.seed);
  let pool: string[];
  if (options.pool?.length) pool = [...new Set(options.pool.map((w) => w.trim()).filter(Boolean))];
  else if (options.rhymeWith) {
    pool = findRhymes(index, options.rhymeWith, { kinds: ["perfetta", "ricca", "imperfetta", "approssimativa", "assonanza"] }).results.map((r) => r.word.display);
  } else {
    pool = index.words.filter((w) => (!options.fields?.length || (w.field && options.fields.includes(w.field)))
      && (!options.pos || w.pos === options.pos)
      && (!options.difficulty || difficultyOf(w) === options.difficulty)
      && (!options.source || options.source === "tutte" || w.source === options.source)).map((w) => w.display);
  }
  const out: string[] = [];
  if (!pool.length) return out;
  let bag = [...pool];
  for (let i = 0; i < options.count; i += 1) {
    if (!bag.length) bag = [...pool];
    const pick = Math.floor(random() * bag.length);
    out.push(bag.splice(pick, 1)[0]!);
  }
  return out;
}

export { difficultyOf };
