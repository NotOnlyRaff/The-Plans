/**
 * THE CYPHER · chiavi di rima e classificazione.
 *
 * In italiano la rima è l'identità dei suoni dalla vocale tonica alla fine della parola. Le chiavi si calcolano sui
 * fonemi (non sulle ultime lettere): «gioco» e «fuoco» rimano, «lago» e «drago» rimano, «canto» e «santo» rimano,
 * «principe» e «pipe» no (accento diverso). L'apertura di e/o non è scritta: è considerata solo se entrambe le parole
 * hanno l'accento grafico (è/é, ò/ó). Le categorie sono descrittive e correggibili, non giudizi di qualità.
 */
import { analyzeWord, normalVowel, type AnalyzeOptions, type WordAnalysis } from "./phonetics";

export type RhymeKind = "identica" | "ricca" | "perfetta" | "imperfetta" | "assonanza" | "consonanza" | "approssimativa";

export const rhymeKindLabels: Record<RhymeKind, string> = {
  identica: "Rima identica",
  ricca: "Rima ricca",
  perfetta: "Rima perfetta",
  imperfetta: "Rima imperfetta",
  assonanza: "Assonanza",
  consonanza: "Consonanza",
  approssimativa: "Rima approssimativa",
};

export interface RhymeKeys {
  /** Fonemi dalla vocale tonica alla fine (e/o aperte e chiuse unificate). */
  perfect: string;
  /** Come `perfect`, ma conserva l'apertura quando è scritta. */
  strict: string;
  /** Vocali dalla tonica alla fine: assonanza. */
  vowels: string;
  /** Consonanti dopo la tonica: consonanza. */
  consonants: string;
  /** Classi consonantiche (sonorità, nasali, liquide neutralizzate): rima approssimativa. */
  loose: string;
  /** Attacco della sillaba tonica (per la rima ricca). */
  onset: string;
  /** Numero di sillabe dalla tonica alla fine. */
  tailSyllables: number;
}

const loose: Record<string, string> = {
  b: "P", p: "P", d: "T", t: "T", g: "K", k: "K", v: "F", f: "F", s: "S", z: "S", ts: "S", dz: "S", ʃ: "S",
  tʃ: "C", dʒ: "C", m: "N", n: "N", ɲ: "N", l: "L", r: "L", ʎ: "L", j: "", w: "",
};

const vowelSet = new Set(["a", "e", "ɛ", "i", "o", "ɔ", "u"]);

export function rhymeKeys(word: WordAnalysis): RhymeKeys {
  const tonic = word.syllables[word.stress];
  if (!tonic || tonic.nucleusAt < 0) return { perfect: word.key, strict: word.key, vowels: "", consonants: "", loose: word.key, onset: "", tailSyllables: 0 };
  const after = word.syllables.slice(word.stress + 1).flatMap((s) => s.phones);
  const tail = [...tonic.phones.slice(tonic.nucleusAt), ...after];
  const nuclei = [tonic.nucleus, ...word.syllables.slice(word.stress + 1).map((s) => s.nucleus)];
  // le geminate contano: «palla» non rima perfettamente con «gala»
  const perfect = tail.map(normalVowel).join("");
  const consonants = tail.filter((p) => !vowelSet.has(p)).join("");
  return {
    perfect,
    strict: tail.join(""),
    vowels: nuclei.join(""),
    consonants,
    loose: tail.map((p) => (vowelSet.has(p) ? normalVowel(p) : loose[p] ?? p)).filter((p, i, all) => p !== all[i - 1]).join(""),
    onset: tonic.phones.slice(0, tonic.nucleusAt).filter((p) => p !== "j" && p !== "w").join(""),
    tailSyllables: nuclei.length,
  };
}

export interface RhymeMatch {
  kind: RhymeKind;
  /** Spiegazione leggibile: cosa coincide. */
  reason: string;
}

/** Classifica il rapporto fra due parole. `null` se non c'è corrispondenza riconoscibile. */
export function compareWords(a: WordAnalysis, b: WordAnalysis): RhymeMatch | null {
  const ka = rhymeKeys(a);
  const kb = rhymeKeys(b);
  if (!ka.vowels || !kb.vowels) return null;
  if (a.key === b.key) return { kind: "identica", reason: "Stessa parola (o omografo: l'eventuale rima equivoca dipende dal significato)." };
  if (ka.perfect === kb.perfect) {
    const bothWritten = /[èéòó]/u.test(a.key) && /[èéòó]/u.test(b.key);
    if (bothWritten && ka.strict !== kb.strict) return { kind: "imperfetta", reason: "Stessi suoni dopo l'accento, ma vocale aperta e chiusa diverse." };
    if (ka.onset && ka.onset === kb.onset) return { kind: "ricca", reason: `Coincide anche la consonante prima della tonica («${ka.onset}»).` };
    return { kind: "perfetta", reason: `Identità dalla vocale tonica alla fine («-${ka.perfect}»).` };
  }
  if (ka.vowels === kb.vowels && ka.loose === kb.loose) {
    return { kind: "approssimativa", reason: "Stesse vocali, consonanti simili (sonorità, nasali o liquide diverse)." };
  }
  if (ka.vowels === kb.vowels) return { kind: "assonanza", reason: `Stesse vocali dalla tonica («${ka.vowels}»), consonanti diverse.` };
  if (ka.consonants && ka.consonants === kb.consonants && ka.tailSyllables === kb.tailSyllables) {
    return { kind: "consonanza", reason: `Stesse consonanti dopo la tonica («${ka.consonants}»), vocali diverse.` };
  }
  return null;
}

export function compare(a: string, b: string, options?: AnalyzeOptions) {
  return compareWords(analyzeWord(a, options), analyzeWord(b, options));
}

/** Gerarchia: le rime «forti» formano famiglie di rima, l'assonanza famiglie di assonanza. */
export const strongKinds: readonly RhymeKind[] = ["identica", "ricca", "perfetta", "imperfetta"];

export function isStrong(match: RhymeMatch | null) {
  return Boolean(match && strongKinds.includes(match.kind));
}
