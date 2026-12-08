/**
 * THE CYPHER · corpus lessicale di base.
 *
 * Elenco originale compilato per questo progetto (nessuna copia di dizionari o rimari protetti), organizzato per campo
 * semantico e categoria grammaticale. Convenzione: l'accento grafico interno indica la sillaba tonica quando non è la
 * penultima o quando c'è uno iato su i/u (tàvolo, poesìa); i monosillabi e le parole piane non lo riportano.
 * È volutamente limitato (1.055 voci, circa 920 parole distinte: alcune compaiono in più campi): il Rhyme Explorer lo dichiara e lo estende con il Lessico personale.
 * Caricato solo dagli strumenti che lo usano (chunk separato).
 */
export type PartOfSpeech = "nome" | "verbo" | "aggettivo" | "avverbio";

export interface CorpusGroup { field: string; pos: PartOfSpeech; words: string }

export const fields = [
  "corpo", "emozioni", "città", "natura", "tempo", "notte", "musica", "parola", "viaggio", "lotta", "denaro", "famiglia",
  "sogno", "luce", "acqua", "fuoco", "casa", "strada", "mente", "società", "spazio", "colore", "animali", "oggetti",
] as const;

export const corpus: CorpusGroup[] = [
  { field: "corpo", pos: "nome", words: "mano mani cuore occhi occhio bocca labbra pelle sangue ossa voce gola petto spalle schiena testa fronte viso volto denti lingua respiro fiato passo piedi gambe braccia pugno dita unghie capelli ciglia lacrime sudore battito vene nervi muscoli polmoni stomaco orecchio nuca cicatrice ferita sorriso sguardo palpebre tempia ginocchio caviglia polso fianco" },
  { field: "corpo", pos: "verbo", words: "respirare guardare toccare stringere sentire ascoltare tremare sudare sanguinare ridere piangere urlare sussurrare camminare correre saltare cadere rialzarsi colpire abbracciare baciare mordere masticare inghiottire" },
  { field: "emozioni", pos: "nome", words: "amore odio rabbia paura gioia dolore ansia speranza rimpianto rimorso orgoglio vergogna invidia gelosìa nostalgìa malinconìa tristezza felicità serenità calma tensione fame sete desiderio passione fiducia dubbio coraggio fede vuoto noia stupore sollievo tenerezza rancore pazienza solitùdine gratitùdine euforìa angoscia panico delusione illusione emozione sensazione istinto" },
  { field: "emozioni", pos: "aggettivo", words: "felice triste stanco forte debole fragile fiero calmo nervoso ansioso sereno arrabbiato perso confuso deciso libero solo vivo vero falso sincero onesto tenero duro freddo caldo dolce amaro sporco pulito puro stupido timido sicuro insicuro innamorato geloso" },
  { field: "emozioni", pos: "verbo", words: "amare odiare temere sperare credere sognare soffrire gioire sentirsi perdonare dimenticare ricordare rimpiangere desiderare tradire fidarsi illudersi arrendersi resistere sorridere sfogarsi calmarsi" },
  { field: "città", pos: "nome", words: "città quartiere periferìa centro palazzo piazza muro muri vicolo cemento asfalto semaforo lampione insegna vetrina metro stazione binario treno tram autobus fermata incrocio ponte cantiere grattacielo terrazza tetto scala ascensore cortile marciapiede parcheggio traffico clacson sirena graffito murale cartellone negozio mercato bar locale club palestra scuola ufficio fabbrica" },
  { field: "natura", pos: "nome", words: "mare cielo terra vento pioggia neve sole luna stelle nuvole tempesta fulmine tuono nebbia brezza onda onde sabbia roccia montagna collina valle bosco foresta albero radici foglie rami fiore fiori rosa spine erba prato campo fiume lago sorgente deserto isola orizzonte alba tramonto aurora seme frutto polvere cenere terra" },
  { field: "tempo", pos: "nome", words: "tempo attimo momento istante secondo minuto ora giorno notte sera mattina settimana mese anno secolo època stagione estate inverno autunno primavera passato presente futuro ieri domani oggi memoria ricordo storia destino eternità ritardo attesa inizio fine traguardo scadenza ciclo" },
  { field: "tempo", pos: "avverbio", words: "sempre mai ancora già spesso presto tardi adesso subito poi dopo prima intanto ormai finalmente forse davvero piano lentamente velocemente insieme altrove ovunque dovunque" },
  { field: "notte", pos: "nome", words: "notte buio ombra ombre oscurità silenzio sogno incubo insonnia luna stelle lampione neon fumo nebbia mezzanotte veglia sonno letto cuscino finestra persiana sirene eco segreto mistero" },
  { field: "musica", pos: "nome", words: "musica ritmo rima rime beat base basso cassa rullante charleston groove flow barra barre strofa ritornello ritornelli melodìa armonìa accordo nota note tono voce coro canzone canto disco vinile giradischi cuffie casse microfono palco concerto live studio traccia demo campione loop battuta tempo metronomo silenzio pausa eco riverbero tastiera piano chitarra batteria violino tromba sax" },
  { field: "musica", pos: "verbo", words: "cantare rappare suonare registrare mixare ascoltare ballare battere scandire rimare improvvisare scrivere comporre accordare campionare" },
  { field: "parola", pos: "nome", words: "parola parole frase verso versi pagina libro penna matita inchiostro carta foglio quaderno taccuino lettera alfabeto sillaba sillabe accento lingua dialetto slang gergo discorso racconto storia poesìa poeta autore lettore titolo capitolo nome nomi silenzio grido messaggio senso significato metàfora simbolo segno firma" },
  { field: "parola", pos: "verbo", words: "dire parlare scrivere leggere raccontare spiegare chiamare nominare gridare tacere rispondere domandare chiedere giurare promettere mentire confessare cancellare correggere riscrivere tradurre" },
  { field: "viaggio", pos: "nome", words: "viaggio strada sentiero cammino partenza arrivo valigia biglietto mappa bussola treno aereo nave porto aeroporto confine frontiera meta destinazione ritorno fuga esilio deriva rotta viaggiatore straniero" },
  { field: "viaggio", pos: "verbo", words: "partire arrivare tornare fuggire scappare viaggiare perdersi ritrovarsi seguire guidare attraversare salire scendere entrare uscire" },
  { field: "lotta", pos: "nome", words: "guerra pace lotta battaglia sfida vittoria sconfitta nemico nemici alleato arma armi scudo spada colpo ferita cicatrice ring arena round campione rivale squadra esercito trincea resistenza rivolta rivoluzione gloria onore sangue sudore" },
  { field: "lotta", pos: "verbo", words: "lottare combattere vincere perdere sfidare colpire difendere attaccare resistere conquistare sopravvivere cadere rialzarsi tenere mollare" },
  { field: "denaro", pos: "nome", words: "soldi denaro moneta monete banconote conto debito crèdito prezzo costo affitto stipendio lavoro fatica sacrificio ricchezza povertà oro argento diamante lusso fame tasse banca contratto affare mercato valore risparmio" },
  { field: "famiglia", pos: "nome", words: "madre padre mamma papà fratello sorella figlio figlia nonno nonna zìo zìa cugino famiglia casa amico amici amica fratelli compagno compagna vicino gente popolo nome sangue radici eredità" },
  { field: "sogno", pos: "nome", words: "sogno sogni visione desiderio progetto ambizione obiettivo traguardo futuro speranza volo ali cielo stella destino miràcolo magìa fantasìa utopìa illusione promessa" },
  { field: "luce", pos: "nome", words: "luce raggio raggi lampo bagliore riflesso scintilla fiamma candela lanterna faro specchio vetro cristallo neon flash ombra colore oro alba" },
  { field: "acqua", pos: "nome", words: "acqua mare oceano onda onde pioggia goccia lacrima fiume torrente lago pozzo fonte sorgente ghiaccio neve vapore corrente marea naufragio riva spiaggia scogli abisso fondo" },
  { field: "fuoco", pos: "nome", words: "fuoco fiamma fiamme brace cenere fumo incendio scintilla calore febbre vulcano lava sole inferno rogo miccia benzina" },
  { field: "casa", pos: "nome", words: "casa stanza camera cucina tavolo tàvola sedia letto porta finestra muro pavimento soffitto balcone chiave serratura armadio specchio divano lampada quadro foto cassetto tazza piatto bicchiere" },
  { field: "strada", pos: "nome", words: "strada via vie vicolo angolo marciapiede asfalto curva incrocio semaforo muretto panchina parco fontana cancello recinto quartiere zona blocco crew banda" },
  { field: "mente", pos: "nome", words: "mente pensiero pensieri idea idee coscienza ragione follìa memoria ricordo attenzione concentrazione dubbio domanda risposta verità bugìa segreto logica intuito genio talento studio sapere conoscenza filosofìa" },
  { field: "mente", pos: "verbo", words: "pensare capire sapere conoscere imparare studiare ricordare dimenticare immaginare credere decidere scegliere cambiare crescere cercare trovare perdere" },
  { field: "società", pos: "nome", words: "società sistema potere legge giustizia libertà diritto diritti dovere politica governo stato nazione piazza protesta voto voce popolo massa folla moda televisione schermo telefono rete notizia giornale pubblicità" },
  { field: "spazio", pos: "nome", words: "spazio universo galassia pianeta pianeti cometa satellite orbita gravità vuoto stella stelle buco infinito cosmo astronauta razzo luna" },
  { field: "colore", pos: "aggettivo", words: "rosso nero bianco grigio blu azzurro verde giallo viola rosa arancione oro argento scuro chiaro opaco lucido pallido" },
  { field: "animali", pos: "nome", words: "lupo leone tigre aquila falco corvo serpente cane gatto cavallo toro squalo balena delfino farfalla ape formica ragno topo volpe orso pantera passero gabbiano" },
  { field: "oggetti", pos: "nome", words: "chiave orologio specchio telefono schermo penna quaderno zaino scarpe giacca cappello occhiali anello catena coltello corda cavo filo bottiglia vetro moneta biglietto lettera foto valigia candela accendino sigaretta pallone" },
  { field: "mente", pos: "aggettivo", words: "lucido folle saggio stupido geniale curioso attento distratto profondo leggero pesante lento rapido semplice complesso chiaro oscuro strano normale unico" },
  { field: "città", pos: "aggettivo", words: "urbano grigio caotico affollato deserto vuoto pieno lontano vicino nuovo vecchio antico moderno notturno illuminato spento" },
  { field: "natura", pos: "verbo", words: "piovere nevicare brillare splendere bruciare fiorire crescere cadere scorrere soffiare volare nuotare galleggiare affondare nascere morire" },
  { field: "notte", pos: "aggettivo", words: "buio scuro silenzioso profondo stellato insonne nero freddo umido lento immobile" },
  { field: "sogno", pos: "verbo", words: "sognare volare immaginare inventare creare costruire realizzare raggiungere aspettare sperare promettere" },
  { field: "fuoco", pos: "verbo", words: "bruciare accendere spegnere scaldare ardere esplodere incendiare scintillare" },
  { field: "acqua", pos: "verbo", words: "bagnare annegare nuotare navigare affondare galleggiare scorrere versare lavare sciogliere" },
  { field: "luce", pos: "verbo", words: "illuminare brillare splendere riflettere accecare oscurare spegnere accendere" },
  { field: "denaro", pos: "verbo", words: "pagare comprare vendere spendere guadagnare risparmiare investire rubare perdere contare" },
  { field: "società", pos: "verbo", words: "votare protestare governare decidere cambiare lottare parlare urlare ascoltare informare" },
];

export interface CorpusWord { word: string; display: string; field: string; pos: PartOfSpeech }

let cache: CorpusWord[] | null = null;

/** Forme del corpus (senza duplicati per campo e categoria). `display` è la forma scritta senza accenti interni. */
export function corpusWords(): CorpusWord[] {
  if (cache) return cache;
  const seen = new Set<string>();
  const out: CorpusWord[] = [];
  for (const group of corpus) {
    for (const word of group.words.split(/\s+/u).filter(Boolean)) {
      const id = `${word}|${group.field}|${group.pos}`;
      if (seen.has(id)) continue;
      seen.add(id);
      const last = word.length - 1;
      const display = [...word].map((ch, i) => (i < last ? ch.normalize("NFD").replace(/\p{Diacritic}/gu, "") : ch)).join("");
      out.push({ word, display, field: group.field, pos: group.pos });
    }
  }
  cache = out;
  return out;
}
