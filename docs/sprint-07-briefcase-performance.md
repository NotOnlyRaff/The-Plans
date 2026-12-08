# Sprint 07.C · THE BRIEFCASE — prestazioni

Misure effettuate l’8 dicembre 2026 in locale su Windows, con Node 24.22.3, Vite 8.4.1 e lo stesso lockfile. La base è `origin/dev` a `3a9b99e`, con THE BODY. I valori sono l’output Vite in kB decimali.

| Risorsa | Base | Branch | Caricamento |
|---|---:|---:|---|
| JS iniziale | 562,29 kB / 176,39 gzip | 563,03 kB / 176,80 gzip | Caricamento della home |
| CSS iniziale | 107,18 kB / 24,05 gzip | 107,18 kB / 24,05 gzip | Caricamento della home |
| JS di The Briefcase | — | 44,70 kB / 12,12 gzip | Apertura del mondo |
| CSS di The Briefcase | — | 11,25 kB / 2,94 gzip | Apertura del mondo |
| JS finanza | — | 20,79 kB / 6,09 gzip | Apertura di Career Finance o Project Finance |
| CSS finanza | — | 3,70 kB / 1,08 gzip | Apertura della finanza |
| WebP chiusa/aperta | — | 60.046 B / 100.528 B | Portale, rispettivamente stato iniziale e prima apertura |

L’incremento del JS iniziale è 0,74 kB, pari a circa lo 0,13%. I riferimenti per il lavoro erano +2 kB al JS iniziale, meno di 20 kB compressi per il mondo e meno di 200 kB complessivi di immagini. Il warning Vite sopra 500 kB riguarda chunk già presenti in base.

L’ultima prova su Chrome headless locale ha osservato 3 ms e 6 ms di durata della richiesta rispettivamente per il WebP chiuso e aperto. Sono tempi di trasferimento sulla macchina di test, non tempi di percezione o di rendering completo. La modalità compatta evita le immagini se attiva all’ingresso, la versione chiusa viene caricata prima di quella aperta. All’uscita, il browser smonta la scena. Il portale non crea un canvas, timer di frame o contesto WebGL propri.

Le schede professionali sono caricate per sezione e pagina, i grafici economici al bisogno. Il client carica i dettagli di una missione solo aprendo i documenti collegati. Le selezioni e l’albero hanno limiti dichiarati. Rimangono da misurare la coda dei tempi con grandi volumi, la latenza su telefono fisico, il frame rate su hardware reale e i piani delle query su un archivio esteso. Il collaudo browser include una viewport touch emulata.
