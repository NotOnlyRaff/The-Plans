# Sprint 02A · Holographic Command Center V2

Per i controlli correnti e la persistenza del layout consulta lo [Sprint 02B](sprint-02b.md).

## Composizione

Lo stato espanso del Reattore usa l'ambiente cosmico esistente senza cambiare renderer, API o database. La sfera originale si contrae a una sorgente di energia di 68 px in alto al centro. La console JARVIS occupa il centro della scena, mentre Mission Control e Time Navigation sono proiezioni prospettiche laterali. Un SVG sottile, ruotato in prospettiva 3D, forma l'ellisse orbitale e i marcatori. Il dock inferiore è un arco con sei posizioni.

Il file `docs/references/command-center-target.png` non era presente nel repository. La composizione segue quindi le coordinate e i materiali indicati nella specifica: 1440 × 900 come base, proiezioni laterali al 5–31% e 69–95%, console al 48% dell'altezza, mini-Reattore all'11% e dock nell'ultimo tratto della scena. Le proiezioni hanno angoli tagliati, scanline tenui e bordi parziali. La trasparenza lascia percepire le galassie dietro il sistema.

## Componenti e stato

- `CommandCenter` conserva apertura/chiusura del Reattore. La Home chiusa mantiene i componenti degli Sprint 01.x.
- `HolographicCenter` conserva Overview/Focus, la proiezione mobile e il periodo temporale. Non include ancora gestione libera delle finestre.
- `JarvisConsole` esegue soltanto comandi locali tramite `resolveLocalCommand`. `aiuto`, `priorità`, `timeline`, `panoramica` e `home` funzionano; un comando sconosciuto produce una risposta esplicita. Nessun modello AI è collegato.
- `Projections` rende stati neutri: «Nessun dato» per le attività e una griglia temporale priva di eventi. DAY/WEEK/MONTH cambia il periodo strutturale visibile.
- `CommandDock` espone Home, Moduli e Timeline. Ricerca, nuovo task e Workspace sono disabilitati e identificati come futuri.
- `OrbitalField` è decorativo e non intercetta input. Testo, comandi e focus sono HTML accessibili.

Ingresso e uscita combinano contrazione/spostamento del Reattore, formazione della console, materializzazione delle proiezioni e dock con ritardi sovrapposti, per circa 1,2 s. I controlli diventano disponibili appena montati. `prefers-reduced-motion` annulla animazioni e transizioni della scena. Il puntatore applica una parallasse di massimo pochi pixel al piano orbitale.

Su desktop Focus porta una proiezione in primo piano e riduce la console, ancora utilizzabile, sulla destra. Escape o «Panoramica» ripristinano Overview. Su mobile è visibile una sola proiezione alla volta, scelta mediante due controlli, mentre il mini-Reattore e Jarvis restano raggiungibili. Il dock conserva bersagli di almeno 34 px di diametro e pulsanti di circa 58 px di altezza.

## Verifica effettiva

Chrome headless su Windows, pagina Vite locale:

- 1440 × 900: Overview, Focus Priorities e Focus Timeline; tutti i sei elementi principali riconoscibili e nessuno scroll verticale.
- 1366 × 768: Overview; proiezioni separate dalla console e nessuna sovrapposizione di testo dopo la correzione della nota laterale.
- 390 × 844: Overview, scelta della proiezione e Focus Timeline; Core, console, proiezione e dock dentro il viewport.
- Input locale `aiuto`, cambio DAY, Escape per tornare alla panoramica, Home per richiudere, dock disabilitato e preferenza di movimento ridotto.
- Regressione browser dello Sprint 01.3: Home, crescita delle sei sfere, geometria, tastiera e touch emulato superati.

Il test browser ripetibile è `node apps/web/test/browser/holographic-command-center.mjs` con Vite attivo. Gli screenshot reali sono in `.local/sprint-02a/`: `overview-1440x900.png`, `focus-priorities-1440x900.png`, `focus-timeline-1440x900.png`, `overview-1366x768.png`, `mobile-390x844.png`, `mobile-timeline-390x844.png`, `mobile-focus-390x844.png`. `.local` è esclusa da Git. Il test usa Chrome installato in Windows; `THE_PLAN_CHROME` e `THE_PLAN_TEST_URL` possono selezionare un'altra installazione e URL locali.

## Limiti

La Task Matrix, il calendario reale, la ricerca, la creazione task, Workspace e Jarvis AI non sono implementati. Non esiste un window manager con drag, resize o persistenza. La vista mobile è stata verificata con emulazione touch di Chrome, non su un dispositivo fisico. Il confronto pixel per pixel con il mockup approvato non è possibile finché il riferimento non viene aggiunto al repository.
