/**
 * Sprint 09.5.A · confronto fra i nomi chiesti a voce («panca piana manubri», «affondi») e gli esercizi di THE BODY.
 * Funzioni pure: la stessa regola decide «trovato / da scegliere / non nel catalogo» nella bozza di JARVIS e ordina la ricerca
 * dell'Atlante. Niente dipende dal modello: il server ricalcola sempre l'esito.
 */

export interface MatchableExercise { id: string; nameIt: string; nameEn: string; aliases: string[]; origin: string }
export interface MatchCandidate { id: string; nameIt: string; score: number }
export type ExerciseMatch =
  | { name: string; status: "found"; exercise: MatchCandidate; candidates: MatchCandidate[] }
  | { name: string; status: "ambiguous"; exercise: null; candidates: MatchCandidate[] }
  | { name: string; status: "missing"; exercise: null; candidates: MatchCandidate[] };

/** Parole che non distinguono un esercizio da un altro. */
const stopwords = new Set(["a", "al", "alla", "alle", "allo", "ai", "agli", "con", "su", "sul", "sulla", "sui", "di", "del", "della", "dei", "degli", "da", "dal", "dalla",
  "e", "ed", "il", "lo", "la", "i", "gli", "le", "l", "in", "per", "un", "una", "uno", "the", "with", "on", "of", "and", "to"]);

/** Minuscole, senza accenti né punteggiatura. */
export function foldText(value: string) {
  return value.normalize("NFD").replace(/\p{M}/gu, "").toLocaleLowerCase("it-IT").replace(/[’'`]/gu, " ").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

/** Radice grezza: toglie le vocali finali, così «affondo/affondi», «manubrio/manubri», «gluteo/glutei/glute» coincidono. */
function stem(token: string) {
  if (token.length <= 4) return token;
  const cut = token.replace(/[aeiou]+$/u, "");
  return cut.length >= 3 ? cut : token;
}

export function tokens(value: string) {
  return foldText(value).split(" ").filter((token) => token && !stopwords.has(token)).map(stem);
}

/** Quanto due parole coincidono: uguali 1, una prefisso dell'altra (almeno 4 lettere) 0,8. */
function tokenScore(a: string, b: string) {
  if (a === b) return 1;
  const [short, long] = a.length <= b.length ? [a, b] : [b, a];
  return short.length >= 4 && long.startsWith(short) ? 0.8 : 0;
}

/**
 * Punteggio fra 0 e 1 di un testo richiesto rispetto a un nome: conta soprattutto quanto della richiesta è coperto (70%),
 * poi quanto del nome è spiegato dalla richiesta (30%). Stesso testo normalizzato: 1.
 */
export function nameScore(query: string, name: string) {
  return nameMatch(query, name).score;
}

/** Punteggio e copertura: `complete` vale se ogni parola della richiesta compare nel nome. */
function nameMatch(query: string, name: string): { score: number; complete: boolean } {
  if (!query.trim() || !name.trim()) return { score: 0, complete: false };
  if (foldText(query) === foldText(name)) return { score: 1, complete: true };
  const q = tokens(query);
  const n = tokens(name);
  if (!q.length || !n.length) return { score: 0, complete: false };
  if (q.join(" ") === n.join(" ")) return { score: 0.99, complete: true };
  const best = (token: string, pool: string[]) => Math.max(0, ...pool.map((other) => tokenScore(token, other)));
  const covered = q.map((token) => best(token, n));
  const coverage = covered.reduce((sum, value) => sum + value, 0) / q.length;
  const precision = n.reduce((sum, token) => sum + best(token, q), 0) / n.length;
  return { score: Math.round((coverage * 0.7 + precision * 0.3) * 1000) / 1000, complete: covered.every((value) => value > 0) };
}

function bestMatch(query: string, exercise: MatchableExercise) {
  let best = { score: 0, complete: false };
  for (const name of [exercise.nameIt, exercise.nameEn, ...exercise.aliases]) {
    if (!name) continue;
    const match = nameMatch(query, name);
    if (match.score > best.score || (match.score === best.score && match.complete && !best.complete)) best = match;
  }
  return best;
}

export function exerciseScore(query: string, exercise: MatchableExercise) {
  return bestMatch(query, exercise).score;
}

/** Soglie dichiarate (e coperte dai test): sotto `ambiguousFrom` l'esercizio non è nel catalogo. */
export const matchThresholds = { found: 0.75, ambiguousFrom: 0.6, margin: 0.12 } as const;

/**
 * Esito per ciascun nome. «Trovato» solo con un nome identico o con un candidato chiaro (tutte le parole chieste presenti,
 * sopra la soglia e staccato dal secondo); più candidati vicini sono «da scegliere», con al massimo tre proposte; nessun candidato utile è «non nel catalogo».
 * A parità di punteggio un esercizio personale precede quello del catalogo: è il nome che il proprietario usa.
 */
export function matchExerciseNames(names: string[], pool: MatchableExercise[]): ExerciseMatch[] {
  return names.map((raw) => {
    const name = raw.trim();
    const ranked = pool.map((exercise) => ({ exercise, ...bestMatch(name, exercise) }))
      .filter((item) => item.score >= matchThresholds.ambiguousFrom)
      .sort((a, b) => b.score - a.score || Number(b.exercise.origin !== "catalog") - Number(a.exercise.origin !== "catalog") || a.exercise.nameIt.localeCompare(b.exercise.nameIt, "it"));
    const candidates = ranked.slice(0, 3).map(({ exercise, score }) => ({ id: exercise.id, nameIt: exercise.nameIt, score }));
    const [first, second] = ranked;
    if (!first) return { name, status: "missing", exercise: null, candidates: [] };
    const exact = first.score >= 0.99 && (!second || second.score < first.score);
    // Una parola chiesta che manca nel nome («panca piana manubri» → «Panca piana») non è mai «trovato»: è da scegliere.
    const clear = first.complete && first.score >= matchThresholds.found && (!second || first.score - second.score >= matchThresholds.margin);
    if (exact || clear) return { name, status: "found", exercise: candidates[0]!, candidates };
    return { name, status: "ambiguous", exercise: null, candidates };
  });
}

/** Ricerca dell'Atlante e di `body.exercises`: ogni parola cercata deve comparire (in qualunque ordine, senza accenti). */
export function exerciseMatchesQuery(query: string, exercise: MatchableExercise) {
  const folded = foldText(query);
  if (!folded) return true;
  if ([exercise.nameIt, exercise.nameEn, ...exercise.aliases].some((name) => foldText(name).includes(folded))) return true;
  return bestMatch(query, exercise).complete;
}
