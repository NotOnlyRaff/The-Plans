import { generateWords, seeded, type Difficulty, type RhymeIndex } from "../lang/explorer";

/** Preparazioni originali per il Punchline Workshop: la chiusura è sempre dell'artista. */
export const punchlineSetups = [
  "Mi dicono di stare al mio posto…", "Ho contato i passi fino alla porta…", "Il telefono vibra ma non è per me…", "Ho scritto il mio nome sul vetro appannato…",
  "Mi hanno dato una mappa senza strade…", "Ho pagato il conto con il tempo…", "La sveglia suona per qualcun altro…", "Ho chiesto un consiglio allo specchio…",
  "Mi vendono il silenzio a rate…", "Ho perso il treno ma non la direzione…", "Ho imparato a leggere le crepe…", "Mi chiedono chi sono, rispondo con…",
];

export const storyRoles = ["personaggio", "luogo", "oggetto", "svolta", "emozione", "chiusura"] as const;

export interface FreestyleConfig {
  mode: string;
  durationSeconds: number;
  intervalSeconds: number;
  bpm: number;
  difficulty: Difficulty | "";
  fields: string[];
  rhymeWith: string;
  theme: string;
  rules: string;
  pool: string[];
  metronome: boolean;
}

export interface Prompt { at: number; label: string; text: string }

/**
 * Sequenza dei prompt di una sessione: deterministica dato il seme, così una sessione può essere rivista identica.
 * Le parole vengono dal corpus di base, dal Lessico o da una raccolta scelta.
 */
export function buildPrompts(index: RhymeIndex, config: FreestyleConfig, seed: number, catalog: { themes: string[]; flowCues: string[] }): Prompt[] {
  const count = Math.max(1, Math.floor(config.durationSeconds / Math.max(3, config.intervalSeconds)));
  const random = seeded(seed ^ 0x5bd1e995);
  const pick = <T,>(list: readonly T[]) => list[Math.floor(random() * list.length)]!;
  const words = (n: number, extra: Partial<Parameters<typeof generateWords>[1]> = {}) => generateWords(index, {
    seed, count: n, fields: config.fields, difficulty: config.difficulty || null, pool: config.pool, rhymeWith: config.rhymeWith || null, ...extra,
  });
  const at = (i: number) => i * config.intervalSeconds * 1000;
  switch (config.mode) {
    case "free": return config.theme ? [{ at: 0, label: "tema", text: config.theme }] : [];
    case "theme": return [{ at: 0, label: "tema", text: config.theme || pick(catalog.themes) }];
    case "topic-switch": return Array.from({ length: count }, (_, i) => ({ at: at(i), label: "tema", text: pick(catalog.themes) }));
    case "rhyme-chains": {
      const base = config.rhymeWith || words(1, { rhymeWith: null })[0] || "notte";
      return [{ at: 0, label: "parola di partenza", text: base }, ...generateWords(index, { seed, count: count - 1, rhymeWith: base }).map((w, i) => ({ at: at(i + 1), label: "rima", text: w }))];
    }
    case "storytelling": return Array.from({ length: Math.min(count, storyRoles.length * 3) }, (_, i) => {
      const role = storyRoles[i % storyRoles.length]!;
      const field = role === "luogo" ? ["città", "strada", "casa", "natura"] : role === "emozione" ? ["emozioni"] : role === "oggetto" ? ["oggetti"] : [];
      return { at: at(i), label: role, text: generateWords(index, { seed: seed + i, count: 1, fields: field.length ? field : config.fields })[0] ?? "—" };
    });
    case "association": return Array.from({ length: count }, (_, i) => {
      const [a, b] = generateWords(index, { seed: seed + i * 7, count: 2, fields: config.fields });
      return { at: at(i), label: "collega", text: `${a ?? "—"} ↔ ${b ?? "—"}` };
    });
    case "punchline": return Array.from({ length: count }, (_, i) => ({ at: at(i), label: "preparazione", text: pick(punchlineSetups) }));
    case "flow": return Array.from({ length: count }, (_, i) => ({ at: at(i), label: "indicazione", text: pick(catalog.flowCues) }));
    case "restricted": return [{ at: 0, label: "vincoli", text: config.rules || "Niente parole che finiscono in -are." }, ...words(count - 1).map((w, i) => ({ at: at(i + 1), label: "parola", text: w }))];
    default: return words(count).map((w, i) => ({ at: at(i), label: "parola", text: w }));
  }
}
