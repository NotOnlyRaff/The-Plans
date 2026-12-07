import type { BodyDatePrecision } from "@the-plan/contracts/world-body";
import type { BodyPlanBlock, BodyPrescription, BodyProgramStructure, BodySide } from "@the-plan/contracts/world-body";
import { arrayValue, choice, dateValue, invalid, objectValue, stringValue } from "../../mission/validation.js";

export const sides = ["left", "right", "bilateral", "none", "unknown"] as const;
export const precisions = ["day", "month", "year", "unknown"] as const;
export const blockKinds = ["warmup", "main", "accessory", "conditioning", "cooldown", "superset", "circuit"] as const;

export const text = (value: unknown, name: string, max: number, required = false) => (value === undefined || value === null ? (required ? invalid(`${name} è obbligatorio.`) : "") : stringValue(value, name, max, required));

/** Optional finite number in range; `null`/absent stays null (missing ≠ zero). */
export function num(value: unknown, name: string, min: number, max: number, integer = false): number | null {
  if (value === undefined || value === null || value === "") return null;
  if (typeof value !== "number" || !Number.isFinite(value) || value < min || value > max || (integer && !Number.isInteger(value))) invalid(`Valore non valido per ${name}.`);
  return value;
}

export const side = (value: unknown, fallback: BodySide = "unknown"): BodySide => (value === undefined ? fallback : choice(value, sides, "lato"));

/** A date with its precision: unknown dates stay null, never invented. */
export function partialDate(value: unknown, precision: unknown): { on: string | null; precision: BodyDatePrecision } {
  const p = precision === undefined ? (value ? "day" : "unknown") : choice(precision, precisions, "precisione della data");
  if (p === "unknown") {
    if (value) invalid("Una data sconosciuta non può avere un valore.");
    return { on: null, precision: "unknown" };
  }
  const on = dateValue(value);
  if (p === "month" && !on.endsWith("-01")) invalid("Per una data al mese usa il primo giorno del mese.");
  if (p === "year" && !on.endsWith("-01-01")) invalid("Per una data all’anno usa il primo gennaio.");
  return { on, precision: p };
}

export const optionalDate = (value: unknown) => (value === undefined || value === null || value === "" ? null : dateValue(value));

const key = (value: unknown, name: string) => {
  const k = stringValue(value, name, 40, true);
  if (!/^[a-z0-9][a-z0-9-]*$/.test(k)) invalid(`Chiave non valida per ${name}: usa lettere minuscole, cifre e trattini.`);
  return k;
};

export function prescription(raw: unknown): BodyPrescription {
  const p = raw === undefined ? {} : objectValue(raw);
  const out: BodyPrescription = {
    sets: num(p.sets, "serie", 1, 50, true),
    repsMin: num(p.repsMin, "ripetizioni minime", 0, 500, true),
    repsMax: num(p.repsMax, "ripetizioni massime", 0, 500, true),
    loadKg: num(p.loadKg, "carico", 0, 2000),
    loadNote: text(p.loadNote, "nota sul carico", 80),
    durationSeconds: num(p.durationSeconds, "durata", 0, 86400, true),
    distanceMeters: num(p.distanceMeters, "distanza", 0, 1_000_000),
    restSeconds: num(p.restSeconds, "recupero", 0, 3600, true),
    tempo: text(p.tempo, "tempo", 20),
    rpe: num(p.rpe, "RPE", 1, 10),
    rir: num(p.rir, "RIR", 0, 20, true),
    side: p.side === undefined ? "both" : choice(p.side, ["both", "left", "right", "alternating"] as const, "lato"),
    rom: text(p.rom, "ampiezza di movimento", 80),
    notes: text(p.notes, "note", 500),
  };
  if (out.repsMin !== null && out.repsMax !== null && out.repsMin! > out.repsMax!) invalid("Le ripetizioni minime superano le massime.");
  return out;
}

/** Validates the full hierarchy; returns the structure and the set of exercise ids it uses. */
export function programStructure(raw: unknown): { structure: BodyProgramStructure; exerciseIds: string[] } {
  const root = objectValue(raw);
  const ids = new Set<string>();
  const keys = new Set<string>();
  const unique = (k: string) => { if (keys.has(k)) invalid(`Chiave ripetuta nel programma: ${k}.`); keys.add(k); return k; };
  let sessions = 0;
  const phases = arrayValue(root.phases, (rawPhase) => {
    const ph = objectValue(rawPhase);
    const phaseKey = unique(key(ph.key, "fase"));
    return {
      key: phaseKey, label: text(ph.label, "nome della fase", 80, true),
      weeks: arrayValue(ph.weeks, (rawWeek) => {
        const w = objectValue(rawWeek);
        const weekKey = key(w.key, "settimana");
        unique(`${phaseKey}/${weekKey}`);
        return {
          key: weekKey, label: text(w.label, "nome della settimana", 80, true),
          days: arrayValue(w.days, (rawDay) => {
            const d = objectValue(rawDay);
            const dayKey = key(d.key, "giorno");
            unique(`${phaseKey}/${weekKey}/${dayKey}`);
            return {
              key: dayKey, label: text(d.label, "nome del giorno", 80, true), weekday: num(d.weekday, "giorno della settimana", 1, 7, true),
              sessions: arrayValue(d.sessions, (rawSession) => {
                const s = objectValue(rawSession);
                sessions += 1;
                const sessionKey = key(s.key, "sessione");
                unique(`${phaseKey}/${weekKey}/${dayKey}/${sessionKey}`);
                return {
                  key: sessionKey, title: text(s.title, "titolo della sessione", 120, true),
                  blocks: arrayValue(s.blocks, (rawBlock): BodyPlanBlock => {
                    const b = objectValue(rawBlock);
                    return {
                      label: text(b.label, "nome del blocco", 80), kind: choice(b.kind ?? "main", blockKinds, "tipo di blocco"),
                      exercises: arrayValue(b.exercises, (rawExercise) => {
                        const e = objectValue(rawExercise);
                        const exerciseId = stringValue(e.exerciseId, "esercizio", 80, true);
                        ids.add(exerciseId);
                        return { exerciseId, prescription: prescription(e.prescription) };
                      }, 30),
                    };
                  }, 15),
                };
              }, 4),
            };
          }, 7),
        };
      }, 52),
    };
  }, 12);
  if (sessions === 0) invalid("Il programma deve contenere almeno una sessione.");
  if (sessions > 400) invalid("Il programma contiene troppe sessioni (massimo 400).");
  return { structure: { phases }, exerciseIds: [...ids] };
}

/** Paths of every session in a structure, e.g. `base/w1/d1/s1`. */
export function sessionPaths(structure: BodyProgramStructure) {
  return structure.phases.flatMap((p) => p.weeks.flatMap((w) => w.days.flatMap((d) => d.sessions.map((s) => ({ path: `${p.key}/${w.key}/${d.key}/${s.key}`, phase: p, week: w, day: d, session: s })))));
}
