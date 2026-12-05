import type { AreaId, RecordKindField, WorldRecordKind } from "@the-plan/contracts";

function kind(id: string, label: string, ...fields: RecordKindField[]): WorldRecordKind {
  return { id, label, fields };
}

const catalog: Readonly<Record<AreaId, readonly WorldRecordKind[]>> = {
  universita: [
    kind("course", "Corso o materia", "subject", "progress"),
    kind("exam", "Esame", "date", "subject", "progress"),
    kind("study-session", "Sessione di studio", "date", "subject", "durationMinutes", "actualMinutes"),
    kind("language", "Lingua", "subject", "progress"),
  ],
  lavoro: [
    kind("work-activity", "Attività lavorativa", "date", "durationMinutes", "actualMinutes"),
    kind("skill", "Competenza", "subject", "progress"),
    kind("career-path", "Percorso professionale", "date", "progress"),
  ],
  musica: [
    kind("music-theory", "Teoria musicale", "subject", "progress"),
    kind("piano-practice", "Pianoforte e tastiera", "date", "subject", "durationMinutes", "actualMinutes"),
    kind("music-production", "Produzione musicale", "date", "subject", "progress"),
    kind("sound-design", "Sound design, mixing e mastering", "date", "subject", "durationMinutes", "actualMinutes"),
  ],
  rap: [
    kind("lyrics", "Scrittura e testi", "text"),
    kind("rhymes", "Studio delle rime", "subject", "text"),
    kind("freestyle", "Freestyle", "date", "subject", "durationMinutes", "actualMinutes"),
    kind("battle", "Battle", "date", "subject", "progress"),
    kind("reading", "Lettura", "subject", "progress", "text"),
    kind("hip-hop-reference", "Riferimento hip-hop", "subject", "text"),
  ],
  "allenamento-fisico": [
    kind("workout", "Allenamento", "date", "durationMinutes", "actualMinutes"),
    kind("physio", "Seduta di fisioterapia", "date", "durationMinutes", "actualMinutes", "text"),
    kind("recovery-journal", "Diario del recupero", "date", "text"),
    kind("training-program", "Programma di allenamento", "date", "progress"),
  ],
  "lavoro-mentale": [
    kind("journal", "Diario", "date", "subject", "text"),
    kind("reflection", "Riflessione", "date", "subject", "principleKey", "text"),
    kind("communication", "Comunicazione", "date", "subject", "text"),
    kind("review", "Revisione", "date", "text"),
  ],
};

export function recordKinds(area: AreaId): WorldRecordKind[] {
  return [...catalog[area], kind("note", "Nota", "text")];
}
