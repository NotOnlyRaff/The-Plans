/**
 * THE CYPHER · ipotesi retoriche deterministiche.
 *
 * Solo segnali formali verificabili (ripetizioni in posizione, suoni iniziali, connettivi di paragone).
 * Ogni risultato è un'ipotesi: l'artista la accetta, la modifica o la rifiuta. Metafore, ironia, allegorie e doppi sensi
 * dipendono dall'interpretazione e non vengono mai attribuiti automaticamente.
 */
import type { LineAnalysis } from "./analyze";

export interface FigureHypothesis {
  /** Identificatore stabile: figura + righe coinvolte. */
  id: string;
  figure: "anafora" | "epifora" | "anadiplosi" | "allitterazione" | "similitudine" | "polisindeto" | "ripetizione";
  lineIds: string[];
  evidence: string;
  /** Sempre «ipotesi»: il sistema non conosce l'intenzione dell'autore. */
  status: "ipotesi";
}

const comparison = /\b(come|sembra(?:no)?|pare(?:va)?|simile a|quasi fosse|tal(?:e)? e quale)\b/iu;
const lower = (s: string) => s.toLocaleLowerCase("it-IT");

export function figureHypotheses(lines: LineAnalysis[]): FigureHypothesis[] {
  const out: FigureHypothesis[] = [];
  const content = lines.filter((l) => l.tokens.length);
  for (let i = 0; i < content.length - 1; i += 1) {
    const a = content[i]!;
    const b = content[i + 1]!;
    const firstA = lower(a.tokens[0]!.text);
    const firstB = lower(b.tokens[0]!.text);
    if (firstA === firstB) {
      const run = [a.id, b.id];
      for (let k = i + 2; k < content.length && lower(content[k]!.tokens[0]!.text) === firstA; k += 1) run.push(content[k]!.id);
      if (!out.some((h) => h.figure === "anafora" && h.lineIds.includes(a.id))) {
        out.push({ id: `anafora:${run.join(",")}`, figure: "anafora", lineIds: run, evidence: `Le righe iniziano con «${a.tokens[0]!.text}».`, status: "ipotesi" });
      }
    }
    const lastA = a.tokens.at(-1)!;
    const lastB = b.tokens.at(-1)!;
    if (lower(lastA.text) === lower(lastB.text) && !lastA.analysis.clitic) {
      out.push({ id: `epifora:${a.id},${b.id}`, figure: "epifora", lineIds: [a.id, b.id], evidence: `Le righe terminano con «${lastA.text}».`, status: "ipotesi" });
    }
    if (lower(lastA.text) === firstB && !lastA.analysis.clitic) {
      out.push({ id: `anadiplosi:${a.id},${b.id}`, figure: "anadiplosi", lineIds: [a.id, b.id], evidence: `«${lastA.text}» chiude una riga e apre la successiva.`, status: "ipotesi" });
    }
  }
  for (const line of content) {
    const initials = new Map<string, string[]>();
    for (const token of line.tokens) {
      if (token.analysis.clitic) continue;
      const first = token.analysis.phones.find((p) => !p.vowel);
      if (!first || token.analysis.phones[0]!.vowel) continue;
      const sound = first.p;
      initials.set(sound, [...(initials.get(sound) ?? []), token.text]);
    }
    for (const [sound, words] of initials) {
      if (words.length >= 3) {
        out.push({ id: `allitterazione:${line.id}:${sound}`, figure: "allitterazione", lineIds: [line.id], evidence: `Suono iniziale ripetuto /${sound}/: ${words.join(", ")}.`, status: "ipotesi" });
      }
    }
    const simile = comparison.exec(line.text);
    if (simile) {
      out.push({ id: `similitudine:${line.id}`, figure: "similitudine", lineIds: [line.id], evidence: `Connettivo di paragone «${simile[0]}»: verifica se introduce un paragone esplicito.`, status: "ipotesi" });
    }
    const ands = line.tokens.filter((t) => lower(t.text) === "e" || lower(t.text) === "ed").length;
    if (ands >= 3) out.push({ id: `polisindeto:${line.id}`, figure: "polisindeto", lineIds: [line.id], evidence: `${ands} congiunzioni «e» nella stessa riga.`, status: "ipotesi" });
    for (let t = 1; t < line.tokens.length; t += 1) {
      const prev = line.tokens[t - 1]!;
      const token = line.tokens[t]!;
      if (!token.analysis.clitic && lower(prev.text) === lower(token.text)) {
        out.push({ id: `ripetizione:${line.id}:${t}`, figure: "ripetizione", lineIds: [line.id], evidence: `«${token.text}» ripetuta di seguito (epizeusi).`, status: "ipotesi" });
      }
    }
  }
  return out;
}
