import { noteName } from "./music";

export const earCategories = {
  pitch: "Altezza", interval: "Intervalli", scale: "Scale", chord: "Accordi", inversion: "Rivolti",
  rhythm: "Ritmo", meter: "Metrica", pattern: "Pattern", timbre: "Timbro",
} as const;
export type EarCategory = keyof typeof earCategories;
type Tone = { note: number; time: number; duration?: number; velocity?: number; shape?: OscillatorType };
export type EarExercise = { options: string[]; answer: string; explanation: string; events: Tone[] };

const tone = (notes: number[], interval = 0.26, base = 0): Tone[] =>
  notes.map((note, index) => ({ note, time: base + index * interval, duration: interval * 0.86 }));

export function buildExercise(category: EarCategory, level: "base" | "avanzato", seed: number): EarExercise {
  const idx = Math.abs(Math.trunc(seed));
  const root = level === "base" ? 60 : 54 + idx % 12;
  const pick = <T>(items: readonly T[]) => items[idx % items.length]!;
  if (category === "pitch") {
    const choices = level === "base" ? [55, 59, 64, 67] : [58, 59, 61, 62];
    const note = pick(choices);
    const answer = note > 60 ? "Più acuta" : "Più grave";
    return { options: ["Più grave", "Più acuta"], answer, explanation: `Il riferimento è C4. La seconda nota è ${noteName(note)}.`, events: tone([60, note], 0.43) };
  }
  if (category === "interval") {
    const values = level === "base" ? [0, 3, 4, 7, 12] : [1, 2, 5, 6, 8, 9, 10, 11];
    const labels = ["Unisono", "Seconda minore", "Seconda maggiore", "Terza minore", "Terza maggiore", "Quarta", "Tritono",
      "Quinta", "Sesta minore", "Sesta maggiore", "Settima minore", "Settima maggiore", "Ottava"];
    const space = pick(values);
    return { options: values.map((value) => labels[value]!), answer: labels[space]!, explanation: `La distanza è di ${space} semitoni.`, events: tone([root, root + space], 0.48) };
  }
  if (category === "scale" || category === "chord") {
    const scales = [["Maggiore", [0, 2, 4, 5, 7, 9, 11, 12]], ["Minore naturale", [0, 2, 3, 5, 7, 8, 10, 12]],
      ["Minore armonica", [0, 2, 3, 5, 7, 8, 11, 12]], ["Dorica", [0, 2, 3, 5, 7, 9, 10, 12]]] as const;
    const chords = [["Maggiore", [0, 4, 7]], ["Minore", [0, 3, 7]], ["Diminuito", [0, 3, 6]], ["Aumentato", [0, 4, 8]]] as const;
    const pool = (category === "scale" ? scales : chords).slice(0, level === "base" ? 2 : 4);
    const [answer, values] = pick<readonly [string, readonly number[]]>(pool);
    const pitches = values.map((i) => root + i);
    return { options: pool.map(([label]) => label), answer, explanation: `Intervalli dalla fondamentale: ${values.join(", ")} semitoni.`,
      events: category === "scale" ? tone(pitches) : pitches.map((note) => ({ note, time: 0, duration: 0.74 })) };
  }
  if (category === "inversion") {
    const options = ["Fondamentale al basso", "Terza al basso", "Quinta al basso"];
    const position = idx % options.length;
    const pitches = [root, root + 4, root + 7];
    for (let i = 0; i < position; i++) pitches.push(pitches.shift()! + 12);
    return { options, answer: options[position]!, explanation: `La fondamentale è ${noteName(root)}. La nota più grave dell’accordo è ${noteName(pitches[0]!)}.`,
      events: [...tone([root], 0.32), ...pitches.map((note) => ({ note, time: 0.62, duration: 0.66 }))] };
  }
  if (category === "meter") {
    const beats = pick(level === "base" ? [3, 4] : [2, 3, 4, 5]);
    const options = (level === "base" ? [3, 4] : [2, 3, 4, 5]).map((n) => `${n}/4`);
    return { options, answer: `${beats}/4`, explanation: `L’accento ritorna ogni ${beats} pulsazioni.`,
      events: Array.from({ length: beats * 3 }, (_, n) => ({ note: n % beats === 0 ? 80 : 76, time: n * 0.27, duration: 0.065, velocity: n % beats === 0 ? 1 : 0.4 })) };
  }
  if (category === "rhythm" || category === "pattern") {
    const patterns = category === "rhythm" ? [["Regolari", [0, 1, 2, 3]], ["Coppie breve–lunga", [0, 0.5, 2, 2.5]],
      ["Coppie lunga–breve", [0, 1.5, 2, 3.5]]] as const :
      [["Accenti sul battere", [0, 1, 2, 3]], ["Accenti sul levare", [0.5, 1.5, 2.5, 3.5]], ["Accenti alternati", [0, 1.5, 2, 3.5]]] as const;
    const pool = patterns.slice(0, level === "base" ? 2 : 3);
    const [answer, placement] = pick<readonly [string, readonly number[]]>(pool);
    const timing = Array.from({ length: 8 }, (_, beat) => ({ note: 71, time: beat * 0.42, duration: 0.07, velocity: 0.35 }));
    const events = [0, 4].flatMap((base) => placement.map((beat) => ({ note: 84, time: (beat + base) * 0.42, duration: 0.085, velocity: 0.86 })));
    return { options: pool.map(([label]) => label), answer, explanation: `Posizioni in battiti, contando da zero: ${placement.join(", ")}.`, events: [...timing, ...events] };
  }
  const waves = [["Sinusoide", "sine"], ["Onda quadra", "square"], ["Triangolare", "triangle"], ["Dente di sega", "sawtooth"]] as const;
  const pool = waves.slice(0, level === "base" ? 2 : 4);
  const [answer, shape] = pick(pool);
  return { options: pool.map(([label]) => label), answer, explanation: `Stessa altezza e stesso inviluppo di base, forma d’onda: ${answer.toLowerCase()}.`,
    events: [{ note: root, time: 0, shape, duration: 0.65 }] };
}
