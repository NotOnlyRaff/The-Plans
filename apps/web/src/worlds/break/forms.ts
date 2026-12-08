import type { BreakKind } from "@the-plan/contracts/world-break";

type Field = [key: string, label: string, kind?: "long" | "number" | "url" | "audio"];
export interface BreakFormSpec {
  label: string;
  section: string;
  title?: string;
  fields?: Field[];
  states?: string[];
  links?: boolean;
  date?: boolean;
}
const source: Field = ["url", "Link alla fonte", "url"];
const audio: Field = ["audioId", "Registrazione locale", "audio"];
const provenance: Field = ["provenance", "Provenienza e metodo"];
const observations: Field = ["observations", "Cosa ascoltare", "long"];

export const breakForms: Partial<Record<BreakKind, BreakFormSpec>> = {
  module: { label: "Modulo", section: "school", fields: [["discipline", "Disciplina"], ["position", "Ordine", "number"]] },
  week: { label: "Settimana", section: "school", fields: [["objective", "Obiettivo", "long"], ["position", "Ordine", "number"]] },
  activity: { label: "Attività", section: "school", fields: [["objective", "Obiettivo"], ["prerequisites", "Prerequisiti"],
    ["exercise", "Esercizio", "long"], ["notation", "Notazione"], ["estimatedMinutes", "Minuti stimati", "number"], ["lab", "Laboratorio (slug)"], ["position", "Ordine", "number"]],
    states: ["Da fare", "In corso", "Completata"], links: true },
  practice: { label: "Sessione di pratica", section: "dashboard/practice", date: true, links: true,
    fields: [["discipline", "Disciplina"], ["plannedMinutes", "Minuti pianificati", "number"], ["actualMinutes", "Minuti effettivi", "number"],
      ["exercise", "Esercizio"], ["result", "Risultato e autovalutazione", "long"], ["errors", "Errori da riprendere", "long"]] },
  root: { label: "Scheda culturale", section: "roots", fields: [["period", "Epoca"], ["region", "Area geografica"], ["genre", "Genere"],
    ["type", "Tipo di scheda"], ["artist", "Artista, gruppo o DJ"], ["influences", "Influenze e contesto", "long"], source] },
  listening: { label: "Ascolto", section: "crates/listening", states: ["Da ascoltare", "Ascoltato", "Da approfondire", "Preferito", "Analizzato"],
    date: true, links: true, fields: [["artist", "Artista"], ["objective", "Obiettivo"], observations, ["questions", "Domande", "long"], ["result", "Risultato", "long"], source, audio] },
  release: { label: "Disco", section: "crates", states: ["Da ascoltare", "Ascoltato", "Da approfondire", "Preferito", "Analizzato"],
    fields: [["artist", "Artista"], ["year", "Anno", "number"], ["genre", "Genere"], ["credits", "Crediti documentati", "long"], source, audio] },
  analysis: { label: "Analisi musicale", section: "crates/analysis", links: true,
    fields: [["artist", "Artista"], ["producer", "Produttore"], ["year", "Anno", "number"], ["bpm", "BPM", "number"], ["key", "Tonalità"], ["meter", "Metrica"],
      ["structure", "Forma e arrangiamento", "long"], ["drums", "Batteria"], ["bass", "Basso"], ["groove", "Groove"], ["harmony", "Armonia"], ["melody", "Melodia"],
      ["sample", "Campione documentato"], ["mix", "Mixing e strumentazione"], ["voice", "Spazio per la voce"], provenance, source, audio] },
  library: { label: "Risorsa", section: "crates/library", states: ["Da consultare", "In lettura", "Consultata"], links: true,
    fields: [["type", "Tipo (libro, documentario, manuale…)"], ["author", "Autore"], source] },
  technique: { label: "Scheda tecnica", section: "studio", links: true,
    fields: [["category", "Categoria"], ["vendor", "Produttore"], ["referenceVersion", "Versione"], ["parameters", "Parametri e unità", "long"],
      ["mistakes", "Errori comuni", "long"], ["exercise", "Esercizio", "long"], ["lab", "Laboratorio (slug)"], source] },
  production: { label: "Dossier musicale", section: "workshop", links: true,
    fields: [["type", "Tipo"], ["meter", "Metrica"], ["mood", "Atmosfera"], ["instruments", "Strumenti"], ["plugins", "Plugin"], ["samples", "Campioni"], provenance] },
  version: { label: "Versione audio", section: "workshop", date: true,
    states: ["Idea", "Bozza", "Arrangiamento", "Registrazione", "Mix", "Revisione", "Premaster", "Master", "Release"],
    fields: [audio, ["positions", "Note temporali", "long"], provenance] },
  journal: { label: "Nota di diario", section: "workshop/journal", date: true, links: true,
    fields: [["category", "Categoria"], ["lesson", "Lezione di riferimento"], ["lab", "Laboratorio (slug)"]] },
  glossary: { label: "Termine", section: "glossary",
    fields: [["category", "Categoria"], ["english", "Inglese"], ["example", "Esempio"], ["synonyms", "Sinonimi"], ["lab", "Laboratorio (slug)"], source] },
};

export const labIds = new Set(["piano", "harmony", "rhythm", "ear", "sampling", "synth", "effects", "analyzer", "midi"]);
