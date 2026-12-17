# THE CYPHER — Ricerca di base (fonetica, rime, metrica, rap, audio, UI)

> Documento di ricerca per il modulo "THE CYPHER" (app personale di scrittura / rap / poesia in italiano).
> Obiettivo tecnico di riferimento: **motore fonetico/rimico italiano deterministico, lato browser, con piccola lista di parole scritta da noi, senza dipendenze pesanti**.
> Data di consultazione di tutte le fonti: **2026-12-08**. Dove un dato non è stato verificato direttamente sulla fonte è scritto **"non verificato"**.
> Nota metodologica: alcune pagine sono state lette tramite copia cache dello strumento di fetch; i contenuti citati sono quelli effettivamente restituiti.

---

## Indice

1. Risorse lessicali italiane e licenze
2. Fonetica computazionale (G2P, sillabazione, ambiguità ortografiche)
3. Rimari e strumenti di scrittura
4. Metrica italiana
5. Rap & flow: letteratura e ricerca computazionale
6. Freestyle: ricerca e allenamento
7. Audio nel browser
8. Riferimenti di design per il microfono
9. Decisioni raccomandate

---

## 1. Risorse lessicali italiane e licenze

### 1.1 Treccani — Vocabolario online

**Fonti**
- Treccani, *Termini e Condizioni generali* — https://www.treccani.it/footer/termine-condizioni.html (consultato il 2026-12-08)
- Treccani, *Condizioni di utilizzo dei Servizi* — https://www.treccani.it/footer/condizioni.html (consultato il 2026-12-08; la pagina restituita conteneva solo i link, non il testo)
- Esempio di voce: *Sinalèfe*, Vocabolario Treccani — https://www.treccani.it/vocabolario/sinalefe/ (consultato il 2026-12-08)

**Risultati chiave**
- Sito e Contenuti "appartengono in via esclusiva all'Istituto" (Istituto della Enciclopedia Italiana), tutelati dalla L. 633/1941.
- Riproduzione anche parziale "espressamente vietata" senza consenso scritto; ammesse citazioni parziali per cronaca/critica/recensione con indicazione di autore e fonte "Treccani".
- Contenuti "esclusivamente per uso personale"; "non è consentita, neppure in parte, alcuna forma di downloading" salvo autorizzazione.
- **Opt-out TDM esplicito** ai sensi dell'art. 4 Direttiva UE 2019/790: l'uso "per attività di text e data mining è espressamente vietato" senza autorizzazione scritta. Vietato anche il framing.
- Il lemma mostra la vocale tonica con accento grafico che distingue apertura (es. *sinalèfe*, grave = e aperta); nessuna trascrizione IPA nella voce consultata.

**Licenza**: tutti i diritti riservati (proprietaria). Nessuna licenza aperta.

**Limitazioni**: non estraibile, non ridistribuibile, non usabile per TDM.

**Applicazione al progetto**: solo **consultazione manuale** come riferimento umano (verificare accento/timbro di una parola mentre la si inserisce a mano nella nostra lista). Mai copiare voci, definizioni o liste; mai fare scraping.

### 1.2 Accademia della Crusca — Consulenza linguistica

**Fonti**
- *Divisione in sillabe* (18 feb 2011) — https://accademiadellacrusca.it/it/consulenza/divisione-in-sillabe/302 (consultato il 2026-12-08)
- *Vademecum sull'accento: quando indicarlo e dove pronunciarlo* — https://accademiadellacrusca.it/it/consulenza/vademecum-sullaccento-quando-indicarlo-e-dove-pronunciarlo/34 (consultato il 2026-12-08)
- L. Serianni, *Indicazione dell'accento in parole dalla grafia ambigua* (30 set 2002; orig. *La Crusca per voi* n. 19, 1999) — https://accademiadellacrusca.it/it/consulenza/indicazione-dellaccento-in-parole-dalla-grafia-ambigua/27 (consultato il 2026-12-08)

**Risultati chiave**
- Sillabazione ortografica: "Non si divide mai un gruppo formato da s + consonante/i" (*o-stra-ci-smo*, *te-schio*); si dividono le doppie (*tet-to*, *ac-qua*); si dividono i gruppi che non possono iniziare parola (*tec-ni-co*, *im-bu-to*); occlusiva o f/v + l/r non si divide (*bro-do*); con tre o più consonanti si divide prima della seconda (*con-tro-llo*); dittonghi e trittonghi non si spezzano (*au-to*, *pio-lo*, *buoi*); iati si dividono se nessuna vocale è i/u (*ma-e-stra*), con i/u tonica + a/e/o (*mí-e*, *pa-ú-ra*), o nei composti con prefisso riconoscibile (*ri-em-pi-re*). Casi incerti (es. *via*, *viale*, *viaggio*): verificare sui dizionari.
- Accento grafico obbligatorio solo su: polisillabi tronchi (*servitù*, *Perù*) e monosillabi della lista *dà, dì, è, là, lì, né, sé, sì, tè, ciò, già, giù, più, può, scià*. Acuto (é) in *perché, poiché, né, sé, ventitré…* e nelle 3ª sing. del passato remoto (*batté, poté*); grave negli altri casi.
- Accento facoltativo per omografi (*àncora/ancóra*, *prìncipi/princìpi*). Serianni: la posizione dell'accento è "il problema più spinoso" dell'ortografia; le incertezze su **e/o aperte-chiuse** e **s/z sorde-sonore** non sono avvertite come imperative fuori dalla Toscana, quindi non si propone di segnarle.

**Licenza**: pagine "© 2019 Accademia della Crusca" (testo protetto). Nessuna licenza aperta verificata.

**Limitazioni**: le regole sono **ortografiche** (andare a capo), non fonologiche.

**Applicazione al progetto**: le regole (fatti linguistici, non testo) possono essere **implementate** liberamente nel nostro codice; citare la fonte nei commenti/documentazione. Non copiare i testi delle risposte.

### 1.3 DOP e DiPI (dizionari di pronuncia)

**Fonti**
- Ambasciata d'Italia a Londra, notizia sul DOP Rai — https://amblondra.esteri.it/en/news/dall_ambasciata/2023/03/dizionario-rai-di-ortografia-e-2/ (consultato il 2026-12-08)
- AGI, 7 mar 2023 — https://www.agi.it/cronaca/news/2023-03-07/nuovo-dizionario-ortografia-e-pronunzia-della-lingua-italiana-notaio-eredit-20397760/ (consultato il 2026-12-08)
- Wikipedia (en), *Luciano Canepari* — https://en.wikipedia.org/wiki/Luciano_Canepari (consultato il 2026-12-08)

**Risultati chiave**
- **DOP** (*Dizionario d'ortografia e di pronunzia*, 1ª ed. 1969; Migliorini, Tagliavini, Fiorelli; rivisto da Fiorelli e T.F. Borri). Nuova edizione multimediale Rai presentata il 7 marzo 2023 (ideata e diretta da R. Parascandolo), **consultabile gratuitamente** su `www.dizionario.rai.it`, con ascolto delle parole.
- **DiPI** (*Dizionario di pronuncia italiana*, L. Canepari, Zanichelli 1999; nuova ed. 2000); versione online © 2012 su `dipionline.it/dizionario/`.

**Licenza**: DOP — gratuito da consultare, ma condizioni d'uso/licenza **non verificate** (nessuna licenza aperta trovata). DiPI — opera commerciale; condizioni online **non verificate**.

**Limitazioni**: accesso gratuito ≠ licenza di riuso. Nessuna delle due risorse risulta scaricabile o ridistribuibile.

**Applicazione al progetto**: riferimento umano per verificare tonica, timbro di e/o, s/z sorde/sonore quando si compila a mano la lista. Non estrarre dati.

### 1.4 WordNet italiani (MultiWordNet, ItalWordNet, OMW)

**Fonti**
- FBK, *MultiWordNet* — https://nlplab.fbk.eu/tools-and-resources/lexical-resources-and-corpora/multiwordnet (consultato il 2026-12-08)
- ILC-CNR CLARIN-IT, item ILC-62 (*IWN v2.0 sql dump*) — https://dspace-clarin-it.ilc.cnr.it/repository/xmlui/handle/20.500.11752/ILC-62 (consultato il 2026-12-08)
- Open Multilingual Wordnet data — https://github.com/omwn/omw-data (consultato il 2026-12-08)

**Risultati chiave**
- MultiWordNet: "licensed under a Creative Commons Attribution 3.0 Unported License" (accesso su richiesta via form).
- ItalWordNet v2.0 (dump SQL): **CC BY-NC-SA 4.0**.
- OMW-data: l'italiano di MultiWordNet è pacchettizzato come `omw-it`, ItalWordNet come `omw-iwn`; la licenza specifica dei singoli pacchetti non era visibile nella pagina letta (**non verificato** dal README; fare riferimento alle licenze originarie sopra).
- Nota di contesto: Villagran & Montfort (CE/CE, vedi §6) riportano che WordNet è stato il metodo migliore per valutare la connessione semantica nel freestyle.

**Licenza**: MultiWordNet CC BY 3.0; ItalWordNet CC BY-NC-SA 4.0.

**Limitazioni**: nessuna informazione fonetica/accentuale; dimensioni rilevanti per un bundle browser.

**Applicazione al progetto**: non necessario per il motore di rime. Eventuale uso futuro per "parole collegate" (temi) solo con MultiWordNet (CC BY, con attribuzione). Evitare ItalWordNet nel repo pubblico se si vuole mantenere il progetto libero da vincoli NC.

### 1.5 Wikizionario / Wiktionary

**Fonti**
- *Wiktionary:Copyrights* (en) — https://en.wiktionary.org/wiki/Wiktionary:COPY (consultato il 2026-12-08; pagina segnalata come bozza non ufficiale)
- Creative Commons, *Wikipedia moves to CC 4.0 licenses* (29 giu 2023) — https://creativecommons.org/2023/06/29/wikipedia-moves-to-cc-4-0-licenses/ (consultato il 2026-12-08)

**Risultati chiave**
- Dal 2023 i nuovi contributi testuali dei progetti Wikimedia sono sotto **CC BY-SA 4.0**; le edizioni precedenti restano CC BY-SA 3.0. La pagina Wiktionary consultata descrive il testo come doppia licenza CC BY-SA 4.0 + GFDL; lo stato esatto del GFDL per i nuovi contributi dopo il 2023 è **non verificato** su fonte ufficiale (la pagina CC lo cita solo come licenza storica).
- Obblighi di riuso: attribuzione (autori + link), **share-alike** (opera derivata con licenza uguale/compatibile); GFDL richiede inoltre accesso al testo sorgente.

**Licenza**: CC BY-SA 4.0 (testo recente); CC BY-SA 3.0 (storico); GFDL (storico / non verificato per il presente).

**Limitazioni**: includere un dump o una lista derivata nel repo impone share-alike sul **dataset derivato** (non necessariamente sul codice, se separato), più attribuzione. Le pronunce IPA su Wikizionario sono incomplete e di qualità variabile (**non verificato** quantitativamente).

**Applicazione al progetto**: evitare di derivare la lista parole da Wikizionario per non introdurre obblighi SA. Se in futuro lo si fa, tenere il file dati separato (`data/wiktionary-derived/` con LICENSE CC BY-SA 4.0 e attribuzione).

### 1.6 Morph-it!

**Fonti**
- README Morph-it! (copia in pacchetto npm `italian-verbs-dict`) — https://app.unpkg.com/italian-verbs-dict@3.4.0/files/dist/readme-morph-it.txt (consultato il 2026-12-08)
- Zanchetta & Baroni, *Morph-it!* (PDF) — https://godzilla.sslmit.unibo.it/~eros/downloads/Morph-it.pdf (consultato il 2026-12-08)

**Risultati chiave**
- Autori: Marco Baroni, Eros Zanchetta. Versione 0.4.8 (23 feb 2009; il README stesso dice che è datato).
- 31.955 lemmi, 506.827 forme flesse; formato testo (forma, lemma, tratti morfologici) e trasduttore a stati finiti.
- **Nessuna informazione su accento o pronuncia.**

**Licenza**: doppia licenza — **CC BY-SA 2.0** e **GNU LGPL** (dal README).

**Limitazioni**: niente tonica → inutile da solo per le rime; peso (~500k forme) eccessivo per il browser.

**Applicazione al progetto**: eventualmente come **strumento offline di sviluppo** (es. generare flessioni di parole che inseriamo a mano, poi accentate manualmente). Se si committa un derivato nel repo, rispettare CC BY-SA 2.0 (attribuzione + SA) o LGPL. Raccomandazione: non includerlo.

### 1.7 Universal Dependencies — UD_Italian-ISDT

**Fonti**
- *UD Italian ISDT* — https://universaldependencies.org/treebanks/it_isdt (consultato il 2026-12-08)

**Risultati chiave**: 14.167 frasi, 278.424 token.

**Licenza**: **CC BY-NC-SA 3.0**.

**Limitazioni**: non commerciale + share-alike; nessuna informazione fonetica.

**Applicazione al progetto**: nessuna. Non includere nel repo.

### 1.8 Corpus PAISÀ

**Fonti**
- ILC-CNR, progetto PAISÀ — https://www.ilc.cnr.it/en/progetti/paisa/ (consultato il 2026-12-08)
- CNR banca dati *Corpus PAISÀ* — https://www.cnr.it/it/banche-dati-istituti/banca-dati/1024/corpus-paisa (consultato il 2026-12-08)
- Copia su Hugging Face (README) — https://huggingface.co/datasets/KarlGauss/paisa_corpus/blob/main/README.md (consultato il 2026-12-08)
- Lyding et al., *The PAISÀ Corpus of Italian Web Texts*, WaC-9 2014 — https://aclanthology.org/W14-0406/ (consultato il 2026-12-08; non letto integralmente)

**Risultati chiave**: ~250 milioni di token di testo web; testi raccolti perché sotto licenze Creative Commons; "freely available and freely distributable".

**Licenza**: i testi sono sotto CC BY-SA e CC BY-NC-SA (secondo il README HF); il metadato della copia HF indica `cc-by-nc-sa-3.0`. La licenza ufficiale del pacchetto sul repository CLARIN Eurac **non verificata** (pagina bloccata da protezione anti-bot).

**Limitazioni**: enorme; mix di licenze con NC.

**Applicazione al progetto**: al massimo uso **offline e privato** per stimare frequenze di terminazioni (statistiche aggregate), senza committare testi. Raccomandazione: non necessario.

### 1.9 Tabella riassuntiva: ridistribuibile in un repo GitHub pubblico?

| Risorsa | Licenza (verificata) | Ridistribuibile nel repo pubblico? |
|---|---|---|
| Treccani Vocabolario | Tutti i diritti riservati + opt-out TDM | **No** |
| Crusca (testi consulenza) | © Accademia della Crusca | **No** (le regole come fatti sì, implementate da noi) |
| DOP Rai | Consultazione gratuita; licenza non verificata | **No** |
| DiPI | Commerciale; termini online non verificati | **No** |
| MultiWordNet (IT) | CC BY 3.0 | **Sì**, con attribuzione |
| ItalWordNet v2 | CC BY-NC-SA 4.0 | Tecnicamente sì ma con NC+SA → **sconsigliato** |
| Wikizionario | CC BY-SA 4.0 (+ GFDL storico) | **Sì** con attribuzione e SA sul dataset derivato |
| Morph-it! | CC BY-SA 2.0 / LGPL | **Sì** con attribuzione e SA/LGPL → sconsigliato per semplicità |
| UD Italian-ISDT | CC BY-NC-SA 3.0 | **Sconsigliato** (NC) |
| PAISÀ | CC BY-SA / CC BY-NC-SA (metadato HF: CC BY-NC-SA 3.0) | **Sconsigliato** (NC, dimensioni) |

---

## 2. Fonetica computazionale

### 2.1 eSpeak NG

**Fonti**
- Mirror ChromiumOS di espeak-ng (README) — https://chromium.googlesource.com/chromiumos/third_party/espeak-ng/ (consultato il 2026-12-08)
- Malmi et al. 2016 (uso di eSpeak per trascrizione fonetica, vedi §5) — https://www.cs.helsinki.fi/u/htoivone/pubs/kdd_2016_malmi_et_al.pdf (consultato il 2026-12-08)

**Risultati chiave**
- "released under the GPL version 3 or later license" (eccezione: `getopt.c` BSD-2-Clause per compatibilità Windows).
- "supports more than 100 languages and accents"; l'italiano è supportato (nel mirror esiste anche un ramo `espeak-italian`, non descritto).
- Qualità della voce/trascrizione italiana e dimensione dei dati per l'italiano: **non verificato** in questa ricerca.

**Licenza**: **GPL-3.0-or-later**.

**Limitazioni**: GPL contaminerebbe un bundle JS che lo incorpora (build emscripten); peso non trascurabile; il G2P basato su regole+eccezioni sbaglia comunque su omografi (accento, e/o, s/z) senza contesto.

**Applicazione al progetto**: **non incorporare**. Uso consentito come **oracolo di confronto offline** in una cartella `tools/` non distribuita (es. script di sviluppo che confronta la nostra trascrizione con quella di eSpeak per la lista di test), senza committare output massivi.

### 2.2 phonemizer (bootphon)

**Fonti**: README — https://raw.githubusercontent.com/bootphon/phonemizer/master/README.md (consultato il 2026-12-08)

**Risultati chiave**: wrapper Python; backend `espeak` (espeak-ng, IPA), `espeak-mbrola` (SAMPA), `festival` (solo inglese US), `segments` (mappatura grafema→fonema fornita dall'utente).

**Licenza**: **GPL-3.0-or-later** ("version 3 of the License, or (at your option) any later version").

**Limitazioni**: Python, non browser; dipende da eSpeak.

**Applicazione al progetto**: solo strumento di sviluppo offline, come eSpeak. Il backend `segments` conferma l'approccio "tabella di regole scritta a mano" che useremo noi.

### 2.3 Epitran

**Fonti**: PyPI `epitran` — https://pypi.org/project/epitran (consultato il 2026-12-08); Mortensen et al., LREC 2018 — https://preview.aclanthology.org/fix_video/L18-1429.pdf (non letto integralmente)

**Risultati chiave**: versione 1.36.0; `ita-Latn` (Italian) presente nella tabella delle lingue supportate, senza note di supporto limitato.

**Licenza**: **MIT** (indicata su PyPI come "MIT-Modern-Variant").

**Limitazioni**: Python; G2P a regole su grafia → non risolve la posizione dell'accento né e/o aperte, s/z sonore (limite intrinseco della grafia italiana).

**Applicazione al progetto**: le sue tabelle di mappatura per `ita-Latn` (MIT) possono essere **studiate e confrontate**; eventuale porting di regole è compatibile con MIT mantenendo il copyright notice. Preferibile riscrivere da zero le regole (sono poche e note).

### 2.4 Sillabazione/ sillabificazione JS

**Fonti**
- CTAN `ithyph` — https://ctan.org/pkg/ithyph (consultato il 2026-12-08)
- `hyph-it.lic.txt` (pattern italiani in hyph-utf8, copia in crate Rust) — https://rust-digger.code-maven.com/src/spandex-hyphenation-0.7.4/patterns/hyph-it.lic.txt (consultato il 2026-12-08)
- Hyphenopoly — https://github.com/mnater/Hyphenopoly (consultato il 2026-12-08)
- hypher su licenses.dev — https://licenses.dev/npm/hypher/0.2.3 (consultato il 2026-12-08)
- P.M. Bertinetto, *Sillaba*, Quaderni del Laboratorio di Linguistica 9/1 (2010) — https://ricerca.sns.it/retrieve/221f00c3-a49c-46c4-88f3-f1ba73da1b3b/Bertinetto_Sillaba.pdf (consultato il 2026-12-08)

**Risultati chiave**
- `ithyph` (Claudio Beccari, v4.8g): su CTAN licenza **LGPL**. Il file `hyph-it.lic.txt` della distribuzione hyph-utf8 indica **LPPL 1.3 o successiva** e **MIT** (doppia).
- Hyphenopoly: **MIT**; basato su **WASM** con pattern in formato binario; la licenza dei pattern inclusi non è nominata nella pagina (va verificata per lingua).
- hypher (Bram Stein): **BSD-3-Clause**, ultima pubblicazione npm 18 gen 2015 (non mantenuto).
- **Sillabazione tipografica ≠ sillabificazione fonologica.** La regola ortografica tiene *s+C* in attacco (*pa-sta*, *te-schio*), mentre "la maggior parte dei fonologi" propone */pas.to/*; Bertinetto definisce la sillabificazione di /sC/ "indecidibile" (i parlanti oscillano) e propone un modello probabilistico. Le geminate invece sono eterosillabiche in modo pacifico (*fat.to*). I pattern di sillabazione sono inoltre ottimizzati per l'andare a capo (minimo di lettere ai margini, eccezioni tipografiche), non per contare sillabe o trovare la tonica.

**Licenza**: ithyph LGPL (CTAN) / hyph-it LPPL-1.3+ o MIT; Hyphenopoly MIT; hypher BSD-3-Clause.

**Limitazioni**: nessuno di questi fornisce accento, timbro vocalico o fonemi.

**Applicazione al progetto**: **non usare librerie di hyphenation**. Scrivere un sillabificatore fonologico proprio (~100 righe) che: (a) lavora sui fonemi, non sulle lettere; (b) tratta /sC/ come configurabile (default: ortografico per la visualizzazione, irrilevante per la rima perché la rima parte dalla vocale tonica); (c) separa le geminate.

### 2.5 Ambiguità strutturali dell'ortografia italiana (vincoli di progetto)

Fonti: Crusca (Serianni; Vademecum) §1.2; Bertinetto §2.4.

1. **Accento non scritto** salvo che nei polisillabi tronchi e in alcuni monosillabi → la posizione della tonica in parole piane vs sdrucciole (*àncora/ancóra*, *prìncipi/princìpi*) **non è ricavabile dalla grafia**. Default statistico: parola piana; eccezioni nella lista.
2. **e/o aperte vs chiuse** (/ɛ e/, /ɔ o/) non distinte graficamente (eccezione: é/è finali). Variano anche regionalmente.
3. **s sorda/sonora** (/s z/ intervocalica: *casa*) e **z sorda/sonora** (/ts dz/: *zio* vs *zero*) non distinte graficamente; forte variazione regionale.
4. Conseguenza per la rima: in italiano la rima "perfetta" tradizionale è tra lettere/suoni dalla tonica in poi; le differenze e/o aperta-chiusa sono di norma tollerate in poesia e nel rap (es. rime "per l'occhio"; vedi Crusca/Menichetti §4). → Il motore deve **normalizzare** e/o di default e offrire il timbro solo come informazione opzionale.

---

## 3. Rimari e strumenti

### 3.1 RhymeZone

**Fonti**: *An overview of RhymeZone* — https://www.rhymezone.com/help/ (consultato il 2026-12-08); blog Datamuse — https://blog.datamuse.com (consultato il 2026-12-08, non letto in dettaglio)

**Risultati chiave**
- Pronunce in parte dal **CMU Pronouncing Dictionary**, in parte da segnalazioni utenti; sinonimi/definizioni da **WordNet**; parole correlate da analisi statistica di libri.
- "Find rhymes" (rime esatte) vs "near rhymes" (ottenute anche da analisi di poesia e testi di canzoni: risultati a volte "strani").
- "Phrase rhymes" (sperimentale): frasi che condividono **i suoni vocalici** della query e la stessa consonante finale.
- Risultati ordinabili per sillabe o lettere; funzioni: omofoni, parole simili nel suono, consonanze, ecc.
- Modello: gratuito con **pubblicità** di terze parti; nessun prezzo indicato nella pagina.

**Da imparare (non copiare)**: separare nettamente *rima perfetta* / *quasi rima* / *assonanza vocalica*; raggruppare per numero di sillabe; frasi multi-parola come candidate di rima (rilevante per il rap: multisillabiche).

### 3.2 B-Rhymes

**Fonti**: scheda App Store (AppFollow) — https://apps.appfollow.io/ios/b-rhymes-dictionary/357654657?country=us (consultato il 2026-12-08)

**Risultati chiave**: sviluppatore Mike Lin Mobile; ultimo aggiornamento 19 set 2016; dizionario di parole che "sound good together even though they don't technically rhyme" (slant rhymes); richiede rete; versione Pro a pagamento con offline e rime perfette.

**Da imparare**: le slant rhyme sono il caso d'uso principale per il rap → nel nostro motore la **rima per vocali (assonanza)** deve essere di prima classe, non un ripiego.

### 3.3 LyricStudio

**Fonti**: scheda ToolDirectory.ai — https://tooldirectory.ai/tools/lyricstudio-ai-lyric-writing (consultato il 2026-12-08)

**Risultati chiave**: generazione di testi con IA da prompt/temi, suggerimenti in tempo reale, struttura del brano (strofe/ritornello/bridge), collaborazione; modello **freemium** (prezzi non indicati nella fonte). Produttore non indicato nella fonte (**non verificato**).

**Da imparare**: struttura del brano come primitiva dell'editor. **Non** replicare la generazione automatica (fuori scopo, contrario all'idea di allenamento personale).

### 3.4 MasterWriter

**Fonti**: Sweetwater inSync — https://www.sweetwater.com/insync/masterwriter-3-0/ (consultato il 2026-12-08); B&H (abbonamento annuale) — https://www.bhphotovideo.com/c/product/1644574-REG/masterwriter_215522_1_year_subscription.html (consultato il 2026-12-08, non letto in dettaglio)

**Risultati chiave**: suite per songwriting con rimario e database di frasi, parti del discorso "e altro"; Mac, PC, iOS, Android; venduto in **abbonamento** (prezzo non verificato).

**Da imparare**: affiancare al rimario strumenti di "materiale" (frasi, allitterazioni) sempre a portata dell'editor.

### 3.5 Rimari italiani online

**Fonti**
- Virgilio Sapere, *Rimario* — https://sapere.virgilio.it/parole/rimario/rima (consultato il 2026-12-08)
- *Rhyme - Rimario* (SourceForge) — https://sourceforge.net/projects/rimario/ (consultato il 2026-12-08)

**Risultati chiave**
- Virgilio: risultati divisi per parte del discorso (sostantivi, verbi, aggettivi, avverbi) e, dentro, per terminazione (es. gruppo *-ima*, poi *-ema*); **nessuna gestione esplicita della tonica**: compaiono insieme parole piane e sdrucciole (*anima* accanto a parole in *-ima* piane), cioè rime grafiche e non foniche.
- Rimario SourceForge: tool desktop Windows (C#/.NET 2.0), dizionario di ~700.000 parole, **GPL-2.0**, ultimo aggiornamento 26 giu 2014, stato beta.
- "rimario.net": **non verificato** (non trovato nelle ricerche).

**Da imparare**: il difetto tipico dei rimari italiani è la rima **grafica** senza tonica → il nostro valore aggiunto è la rima **dalla vocale tonica** e il raggruppamento piana/tronca/sdrucciola.

---

## 4. Metrica italiana

**Fonti**
- S. Bozzola (con L. Romito), *Sinalefe*, Enciclopedia dell'Italiano Treccani (2011) — https://www.treccani.it/enciclopedia/sinalefe_(Enciclopedia-dell'Italiano)/ (consultato il 2026-12-08)
- C. Ciociola, *Metrica e lingua*, Enciclopedia dell'Italiano Treccani (2011) — https://www.treccani.it/enciclopedia/metrica-e-lingua_(Enciclopedia-dell'Italiano)/ (consultato il 2026-12-08)
- T. Balbo, N. Badolato, L. Bianconi, *Metrica — compendio per studenti* (© 2003/2009), materiale didattico Univ. Chieti-Pescara — https://www.dilass.unich.it/sites/st06/files/metrica_compendio_studenti.pdf (consultato il 2026-12-08)
- M.S. Lannutti, *La metrica* (Crusca, 23 feb 2025, su A. Menichetti) — https://accademiadellacrusca.it/it/contenuti/la-metrica/43104 (consultato il 2026-12-08)
- Bertinetto, *Sillaba* (vedi §2.4)

**Risultati chiave**
- **Sillabe metriche ≠ sillabe grammaticali.** Il computo dipende dal trattamento degli incontri vocalici.
- **Sinalefe**: vocale finale + vocale iniziale della parola seguente contano come **una** sillaba metrica (non è elisione: il suono non cade). Può attraversare una pausa sintattica. Menichetti: fenomeno "non fonetico, ma psicologico", realizzato riferendo il verso al modello metrico.
- **Dialefe**: le due vocali restano sillabe distinte (caso marcato).
- **Sineresi**: nesso di vocali normalmente bisillabico, interno di parola, contato come una sillaba; Ciociola: *gioia*, *noia* possono essere monosillabi "ma non in fine di verso".
- **Dieresi**: nesso normalmente monosillabico contato come due (*sapïenza* = 4); può essere segnalata con i due punti sovrascritti.
- **Regola dell'ultima tonica**: il nome del verso dipende dalla posizione dell'**ultimo accento**: endecasillabo = ultima tonica in **10ª**, settenario in **6ª**, ottonario in **7ª**, decasillabo in **9ª**, senario in **5ª**, quinario in **4ª**. Uscita **piana** (1 atona dopo la tonica) è la forma di riferimento; **tronca** (0 atone) e **sdrucciola** (2 atone) non cambiano il nome del verso: si conta "ultima tonica + 1".
- **Endecasillabo**: *a minore* = ictus (almeno) in 4ª con cesura; *a maiore* = ictus (almeno) in 6ª con cesura; sempre ictus in 10ª. La 10ª è condizione "necessaria ma non sufficiente" (Ciociola). Menichetti: endecasillabi senza accenti in 4ª e 6ª sono privi di cesura.
- **Settenario**: ultimo ictus in 6ª; di norma almeno un altro accento tra 1ª e 4ª. **Ottonario**: tipo prevalente 3ª+7ª. **Decasillabo**: 3ª+6ª+9ª. **Senario**: 2ª+5ª. **Doppio quinario**: ictus obbligato in 4ª con cesura.

**Licenza**: voci Treccani — tutti i diritti riservati (vedi §1.1); Crusca — ©; compendio Chieti — © autori. Le **regole** sono fatti di dominio pubblico: implementabili.

**Limitazioni**: sinalefe/dialefe/sineresi/dieresi sono **scelte interpretative**: un algoritmo deterministico può solo proporre un computo "di default" + intervallo (min–max).

**Applicazione al progetto**
- Funzione `contaSillabeMetriche(verso)` che restituisce `{min, max, default, posizioneUltimaTonica, uscita: 'piana'|'tronca'|'sdrucciola'}`.
- Default: sinalefe sempre tra vocali atone a confine di parola; nessuna sineresi interna salvo dittonghi standard; dieresi solo se marcata con ¨.
- Classificazione del verso basata su posizione dell'ultima tonica (non sul conteggio grezzo).
- Per endecasillabi: verificare ictus in 4ª o 6ª e segnalare "a maiore/a minore" come etichetta informativa, non come giudizio.

---

## 5. Rap & flow

### 5.1 Libri di riferimento

**Fonti**
- *How to Rap* (Wikipedia) — https://en.wikipedia.org/wiki/How_to_Rap (consultato il 2026-12-08)
- Chicago Review Press, *How to Rap* — https://www.chicagoreviewpress.com/how-to-rap-products-9781556528163.php ; *How to Rap 2* — https://www.chicagoreviewpress.com/how-to-rap-2-products-9781613744017.php (consultati il 2026-12-08, non letti in dettaglio)
- *Book of Rhymes* (Wikipedia) — https://en.wikipedia.org/wiki/Book_of_Rhymes (consultato il 2026-12-08)
- *The Anthology of Rap* (Wikipedia) — https://en.wikipedia.org/wiki/The_Anthology_of_Rap (consultato il 2026-12-08)
- NPR, *Why The Errors In 'The Anthology Of Rap' Matter* (12 nov 2010) — https://www.npr.org/sections/therecord/2010/11/12/131269570/why-the-errors-in-the-anthology-of-rap-matter (consultato il 2026-12-08)
- M. Liberman, *Rap scholarship, rap meter, and The Anthology of Mondegreens*, Language Log, 4 dic 2010 — https://languagelog.ldc.upenn.edu/nll/?p=2824 (consultato il 2026-12-08)

**Risultati chiave**
- **Paul Edwards, *How to Rap: The Art and Science of the Hip-Hop MC*** (Chicago Review Press, 1 dic 2009): basato su interviste a **104** rapper; temi: contenuto, tecniche di rima, tecniche vocali, performance. ***How to Rap 2: Advanced Flow & Delivery Techniques*** (1 set 2013, prefazione di Gift of Gab): approfondisce flow e delivery — ritmo, melodia, altezza, timing, dizione, percussività, schemi di rima.
- **Adam Bradley, *Book of Rhymes: The Poetics of Hip Hop*** (Basic Civitas, 23 feb 2009): tesi che il rap vada compreso come poesia ("or miss the vanguard of poetry today"). Indice dei capitoli non verificato dalla fonte letta.
- **Adam Bradley & Andrew DuBois (a cura di), *The Anthology of Rap*** (Yale University Press, 9 nov 2010, ~800–867 pp.; prefazione H.L. Gates Jr., postfazioni Chuck D e Common): testi ordinati per epoche dal 1978. Criticata (Devlin su Slate, Jay Smooth, NPR) per **numerosi errori di trascrizione**, alcuni identici a quelli di OHHLA; Liberman aggiunge che anche trascrizioni corrette **perdono il metro**: le linee rap hanno tipicamente **4 battiti**, le sillabe accentate cadono per lo più sui battiti forti, la sincope sposta l'allineamento; propone una notazione dell'allineamento al beat.

**Lezione per il progetto**: il testo scritto da solo non rappresenta il flow → nell'editor offrire una **vista "griglia"** (sillabe su battiti) accanto al testo, e fare riferimento alla registrazione come fonte primaria.

### 5.2 Ricerca su flow e metro

**Fonti**
- K. Adams, *On the Metrical Techniques of Flow in Rap Music*, Music Theory Online 15/5 (ott 2009) — https://mtosmt.org/issues/mto.09.15.5/mto.09.15.5.adams.php (consultato il 2026-12-08)
- M. Ohriner, *Flow: The Rhythmic Voice in Rap Music*, Oxford Univ. Press (Oxford Studies in Music Theory), 3 set 2019, ISBN 9780190670412 — https://mitpressbookstore.mit.edu/book/9780190670412 (consultato il 2026-12-08)
- M. Ohriner, *Lyric, rhythm, and non-alignment in the second verse of Kendrick Lamar's "Momma"*, Music Theory Online 25/1 (mag 2019) — https://people.southwestern.edu/~bednarb/methods/articles/ohriner.pdf (consultato il 2026-12-08)

**Risultati chiave**
- Adams definisce il flow come "all of the rhythmical and articulative features of a rapper's delivery of the lyrics"; tecniche metriche: (1) posizione delle sillabe in rima, (2) posizione delle sillabe accentate, (3) corrispondenza tra unità sintattiche e misure, (4) sillabe per battito. Notazione: **una colonna per ogni sedicesimo**, una riga per battuta. Il rap più antico mette la rima sul **4° battito** (rinforza il metro); esempi successivi usano rime multisillabiche slant come strato sincopato sopra un flusso regolare di sedicesimi; enjambment = "a syntactic connection that overrides a metrical boundary".
- Ohriner (2019, MTO): flow = onset delle sillabe; beat = griglia metrica degli strumenti. Spazio metrico a **16 posizioni per battuta** come norma pedagogica, terzine (12/24) come eccezione. **Quantizzazione** = assegnare ogni onset alla posizione più vicina; la "quantizzabilità" si misura come asincronia media dalla griglia. Distinzione tra delivery "music-rhythmic" (durate vicine a multipli di griglia) e "speech-rhythmic" (variazione continua). **Non-allineamento / phase shift**: sillabe sistematicamente avanti o dietro il beat, legato all'idea jazz di suonare "in the pocket". **Swing** = alternanza lungo/breve. Onset annotato al **centro percettivo della vocale**, non all'inizio della consonante.
- Ohriner (2019, libro): il flow è ritmico come la musica e come il parlato; casi di studio Eminem, Black Thought, Talib Kweli.

**Concetti da modellare**
- **Rima multisillabica**: sequenza di ≥2 sillabe in rima (tipicamente stesse vocali dalla tonica in avanti, consonanti libere).
- **Rima interna**: rime non in fine verso, dentro la linea o tra linee.
- **Flow come posizionamento sillabico** su griglia a 16 slot/battuta (o 12 per terzine).
- **Pocket**: offset costante (ms) delle sillabe rispetto alla griglia.
- **Displacement ritmico**: lo stesso pattern sillabico spostato di n sedicesimi nella battuta (Adams parla di spostamento dei gruppi in rima per marcare la forma).

### 5.3 Analisi computazionale delle rime

**Fonti**
- E. Malmi, P. Takala, H. Toivonen, T. Raiko, A. Gionis, *DopeLearning: A Computational Approach to Rap Lyrics Generation*, KDD '16 — https://www.cs.helsinki.fi/u/htoivone/pubs/kdd_2016_malmi_et_al.pdf ; arXiv — https://arxiv.org/abs/1505.04771v2 (consultati il 2026-12-08)
- H. Hirjee, D.G. Brown, *Automatic Detection of Internal and Imperfect Rhymes in Rap Lyrics*, ISMIR 2009, pp. 711–716 — https://zenodo.org/records/1416160 (consultato il 2026-12-08)
- H. Hirjee, D.G. Brown, *Using Automated Rhyme Detection to Characterize Rhyming Style in Rap Music*, Empirical Musicology Review 5(4), pp. 121–145, DOI 10.18061/1811/48548 (DOAJ indica pubblicazione aprile 2011) — https://doaj.org/article/daf65bcc29124bba9d26603c6d4e1d3c (consultato il 2026-12-08)
- D. Villagran, N. Montfort, *Cyber Ear / Cypher Ear* (Creativity & Cognition) — https://cmsw.mit.edu/cyber-ear-cypher-ear-a-system-for-automatically-appreciating-off-the-top-rap/ (consultato il 2026-12-08; anno non indicato nella pagina)

**Risultati chiave**
- **Rhyme density (Malmi et al.)**: trascrizione fonetica con **eSpeak** (inglese americano), poi si rimuovono consonanti e spazi e si confrontano **sequenze di vocali**; per ogni parola si trova la sequenza vocalica in comune più lunga nelle vicinanze; si fa la media. "Intuitively speaking, rhyme density means the average length of the longest rhyme per word." Dettagli della finestra nel repo `ekQ/raplysaattori` (non verificato). Il modello (RankSVM + rete neurale) supera il miglior rapper umano del 21% su questa metrica.
- **Hirjee & Brown**: modello probabilistico che dà punteggi alle coppie di fonemi in base alle frequenze osservate nei testi rap; rileva rime interne e imperfette, trascurate in precedenza; le feature di rima risultano caratteristiche dei singoli rapper.
- **CE/CE**: valutazione automatica del freestyle; distingue qualità difficili da formalizzare (connessione semantica) da quelle calcolabili (fonetiche, lessicali).

**Critiche alla riduzione della qualità a metriche**
- Il fatto che un algoritmo "batta" gli umani sulla rhyme density (Malmi) mostra di per sé che la metrica **non misura la qualità**.
- Critiche alle classifiche quantitative (es. vocabolario di Matt Daniels, The Pudding — https://pudding.cool/2017/02/vocabulary/ , consultato il 2026-12-08, non letto in dettaglio): articolo Complex (autore e data non indicati nella pagina letta) — https://www.complex.com/pigeons-and-planes/a/nathan-mcalone/no-drake-doesnt-have-a-smaller-vocabulary-than-wu-tang-clan (consultato il 2026-12-08): il "vocabolario" di un rapper include tecniche espressive, tono, ritmo, delivery, non catturabili dal testo; Hackaday (D. Littrell, 21 mag 2019) — https://hackaday.com/2019/05/21/by-the-numbers-which-rappers-rhymes-are-the-freshest (consultato il 2026-12-08) — elenca limiti tecnici del campione (35.000 parole per artista, varianti grafiche contate come parole diverse).
- Liberman/Devlin: il testo trascritto perde metro e contesto (§5.1).

**Applicazione al progetto**: implementare una **densità di rima "vocalica"** in italiano come *indicatore descrittivo* (non voto), mostrata insieme a evidenziazione colorata delle famiglie di rima. Mai classifiche o punteggi di "qualità".

---

## 6. Freestyle

**Fonti**
- S. Liu, H.M. Chow, Y. Xu, M.G. Erkkinen, K.E. Swett, M.W. Eagle, D.A. Rizik-Baer, A.R. Braun, *Neural Correlates of Lyrical Improvisation: An fMRI Study of Freestyle Rap*, Scientific Reports 2:834 (15 nov 2012), doi:10.1038/srep00834 — https://pmc.ncbi.nlm.nih.gov/articles/PMC3498928 (consultato il 2026-12-08)
- A. Considine, *Can Freestyle Love Supreme Be Taught?*, American Theatre, 1 nov 2019 — https://www.americantheatre.org/2019/11/01/can-freestyle-love-supreme-be-taught/ (consultato il 2026-12-08)
- Rolling Stone, video "Freestyle 101" con membri di Freestyle Love Supreme — https://www.rollingstone.com/music/music-news/freestyle-love-supreme-veneziale-aneesa-folds-1047043/ (consultato il 2026-12-08; autore e data non indicati nella pagina letta)
- Villagran & Montfort, CE/CE (§5.3)

**Risultati chiave**
- **Liu et al. 2012**: 12 artisti freestyle maschi (23–36 anni); stesso strumentale di 8 battute a **85 bpm**; confronto **improvvisato vs testo memorizzato**. Improvvisazione: ↑ attività corteccia prefrontale mediale (prevalentemente sinistra), ↓ prefrontale dorsolaterale (prevalentemente destra); connettività con aree frontali inferiori, premotorie, cingolate motorie e amigdala (rete motivazione–linguaggio–affetto–movimento). Articolo sotto **CC BY-NC-ND 3.0**.
- **Freestyle Love Supreme Academy**: corso di 8 settimane (storia dell'improvvisazione, dinamiche di gruppo, hook e strofe, "rock a rhyme"); prima lezione "Welcome to the Cypher"; esercizi di fiducia (non descritti). Suggerimenti di parole dal pubblico come motore delle scene (nello spettacolo).
- Rolling Stone/FLS: "gibberish rap" (rappare in parole inventate per rimuovere la paura del giudizio — "Your fear gets taken away"); 16 battute come unità che segnala quando chiudere.
- Drill comuni (word drop / parole lanciate a caso, cambi di tema a tempo, catene di rime): ampiamente diffusi nella pratica, ma **non ho trovato fonti autorevoli** che ne descrivano protocolli o efficacia → **non verificato** come evidenza.

**Limitazioni**: lo studio fMRI descrive correlati neurali, **non** prescrive metodi di allenamento; campione piccolo e solo maschile.

**Applicazione al progetto**
- Modalità "Cypher" con: beat a BPM configurabile (default 85–95), contatore di battute (blocchi di 8/16), **word drop** a intervalli regolari (parole dalla nostra lista, scelte casualmente con seed riproducibile), **cambio tema** temporizzato, modalità "gibberish" (solo ritmo, nessun testo valutato).
- Confronto *improvvisato vs scritto* come esercizio (ispirato al design di Liu et al., senza pretese cliniche).
- Nessuna valutazione automatica di "qualità" del freestyle; solo statistiche descrittive opzionali.

---

## 7. Audio nel browser

**Fonti** (MDN, consultate il 2026-12-08)
- `MediaDevices.getUserMedia()` — https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/getUserMedia
- `MediaDevices.enumerateDevices()` — https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/enumerateDevices
- `MediaStreamTrack.stop()` — https://developer.mozilla.org/en-US/docs/Web/API/MediaStreamTrack/stop
- `MediaRecorder.isTypeSupported()` — https://developer.mozilla.org/en-US/docs/Web/API/MediaRecorder/isTypeSupported_static
- `AudioContext.outputLatency` — https://developer.mozilla.org/en-US/docs/Web/API/AudioContext/outputLatency
- `AudioContext.baseLatency` — https://developer.mozilla.org/en-US/docs/Web/API/AudioContext/baseLatency

Altre fonti (consultate il 2026-12-08)
- WebKit blog, *MediaRecorder API* (23 nov 2020) — https://webkit.org/blog/11353/mediarecorder-api/
- WebKit Bugzilla 290002 (iOS 18.4 beta, mar 2025) — https://bugs.webkit.org/show_bug.cgi?id=290002
- WebRTC testing (legacy) — https://webrtc.github.io/webrtc-org/testing
- WebRTC, *Testing* — https://webrtc.org/getting-started/testing
- Chromium `media_switches.cc` — https://chromium.googlesource.com/chromium/src.git/+/87b5f2ece37da37ef0b0a04da9aee538ef0f9c4b/media/base/media_switches.cc

**Risultati chiave**
- **getUserMedia**: solo in contesto sicuro (HTTPS, `localhost`, `file:///`); altrimenti `navigator.mediaDevices` è `undefined`. Errori: `NotAllowedError` (negato/policy), `NotFoundError`, `NotReadableError` (hardware/OS occupato), `OverconstrainedError` (proprietà `constraint`), più `AbortError`, `SecurityError`, `TypeError`. La promise **può restare pendente** se l'utente ignora il prompt. `deviceId` semplice = preferenza; `{exact: id}` = obbligatorio.
- **enumerateDevices**: contesto sicuro; senza permesso la lista omette i dispositivi non autorizzati e le **etichette sono vuote**; le etichette compaiono quando c'è uno stream attivo o un permesso persistente. Stabilità dei `deviceId` tra sessioni: non indicata nella pagina (**non verificato**).
- **MediaStreamTrack.stop()**: `readyState` diventa subito `ended` (l'evento `ended` **non** viene emesso); la sorgente viene rilasciata solo quando **nessuna** traccia la usa → fermare **tutte** le tracce e azzerare `srcObject` per spegnere l'indicatore del microfono.
- **MediaRecorder / formati**: `isTypeSupported()` va sempre interrogato (Baseline "widely available" dal 2021). WebKit 2020: Safari supporta contenitore **MP4 con AAC** (H.264 per video). Dal bug 290002 emerge che una riscrittura di MediaRecorder in WebKit ha aggiunto **anche WebM** (2025); supporto preciso di `audio/webm;codecs=opus` in Safari: **non verificato**. `audio/webm;codecs=opus` in Chromium/Firefox: incluso nell'esempio MDN ma supporto per browser **non verificato** dalla tabella (non estratta); prassi comune, verificare a runtime.
- **Latenza**: `baseLatency` = latenza di elaborazione dal nodo di destinazione al sottosistema audio; `outputLatency` = stima dal passaggio del buffer al sistema fino all'elaborazione del primo campione dal dispositivo (Baseline 2025, "newly available"). `latencyHint` ("interactive"/"playback") è solo un suggerimento.
- **Flag Chromium per test automatici**: `--use-fake-device-for-media-stream` ("Use fake device for Media Stream to replace actual camera and microphone"; per webrtc.org "feeds a test pattern to getUserMedia()"); `--use-fake-ui-for-media-stream` (evita il prompt dei permessi, utile in CI); `--use-file-for-fake-audio-capture=<file.wav>` ("Play a .wav file as the microphone"; disattivare l'elaborazione audio per evitare distorsioni).

**Limitazioni (latenza/sync)**
- La latenza di input (microfono → `MediaRecorder`) non è esposta da un'API equivalente a `outputLatency`; il totale round-trip varia con hardware, driver, Bluetooth (spesso molto peggiore). La sincronizzazione voce/beat in registrazione richiede **calibrazione** (es. test di tap o loopback) e un offset regolabile dall'utente.
- `MediaRecorder` produce chunk compressi con timestamp non garantiti al campione: per allineamento preciso serve analizzare l'audio decodificato (`decodeAudioData`) o catturare PCM con `AudioWorklet`.
- `echoCancellation`/`noiseSuppression`/`autoGainControl` non sono documentati nella pagina MDN di getUserMedia letta; per voce rap su beat in cuffia conviene disattivarli (comportamento per browser **non verificato**).

**Applicazione al progetto**
- Selettore microfono: chiedere il permesso **prima** di popolare la lista (altrimenti etichette vuote); riascoltare `devicechange`.
- Scelta formato: provare in ordine `audio/webm;codecs=opus` → `audio/mp4` → default del browser, via `isTypeSupported`.
- Pulsante "rilascia microfono" che ferma tutte le tracce.
- Offset di sincronizzazione utente (ms) salvato in locale; mostrare `baseLatency + outputLatency` come informazione.
- Test E2E (Playwright/Chromium) con i tre flag e un file WAV di prova.

---

## 8. Riferimenti di design per il microfono

**Fonti**
- Poly Haven, *License* — https://polyhaven.com/license (consultato il 2026-12-08)
- ambientCG, *License* — https://docs.ambientcg.com/license/ (consultato il 2026-12-08)
- Wikimedia Commons, *Simple media reuse guide* — https://commons.wikimedia.org/wiki/Commons:Simple_media_reuse_guide (consultato il 2026-12-08)

**Risultati chiave**
- **Poly Haven**: asset (HDRI, texture, modelli 3D) in **CC0**; uso libero anche commerciale, attribuzione non richiesta. **Esclusi** da CC0: loghi, avatar, render di esempio, render degli utenti, testi del sito. ToS vietano scraping/data mining senza permesso.
- **ambientCG**: tutti gli asset (file scaricabili e render di anteprima dei materiali) in **CC0 1.0 Universal**; credito facoltativo (testo suggerito disponibile).
- **Wikimedia Commons**: **ogni file ha la propria licenza** (spesso CC che richiedono attribuzione); alcune immagini su Wikipedia sono fair use e non riutilizzabili. Marchi e diritti della persona: non trattati nella pagina letta (**non verificato** qui), ma restano un rischio da considerare per foto di microfoni di marca.

**Limitazioni**: le foto di microfoni reali riproducono spesso design industriali e loghi di marchi (rischio di marchio/trade dress anche con licenza CC sull'immagine).

**Applicazione al progetto**
- Disegnare un **SVG originale** (nessun logo, nessuna sagoma riconoscibile di un modello commerciale specifico): griglia della capsula con pattern a rete (pattern SVG), corpo cilindrico con gradienti lineari per la metallizzazione, anello di separazione, eventuale supporto a ragno stilizzato.
- Realismo con soli strumenti SVG: `linearGradient`/`radialGradient`, `feSpecularLighting`/`feGaussianBlur` con moderazione, ombra morbida.
- Se serve una texture (metallo spazzolato, tessuto antipop), usare **solo ambientCG o Poly Haven (CC0)** e registrare comunque nome asset + URL in un file `ASSETS.md`.
- Stato "registrazione" accessibile: non affidarsi solo al colore (anello rosso + testo/aria-label), animazione del livello da `AnalyserNode` rispettando `prefers-reduced-motion`.

---

## 9. Decisioni raccomandate

1. **Lista parole scritta da noi** (file JSON/TS nel repo, licenza del progetto): ogni voce con grafia, **indice della vocale tonica**, timbro e/o opzionale (`ɛ/e`, `ɔ/o`), s/z sonora opzionale, eventuale categoria. Compilazione manuale con consultazione (non estrazione) di DOP Rai / Treccani / DiPI.
2. **Nessuna dipendenza fonetica esterna nel bundle**: niente eSpeak NG (GPL-3.0+), phonemizer (GPL-3.0+), Hyphenopoly/hypher. Regole G2P italiane scritte da zero (digrammi/trigrammi: *ch, gh, gl(i), gn, sc(i), ci/gi + vocale, qu, h muta*), deterministiche e testate.
3. **Accento**: (a) se scritto (tronche) → usarlo; (b) se la parola è nella lista → usare la lista; (c) altrimenti default **piana**, segnalando "accento presunto" nell'interfaccia e permettendo all'utente di correggerlo con un tocco (correzione salvata nel dizionario personale locale).
4. **Rima = dalla vocale tonica alla fine** in rappresentazione fonologica normalizzata. Livelli: *perfetta* (vocali+consonanti), *imperfetta/consonanza*, *assonanza* (solo vocali), *multisillabica* (≥2 vocali coincidenti da una tonica). e/o aperte-chiuse **unificate di default** (opzione "rima toscana stretta").
5. **Sillabificazione fonologica propria**, separata dall'andare a capo; /sC/ trattato come parametro; geminate divise.
6. **Metrica**: computo con regola dell'ultima tonica, uscita piana/tronca/sdrucciola, sinalefe di default, sineresi/dieresi come opzioni; output con intervallo min–max. Etichette per endecasillabo a maiore/a minore e settenario, puramente informative.
7. **Rap**: griglia a 16 slot per battuta (opzione terzine 12), vista di allineamento sillabe/beat, evidenziazione delle famiglie di rima (interne e multisillabiche), "densità di rima vocalica" ispirata a Malmi et al. **solo descrittiva**; nessun punteggio di qualità né classifiche.
8. **Freestyle**: beat con BPM regolabile, word drop con seed, cambi tema temporizzati, modalità gibberish, contatore 8/16 battute; nessuna pretesa scientifica sui benefici degli esercizi.
9. **Audio**: permesso → enumerazione dispositivi; selezione formato via `isTypeSupported` (webm/opus → mp4 → default); stop di tutte le tracce; offset di sincronizzazione calibrabile; test E2E Chromium con `--use-fake-device-for-media-stream`, `--use-fake-ui-for-media-stream`, `--use-file-for-fake-audio-capture`.
10. **Licenze nel repo**: nessun dato Treccani/Crusca/DOP/DiPI; nessuna risorsa NC (ISDT, ItalWordNet, PAISÀ). Se in futuro si importa qualcosa di aperto (MultiWordNet CC BY 3.0, Wikizionario CC BY-SA 4.0, Morph-it! CC BY-SA 2.0/LGPL), tenerlo in cartella dati separata con propria LICENSE e attribuzione. Documentare ogni fonte consultata in `docs/` con data.
11. **Microfono**: SVG originale senza loghi; texture eventuali solo CC0 (ambientCG/Poly Haven) annotate in `ASSETS.md`.
