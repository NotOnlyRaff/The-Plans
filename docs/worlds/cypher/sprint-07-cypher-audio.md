# Sprint 07.E · THE CYPHER — The Mic

## Consenso

Il microfono è spento finché l'utente non preme «Accendi il microfono»; il browser chiede il permesso. Acceso non significa registrare: serve «Registra». Alla fine (o con «Spegni il microfono», o lasciando la pagina) tutte le tracce vengono fermate e l'indicatore del sistema si spegne. Permesso negato: messaggio chiaro, nulla registrato. Il microfono illustrato del portale non attiva mai quello del dispositivo.

## Registrazione

- Formato scelto a runtime con `MediaRecorder.isTypeSupported` (Opus in WebM o Ogg, poi MP4); nessuna ipotesi sul browser.
- Ingresso selezionabile; elaborazioni automatiche del browser disattivate (eco, rumore, guadagno).
- Oscilloscopio dal vivo con `AnalyserNode`.
- Dopo lo stop: ascolto, forma d'onda e misure prima di decidere se salvare. «Scarta» chiede conferma.

## Misure (solo verificabili)

Calcolate sul segnale decodificato (`mic/measure.ts`): durata, picco in dBFS con avviso di possibile clipping, RMS in dBFS, regioni di silenzio sotto −45 dBFS lunghe almeno 400 ms. Nessuna valutazione di intonazione, timbro o qualità.

## Latenza

Il browser non espone in modo affidabile la latenza d'ingresso: l'allineamento con la base è un offset manuale in millisecondi, salvato con la take.

## Archiviazione

Upload binario (`application/octet-stream`, metadati nell'header `x-cypher-take`), limite 100 MB, tipo verificato dai magic byte, file privato in `PLAN_ATTACHMENT_DIR/cypher`. Nessun invio a servizi esterni; JARVIS vede solo i metadati. Take collegabili a testo (con versione), sessione, interpretazione; preferite; archiviazione; eliminazione definitiva in due tempi.

## Verifica

Browser Chromium con `--use-fake-ui-for-media-stream --use-fake-device-for-media-stream`: accensione, registrazione di 2,5 s, revisione con misure, salvataggio (WebM, 3,4 s) e riproduzione dall'API. Non è una prova con un microfono reale né su Safari/Firefox.
