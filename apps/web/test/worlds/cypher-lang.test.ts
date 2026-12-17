import { describe, expect, it } from "vitest";
import { analyzeText } from "../../src/worlds/cypher/lang/analyze";
import { buildIndex, findMultis, findRhymes, generateWords } from "../../src/worlds/cypher/lang/explorer";
import { analyzeWord, hyphenate } from "../../src/worlds/cypher/lang/phonetics";
import { figureHypotheses } from "../../src/worlds/cypher/lang/rhetoric";
import { compare } from "../../src/worlds/cypher/lang/rhyme";

/**
 * Casi di riferimento del motore linguistico (docs/worlds/cypher/sprint-07-cypher-linguistics.md §Casi di riferimento).
 * Sillabazione secondo la convenzione ortografica scolastica (s impura con la sillaba successiva).
 */
describe("THE CYPHER · sillabazione e accento", () => {
  it.each([
    ["canzone", "can-zo-ne", "piana"], ["pasta", "pa-sta", "piana"], ["notte", "not-te", "piana"], ["figlio", "fi-glio", "piana"],
    ["gnomo", "gno-mo", "piana"], ["acqua", "ac-qua", "piana"], ["guerra", "guer-ra", "piana"], ["sciarpa", "sciar-pa", "piana"],
    ["inchiostro", "in-chio-stro", "piana"], ["strada", "stra-da", "piana"], ["entrare", "en-tra-re", "piana"], ["cuore", "cuo-re", "piana"],
    ["città", "cit-tà", "tronca"], ["libertà", "li-ber-tà", "tronca"], ["perché", "per-ché", "tronca"], ["più", "più", "tronca"],
    ["tavolo", "ta-vo-lo", "sdrucciola"], ["microfono", "mi-cro-fo-no", "sdrucciola"], ["possibile", "pos-si-bi-le", "sdrucciola"],
    ["poeta", "po-e-ta", "piana"], ["maestro", "ma-e-stro", "piana"], ["paura", "pa-u-ra", "piana"], ["poesia", "po-e-si-a", "piana"],
    ["aiuto", "a-iu-to", "piana"], ["noia", "no-ia", "piana"], ["l'anima", "l'a-ni-ma", "sdrucciola"],
  ])("%s → %s (%s)", (word, syllables, ending) => {
    expect(hyphenate(word)).toBe(syllables);
    expect(analyzeWord(word).ending).toBe(ending);
  });

  it("dichiara la fonte dell'accento e l'incertezza", () => {
    expect(analyzeWord("città").stressSource).toBe("written");
    expect(analyzeWord("tavolo").stressSource).toBe("lexicon");
    const guessed = analyzeWord("pratiche");
    expect(guessed.stressSource).toBe("rule");
    expect(guessed.doubts.join(" ")).toMatch(/stimato/u);
    expect(analyzeWord("freestyle").doubts.join(" ")).toMatch(/straniera/u);
  });

  it("applica le correzioni dell'artista", () => {
    const overrides = new Map([["ancora", "àncora"]]);
    expect(analyzeWord("ancora").ending).toBe("piana");
    expect(analyzeWord("ancora", { overrides }).ending).toBe("sdrucciola");
    expect(analyzeWord("ancora", { overrides }).stressSource).toBe("override");
  });
});

describe("THE CYPHER · rime", () => {
  it.each([
    ["cuore", "amore", "perfetta"], ["gioco", "fuoco", "perfetta"], ["canto", "santo", "perfetta"], ["città", "libertà", "ricca"],
    ["lago", "drago", "perfetta"], ["dolore", "colore", "ricca"], ["strada", "spada", "perfetta"], ["notte", "botte", "perfetta"], ["sera", "vera", "perfetta"],
    ["palla", "gala", "approssimativa"], ["mare", "male", "approssimativa"], ["mare", "pane", "assonanza"], ["notte", "sole", "assonanza"], ["pane", "carne", "assonanza"], ["sangue", "rabbia", null],
    ["fiamma", "fumo", null], ["vento", "vanto", "consonanza"], ["parola", "parola", "identica"],
  ])("%s / %s → %s", (a, b, kind) => {
    expect(compare(a, b)?.kind ?? null).toBe(kind);
  });

  it("non confonde l'ortografia con la fonetica", () => {
    // stessa uscita grafica, accento diverso: nessuna rima perfetta
    expect(compare("principe", "pipe")?.kind).not.toBe("perfetta");
    // grafia diversa, suono identico dalla tonica
    expect(compare("ciao", "Bao")?.kind).toBe("perfetta");
    expect(compare("faccia", "traccia")?.kind).toBe("perfetta");
  });
});

describe("THE CYPHER · analisi del testo", () => {
  const verse = "Nel mezzo del cammin di nostra vita";
  it("conta le sillabe metriche con sinalefe e terminazione", () => {
    const [line] = analyzeText([{ id: "s", lines: [verse] }]).lines;
    expect(line!.metric).toBe(11);
    expect(line!.verse).toBe("endecasillabo");
    expect(line!.ending).toBe("piana");
    const [elided] = analyzeText([{ id: "s", lines: ["mi ritrovai per una selva oscura"] }]).lines;
    expect(elided!.sinalefe).toBe(1);
    expect(elided!.metric).toBe(11);
    expect(elided!.range).toEqual([11, 12]);
  });

  it("riconosce lo schema e le famiglie di rima", () => {
    const text = analyzeText([{ id: "a", lines: ["scrivo nel buio della notte", "con la penna e le mani rotte", "il cuore batte forte", "contro tutte le porte"] }]);
    expect(text.schemes[0]!.letters).toBe("AABB");
    expect(text.schemes[0]!.pattern).toMatch(/baciata/u);
    expect(text.families.find((f) => f.kind === "rima" && f.label === "-otte")?.members.length).toBe(2);
    const alternate = analyzeText([{ id: "b", lines: ["sera", "mare", "vera", "pare"] }]);
    expect(alternate.schemes[0]!.pattern).toMatch(/alternata/u);
    const crossed = analyzeText([{ id: "c", lines: ["sera", "mare", "pare", "vera"] }]);
    expect(crossed.schemes[0]!.pattern).toMatch(/incrociata/u);
  });

  it("rispetta le correzioni manuali delle famiglie", () => {
    const lines = [{ id: "a", lines: ["scrivo nel buio della notte", "con la penna e le mani rotte"] }];
    const excluded = analyzeText(lines, { families: { rotte: null } });
    expect(excluded.families.some((f) => f.label === "-otte")).toBe(false);
    const manual = analyzeText(lines, { families: { buio: "eco", penna: "eco" } });
    expect(manual.families.find((f) => f.kind === "manuale")?.members.map((m) => m.word)).toEqual(["buio", "penna"]);
    const interpreted = analyzeText(lines, { lineSyllables: { "a:0": 8 } });
    expect(interpreted.lines[0]!.interpreted).toBe(8);
  });

  it("trova rime multisillabiche e ipotesi retoriche dichiarate come tali", () => {
    const text = analyzeText([{ id: "m", lines: ["porto la luce nel cuore spento", "sento la voce nel buio del vento"] }]);
    expect(text.multis.length).toBeGreaterThan(0);
    const hyp = figureHypotheses(analyzeText([{ id: "r", lines: ["sogno di te", "sogno di noi", "come un lampo che passa piano piano"] }]).lines);
    expect(hyp.map((h) => h.figure)).toEqual(expect.arrayContaining(["anafora", "similitudine", "ripetizione"]));
    expect(hyp.every((h) => h.status === "ipotesi")).toBe(true);
  });
});

describe("THE CYPHER · indice e generatore", () => {
  const index = buildIndex([{ word: "cypher", stressForm: "cypher" }]);
  it("cerca per chiave fonetica e filtra", () => {
    const result = findRhymes(index, "amore", { kinds: ["perfetta", "ricca"] });
    expect(result.results.map((r) => r.word.display)).toEqual(expect.arrayContaining(["cuore", "dolore", "colore"]));
    expect(result.results.every((r) => r.word.display !== "amore")).toBe(true);
    const sdrucciole = findRhymes(index, "tavolo", { ending: "sdrucciola" });
    expect(sdrucciole.results.every((r) => r.word.analysis.ending === "sdrucciola")).toBe(true);
    expect(findMultis(index, "notte fonda", 3).results.length).toBeGreaterThanOrEqual(0);
  });
  it("genera parole riproducibili dallo stesso seme", () => {
    const a = generateWords(index, { seed: 42, count: 8, fields: ["notte"] });
    expect(a).toEqual(generateWords(index, { seed: 42, count: 8, fields: ["notte"] }));
    expect(a).toHaveLength(8);
    expect(generateWords(index, { seed: 1, count: 3, pool: ["uno", "due"] })).toHaveLength(3);
  });
});
