
# Sprint 06.1 · Temporal Intelligence

Lavoro su `dev` dalla base 06.0 `e3fd301`. Temporal Intelligence usa il calendario e le ricorrenze esistenti, con week start lunedì e fuso Europe/Rome. La simulazione è locale e non richiede un account AI.

## Uso in demo

1. Avvia Docker Desktop e, dalla radice con Node 24.22.3 e pnpm 11.25.0, esegui `pnpm demo:start`.
2. Apri [Strategia nella demo](http://127.0.0.1:5174/#/strategy), poi **Scenario Lab**. Imposta titolo e date.
3. **Macro** confronta i totali e accetta ipotesi per categoria. **Micro** mostra la fotografia, permette di aggiungere, spostare e rimuovere elementi e di verificarne gli slot. **Dinamica** aggiunge routine e sospensioni con date di efficacia, con riepiloghi per giorno, settimana, mese o anno. Attiva **Analisi avanzata** per configurare vincoli obbligatori o preferenze.
4. Seleziona le fonti e usa **Importa fotografia**. Disattiva le fonti del calendario per un’analisi solo manuale. Puoi scegliere una stagione esistente anche in un’alternativa.
5. Calcola l’anteprima e salva. Usa **Duplica** per mantenere la stessa fotografia, **Confronta** per selezionare fino a quattro alternative e **Verifica fotografia** per rilevare differenze nelle fonti attuali. **Aggiorna fotografia** è una scelta esplicita, anche durante una modifica.

## Modello e contratti per il 06.2

- `packages/contracts/strategy/strategic-time.d.ts` definisce `TimeSelection`, `TimeSnapshot`, `TimeHypotheses` e `TimeAnalysis`. `timeSnapshot.ts` acquisisce le fonti in una transazione PostgreSQL in sola lettura con visione coerente. L’impronta è canonica rispetto all’ordine delle proprietà JSON. I record strategici conservano fotografia, ipotesi e risultato in JSONB già versionato. Nessuna nuova migrazione.
- `evaluateTime(snapshot, hypotheses)` è deterministico e non accede al database. Usa gli intervalli del calendario e le funzioni esistenti per ricorrenze, giorni civili e sottrazione di intervalli. Gli eventi INFO non occupano tempo, REST lo protegge. La stessa missione multi-area usa l’area principale. Il tempo sovrapposto viene contato una sola volta e ripartito fra le aree e categorie concorrenti. Il completato riporta durata di calendario. L’effettivo resta sconosciuto a livello di slot.
- `POST /strategic/time/snapshot` riceve `from`, `to` inclusivi e `selection`. `POST /strategic/simulate` e le scritture `/strategic/records` accettano `temporalStudy` con ipotesi e, facoltativamente, `fingerprint` e `reuse: { id, version }`. Il server ricava la fotografia, rifiuta con 409 se l’impronta attesa non coincide e continua a leggere gli scenari precedenti. `GET /strategic/time/:id/freshness` confronta le fonti del periodo senza aggiornare lo scenario.
- I risultati separano carico aggregato, fattibilità per orario, conflitti, fasce protette, frequenze, violazioni e impegni rimossi. Gli aggregati manuali senza orario vengono ripartiti per giorni civili. Se manca la disponibilità, l’eventuale eccesso è calcolato sul solo limite fisico, mentre la disponibilità residua resta sconosciuta.
- Le stagioni entrano nella fotografia con dati e versione. Le priorità e i vincoli testuali restano contesto. Le variazioni effettive della simulazione vanno espresse come fasce, routine, ipotesi o soglie del periodo. Nessuna scrittura sul calendario reale.

## Verifiche e limiti

- Node 24.22.3 e pnpm 11.25.0. Lint, typecheck e build superati. 22 test mirati in 5 file, inclusa la regressione del calendario, superati su PostgreSQL `audit` dedicato con la catena consolidata applicata da zero. Vite segnala ancora il bundle iniziale sopra 500 kB.
- Prove con dati sintetici per importazione, sovrapposizioni, INFO, annullati, riposo, notte a cavallo di due giorni, giornata DST da 23 ore, frequenza settimanale con nuova sessione, sospensione efficace, confronto, concorrenza della fotografia, salvataggio e calendario invariato.
- Browser con l’API del progetto su audit. Verificati importazione, anteprima con 240 minuti ipotetici, salvataggio, reload, verifica di una fotografia invariata, duplicazione e confronto. La verifica iniziale aveva trovato un falso positivo per le chiavi riordinate da JSONB. Il caso è ora coperto anche in integrazione.
- Fino a 366 giorni per scenario, 31 in Micro e 5.000 elementi per fotografia. La vista Micro usa un’agenda paginata e controlli espliciti. Griglia con trascinamento, automazione di collocamento, benchmark di grandi volumi, collaudo mobile/accessibilità approfondito e rifiniture visive restano per la fase conclusiva. Le frequenze sono proiezioni delle sessioni e non riscrivono le regole originali. Il costo opportunità è espresso dai minuti e dagli impegni rimossi, senza un punteggio.
