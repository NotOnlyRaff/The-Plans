export const scaleTypes = {
  major: { label: "Maggiore", intervals: [0, 2, 4, 5, 7, 9, 11], letters: [0, 1, 2, 3, 4, 5, 6] },
  minor: { label: "Minore naturale", intervals: [0, 2, 3, 5, 7, 8, 10], letters: [0, 1, 2, 3, 4, 5, 6] },
  harmonic: { label: "Minore armonica", intervals: [0, 2, 3, 5, 7, 8, 11], letters: [0, 1, 2, 3, 4, 5, 6] },
  dorian: { label: "Dorica", intervals: [0, 2, 3, 5, 7, 9, 10], letters: [0, 1, 2, 3, 4, 5, 6] },
  pentatonic: { label: "Pentatonica minore", intervals: [0, 3, 5, 7, 10], letters: [0, 2, 3, 4, 6] },
  blues: { label: "Blues", intervals: [0, 3, 5, 6, 7, 10], letters: [0, 2, 3, 4, 4, 6] },
} as const;
export type Scale = keyof typeof scaleTypes;

export const chordTypes = {
  major: { label: "Maggiore", intervals: [0, 4, 7], letters: [0, 2, 4] },
  minor: { label: "Minore", intervals: [0, 3, 7], letters: [0, 2, 4] },
  diminished: { label: "Diminuito", intervals: [0, 3, 6], letters: [0, 2, 4] },
  augmented: { label: "Aumentato", intervals: [0, 4, 8], letters: [0, 2, 4] },
  sus2: { label: "Sospeso 2", intervals: [0, 2, 7], letters: [0, 1, 4] },
  sus4: { label: "Sospeso 4", intervals: [0, 5, 7], letters: [0, 3, 4] },
  dominant: { label: "Settima dominante", intervals: [0, 4, 7, 10], letters: [0, 2, 4, 6] },
  major7: { label: "Maggiore 7", intervals: [0, 4, 7, 11], letters: [0, 2, 4, 6] },
  minor7: { label: "Minore 7", intervals: [0, 3, 7, 10], letters: [0, 2, 4, 6] },
  halfdim: { label: "Semidiminuito", intervals: [0, 3, 6, 10], letters: [0, 2, 4, 6] },
} as const;
export type Chord = keyof typeof chordTypes;
export type Voicing = "closed" | "open";

export const roots = ["C", "C♯", "D♭", "D", "E♭", "E", "F", "F♯", "G♭", "G", "A♭", "A", "B♭", "B", "C♭"] as const;
const letters = ["C", "D", "E", "F", "G", "A", "B"] as const;
const natural = [0, 2, 4, 5, 7, 9, 11] as const;
const chromatic = ["C", "C♯", "D", "E♭", "E", "F", "F♯", "G", "A♭", "A", "B♭", "B"] as const;

export const mod = (value: number, length: number) => ((value % length) + length) % length;
export const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
export const frequency = (midi: number) => 440 * 2 ** ((midi - 69) / 12);
export const noteName = (midi: number) => `${chromatic[mod(midi, 12)]}${Math.floor(midi / 12) - 1}`;

export function spelling(root: string, intervals: readonly number[], degrees: readonly number[], octave = 4) {
  const match = /^([A-G])([♯♭]{0,2})$/u.exec(root);
  if (!match) throw new RangeError("Nota non valida.");
  const letter = letters.indexOf(match[1] as typeof letters[number]);
  const alteration = [...match[2]!].reduce((sum, mark) => sum + (mark === "♯" ? 1 : -1), 0);
  const tonic = 12 * (octave + 1) + natural[letter]! + alteration;
  return intervals.map((interval, index) => {
    const nextLetter = letter + (degrees[index] ?? 0);
    const naturalPitch = 12 * (octave + 1 + Math.floor(nextLetter / 7)) + natural[mod(nextLetter, 7)]!;
    const midi = tonic + interval;
    const adjustment = midi - naturalPitch;
    const label = letters[mod(nextLetter, 7)]! + (adjustment >= 0 ? "♯".repeat(adjustment) : "♭".repeat(-adjustment));
    return { label, midi, interval, degree: (degrees[index] ?? 0) + 1 };
  });
}
export const scaleNotes = (root: string, scale: Scale, octave = 4) =>
  spelling(root, scaleTypes[scale].intervals, scaleTypes[scale].letters, octave);

export function chordNotes(root: string, quality: Chord, octave: number, inversion = 0, voicing: Voicing = "closed") {
  const { intervals, letters: degrees } = chordTypes[quality];
  const notes = spelling(root, intervals, degrees, octave);
  for (let index = 0; index < clamp(inversion, 0, notes.length - 1); index++) {
    const note = notes.shift()!;
    notes.push({ ...note, midi: note.midi + 12 });
  }
  if (voicing === "open" && notes[1]) notes[1] = { ...notes[1], midi: notes[1].midi + 12 };
  return notes.sort((a, b) => a.midi - b.midi);
}

export const circle = [
  ["C", "A", 0], ["G", "E", 1], ["D", "B", 2], ["A", "F♯", 3], ["E", "C♯", 4], ["B", "G♯", 5],
  ["G♭", "E♭", -6], ["D♭", "B♭", -5], ["A♭", "F", -4], ["E♭", "C", -3], ["B♭", "G", -2], ["F", "D", -1],
] as const;

export function stepSeconds(bpm: number, division: number) {
  return 60 / clamp(bpm, 30, 260) / clamp(division, 1, 8);
}

export function swingOffset(step: number, seconds: number, swing: number, microMs: number) {
  const displaced = (step % 2 ? seconds * clamp(swing, 0, 48) / 100 : 0) + clamp(microMs, -40, 40) / 1000;
  return clamp(displaced, -seconds * 0.18, seconds * 0.66);
}

export function levels(samples: Float32Array) {
  let peak = 0, squares = 0, clips = 0;
  for (const sample of samples) {
    const value = Math.abs(sample);
    peak = Math.max(peak, value);
    squares += value * value;
    if (value >= 1) clips++;
  }
  return { peak, rms: Math.sqrt(squares / Math.max(1, samples.length)), clips };
}

export const dbfs = (linear: number) => linear > 0 ? 20 * Math.log10(linear) : -Infinity;

export function waveformPeaks(samples: Float32Array, width: number, from = 0, to = samples.length) {
  const start = clamp(Math.floor(from), 0, samples.length);
  const end = clamp(Math.ceil(to), start, samples.length);
  const count = Math.min(end - start, clamp(Math.floor(width), 1, 1024));
  return Array.from({ length: count }, (_unused, column) => {
    const first = start + Math.floor(column * (end - start) / count);
    const last = start + Math.floor((column + 1) * (end - start) / count);
    let low = Infinity, high = -Infinity;
    for (let index = first; index < last; index++) {
      low = Math.min(low, samples[index]!);
      high = Math.max(high, samples[index]!);
    }
    return [low, high] as const;
  });
}

export type MidiEvent =
  | { kind: "noteon" | "noteoff"; channel: number; note: number; velocity: number }
  | { kind: "cc"; channel: number; control: number; amount: number };

export function parseMidi(data: Uint8Array | null): MidiEvent | null {
  if (!data || data.length !== 3 || data[1]! > 127 || data[2]! > 127) return null;
  const [status, code, value] = data as unknown as [number, number, number];
  const channel = (status & 15) + 1;
  const kind = status & 240;
  if (kind === 176) return { kind: "cc", channel, control: code, amount: value };
  if (kind === 128 || kind === 144) return { kind: kind === 144 && value > 0 ? "noteon" : "noteoff", channel, note: code, velocity: value / 127 };
  return null;
}
