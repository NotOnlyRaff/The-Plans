import type { CypherPathStep, CypherTechnique } from "@the-plan/contracts/world-cypher";

/**
 * Sprint 07 · THE RHETORIC: encyclopedia of writing techniques and the initial learning path.
 * All examples are original, written for THE PLAN (no quotation of protected lyrics). Sources are bibliographic
 * references for further study, listed in docs/worlds/cypher/sprint-07-cypher-content-sources.md. Academic categories and rap
 * conventions are kept distinct: the `rap` field describes common practice, not a rule.
 */
const S = {
  mortara: "B. Mortara Garavelli, Manuale di retorica, Bompiani (1988 e successive edizioni)",
  treccani: "Enciclopedia Treccani, voci «figure retoriche», «metrica» (consultazione online)",
  beccaria: "G. L. Beccaria (a cura di), Dizionario di linguistica e di filologia, metrica, retorica, Einaudi",
  bradley: "A. Bradley, Book of Rhymes: The Poetics of Hip Hop, Basic Civitas (2009)",
  edwards: "P. Edwards, How to Rap: The Art and Science of the Hip-Hop MC, Chicago Review Press (2009)",
  menichetti: "A. Menichetti, Metrica italiana. Fondamenti metrici, prosodia, rima, Antenore (1993)",
  beltrami: "P. G. Beltrami, Gli strumenti della poesia, il Mulino",
  ohriner: "M. Ohriner, Flow: The Rhythmic Voice in Rap Music, Oxford University Press (2019)",
  adams: "K. Adams, «On the Metrical Techniques of Flow in Rap Music», Music Theory Online 15/5 (2009)",
};

type Ex = CypherTechnique["exercises"][number];
const open = (prompt: string): Ex => ({ prompt, open: true });
const check = (prompt: string, answer: string): Ex => ({ prompt, open: false, check: answer });

function t(slug: string, name: string, category: CypherTechnique["category"], fields: Omit<CypherTechnique, "slug" | "name" | "category" | "sources"> & { sources?: string[] }): CypherTechnique {
  return { slug, name, category, ...fields, sources: fields.sources ?? [S.mortara, S.treccani] };
}

export const techniques: CypherTechnique[] = [
  // ── Figure di significato ───────────────────────────────────────────────
  t("metafora", "Metafora", "significato", {
    definition: "Sostituisce un termine con un altro legato da una somiglianza, senza dichiarare il paragone.",
    howItWorks: "Due campi di significato si sovrappongono: il tratto comune resta implicito e lo ricostruisce chi ascolta.",
    purpose: "Condensa un'idea astratta in un'immagine concreta e la rende memorabile.",
    examples: ["«La mia stanza è un acquario: parlo e nessuno sente.»", "«Il lunedì è una salita senza ringhiera.»"],
    differences: "Rispetto alla similitudine manca il connettivo («come», «sembra»). Rispetto alla metonimia il legame è di somiglianza, non di contiguità.",
    pitfalls: "Metafore consumate (cuore di pietra) che non aggiungono nulla; metafore che si contraddicono nello stesso verso.",
    poetry: "Centrale nella lirica: spesso si estende per più versi (metafora continuata).",
    rap: "Base di molte punchline: la seconda lettura dell'immagine arriva sulla parola in rima.",
    exercises: [open("Scegli un'emozione e descrivila come un luogo, senza nominarla."), open("Trasforma «ho paura del futuro» in una metafora di quattro parole.")],
  }),
  t("similitudine", "Similitudine", "significato", {
    definition: "Paragone esplicito fra due elementi introdotto da un connettivo (come, simile a, sembra, pare).",
    howItWorks: "Dichiara il collegamento e lascia spazio alla precisione del secondo termine.",
    purpose: "Rende chiara un'immagine e ne controlla il tono.",
    examples: ["«Resto fermo come un semaforo rotto: tutti passano, nessuno si ferma.»"],
    differences: "È una metafora con il paragone dichiarato. Il rap la usa spesso come impalcatura della punchline.",
    pitfalls: "Paragoni ovvi (veloce come il vento); connettivo seguito da un'immagine debole.",
    poetry: "Frequente nella tradizione epica e lirica; nella poesia contemporanea spesso inattesa.",
    rap: "Struttura «X come Y» seguita da un dettaglio che ribalta il senso.",
    exercises: [open("Completa «Scrivo come…» con tre seconde parti sempre meno prevedibili."), check("In «parli come piove», qual è il connettivo?", "come")],
  }),
  t("allegoria", "Allegoria", "significato", {
    definition: "Racconto o immagine estesa che rimanda sistematicamente a un altro significato.",
    howItWorks: "Ogni elemento della scena corrisponde a un concetto: la corrispondenza dura per tutto il testo.",
    purpose: "Parlare di un tema complesso attraverso una storia.",
    examples: ["Una strofa su un condominio in cui ogni piano è una classe sociale."],
    differences: "La metafora è puntuale, l'allegoria è un sistema di corrispondenze.",
    pitfalls: "Corrispondenze forzate o spiegate troppo, che tolgono il piacere della scoperta.",
    poetry: "Tradizione medievale e dantesca.", rap: "Storytelling in cui il personaggio rappresenta un'idea.",
    exercises: [open("Racconta in otto righe una partita a scacchi che parli di una relazione.")],
  }),
  t("metonimia", "Metonimia", "significato", {
    definition: "Sostituisce un termine con un altro legato da contiguità: causa ed effetto, contenente e contenuto, autore e opera, materia e oggetto.",
    howItWorks: "Lo spostamento è logico, non di somiglianza.", purpose: "Concretezza e sintesi.",
    examples: ["«Ho bevuto un bicchiere» (contenitore per contenuto).", "«Vivo di penna» (strumento per attività)."],
    differences: "La sineddoche lavora su parte e tutto; la metafora sulla somiglianza.",
    pitfalls: "Usarla senza che il contesto la renda comprensibile.", poetry: "Frequente e spesso inavvertita.", rap: "Oggetti come simboli di status o di mestiere.",
    exercises: [open("Scrivi tre versi in cui un oggetto di lavoro sta per chi lo usa.")],
  }),
  t("sineddoche", "Sineddoche", "significato", {
    definition: "Indica la parte per il tutto, il tutto per la parte, il singolare per il plurale, la specie per il genere.",
    howItWorks: "Restringe o allarga l'estensione del termine.", purpose: "Mette a fuoco un dettaglio che vale per l'insieme.",
    examples: ["«Ho cento occhi addosso» (occhi per persone).", "«Un tetto per stanotte» (tetto per casa)."],
    differences: "È considerata da molti manuali una forma particolare di metonimia.", pitfalls: "Dettagli scelti a caso, senza valore espressivo.",
    poetry: "Classica: «vela» per nave.", rap: "Dettagli del corpo o dell'abbigliamento per indicare persone e gruppi.",
    exercises: [open("Descrivi una folla nominando solo parti del corpo.")],
  }),
  t("sinestesia", "Sinestesia", "significato", {
    definition: "Accosta parole appartenenti a sfere sensoriali diverse.", howItWorks: "Un senso viene descritto con il lessico di un altro.",
    purpose: "Rende una percezione intensa e personale.", examples: ["«Un silenzio ruvido.»", "«Una voce che sa di ferro.»"],
    differences: "Non è solo un aggettivo insolito: incrocia esplicitamente due sensi.", pitfalls: "Accumulo di sinestesie che confonde l'immagine.",
    poetry: "Simbolismo e Novecento.", rap: "Descrizione del suono di una base o di una voce.",
    exercises: [open("Descrivi un beat usando solo parole del tatto.")],
  }),
  t("personificazione", "Personificazione (prosopopea)", "significato", {
    definition: "Attribuisce caratteristiche, azioni o parola umane a cose, animali o concetti.", howItWorks: "Un soggetto inanimato agisce come una persona.",
    purpose: "Dare voce e volontà a ciò che non le ha.", examples: ["«La città mi guarda di traverso.»", "«Il tempo ha fretta e non mi aspetta.»"],
    differences: "La prosopopea in senso stretto fa parlare un assente o un oggetto.", pitfalls: "Personificazioni scontate (il vento sussurra).",
    poetry: "Frequentissima.", rap: "Storie raccontate dal punto di vista di un oggetto.",
    exercises: [open("Scrivi una strofa in prima persona dal punto di vista di un microfono.")],
  }),
  t("iperbole", "Iperbole", "significato", {
    definition: "Esagerazione per eccesso o per difetto oltre il verosimile.", howItWorks: "Dilata una misura fino all'impossibile.",
    purpose: "Enfasi, ironia, autocelebrazione.", examples: ["«Ho scritto così tanto che la penna chiede ferie.»"],
    differences: "La litote attenua, l'iperbole amplifica.", pitfalls: "Iperboli che non sorprendono più perché già sentite.",
    poetry: "Epica e lirica amorosa.", rap: "Tipica del vanto (boasting) e della battle.",
    exercises: [open("Esagera una piccola abitudine quotidiana in due righe.")],
  }),
  t("litote", "Litote", "significato", {
    definition: "Afferma un concetto negando il suo contrario.", howItWorks: "«Non è male» al posto di «è buono».",
    purpose: "Attenuazione, ironia, understatement.", examples: ["«Non sono proprio un santo.»"],
    differences: "Diversa dall'eufemismo, che sostituisce un termine sgradevole.", pitfalls: "Ambiguità se il tono non è chiaro.",
    poetry: "Registro colloquiale e ironico.", rap: "Understatement che rende più forte un vanto.",
    exercises: [check("Trasforma in litote: «sei intelligente».", "non sei stupido")],
  }),
  t("eufemismo", "Eufemismo", "significato", {
    definition: "Sostituisce un'espressione cruda con una più attenuata.", howItWorks: "Aggira la parola diretta.",
    purpose: "Pudore, ironia o tensione per ciò che non si nomina.", examples: ["«Se n'è andato» per «è morto»."],
    differences: "La litote nega il contrario; l'eufemismo sostituisce.", pitfalls: "Annacquare ciò che andrebbe detto chiaramente.",
    poetry: "Funerario, amoroso.", rap: "Spesso usato in modo ironico, o rovesciato per smascherare un tabù.",
    exercises: [open("Riscrivi un verso crudo con un eufemismo che lasci intuire la crudezza.")],
  }),
  t("ironia", "Ironia", "significato", {
    definition: "Dire qualcosa intendendo il contrario o qualcosa di diverso, contando sul contesto.", howItWorks: "Il segnale è nel tono, nel contesto o nella contraddizione.",
    purpose: "Critica, distanza, umorismo.", examples: ["«Che bella giornata» detto sotto la grandine."],
    differences: "Il sarcasmo è ironia aggressiva, rivolta a qualcuno.", pitfalls: "Non può essere attribuita automaticamente: dipende dall'intenzione.",
    poetry: "Satira, poesia civile.", rap: "Diss e critica sociale.", exercises: [open("Scrivi una strofa che elogi qualcosa che in realtà critichi.")],
  }),
  t("sarcasmo", "Sarcasmo", "significato", {
    definition: "Ironia amara e pungente, spesso rivolta a una persona.", howItWorks: "L'elogio apparente è un attacco.", purpose: "Colpire, deridere.",
    examples: ["«Complimenti, hai inventato la ruota: peccato fosse quadrata.»"], differences: "Più aggressivo e diretto dell'ironia.",
    pitfalls: "Scivolare nell'insulto senza costruzione.", poetry: "Satira.", rap: "Battle e dissing.",
    exercises: [open("Scrivi una battuta sarcastica senza parolacce.")],
  }),
  t("ossimoro", "Ossimoro", "significato", {
    definition: "Accosta nella stessa espressione due termini di senso opposto.", howItWorks: "Contraddizione stretta, di solito nome + aggettivo.",
    purpose: "Esprimere una condizione ambivalente.", examples: ["«Un rumore muto.»", "«Una pace in guerra.»"],
    differences: "L'antitesi oppone concetti in parti diverse della frase; l'ossimoro li fonde.", pitfalls: "Ossimori già celebri e logori.",
    poetry: "Petrarchismo, Novecento.", rap: "Ritratti di contraddizioni interiori.", exercises: [open("Inventa cinque ossimori sulla notte in città.")],
  }),
  t("antitesi", "Antitesi", "significato", {
    definition: "Contrappone due concetti di significato opposto in posizioni parallele.", howItWorks: "Spesso con struttura simmetrica.",
    purpose: "Mettere in rilievo un contrasto.", examples: ["«Fuori sorrido, dentro faccio i conti.»"],
    differences: "Diversa dall'ossimoro (fusione) e dal chiasmo (incrocio).", pitfalls: "Opposizioni banali (bianco/nero).",
    poetry: "Petrarca, Barocco.", rap: "Prima/dopo, strada/palco, io/loro.", exercises: [open("Costruisci quattro righe basate su un unico contrasto.")],
  }),
  t("paradosso", "Paradosso", "significato", {
    definition: "Affermazione in apparenza assurda che rivela un senso più profondo.", howItWorks: "Sfida l'opinione comune.",
    purpose: "Provocare riflessione.", examples: ["«Ho dovuto perdermi per sapere la strada.»"],
    differences: "L'ossimoro è una figura di parola; il paradosso è un'affermazione intera.", pitfalls: "Paradossi vuoti, solo sonori.",
    poetry: "Mistica, aforisma.", rap: "Frasi che chiudono una strofa con un ribaltamento.", exercises: [open("Scrivi un paradosso sul successo.")],
  }),
  t("simbolo", "Simbolo", "significato", {
    definition: "Oggetto o immagine che rappresenta un concetto per convenzione o per costruzione interna al testo.", howItWorks: "Torna più volte e si carica di senso.",
    purpose: "Dare unità e profondità a un testo.", examples: ["Una chiave che compare in ogni strofa e cambia significato."],
    differences: "L'allegoria è un sistema; il simbolo è un nucleo.", pitfalls: "Simboli spiegati esplicitamente.",
    poetry: "Simbolismo.", rap: "Oggetti ricorrenti in un album concept.", exercises: [open("Sviluppa una strofa attorno a un unico simbolo.")],
  }),
  // ── Figure di struttura ─────────────────────────────────────────────────
  t("anafora", "Anafora", "struttura", {
    definition: "Ripetizione di una o più parole all'inizio di versi o frasi successive.", howItWorks: "Crea una scansione regolare e cumulativa.",
    purpose: "Insistenza, crescita emotiva, ritmo.", examples: ["«Scrivo per chi non parla, / scrivo per chi non resta, / scrivo per chi ha smesso.»"],
    differences: "L'epifora ripete alla fine.", pitfalls: "Ripetizione senza variazione nella seconda parte del verso.",
    poetry: "Preghiera, poesia civile.", rap: "Frequentissima nei ritornelli e nelle strofe in crescendo.",
    exercises: [open("Scrivi sei righe che inizino tutte con «Ricordo».")],
  }),
  t("epifora", "Epifora", "struttura", {
    definition: "Ripetizione di una o più parole alla fine di versi o frasi successive.", howItWorks: "La chiusura identica diventa un ritornello interno.",
    purpose: "Enfasi, ossessione.", examples: ["«Ho dato tutto e non basta, / ho chiesto scusa e non basta.»"],
    differences: "È il contrario dell'anafora; produce rime identiche.", pitfalls: "Usarla per evitare di cercare una rima.",
    poetry: "Lirica e retorica oratoria.", rap: "Hook costruiti sulla stessa parola finale.", exercises: [open("Scrivi quattro righe che finiscano con «adesso».")],
  }),
  t("anadiplosi", "Anadiplosi", "struttura", {
    definition: "Ripetizione dell'ultima parola di un verso all'inizio del successivo.", howItWorks: "Concatena i versi.",
    purpose: "Continuità, progressione.", examples: ["«Cerco una porta, / porta che non trovo.»"],
    differences: "Una catena di anadiplosi è detta climax in alcuni manuali (gradatio).", pitfalls: "Meccanicità.",
    poetry: "Poesia popolare.", rap: "Passaggi di flow fra due barre.", exercises: [open("Scrivi una catena di quattro righe con anadiplosi.")],
  }),
  t("chiasmo", "Chiasmo", "struttura", {
    definition: "Disposizione incrociata (ABBA) di elementi corrispondenti.", howItWorks: "Il secondo membro rovescia l'ordine del primo.",
    purpose: "Equilibrio e sorpresa.", examples: ["«Vivo per scrivere, scrivo per vivere.»"],
    differences: "Il parallelismo mantiene lo stesso ordine.", pitfalls: "Riconoscerlo richiede interpretazione: il sistema non lo segnala in automatico.",
    poetry: "Classico.", rap: "Punchline a specchio.", exercises: [open("Costruisci un chiasmo con «notte» e «giorno».")],
  }),
  t("parallelismo", "Parallelismo", "struttura", {
    definition: "Ripetizione della stessa struttura sintattica in frasi successive.", howItWorks: "Stesso schema, parole diverse.",
    purpose: "Ritmo e confronto.", examples: ["«Loro corrono per arrivare, noi corriamo per non cadere.»"], differences: "Il chiasmo incrocia.",
    pitfalls: "Monotonia se la struttura non varia mai.", poetry: "Salmi, poesia civile.", rap: "Barre gemelle.",
    exercises: [open("Scrivi due frasi parallele con soggetti opposti.")],
  }),
  t("enumerazione", "Enumerazione", "struttura", {
    definition: "Elenco di parole o frasi coordinate.", howItWorks: "Accumulo per asindeto o polisindeto.", purpose: "Abbondanza, caos, precisione.",
    examples: ["«Chiavi, scontrini, promesse, una foto storta.»"], differences: "Il climax ordina gli elementi per intensità.",
    pitfalls: "Elenchi senza criterio.", poetry: "Catalogo.", rap: "Liste di immagini a ritmo serrato.", exercises: [open("Elenca sei oggetti di una stanza che raccontino chi ci vive.")],
  }),
  t("climax", "Climax e anticlimax", "struttura", {
    definition: "Successione di termini in intensità crescente (climax) o decrescente (anticlimax).", howItWorks: "Ogni elemento supera o riduce il precedente.",
    purpose: "Tensione, oppure ironia nel calo finale.", examples: ["«Ti ho cercato, chiamato, implorato.»", "«Volevo il mondo, poi la città, alla fine un posto per sedermi.»"],
    differences: "L'enumerazione non ha un ordine di intensità.", pitfalls: "Gradini che non crescono davvero.",
    poetry: "Oratoria.", rap: "Costruzione verso la punchline.", exercises: [open("Scrivi un climax in tre verbi e un anticlimax in tre luoghi.")],
  }),
  t("asindeto", "Asindeto e polisindeto", "struttura", {
    definition: "Coordinazione senza congiunzioni (asindeto) o con congiunzioni ripetute (polisindeto).", howItWorks: "Varia la velocità della frase.",
    purpose: "Rapidità o accumulo insistito.", examples: ["«Entro, guardo, esco.»", "«E corro e cado e rido e ricomincio.»"],
    differences: "Agiscono sul ritmo più che sul significato.", pitfalls: "Polisindeto involontario.", poetry: "Ritmo del verso.", rap: "Cambio di velocità del flow.",
    exercises: [open("Riscrivi la stessa azione prima in asindeto, poi in polisindeto.")],
  }),
  t("ellissi", "Ellissi", "struttura", {
    definition: "Omissione di uno o più elementi ricavabili dal contesto.", howItWorks: "La frase resta incompleta ma comprensibile.",
    purpose: "Velocità, tensione, sottinteso.", examples: ["«Io la penna, tu il silenzio.»"], differences: "Diversa dalla reticenza, che interrompe un discorso.",
    pitfalls: "Omissioni che rendono il verso incomprensibile.", poetry: "Ermetismo.", rap: "Barre compresse sul tempo.", exercises: [open("Togli tutti i verbi da una strofa mantenendone il senso.")],
  }),
  t("anastrofe", "Anastrofe e iperbato", "struttura", {
    definition: "Inversione dell'ordine abituale delle parole (anastrofe) o separazione di parole legate sintatticamente (iperbato).", howItWorks: "Altera la sintassi per mettere in rilievo o per esigenze di metro.",
    purpose: "Rilievo, solennità, rima.", examples: ["«Di sogni pieno ho il quaderno.»"], differences: "L'anastrofe inverte parole vicine, l'iperbato le separa.",
    pitfalls: "Inversioni solo per far tornare la rima, che suonano artificiali.", poetry: "Lingua poetica tradizionale.", rap: "Da usare con misura: il parlato le rende evidenti.",
    exercises: [open("Riscrivi un verso con un'inversione che metta in rilievo la parola chiave.")],
  }),
  // ── Figure di suono ─────────────────────────────────────────────────────
  t("allitterazione", "Allitterazione", "suono", {
    definition: "Ripetizione di suoni (spesso consonanti) all'inizio o all'interno di parole vicine.", howItWorks: "L'orecchio collega le parole per il suono.",
    purpose: "Musicalità, insistenza, onomatopea.", examples: ["«Batte la base, brucia il basso.»"], differences: "L'assonanza riguarda le vocali dopo l'accento.",
    pitfalls: "Scioglilingua che compromettono la dizione.", poetry: "Pascoli, poesia sonora.", rap: "Strumento tecnico tipico del flow serrato.",
    exercises: [open("Scrivi una riga con almeno quattro parole che iniziano con /r/."), check("Quale suono si ripete in «tremano i tetti tra i tuoni»?", "t")],
  }),
  t("assonanza", "Assonanza", "suono", {
    definition: "Identità delle vocali dalla vocale tonica alla fine di due parole, con consonanti diverse.", howItWorks: "«notte / sole»: o-e dopo l'accento.",
    purpose: "Rima morbida, più libera della rima perfetta.", examples: ["«Resto sveglio fino a sera / con la luna che mi aspetta.»"],
    differences: "La consonanza conserva le consonanti; la rima perfetta tutto.", pitfalls: "Credere che l'ortografia basti: conta la vocale tonica.",
    poetry: "Poesia delle origini e popolare.", rap: "Base delle rime multisillabiche (si ripetono le vocali di più sillabe).",
    exercises: [open("Trova cinque parole in assonanza con «parola» (a-o-a)."), check("«Mare» e «pane» sono in rima perfetta o in assonanza?", "assonanza")],
    sources: [S.menichetti, S.beltrami, S.bradley],
  }),
  t("consonanza", "Consonanza", "suono", {
    definition: "Identità delle consonanti dopo la vocale tonica, con vocali diverse.", howItWorks: "«vento / vanto».",
    purpose: "Eco sonora sottile.", examples: ["«Perdo il conto, perdo il canto.»"], differences: "Opposta all'assonanza.",
    pitfalls: "Poco percepibile se le parole sono lontane.", poetry: "Novecento.", rap: "Rime approssimative.", exercises: [open("Scrivi due righe che finiscano in consonanza.")],
    sources: [S.menichetti, S.beltrami],
  }),
  t("onomatopea", "Onomatopea", "suono", {
    definition: "Parola che imita un suono o un rumore.", howItWorks: "Il significante riproduce il referente.", purpose: "Concretezza acustica.",
    examples: ["«Tic tac sul polso, bum bum nel petto.»"], differences: "L'allitterazione può avere effetto onomatopeico senza esserlo.",
    pitfalls: "Infantilismo se usata a caso.", poetry: "Futurismo, Pascoli.", rap: "Ad-lib e richiami sonori.", exercises: [open("Descrivi una strada di notte usando tre onomatopee.")],
  }),
  t("paronomasia", "Paronomasia", "suono", {
    definition: "Accostamento di parole di suono simile e significato diverso.", howItWorks: "Gioco fra parole quasi omofone.",
    purpose: "Sorpresa, gioco di parole.", examples: ["«Chi scrive salva, chi salva scrive.»", "«Più rime, meno rimpianti.»"],
    differences: "È la base di molti giochi di parole e doppi sensi.", pitfalls: "Calembour fine a sé stesso.", poetry: "Barocco.", rap: "Wordplay e punchline.",
    exercises: [open("Accosta «sogno» e «segno» in una riga che abbia senso.")],
  }),
  // ── Rap e scrittura ────────────────────────────────────────────────────
  t("rima-multisillabica", "Rima multisillabica", "rap", {
    definition: "Corrispondenza sonora estesa a più sillabe, spesso basata sulle vocali (assonanza) di più parole.", howItWorks: "Le vocali delle ultime tre o quattro sillabe coincidono anche fra parole diverse: «luce nel cuore spento» / «voce nel buio del vento».",
    purpose: "Densità sonora, virtuosismo, coesione del flow.", examples: ["«Porto la luce nel cuore spento / sento la voce nel buio del vento.»"],
    differences: "La rima tradizionale italiana parte dalla vocale tonica; la multisillabica ne estende la portata all'indietro.",
    pitfalls: "Sacrificare il significato per la quantità di sillabe in rima. La densità non è una misura di qualità.",
    poetry: "Rara nella metrica classica.", rap: "Tecnica documentata e studiata (Bradley, Edwards): viene spesso pronunciata piegando la dizione.",
    exercises: [open("Scrivi due righe le cui ultime quattro sillabe abbiano le stesse vocali."), open("Prendi una tua riga e cerca tre chiusure multisillabiche alternative.")],
    sources: [S.bradley, S.edwards],
  }),
  t("rima-interna", "Rima interna", "rap", {
    definition: "Rima fra parole all'interno dei versi, non solo alla fine.", howItWorks: "Crea punti di rima nel mezzo della barra.",
    purpose: "Densità ritmica e struttura interna.", examples: ["«Batto il tempo nel vento, mento poco e sento molto.»"],
    differences: "La rimalmezzo tradizionale lega la fine di un verso con il mezzo del successivo.", pitfalls: "Saturazione: troppe rime tolgono rilievo alla chiusura.",
    poetry: "Rimalmezzo nella ballata.", rap: "Elemento tipico dei flow tecnici.", exercises: [open("Inserisci due rime interne in una riga che già rima alla fine.")],
    sources: [S.bradley, S.menichetti],
  }),
  t("punchline", "Punchline", "rap", {
    definition: "Chiusura di una barra o di un passaggio che produce un effetto (sorpresa, ribaltamento, doppio senso).", howItWorks: "Preparazione + colpo: la seconda parte rilegge la prima.",
    purpose: "Memorabilità.", examples: ["«Mi dicono di volare basso: tranquilli, non ho mai avuto le ali, ho le scale.»"],
    differences: "È una convenzione della cultura rap, non una figura retorica accademica: spesso usa metafora, paronomasia o antitesi.",
    pitfalls: "Il sistema non valuta l'efficacia di una punchline: dipende dal pubblico e dal contesto.", poetry: "Corrisponde in parte all'aprosdoketon (finale inatteso).",
    rap: "Centrale nella battle e nel lyricism.", exercises: [open("Scrivi una preparazione e tre possibili chiusure diverse."), open("Costruisci una punchline basata su un doppio senso.")],
    sources: [S.edwards, S.bradley],
  }),
  t("doppio-senso", "Doppio senso e wordplay", "rap", {
    definition: "Parola o frase che ammette due letture contemporanee, entrambe rilevanti.", howItWorks: "Polisemia, omonimia, scomposizione di parole, contesto.",
    purpose: "Densità di significato, gioco, intesa con chi ascolta.", examples: ["«Ho perso la linea: al telefono e allo specchio.»"],
    differences: "L'ambiguità intenzionale è voluta; quella involontaria è un difetto.", pitfalls: "Spiegare la battuta subito dopo; doppi sensi che nessuno coglie.",
    poetry: "Equivoco, bisticcio.", rap: "Wordplay tecnico.", exercises: [open("Trova una parola con due significati e scrivi una riga che li attivi entrambi.")],
    sources: [S.edwards, S.mortara],
  }),
  t("callback", "Callback e richiami", "rap", {
    definition: "Ripresa, a distanza, di un'immagine o di una frase già usata nel testo (o in un'opera precedente).", howItWorks: "Il secondo uso cambia senso grazie al contesto accumulato.",
    purpose: "Coesione, sorpresa, arco narrativo.", examples: ["La «porta» chiusa della prima strofa torna aperta nell'ultima."],
    differences: "L'intertestualità richiama altri testi; il callback richiama il proprio.", pitfalls: "Richiami troppo lontani o troppo spiegati.",
    poetry: "Ripresa, ritornello.", rap: "Collegamenti fra strofe e fra brani di un album.", exercises: [open("Scegli un'immagine della prima riga e riprendila trasformata nell'ultima.")],
    sources: [S.bradley],
  }),
  t("intertestualita", "Intertestualità", "stile", {
    definition: "Riferimento a un altro testo (citazione, allusione, parodia).", howItWorks: "Chi riconosce il riferimento ottiene un secondo livello di senso.",
    purpose: "Dialogo con la tradizione, omaggio, critica.", examples: ["Riprendere la struttura di una poesia scolastica per parlare di periferia."],
    differences: "Il campionamento (sampling) è l'equivalente musicale.", pitfalls: "Citazioni integrali di testi protetti; riferimenti incomprensibili.",
    poetry: "Centone, parodia.", rap: "Interpolazioni e riferimenti.", exercises: [open("Scrivi due righe che alludano a un proverbio senza citarlo.")],
  }),
  t("immaginario", "Immaginario e campo semantico", "stile", {
    definition: "L'insieme delle immagini e delle parole ricorrenti che danno identità a un testo o a un autore.", howItWorks: "Le parole appartengono a pochi campi coerenti.",
    purpose: "Riconoscibilità, atmosfera.", examples: ["Un testo costruito solo con lessico marino per parlare di una crisi."], differences: "Il simbolo è un singolo nucleo.",
    pitfalls: "Mescolare campi in modo incoerente senza scelta.", poetry: "Codici lirici.", rap: "Identità artistica, estetica di un album.",
    exercises: [open("Scegli un campo semantico e scrivi otto righe senza uscirne.")],
  }),
  // ── Metrica ────────────────────────────────────────────────────────────
  t("sillabe-metriche", "Sillabe metriche, sinalefe e dialefe", "metrica", {
    definition: "Nel verso italiano si contano le sillabe fino all'ultima tonica più una; vocali a contatto fra parole si fondono di norma (sinalefe) o restano separate (dialefe).",
    howItWorks: "«Nel mez-zo del cam-min di no-stra vi-ta» = 11. Dentro la parola, sineresi e dieresi uniscono o separano vocali vicine.",
    purpose: "Riconoscere e costruire versi misurati.", examples: ["«mi ri-tro-vai per u-na sel-va o-scu-ra»: «una» e «selva oscura» con sinalefe."],
    differences: "Sillabazione linguistica (parola isolata) ≠ metrica (verso) ≠ interpretata (come la dici) ≠ distribuzione su una base (flow).",
    pitfalls: "Applicare il conteggio metrico al rap come una regola: una barra non coincide con un verso.", poetry: "Fondamento della metrica italiana.", rap: "Utile come consapevolezza, non come vincolo.",
    exercises: [check("Quante sillabe metriche ha «Nel mezzo del cammin di nostra vita»?", "11"), open("Scrivi un settenario e verificalo con l'analisi.")],
    sources: [S.menichetti, S.beltrami, S.treccani],
  }),
  t("versi", "Versi italiani: settenario, ottonario, endecasillabo", "metrica", {
    definition: "Il nome del verso dipende dalla posizione dell'ultimo accento: endecasillabo (accento sulla 10ª), settenario (6ª), ottonario (7ª).",
    howItWorks: "Un verso tronco o sdrucciolo conserva il nome del piano corrispondente.", purpose: "Riconoscere la tradizione e giocarci.",
    examples: ["Endecasillabo a maiore: accenti di 6ª e 10ª; a minore: 4ª e 10ª (o 4ª, 8ª, 10ª)."],
    differences: "Il verso libero non segue un numero fisso.", pitfalls: "Contare le sillabe grafiche invece di quelle metriche.",
    poetry: "Canone italiano.", rap: "Il flow segue la base, non il metro: ma molti versi rap cadono naturalmente su misure tradizionali.",
    exercises: [open("Scrivi quattro endecasillabi su una giornata qualunque.")], sources: [S.menichetti, S.beltrami],
  }),
  t("schemi-rima", "Schemi di rima", "metrica", {
    definition: "Disposizione delle rime fra i versi: baciata (AABB), alternata (ABAB), incrociata (ABBA), incatenata (ABA BCB), libera.",
    howItWorks: "Si assegna una lettera a ogni rima finale.", purpose: "Struttura e aspettativa.", examples: ["AABB è lo schema più frequente nelle barre rap."],
    differences: "Le rime interne e multisillabiche non compaiono nello schema tradizionale.", pitfalls: "Forzare tutto il testo in uno schema fisso.",
    poetry: "Sonetto, terzina dantesca, ottava.", rap: "Coppie baciate con variazioni e catene di rime.",
    exercises: [open("Riscrivi una tua strofa AABB in ABAB.")], sources: [S.menichetti, S.bradley],
  }),
  t("enjambement", "Enjambement", "metrica", {
    definition: "La frase continua oltre la fine del verso, separando parole sintatticamente legate.", howItWorks: "La pausa del verso e quella della sintassi non coincidono.",
    purpose: "Tensione, sospensione, sorpresa.", examples: ["«Ho tenuto le mani / in tasca per anni.»"], differences: "Nel rap l'equivalente è la frase che scavalca la battuta.",
    pitfalls: "Spezzature casuali.", poetry: "Leopardi, Novecento.", rap: "Frasi che attraversano più barre.", exercises: [open("Scrivi quattro versi in cui ogni frase finisca a metà del verso successivo.")],
    sources: [S.beltrami],
  }),
  // ── Flow ───────────────────────────────────────────────────────────────
  t("flow-griglia", "Flow e griglia ritmica", "rap", {
    definition: "Il modo in cui le sillabe si distribuiscono sulla pulsazione della base: posizione, durata, accenti, pause.",
    howItWorks: "Una battuta in 4/4 si rappresenta spesso con 16 suddivisioni (sedicesimi); le terzine usano 12 posizioni per battuta.",
    purpose: "Rendere visibile e modificabile il ritmo di un testo.", examples: ["Entrare in anticipo sulla battuta, lasciare vuoto il primo movimento, raddoppiare la velocità (double time)."],
    differences: "Il flow non coincide con le sillabe al secondo, né con la precisione metronomica.", pitfalls: "Credere che un flow «denso» sia automaticamente migliore.",
    poetry: "Prosodia della lettura ad alta voce.", rap: "Studiato con griglie di sedicesimi da Adams e Ohriner.",
    exercises: [open("Disponi una riga su una battuta lasciando vuoto il primo movimento."), open("Crea due interpretazioni dello stesso verso: una in sedicesimi, una in terzine.")],
    sources: [S.adams, S.ohriner, S.edwards],
  }),
  t("pocket", "Pocket, accenti e pause", "rap", {
    definition: "La sensazione di stare «dentro» la base: rapporto fra accenti della voce, accenti musicali e respiro.", howItWorks: "Gli accenti delle parole possono coincidere o contrastare con il rullante e la cassa.",
    purpose: "Groove e intenzione espressiva.", examples: ["Mettere la parola chiave sul rullante del secondo movimento."],
    differences: "Accento tonico (della parola) ≠ accento musicale (della base) ≠ accento interpretativo (della voce).", pitfalls: "Non misurabile in automatico: si annota.",
    poetry: "Ritmo della lettura.", rap: "Tecnica di delivery.", exercises: [open("Segna sulla griglia quali sillabe vuoi far coincidere con il rullante.")],
    sources: [S.ohriner, S.edwards],
  }),
  t("storytelling", "Storytelling e punto di vista", "narrativa", {
    definition: "Costruzione di una storia nel testo: personaggi, luogo, conflitto, svolta, punto di vista.", howItWorks: "Prima o terza persona, ordine cronologico o salti temporali, dettagli sensoriali.",
    purpose: "Coinvolgere attraverso un racconto.", examples: ["Raccontare la stessa sera da due punti di vista in due strofe."],
    differences: "Non serve una formula universale: il racconto può essere frammentario.", pitfalls: "Spiegare invece di mostrare.",
    poetry: "Poesia narrativa, ballata.", rap: "Storytelling rap.", exercises: [open("Racconta una storia in otto barre: situazione, svolta, chiusura."), open("Riscrivi una tua strofa in terza persona.")],
    sources: [S.bradley, S.edwards],
  }),
  t("descrivere-senza-nominare", "Descrivere senza nominare", "narrativa", {
    definition: "Rendere un oggetto, un'emozione o una persona attraverso dettagli, senza usarne il nome.", howItWorks: "Dettagli sensoriali e azioni al posto delle etichette.",
    purpose: "Precisione e immagini personali.", examples: ["Parlare della tristezza descrivendo una tazza lasciata a metà."],
    differences: "È un esercizio di scrittura creativa, non una figura retorica.", pitfalls: "Indovinelli troppo oscuri.", poetry: "Correlativo oggettivo.", rap: "Immagini concrete.",
    exercises: [open("Descrivi la gelosia senza usare la parola e senza nominare persone.")], sources: [S.beccaria],
  }),
  t("registri", "Registri linguistici", "stile", {
    definition: "Varietà della lingua secondo la situazione: aulico, letterario, standard, colloquiale, gergale, dialettale.", howItWorks: "Lessico, sintassi e pronuncia cambiano con il registro.",
    purpose: "Caratterizzare voce e personaggi, creare contrasti.", examples: ["Lo stesso concetto in registro aulico e in slang."],
    differences: "Errore linguistico ≠ scelta stilistica: lo slang voluto è una scelta.", pitfalls: "Cambi di registro involontari.",
    poetry: "Plurilinguismo.", rap: "Code-switching, dialetto, slang.", exercises: [open("Riscrivi un verso in tre registri diversi.")], sources: [S.beccaria],
  }),
];

export const learningPath: CypherPathStep[] = [
  { slug: "fondamenti", order: 1, title: "Fondamenti linguistici", summary: "Sillabe, accento tonico, parole piane, tronche e sdrucciole: la base per tutto il resto.", techniques: ["sillabe-metriche", "registri"], practice: ["Analizza una tua strofa nel Workshop e correggi gli accenti stimati."] },
  { slug: "rime", order: 2, title: "Rime", summary: "Dalla vocale tonica in poi: rima perfetta, ricca, assonanza, consonanza, rime approssimative.", techniques: ["assonanza", "consonanza", "rima-interna"], practice: ["Rhyme Explorer: crea una famiglia di rime per una parola che usi spesso."] },
  { slug: "metrica", order: 3, title: "Metrica", summary: "Sillabe metriche, sinalefe, versi italiani, schemi di rima, enjambement.", techniques: ["versi", "schemi-rima", "enjambement"], practice: ["Scrivi una quartina in endecasillabi e controlla l'analisi."] },
  { slug: "lessico", order: 4, title: "Lessico", summary: "Ampliare il vocabolario con il Lessico personale e il ripasso di THE ACADEMY.", techniques: ["registri", "immaginario"], practice: ["Aggiungi cinque parole nuove con significato ed esempi originali."] },
  { slug: "retorica", order: 5, title: "Retorica", summary: "Figure di significato, di struttura e di suono, con esempi ed esercizi.", techniques: ["metafora", "similitudine", "anafora", "allitterazione", "chiasmo"], practice: ["Svolgi un esercizio aperto per ciascuna figura."] },
  { slug: "scrittura", order: 6, title: "Scrittura creativa", summary: "Raccolta delle idee, associazione libera, prima stesura, revisione.", techniques: ["descrivere-senza-nominare", "simbolo"], practice: ["Idea Bank: salva dieci frammenti in una settimana e usane uno."] },
  { slug: "storytelling", order: 7, title: "Storytelling", summary: "Punto di vista, struttura temporale, personaggi, conflitto.", techniques: ["storytelling", "allegoria", "callback"], practice: ["Racconta una storia in otto barre."] },
  { slug: "flow", order: 8, title: "Flow", summary: "Distribuzione delle sillabe sulla griglia, accenti, pause, terzine, double time.", techniques: ["flow-griglia", "pocket", "rima-multisillabica"], practice: ["Crea due interpretazioni dello stesso testo nella Flow Grid."] },
  { slug: "freestyle", order: 9, title: "Freestyle", summary: "Associazioni, catene di rime, cambi di tema, vincoli.", techniques: ["rima-interna", "punchline"], practice: ["Una sessione Random Words al giorno per una settimana, con note."] },
  { slug: "performance", order: 10, title: "Performance", summary: "Respiro, dizione, registrazione, riascolto consapevole.", techniques: ["pocket"], practice: ["Registra due take della stessa strofa e annota le differenze."] },
  { slug: "revisione", order: 11, title: "Revisione artistica", summary: "Ridurre, riorganizzare, cercare la precisione; confrontare le versioni.", techniques: ["ellissi", "registri"], practice: ["Confronta due versioni di un testo e annota cosa hai cambiato e perché."] },
  { slug: "progetto", order: 12, title: "Progetto finale", summary: "Un progetto artistico canonico con testi, take, idee e traguardi.", techniques: ["immaginario", "callback"], practice: ["Crea un progetto in THE ARTIST e collega almeno tre testi."] },
];

export const freestyleModes = [
  { id: "free", name: "Free Cypher", description: "Improvvisazione libera, con o senza base e timer." },
  { id: "random-words", name: "Random Words", description: "Parole mostrate a intervalli regolari da integrare nelle barre." },
  { id: "rhyme-chains", name: "Rhyme Chains", description: "Catene di parole della stessa famiglia di rima." },
  { id: "theme", name: "Theme Challenge", description: "Un tema per tutta la sessione." },
  { id: "storytelling", name: "Storytelling", description: "Elementi di una storia (personaggio, luogo, svolta) proposti in sequenza." },
  { id: "topic-switch", name: "Topic Switch", description: "Il tema cambia a ogni intervallo." },
  { id: "association", name: "Semantic Association", description: "Coppie di parole di campi diversi da collegare." },
  { id: "punchline", name: "Punchline Workshop", description: "Una preparazione proposta, la chiusura è tua." },
  { id: "restricted", name: "Restricted Vocabulary", description: "Vincoli lessicali scelti (parole vietate o obbligatorie)." },
  { id: "flow", name: "Flow Challenge", description: "Indicazioni ritmiche a intervalli: entra in anticipo, pausa, double time, terzine." },
] as const;

export const themes = [
  "la prima volta che hai scritto", "una città di notte", "un oggetto che hai perso", "il rumore del silenzio", "una porta chiusa", "il tempo che manca",
  "chi eri cinque anni fa", "un treno in ritardo", "una promessa", "la pioggia sul vetro", "un nemico immaginario", "la fame", "un sogno ricorrente",
  "lo specchio", "il quartiere", "una lettera mai spedita", "il primo palco", "il denaro", "la famiglia", "una vittoria piccola",
];

export const flowCues = ["entra in anticipo", "lascia una pausa di un movimento", "double time per due battute", "half time", "terzine", "accento sul rullante", "frase che scavalca la battuta", "rallenta e scandisci"];

export function technique(slug: string) {
  return techniques.find((entry) => entry.slug === slug) ?? null;
}
