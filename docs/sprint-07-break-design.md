# Sprint 07.D · THE BREAK — design

**Direzione** · Roots. Rhythm. Soul. · **8 dicembre 2026**

Il sonoro è il tema del mondo e il vinile è il suo controllo principale. La prima schermata associa a ogni traccia il numero, il nome della destinazione e un’azione «Apri traccia». Il corpo del giradischi rimane fermo mentre il disco ruota. La base, il braccio, la puntina, il perno, l’anello stroboscopico e i comandi meccanici rendono l’oggetto riconoscibile. Il braccio è in posizione di riposo e l’oggetto serve a navigare. L’ascolto e gli strumenti audio appartengono alle schermate dedicate.

Il World Shell mantiene lo sfondo Living Universe. Il portale riprende dalla v1.2 il verde oliva quasi nero `#171813`, le superfici `#22231d`, le linee `#414138`, il crema `#f5edda`, l’oro `#edc15b`, la salvia `#b6c8a0`, il rosso vintage `#e7795e` e la carta crema `#e9dfc7`. I token sono locali al mondo. Titoli densi, numeri monospaziati e la carta dell’etichetta riprendono il contrasto editoriale dell’archivio originale. Per capire geometria, materiali e collocazione dei componenti è stato consultato il manuale del Technics SL-1200G, usato solo come riferimento funzionale. [Manuale Technics, parti del giradischi](https://www.technics.com/content/dam/Panasonic/au/en/PDF/Operating-Instructions-SL-1200G.pdf#page=10)

## Mappa del mondo

Le route del mondo partono da `#/mondo/break`. I moduli sono organizzati per uso, dal riepilogo alla produzione. Le schermate operative e i laboratori hanno un accesso diretto. La barra del mondo riporta al giradischi.

| Traccia | Sezione | Sottopercorso | Contenuto in primo piano |
|---|---|---|---|
| 01 | The Dashboard | `dashboard` | Stato della pratica e azioni rapide |
| 02 | The School | `school` | Percorso, lezioni e attività |
| 03 | The Roots | `roots` | Atlante e contesto culturale |
| 04 | The Crates | `crates` | Dischi, ascolti, analisi e biblioteca |
| 05 | The Theory | `theory` | Ritmica, armonia e pratica strumentale |
| 06 | The Studio | `studio` | Produzione, FL Studio e strumenti |
| 07 | The Lab | `lab` | Accesso ai singoli laboratori |
| 08 | The Workshop | `workshop` | Progetti, versioni e diario musicale |

Glossario e impostazioni hanno link vicino alla ricerca della tracklist. Il portale riceve le destinazioni dal router. Il filtro dei moduli è un controllo separato dal filtro dei contenuti delle singole sezioni.

## Composizione del portale

```text
Desktop e laptop
┌───────────────────── Barra del mondo e ritorno ───────────────────┐
│ Roots. Rhythm. Soul. · THE BREAK        Introduzione · Vista compatta│
├─────────────────────────────────────────────────────────────────────┤
│                                       │ Traccia selezionata         │
│          Giradischi e vinile          │ Nome e descrizione          │
│                                       │ Prec. · Apri · Succ.        │
├──────────── Tracklist · Glossario · Impostazioni · Cerca ───────────┤
│ 01 Dashboard · 02 School · 03 Roots  · 04 Crates                    │
│ 05 Theory    · 06 Studio · 07 Lab    · 08 Workshop                  │
└─────────────────────────────────────────────────────────────────────┘

Telefono
┌─────────────────────────────┐
│ Barra del mondo             │
│ Titolo e Vista compatta     │
│ Giradischi                  │
│ Traccia · Prec. Apri Succ.  │
│ Tracklist · Cerca           │
│ Glossario · Impostazioni    │
└─────────────────────────────┘
```

Il giradischi e il pannello della traccia passano in una colonna sotto 720 px. L’indice ha quattro colonne su desktop, due sotto 930 px e una sotto 520 px. In vista compatta il pannello della traccia, i pulsanti e l’elenco restano disponibili, mentre la grafica viene smontata. La viewport mobile mantiene i pulsanti di navigazione a 44 px di altezza e restringe il blocco del gesto alla superficie del vinile per lasciare scorrere il resto della pagina.

Nei laboratori il controllo del suono va accanto allo strumento che lo usa. Le schermate con dati hanno stati espliciti per lista vuota, caricamento e errore. Un laboratorio MIDI deve distinguere tra accesso non supportato, autorizzazione non concessa e dispositivo non collegato. Tastiera del computer e controlli locali restano accessibili dove applicabili. Per le bozze dei contenuti vale il comportamento dell’editor scelto dal modulo, mentre il portale conserva solo le preferenze di navigazione della sessione.

## Gesto e accessibilità

La v1.2 calcola `atan2` dal centro del vinile, normalizza ogni variazione in un semicerchio firmato e divide un giro per il numero di tracce. Il portale React conserva quella matematica. Aggiunge una zona centrale neutra, cattura il puntatore durante il gesto, aggiorna l’anteprima al massimo una volta per fotogramma e annulla la rotazione in caso di `pointercancel`. Al rilascio, la posizione viene arrotondata al settore più vicino e il disco si allinea all’indicatore fisso. Un tocco sull’anello seleziona direttamente il settore associato.

Il controllo del vinile espone il nome e la posizione della traccia. Le frecce cambiano sezione selezionata, Home e Fine raggiungono gli estremi e Invio apre la destinazione. «Precedente», «Successiva» e i link della tracklist offrono la stessa navigazione con un gesto semplice. Il pannello aggiorna testo e numero insieme al vinile e l’indice evidenzia la selezione. La modalità a movimento ridotto rimuove l’interpolazione di 230 ms al termine del gesto. Il disco resta fermo dopo lo snap. La ricerca considera nome e descrizione ignorando accenti e maiuscole. [W3C, alternative ai movimenti di trascinamento](https://www.w3.org/WAI/WCAG22/Understanding/dragging-movements)

L’identificativo della traccia selezionata e la vista compatta restano in `sessionStorage`, con fallback alle route quando la memoria del browser è disabilitata. Per sincronizzare la ripresa quando si entra in un modulo dalla barra o da un indirizzo diretto, il router passa l’identificativo della traccia a `rememberBreakTrack`.

## Asset e rendering

L’arte è originale, prodotta con OpenAI ImageGen per THE BREAK l’8 dicembre 2026. Due sprite ortografici trasparenti sono stati separati dall’atlante e ottimizzati in WebP, mantenendo l’alfa. Il progetto include solo i due file ottimizzati e non redistribuisce immagini di catalogo o risorse proprietarie. Il controllo interattivo è HTML/CSS moderno. Metallo, gomma, scanalature e riflessi provengono dal render, mentre etichetta, numeri, fuoco e indicatore sono elementi DOM.

| File in `apps/web/src/worlds/break/portal/assets/` | Dimensioni | Peso |
|---|---:|---:|
| `turntable.webp` | 980 × 760 | 91.554 B |
| `record.webp` | 600 × 600 | 45.450 B |
| Totale | | 137.004 B |

Separare disco e base permette di ruotare il primo in tempo reale con una trasformazione CSS e lasciare intatti braccio e comandi. La vista fissa sacrifica lo spostamento continuo della puntina e il cambio di prospettiva del 3D. Il componente non richiede WebGL, canvas, un AudioContext o un ciclo di rendering quando il disco è fermo. Lo smontaggio del portale cancella un eventuale frame di trascinamento ancora in coda.

## Verifiche svolte sul portale

Con Chromium e Playwright, su un montaggio di prova del componente, sono stati verificati frecce, Home, Fine, Invio, avanzamento circolare dei pulsanti, selezione con clic, trascinamento attraverso il limite ±180° e snap, navigazione con ricarica, ricerca, ripresa e modalità compatta. Su viewport touch emulata a 390 × 844 sono stati provati tap, trascinamento reale con eventi touch, annullamento e ripristino, movimento ridotto e assenza di overflow orizzontale. A 1024 × 768 è stata verificata l’assenza di overflow. Sono stati esaminati gli screenshot desktop, laptop e mobile. Gli screenshot di questo controllo sono in `.local/break-portal-check/` ed esclusi da Git.

Il montaggio di prova usa collegamenti sintetici e sfondo neutro. L’ingresso dal Living Universe, la sincronizzazione con il router reale e le schermate specialistiche richiedono il collaudo del mondo integrato.
