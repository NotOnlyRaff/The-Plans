/**
 * THE CYPHER · motore fonetico deterministico per l'italiano scritto.
 *
 * Converte una parola in una sequenza di fonemi semplificata, la divide in sillabe e individua l'accento tonico.
 * L'ortografia italiana è quasi trasparente, ma non indica: accento tonico (tranne sulle tronche), apertura di e/o,
 * sonorità di s/z intervocaliche, iato o dittongo nelle sequenze con i/u. Ogni risultato dichiara quindi la fonte
 * dell'accento (scritto, lessico, regola) e i casi ambigui. Nessuna promessa di accuratezza assoluta.
 * Riferimenti e limiti: docs/worlds/cypher/sprint-07-cypher-linguistics.md.
 */

export type StressSource = "written" | "lexicon" | "rule" | "override";
export type Ending = "tronca" | "piana" | "sdrucciola" | "bisdrucciola";

export interface Phone {
  /** Simbolo semplificato (IPA ridotto): a e ɛ i o ɔ u · j w (approssimanti) · consonanti, geminate ripetute. */
  p: string;
  /** Vocale che può essere nucleo di sillaba. */
  vowel: boolean;
  /** Accento scritto (à è é ì ò ó ù) o ricavato dal lessico. */
  marked: boolean;
  /** Indice del primo carattere della forma scritta da cui deriva il fonema. */
  start: number;
}

export interface Syllable {
  /** Porzione della parola scritta (comprende lettere mute come h e la i diacritica di ci/gi/sci). */
  text: string;
  phones: string[];
  /** Vocale nucleo normalizzata (a e i o u). */
  nucleus: string;
  /** Posizione del nucleo in `phones`. */
  nucleusAt: number;
}

export interface WordAnalysis {
  /** Forma originale. */
  word: string;
  /** Forma normalizzata usata per lessico, confronti e correzioni. */
  key: string;
  phones: Phone[];
  syllables: Syllable[];
  /** Indice (da 0) della sillaba tonica. */
  stress: number;
  stressSource: StressSource;
  ending: Ending;
  /** Motivi espliciti di incertezza (accento stimato, iato/dittongo, parola straniera…). */
  doubts: string[];
  /** Parola atona nel ritmo del verso (articoli, preposizioni semplici, congiunzioni, clitici). */
  clitic: boolean;
  /** Inizia con vocale (dopo eventuale h muta): rilevante per sinalefe ed elisione. */
  vowelInitial: boolean;
  /** Termina con vocale (nessuna coda consonantica). */
  vowelFinal: boolean;
}

const accented: Record<string, [base: string, open?: boolean]> = {
  "à": ["a"], "á": ["a"], "è": ["e", true], "é": ["e", false], "ì": ["i"], "í": ["i"], "î": ["i"],
  "ò": ["o", true], "ó": ["o", false], "ù": ["u"], "ú": ["u"],
};
const plainVowels = new Set(["a", "e", "i", "o", "u"]);
const front = (ch: string | undefined) => ch !== undefined && (ch === "e" || ch === "i" || ch === "è" || ch === "é" || ch === "ì" || ch === "í");
const isVowelChar = (ch: string | undefined) => ch !== undefined && (plainVowels.has(ch) || ch in accented || ch === "y");
const baseVowel = (ch: string) => accented[ch]?.[0] ?? ch;

/** Parole atone nel ritmo del verso. Elenco chiuso e documentato, non esaustivo. */
export const clitics = new Set([
  "il", "lo", "la", "i", "gli", "le", "l", "un", "uno", "una", "un'", "e", "ed", "o", "od", "a", "ad", "di", "d", "da", "in", "con", "su", "per", "tra", "fra",
  "del", "dello", "della", "dei", "degli", "delle", "al", "allo", "alla", "ai", "agli", "alle", "dal", "dallo", "dalla", "dai", "dagli", "dalle",
  "nel", "nello", "nella", "nei", "negli", "nelle", "sul", "sullo", "sulla", "sui", "sugli", "sulle", "col", "coi",
  "mi", "ti", "si", "ci", "vi", "ne", "me", "te", "se", "ce", "ve", "che", "ma", "non", "né", "chi",
]);

/** Accenti noti di parole frequenti con iato su i/u o con accento non piano. Il lessico del mondo e quello personale lo estendono. */
const builtinStress = new Map<string, string>(Object.entries({
  mio: "mìo", mia: "mìa", miei: "mièi", mie: "mìe", tuo: "tùo", tua: "tùa", tuoi: "tuòi", tue: "tùe", suo: "sùo", sua: "sùa", suoi: "suòi", sue: "sùe",
  io: "ìo", dio: "dìo", zio: "zìo", zia: "zìa", via: "vìa", vie: "vìe", lui: "lùi", cui: "cùi", altrui: "altrùi", colui: "colùi", costui: "costùi",
  paura: "paùra", paure: "paùre", poesia: "poesìa", poesie: "poesìe", magia: "magìa", follia: "follìa", malinconia: "malinconìa", armonia: "armonìa",
  fantasia: "fantasìa", nostalgia: "nostalgìa", bugia: "bugìa", bugie: "bugìe", energia: "energìa", melodia: "melodìa", ironia: "ironìa", allegria: "allegrìa",
  compagnia: "compagnìa", gelosia: "gelosìa", ipocrisia: "ipocrisìa", sinfonia: "sinfonìa", agonia: "agonìa", anarchia: "anarchìa", filosofia: "filosofìa",
  utopia: "utopìa", strategia: "strategìa", galleria: "gallerìa", periferia: "perifèria", scia: "scìa", pio: "pìo", fruscio: "fruscìo", brusio: "brusìo",
  addio: "addìo", oblio: "oblìo", desio: "desìo", leggio: "leggìo", ronzio: "ronzìo", mormorio: "mormorìo", tremolio: "tremolìo", lavorio: "lavorìo",
  vivere: "vìvere", scrivere: "scrìvere", leggere: "lèggere", prendere: "prèndere", credere: "crèdere", perdere: "pèrdere", chiedere: "chièdere",
  ridere: "rìdere", piangere: "piàngere", correre: "córrere", rendere: "rèndere", vendere: "véndere", spendere: "spèndere", scendere: "scéndere",
  accendere: "accèndere", difendere: "difèndere", attendere: "attèndere", essere: "èssere", nascere: "nàscere", crescere: "créscere", conoscere: "conóscere",
  mettere: "méttere", ripetere: "ripètere", muovere: "muòvere", rompere: "rómpere", fingere: "fìngere", spingere: "spìngere", dipingere: "dipìngere",
  vincere: "vìncere", chiudere: "chiùdere", ardere: "àrdere", cogliere: "cògliere", scegliere: "scégliere", sciogliere: "sciògliere", togliere: "tògliere",
  musica: "mùsica", pagina: "pàgina", lacrima: "làcrima", lacrime: "làcrime", anima: "ànima", anime: "ànime", angelo: "àngelo", angeli: "àngeli",
  attimo: "àttimo", attimi: "àttimi", fragile: "fràgile", facile: "fàcile", utile: "ùtile", inutile: "inùtile", agile: "àgile", docile: "dòcile",
  magico: "màgico", tragico: "tràgico", unico: "ùnico", logico: "lògico", lirica: "lìrica", lirico: "lìrico", metrica: "mètrica", tecnica: "tècnica",
  pratica: "pràtica", polvere: "pólvere", cenere: "cénere", camera: "càmera", numero: "nùmero", simbolo: "sìmbolo", tavolo: "tàvolo", popolo: "pòpolo",
  secolo: "sècolo", ostacolo: "ostàcolo", miracolo: "miràcolo", spettacolo: "spettàcolo", diavolo: "diàvolo", pericolo: "perìcolo", tavola: "tàvola",
  favola: "fàvola", parola: "paròla", subito: "sùbito", debito: "dèbito", limite: "lìmite", ultimo: "ùltimo", ultima: "ùltima", principe: "prìncipe",
  epoca: "època", sabato: "sàbato", domenica: "domènica", macchina: "màcchina", medico: "mèdico", termine: "tèrmine", ordine: "órdine", margine: "màrgine",
  immagine: "immàgine", origine: "orìgine", vertigine: "vertìgine", solitudine: "solitùdine", abitudine: "abitùdine", gratitudine: "gratitùdine",
  ritmo: "rìtmo", rima: "rìma", rime: "rìme", tempo: "tèmpo", ancora: "ancóra", eco: "èco", indice: "ìndice", ottimo: "òttimo", stupido: "stùpido",
  timido: "tìmido", umido: "ùmido", limpido: "lìmpido", rapido: "ràpido", tiepido: "tièpido", gelido: "gèlido", lucido: "lùcido", solido: "sòlido",
  valido: "vàlido", splendido: "splèndido", candido: "càndido", livido: "lìvido", pallido: "pàllido", torbido: "tórbido", celebre: "cèlebre", tenebre: "tènebre",
  ottobre: "ottóbre", artista: "artìsta", ascolto: "ascólto", ascoltare: "ascoltàre", ritmica: "rìtmica", sillaba: "sìllaba", sillabe: "sìllabe",
  metafora: "metàfora", metafore: "metàfore", iperbole: "ipèrbole", anafora: "anàfora", epifora: "epìfora", allegoria: "allegorìa", sinestesia: "sinestesìa",
  ossimoro: "ossìmoro", climax: "clìmax", microfono: "micròfono", telefono: "telèfono", ostinato: "ostinàto", improvviso: "improvvìso", diario: "diàrio",
  memoria: "memòria", storia: "stòria", gloria: "glòria", vittoria: "vittòria", furia: "fùria", grazia: "gràzia", spazio: "spàzio", silenzio: "silènzio",
}));

const lexicon = new Map<string, string>(builtinStress);

/** Registra forme accentate (es. dal Lessico personale o dal corpus): la chiave è la forma senza accenti interni. */
export function registerStressForms(forms: Iterable<string>) {
  for (const form of forms) {
    const marked = form.toLocaleLowerCase("it-IT").trim();
    if (!marked || !/[àèéìòóù]/u.test(marked.slice(0, -1))) continue;
    lexicon.set(stripInnerAccents(marked), marked);
  }
}

/** Rimuove gli accenti non finali (convenzione di scrittura italiana): «tàvolo» → «tavolo», «città» resta «città». */
export function stripInnerAccents(word: string) {
  const last = word.length - 1;
  return [...word].map((ch, index) => (index < last && ch in accented ? baseVowel(ch) : ch)).join("");
}

/** Normalizza una parola per i confronti: minuscolo, apostrofi tipografici, solo lettere. */
export function normalizeWord(raw: string) {
  return raw.toLocaleLowerCase("it-IT").replace(/[’ʼ`]/gu, "'").replace(/[^\p{L}']/gu, "").replace(/^'+|'+$/gu, "");
}

const sounds = { obstruent: new Set(["p", "b", "t", "d", "k", "g", "f", "v"]), liquid: new Set(["r", "l"]) };

/** Grafema → fonemi. `start` permette di ricostruire le sillabe scritte. */
export function toPhones(word: string): Phone[] {
  const w = word;
  const out: Phone[] = [];
  const push = (p: string, start: number, vowel = false, marked = false) => out.push({ p, vowel, marked, start });
  let i = 0;
  while (i < w.length) {
    const ch = w[i]!;
    const next = w[i + 1];
    const after = w[i + 2];
    if (ch === "'") { i += 1; continue; }
    if (isVowelChar(ch)) {
      const info = accented[ch];
      const base = ch === "y" ? "i" : (info?.[0] ?? ch);
      const symbol = info?.[1] === true ? (base === "e" ? "ɛ" : "ɔ") : base;
      push(symbol, i, true, Boolean(info));
      i += 1; continue;
    }
    const doubled = next === ch;
    const start = i;
    const advance = doubled ? 1 : 0;
    const j = i + advance; // ultimo carattere della consonante (eventuale doppia)
    const n1 = w[j + 1];
    const n2 = w[j + 2];
    const gem = (p: string) => { if (doubled) push(p, start); push(p, doubled ? start + 1 : start); };
    switch (ch) {
      case "h": i += 1; continue; // h muta: resta nella sillaba precedente o nella successiva
      case "c":
        if (n1 === "h") { gem("k"); i = j + 2; continue; }
        if (front(n1)) {
          gem("tʃ");
          // «ci» + vocale non accentata: la i è solo grafica (ciao, faccia)
          if ((n1 === "i") && isVowelChar(n2)) { i = j + 2; continue; }
          i = j + 1; continue;
        }
        if (n1 === "q") { push("k", start); i += 1; continue; } // acqua → kkwa
        gem("k"); i = j + 1; continue;
      case "g":
        if (n1 === "h") { gem("g"); i = j + 2; continue; }
        if (!doubled && n1 === "n") { push("ɲ", start); i += 2; continue; }
        if (!doubled && n1 === "l" && (n2 === "i" || n2 === "ì")) {
          push("ʎ", start);
          if (n2 === "i" && isVowelChar(w[i + 3])) { i += 3; continue; } // figlio
          i += 2; continue; // gli, figli: la i resta vocale
        }
        if (front(n1)) {
          gem("dʒ");
          if (n1 === "i" && isVowelChar(n2)) { i = j + 2; continue; }
          i = j + 1; continue;
        }
        gem("g"); i = j + 1; continue;
      case "q":
        push("k", start);
        if (next === "u") { push("w", start + 1); i += 2; continue; }
        i += 1; continue;
      case "s":
        if (!doubled && next === "c" && front(after)) {
          push("ʃ", start);
          if (after === "i" && isVowelChar(w[i + 3])) { i += 3; continue; }
          i += 2; continue;
        }
        if (!doubled && next === "c" && after === "h") { push("s", start); push("k", start + 1); i += 3; continue; }
        gem("s"); i = j + 1; continue;
      case "z":
        if (doubled) { push("ts", start); push("ts", start + 1); i += 2; continue; }
        push("ts", start); i += 1; continue;
      case "x": push("k", start); push("s", start); i += 1; continue;
      case "k": gem("k"); i = j + 1; continue;
      case "w": push("w", start); i += 1; continue;
      case "j": push("j", start); i += 1; continue;
      default:
        if (/\p{L}/u.test(ch)) { gem(ch); i = j + 1; continue; }
        i += 1;
    }
  }
  // u dopo g/k davanti a vocale: approssimante (guerra, quando, guida)
  for (let k = 1; k < out.length - 1; k += 1) {
    const phone = out[k]!;
    if (phone.p === "u" && !phone.marked && (out[k - 1]!.p === "g" || out[k - 1]!.p === "k") && out[k + 1]!.vowel) {
      out[k] = { ...phone, p: "w", vowel: false };
    }
  }
  return out;
}

const high = (p: string) => p === "i" || p === "u";

/** Decide quali vocali sono nuclei: i/u atone accanto a un'altra vocale diventano approssimanti (dittongo). */
function nuclei(phones: Phone[]) {
  const isNucleus = phones.map((phone) => phone.vowel);
  for (let k = 0; k < phones.length; k += 1) {
    const phone = phones[k]!;
    if (!phone.vowel || !high(phone.p) || phone.marked) continue;
    const prev = phones[k - 1];
    const next = phones[k + 1];
    const prevVowel = prev?.vowel ?? false;
    const nextVowel = next?.vowel ?? false;
    if (!prevVowel && !nextVowel) continue;
    // due vocali alte: è nucleo quella accentata o, in mancanza, la seconda (fiume, guida, più)
    if (nextVowel && high(next!.p) && !next!.marked && prevVowel === false) { isNucleus[k] = false; continue; }
    if (prevVowel && high(prev!.p) && isNucleus[k - 1] === false) continue;
    if (nextVowel && high(next!.p) && next!.marked) { isNucleus[k] = false; continue; }
    if (prevVowel && high(prev!.p) && prev!.marked) { isNucleus[k] = false; continue; }
    if (nextVowel && !high(next!.p)) { isNucleus[k] = false; continue; }
    if (prevVowel && !high(prev!.p)) { isNucleus[k] = false; continue; }
  }
  return isNucleus;
}

function validOnset(cluster: string[]) {
  if (cluster.length <= 1) return true;
  const [a, b, c] = cluster;
  if (cluster.length === 2) {
    if (a === b) return false; // geminata: si divide
    if (sounds.obstruent.has(a!) && sounds.liquid.has(b!)) return true;
    if (a === "s" && b !== "s") return true; // s impura: pa-sta (convenzione scolastica, vedi documentazione)
    if ((b === "j" || b === "w") && !sounds.liquid.has(a!)) return true;
    if (b === "j" || b === "w") return true;
    return false;
  }
  if (cluster.length === 3) {
    if (a === "s" && sounds.obstruent.has(b!) && (sounds.liquid.has(c!) || c === "j" || c === "w")) return true;
    if (sounds.obstruent.has(a!) && sounds.liquid.has(b!) && (c === "j" || c === "w")) return true;
    if (a !== b && c !== undefined && (c === "j" || c === "w") && validOnset([a!, b!])) return true;
    return false;
  }
  return false;
}

/** Divide i fonemi in sillabe (attacco massimo con le restrizioni italiane, geminate divise). */
export function syllabify(word: string, phones: Phone[]): Syllable[] {
  const isNucleus = nuclei(phones);
  const nucleusIdx = phones.map((_, k) => k).filter((k) => isNucleus[k]);
  if (nucleusIdx.length === 0) return [{ text: word, phones: phones.map((p) => p.p), nucleus: "", nucleusAt: -1 }];
  const starts: number[] = [0];
  for (let n = 1; n < nucleusIdx.length; n += 1) {
    const left = nucleusIdx[n - 1]!;
    const right = nucleusIdx[n]!;
    const between = phones.slice(left + 1, right).map((p) => (p.p === "i" ? "j" : p.p === "u" ? "w" : p.p));
    let onsetLength = 0;
    for (let size = between.length; size >= 0; size -= 1) {
      const candidate = between.slice(between.length - size);
      if (validOnset(candidate)) { onsetLength = size; break; }
    }
    // dittongo discendente seguito da consonante: l'approssimante resta a sinistra (lai-co)
    starts.push(right - onsetLength);
  }
  return starts.map((start, index) => {
    const end = starts[index + 1] ?? phones.length;
    const slice = phones.slice(start, end);
    const textStart = index === 0 ? 0 : phones[start]!.start;
    const textEnd = index + 1 < starts.length ? phones[end]!.start : word.length;
    const nucleusPhone = phones[nucleusIdx[index]!]!;
    return { text: word.slice(textStart, textEnd), phones: slice.map((p) => p.p), nucleus: normalVowel(nucleusPhone.p), nucleusAt: nucleusIdx[index]! - start };
  });
}

export function normalVowel(p: string) {
  if (p === "ɛ") return "e";
  if (p === "ɔ") return "o";
  return p;
}

const sdruccioleSuffixes = [/abile$/u, /ibile$/u, /evole$/u, /ologo$/u, /ologa$/u, /ologi$/u, /ologhe$/u];
const ambiguousSuffixes: [RegExp, string][] = [
  [/[^aeiou]ere$/u, "-ere: piana (vedére) o sdrucciola (prèndere)"],
  [/ile$/u, "-ile: piana (gentìle) o sdrucciola (fàcile)"],
  [/ic[aoie]$|ich[ei]$/u, "-ico/-ica: piana (amìco) o sdrucciola (màgico)"],
  [/ol[aoie]$/u, "-olo/-ola: piana (paròla) o sdrucciola (tàvolo)"],
  [/in[aoie]$/u, "-ina/-ine: piana (collìna) o sdrucciola (pàgina)"],
  [/[aeiou]i[aeo]$/u, "-ia/-io: dittongo (stòria) o iato (poesìa)"],
  [/[^aeiou]i[aeo]$/u, "-ia/-io: dittongo (stòria) o iato (poesìa)"],
];

export interface AnalyzeOptions {
  /** Forme accentate personali (forma senza accenti → forma con accento), prevalgono sul lessico. */
  overrides?: ReadonlyMap<string, string>;
}

/** Analisi completa di una parola. */
export function analyzeWord(raw: string, options: AnalyzeOptions = {}): WordAnalysis {
  const key = normalizeWord(raw);
  const doubts: string[] = [];
  let form = key;
  let source: StressSource = "rule";
  const written = /[àáèéìíòóùú]/u.test(key);
  const override = options.overrides?.get(stripInnerAccents(key));
  if (override) { form = override; source = "override"; }
  else if (written) { source = "written"; }
  else {
    const cut = key.lastIndexOf("'") + 1;
    const tail = key.slice(cut);
    if (lexicon.has(tail)) { form = key.slice(0, cut) + lexicon.get(tail)!; source = "lexicon"; }
  }
  const phones = toPhones(form);
  const syllables = syllabify(form, phones).map((syllable, index, all) => {
    // ricostruisce il testo sulla forma originale (gli accenti del lessico non devono comparire nel testo dell'utente)
    if (form === key) return syllable;
    const offset = all.slice(0, index).reduce((sum, s) => sum + s.text.length, 0);
    return { ...syllable, text: key.slice(offset, offset + syllable.text.length) };
  });
  const markedIndex = (() => {
    let consumed = 0;
    for (let s = 0; s < syllables.length; s += 1) {
      const text = form.slice(consumed, consumed + syllables[s]!.text.length);
      consumed += syllables[s]!.text.length;
      if (/[àáèéìíòóùú]/u.test(text)) return s;
    }
    return -1;
  })();
  let stress: number;
  if (markedIndex >= 0) stress = markedIndex;
  else {
    source = "rule";
    if (syllables.length <= 1) stress = 0;
    else if (sdruccioleSuffixes.some((rule) => rule.test(key)) && syllables.length >= 3) stress = syllables.length - 3;
    else {
      stress = syllables.length - 2;
      const ambiguous = ambiguousSuffixes.find(([rule]) => rule.test(key));
      if (ambiguous && syllables.length >= 2) doubts.push(`Accento stimato (${ambiguous[1]}).`);
      else if (syllables.length >= 3) doubts.push("Accento stimato sulla penultima sillaba.");
    }
  }
  if (/[kwyjx]/u.test(key) || /[^aeiouàèéìòóù'h]$/u.test(key) && key.length > 3 && !/(?:non|per|con|il|al|del|nel|col|sul|dal|in|un)$/u.test(key)) {
    doubts.push("Possibile parola straniera, tronca o di gergo: verifica la pronuncia.");
  }
  if (/[aeiouàèéìòóù][iu][aeiouàèéìòóù]|[iu][aeo]|[aeo][iu]/u.test(key) && source === "rule" && syllables.length >= 2) {
    if (!doubts.some((d) => d.includes("iato"))) doubts.push("Sequenza vocalica: dittongo assunto, possibile iato (dieresi).");
  }
  const fromEnd = syllables.length - 1 - stress;
  const ending: Ending = fromEnd <= 0 ? "tronca" : fromEnd === 1 ? "piana" : fromEnd === 2 ? "sdrucciola" : "bisdrucciola";
  const firstSound = phones[0];
  const lastSound = phones.at(-1);
  return {
    word: raw, key, phones, syllables, stress, stressSource: source, ending, doubts,
    clitic: clitics.has(key.replace(/'$/u, "")) || /'$/u.test(key),
    vowelInitial: Boolean(firstSound && (firstSound.vowel || (firstSound.p === "j" && key.startsWith("i")))),
    vowelFinal: Boolean(lastSound?.vowel),
  };
}

/** Sillabe scritte unite da un trattino: «can-zo-ne». */
export function hyphenate(word: string, options?: AnalyzeOptions) {
  return analyzeWord(word, options).syllables.map((s) => s.text).join("-");
}
