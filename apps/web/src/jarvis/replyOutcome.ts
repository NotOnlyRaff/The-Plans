/**
 * Sprint 09.4 · E4 · esito onesto sotto una risposta di JARVIS. Se il testo dichiara in prima persona una modifica già fatta
 * («Ho aggiornato la missione») ma la risposta non ha prodotto né una bozza né una richiesta di permesso, la chat lo dice:
 * JARVIS non scrive mai direttamente, quindi nulla è cambiato. Euristica volutamente stretta: solo verbi di modifica al
 * passato prossimo in prima persona, mai preceduti da una negazione.
 */

const changeStems = [
  "aggiornat", "modificat", "spostat", "creat", "aggiunt", "eliminat", "rimoss", "cancellat", "salvat", "impostat",
  "pianificat", "programmat", "completat", "segnat", "registrat", "rinominat", "cambiat", "inserit", "tolt", "archiviat",
  "riprogrammat", "riorganizzat", "applicat", "collegat", "assegnat", "fissat",
];

const firstPerson = new RegExp(
  `(?<![\\p{L}])(?<!non\\s)(?<!non\\sl[ae]\\s)(?<!non\\sl'\\s?)(?:ho|abbiamo)\\s+(?:già\\s+|appena\\s+|anche\\s+)?(?:l[oaie]\\s+|l'\\s?)?(?:${changeStems.join("|")})[oaie](?![\\p{L}])`,
  "iu",
);
const elided = new RegExp(`(?<![\\p{L}])(?<!non\\s)l'ho\\s+(?:già\\s+|appena\\s+)?(?:${changeStems.join("|")})[oaie](?![\\p{L}])`, "iu");

/** Vero se il testo afferma una modifica già fatta da JARVIS. Il codice e le citazioni non contano. */
export function claimsChange(text: string) {
  const prose = text.replace(/```[\s\S]*?```/gu, " ").replace(/`[^`]*`/gu, " ").replace(/^>.*$/gmu, " ").replace(/\s+/gu, " ");
  return firstPerson.test(prose) || elided.test(prose);
}

export const noChangeText = "Nessuna modifica è stata fatta: JARVIS prepara solo bozze da confermare, e questa risposta non ne ha prodotta nessuna. Chiedi di preparare la bozza.";
