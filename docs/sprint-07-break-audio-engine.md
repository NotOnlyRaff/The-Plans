# Sprint 07.D · THE BREAK — laboratorio audio e MIDI

Il laboratorio carica un modulo separato dalla home. Ogni sessione possiede un motore Web Audio creato su un gesto di riproduzione. Il bus interno passa attraverso un compressore di protezione, un analizzatore e il volume di uscita. Il volume iniziale è 24%, il massimo del controllo è 70%. I controlli di silenzio e stop restano accessibili. Lo stop annulla le note e il trasporto. Il cambio di laboratorio e l’uscita chiudono il contesto e rimuovono i listener del componente. La pagina nascosta ferma il trasporto. Decodificare un file selezionato può creare il contesto senza avviare alcuna riproduzione.

## Modello e limiti per strumento

| Area | Comportamento |
|---|---|
| Piano, scale, accordi | Temperamento equabile, `f = 440 · 2^((MIDI−69)/12)`. Le lettere seguono i gradi e gli accidenti correggono il semitono. Il pentagramma didattico rappresenta note e durate brevi con etichette accessibili. |
| Ritmo | L’intervallo di una sottodivisione è `60 / BPM / suddivisione`. Il timer riempie una finestra di circa 105 ms sul clock audio. Scarta step già trascorsi e limita swing/microtiming. Il display si sincronizza con lo step udibile. |
| Ear training | Esercizi ripetibili per categoria e livello, risposta, spiegazione e tentativi registrabili in PostgreSQL. |
| Campionatore | Il file selezionato è decodificato localmente. Sono supportati fino a 24 MiB in ingresso e 120 s mono/stereo nel lab. Il ritaglio è un riferimento all’intervallo. Il repitch cambia insieme altezza e durata, i fade agiscono sui frammenti non ripetuti. Il file originale rimane intatto. |
| Sintesi | Oscillatore, filtro, ADSR e LFO sul pitch. Inviluppo e velocity determinano il guadagno individuale. |
| Effetti | EQ, compressione, delay, riverbero e saturazione con parametri espliciti e confronto A/B di un segnale noto. Modelli didattici Web Audio, senza emulazione di plugin commerciali. |
| Analisi | Forma d’onda, FFT a 2048 campioni, picco, RMS e conteggio campioni all’unità. dBFS = `20 · log10(ampiezza)`. Sono misure della finestra interna. Il visualizzatore si attiva quando il motore è in esecuzione. |
| MIDI | L’utente abilita Web MIDI da un gesto, senza SysEx. Note On, Note Off, velocity zero, canali e Control Change sono trattati separatamente. La disconnessione rilascia le voci. I pad e i canali dell’Akai dipendono dal preset fisico. |

I preset ritmici, le progressioni, i tentativi e le configurazioni del campionatore salvano solo metadati. L’audio originale selezionato diventa un file persistente soltanto dopo un upload esplicito, con fonte dichiarata. Il browser riceve il file dallo stesso host e non fa richieste a servizi musicali. I file possono anche essere collegati a versioni di progetto, ascolti e analisi.

Limiti: la compatibilità dei codec varia secondo il browser. Un controller fisico e una catena reale di monitoraggio non fanno parte del collaudo automatico. Il test MIDI deterministico riguarda il parsing, mentre il fallback è verificabile senza hardware. [Web Audio](https://www.w3.org/TR/webaudio/) · [Web MIDI](https://www.w3.org/TR/webmidi/) · [Manuale MPK Mini Plus](https://cdn.inmusicbrands.com/akai/attachments/mpkminiplus/MPK%20mini%20Plus%20-%20User%20Guide%20-%20v1.2.pdf)
