/**
 * THE CYPHER · analisi deterministica di un testo (sillabe, metrica, rime finali e interne, schema).
 *
 * Tre livelli distinti di sillabazione:
 * - linguistica: sillabe di ogni parola presa da sola;
 * - metrica: con sinalefe fra parole e regola della terminazione (sillabe fino all'ultima tonica + 1);
 * - interpretata: il valore che l'artista imposta a mano (prevale e viene mostrato come tale).
 * La distribuzione ritmica delle sillabe su una base appartiene a THE FLOW, non a questa analisi.
 * L'analisi è incrementale: le parole e le righe già viste vengono riusate da una cache (nessuna rianalisi completa a ogni tasto).
 */
import { analyzeWord, stripInnerAccents, type Ending, type WordAnalysis } from "./phonetics";
import { compareWords, isStrong, rhymeKeys, type RhymeKind } from "./rhyme";

export interface AnalysisOverrides {
  /** Forma accentata scelta dall'artista per una parola (chiave senza accenti interni): «ancora» → «àncora». */
  stress?: Record<string, string>;
  /** Sillabe interpretate per riga (`sezione:riga`). */
  lineSyllables?: Record<string, number>;
  /** Famiglia forzata per una parola (nome) o `null` per escluderla dall'evidenziazione. */
  families?: Record<string, string | null>;
}

export interface Token {
  text: string;
  start: number;
  end: number;
  analysis: WordAnalysis;
}

export interface LineInput { id: string; text: string }

export interface LineAnalysis {
  id: string;
  text: string;
  tokens: Token[];
  linguistic: number;
  /** Sillabe metriche con sinalefe e regola della terminazione; null per righe vuote. */
  metric: number | null;
  /** Intervallo possibile: senza alcuna sinalefe (massimo) e con tutte (minimo), sempre con la regola della terminazione. */
  range: [number, number] | null;
  interpreted: number | null;
  ending: Ending | null;
  /** Posizioni metriche (da 1) degli accenti delle parole piene. */
  stresses: number[];
  verse: string | null;
  sinalefe: number;
  /** Numero di parole con accento o sillabazione stimati. */
  doubts: number;
  /** Lettera dello schema di rima (sulla parola finale). */
  letter: string | null;
  paired: boolean;
  /** Coda vocalica delle ultime sillabe (per rime multisillabiche). */
  vowelTail: string;
}

export interface Family {
  id: string;
  label: string;
  kind: "rima" | "assonanza" | "manuale";
  /** Indice di colore (0–7); si mostra sempre anche il numero della famiglia. */
  tone: number;
  members: { lineId: string; token: number; word: string; final: boolean }[];
}

export interface MultiMatch { a: string; b: string; length: number; tail: string }

export interface TextAnalysis {
  lines: LineAnalysis[];
  families: Family[];
  /** Mappa `lineId:token` → famiglia. */
  memberOf: Map<string, Family>;
  schemes: { sectionId: string; letters: string; pattern: string }[];
  multis: MultiMatch[];
}

const tokenPattern = /\p{L}+(?:['’]\p{L}+)*['’]?/gu;
const verseNames: Record<number, string> = {
  3: "ternario", 4: "quaternario", 5: "quinario", 6: "senario", 7: "settenario", 8: "ottonario", 9: "novenario", 10: "decasillabo", 11: "endecasillabo", 12: "dodecasillabo",
};

const wordCache = new Map<string, WordAnalysis>();
let cacheVersion = "";

function word(raw: string, stress: ReadonlyMap<string, string>, version: string) {
  if (version !== cacheVersion) { wordCache.clear(); cacheVersion = version; }
  const key = raw.toLocaleLowerCase("it-IT");
  let cached = wordCache.get(key);
  if (!cached) {
    cached = analyzeWord(raw, { overrides: stress });
    if (wordCache.size > 20000) wordCache.clear();
    wordCache.set(key, cached);
  }
  return cached;
}

export function tokenize(text: string, stress: ReadonlyMap<string, string> = new Map(), version = "") {
  const tokens: Token[] = [];
  for (const match of text.matchAll(tokenPattern)) {
    tokens.push({ text: match[0], start: match.index, end: match.index + match[0].length, analysis: word(match[0], stress, version) });
  }
  return tokens;
}

function lineMetrics(tokens: Token[]) {
  const linguistic = tokens.reduce((sum, t) => sum + t.analysis.syllables.length, 0);
  if (!tokens.length) return { linguistic: 0, metric: null, range: null, ending: null, stresses: [], verse: null, sinalefe: 0 };
  let position = 0;
  let sinalefe = 0;
  const stresses: number[] = [];
  let lastTonic = 0;
  let lastTonicNoMerge = 0;
  let raw = 0;
  tokens.forEach((token, index) => {
    const prev = tokens[index - 1];
    const merge = Boolean(prev && prev.analysis.vowelFinal && token.analysis.vowelInitial);
    if (merge) sinalefe += 1;
    const base = position - (merge ? 1 : 0);
    const tonicAt = base + token.analysis.stress + 1;
    if (!token.analysis.clitic || tokens.length === 1) stresses.push(tonicAt);
    lastTonic = tonicAt;
    lastTonicNoMerge = raw + token.analysis.stress + 1;
    position = base + token.analysis.syllables.length;
    raw += token.analysis.syllables.length;
  });
  const last = tokens.at(-1)!;
  const metric = lastTonic + 1;
  const max = lastTonicNoMerge + 1;
  return {
    linguistic, metric, range: [metric, max] as [number, number], ending: last.analysis.ending,
    stresses: [...new Set(stresses)], verse: verseNames[metric] ?? null, sinalefe,
  };
}

function vowelTail(tokens: Token[], size = 4) {
  const nuclei: string[] = [];
  for (let t = tokens.length - 1; t >= 0 && nuclei.length < size; t -= 1) {
    const syllables = tokens[t]!.analysis.syllables;
    for (let s = syllables.length - 1; s >= 0 && nuclei.length < size; s -= 1) nuclei.unshift(syllables[s]!.nucleus);
  }
  return nuclei.join("");
}

function commonSuffix(a: string, b: string) {
  let n = 0;
  while (n < a.length && n < b.length && a[a.length - 1 - n] === b[b.length - 1 - n]) n += 1;
  return n;
}

function patternName(letters: string) {
  const clean = letters.replace(/\s/gu, "");
  if (clean.length < 3) return "";
  const normalized = [...clean].map((ch, i, all) => String.fromCharCode(65 + [...new Set(all.slice(0, i + 1))].indexOf(ch))).join("");
  if (/^(AA)?$/u.test(normalized)) return "";
  const groups = clean.match(/.{1,4}/gu) ?? [];
  const local = groups.map((g) => [...g].map((ch, i, all) => String.fromCharCode(65 + [...new Set(all.slice(0, i + 1))].indexOf(ch))).join(""));
  if (local.every((g) => g === "AABB" || g === "AA")) return "rima baciata (AABB)";
  if (local.every((g) => g === "ABAB")) return "rima alternata (ABAB)";
  if (local.every((g) => g === "ABBA")) return "rima incrociata (ABBA)";
  if (/^A+$/u.test(normalized)) return "rima continua";
  if (clean.length >= 6) {
    const triads = clean.match(/.{3}/gu) ?? [];
    const chained = triads.every((t, k) => t[0] === t[2] && t[1] !== t[0] && (k === 0 || t[0] === triads[k - 1]![1]));
    if (chained) return "rima incatenata (ABA BCB…)";
  }
  return "schema libero";
}

/** Analisi completa del testo. Le righe sono raggruppate per sezione: `lineId = sezione:indice`. */
export function analyzeText(sections: { id: string; lines: string[] }[], overrides: AnalysisOverrides = {}): TextAnalysis {
  const stressMap = new Map(Object.entries(overrides.stress ?? {}).map(([k, v]) => [stripInnerAccents(k.toLocaleLowerCase("it-IT")), v.toLocaleLowerCase("it-IT")]));
  const version = JSON.stringify(overrides.stress ?? {});
  const lines: LineAnalysis[] = [];
  const schemes: TextAnalysis["schemes"] = [];
  for (const section of sections) {
    const sectionLines: LineAnalysis[] = [];
    section.lines.forEach((text, index) => {
      const id = `${section.id}:${index}`;
      const tokens = tokenize(text, stressMap, version);
      const metrics = lineMetrics(tokens);
      sectionLines.push({
        id, text, tokens, ...metrics, interpreted: overrides.lineSyllables?.[id] ?? null,
        doubts: tokens.filter((t) => t.analysis.doubts.length || t.analysis.stressSource === "rule" && t.analysis.syllables.length > 2).length,
        letter: null, paired: false, vowelTail: vowelTail(tokens),
      });
    });
    // schema: confronto delle parole finali con il rappresentante di ogni gruppo
    const groups: { letter: string; word: WordAnalysis; count: number }[] = [];
    for (const line of sectionLines) {
      const last = line.tokens.at(-1);
      if (!last) continue;
      const group = groups.find((g) => isStrong(compareWords(g.word, last.analysis)));
      if (group) { line.letter = group.letter; group.count += 1; }
      else {
        const letter = String.fromCharCode(65 + (groups.length % 26));
        groups.push({ letter, word: last.analysis, count: 1 });
        line.letter = letter;
      }
    }
    for (const line of sectionLines) line.paired = Boolean(line.letter && (groups.find((g) => g.letter === line.letter)?.count ?? 0) > 1);
    const letters = sectionLines.filter((l) => l.letter).map((l) => l.letter).join("");
    schemes.push({ sectionId: section.id, letters, pattern: patternName(letters) });
    lines.push(...sectionLines);
  }

  // famiglie di rima e di assonanza su tutto il testo (finali e interne)
  const families: Family[] = [];
  const memberOf = new Map<string, Family>();
  const manual = new Map<string, Family>();
  const strong = new Map<string, Family["members"]>();
  const assonant = new Map<string, Family["members"]>();
  for (const line of lines) {
    line.tokens.forEach((token, index) => {
      const a = token.analysis;
      const final = index === line.tokens.length - 1;
      const forced = overrides.families?.[a.key];
      const member = { lineId: line.id, token: index, word: token.text, final };
      if (forced === null) return;
      if (typeof forced === "string" && forced.trim()) {
        const name = forced.trim();
        let family = manual.get(name);
        if (!family) { family = { id: `m:${name}`, label: name, kind: "manuale", tone: 0, members: [] }; manual.set(name, family); }
        family.members.push(member);
        return;
      }
      if (a.clitic || a.syllables.length === 0) return;
      const keys = rhymeKeys(a);
      if (keys.perfect.length < 2 || !keys.vowels) return;
      if (!strong.has(keys.perfect)) strong.set(keys.perfect, []);
      strong.get(keys.perfect)!.push(member);
      if (keys.tailSyllables >= 2) {
        if (!assonant.has(keys.vowels)) assonant.set(keys.vowels, []);
        assonant.get(keys.vowels)!.push(member);
      }
    });
  }
  const used = new Set<string>();
  const distinct = (members: Family["members"]) => new Set(members.map((m) => m.word.toLocaleLowerCase("it-IT"))).size;
  for (const [key, members] of strong) {
    const finals = members.filter((m) => m.final).length;
    if (members.length < 2 || (distinct(members) < 2 && finals < 2)) continue;
    families.push({ id: `r:${key}`, label: `-${key}`, kind: "rima", tone: 0, members });
    for (const m of members) used.add(`${m.lineId}:${m.token}`);
  }
  for (const [key, members] of assonant) {
    const free = members.filter((m) => !used.has(`${m.lineId}:${m.token}`));
    if (free.length < 2 || distinct(free) < 2) continue;
    families.push({ id: `a:${key}`, label: key.split("").join("·"), kind: "assonanza", tone: 0, members: free });
  }
  families.push(...manual.values());
  families.sort((a, b) => order(a) - order(b));
  families.forEach((family, index) => {
    family.tone = index % 8;
    for (const m of family.members) memberOf.set(`${m.lineId}:${m.token}`, family);
  });

  // rime multisillabiche (assonanza sulle ultime 3–4 sillabe di righe della stessa sezione)
  const multis: MultiMatch[] = [];
  const bySection = new Map<string, LineAnalysis[]>();
  for (const line of lines) {
    const sectionId = line.id.slice(0, line.id.lastIndexOf(":"));
    if (!bySection.has(sectionId)) bySection.set(sectionId, []);
    bySection.get(sectionId)!.push(line);
  }
  for (const group of bySection.values()) {
    for (let i = 0; i < group.length; i += 1) {
      for (let j = i + 1; j < Math.min(group.length, i + 4); j += 1) {
        const length = commonSuffix(group[i]!.vowelTail, group[j]!.vowelTail);
        if (length >= 3) multis.push({ a: group[i]!.id, b: group[j]!.id, length, tail: group[i]!.vowelTail.slice(-length) });
      }
    }
  }
  return { lines, families, memberOf, schemes, multis };
}

function order(family: Family) {
  const first = family.members[0]!;
  const line = Number(first.lineId.slice(first.lineId.lastIndexOf(":") + 1));
  return (family.kind === "rima" ? 0 : family.kind === "manuale" ? 1 : 2) * 1e9 + line * 100 + first.token;
}

export type { RhymeKind };
