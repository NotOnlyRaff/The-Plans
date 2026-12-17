
# Sprint 06 · Strategic Life Planner

Per l’analisi temporale operativa e i contratti successivi, vedi [Sprint 06.1 · Temporal Intelligence](sprint-06.1.md).

> Rapporto storico del branch. Integrato su `dev` nello Sprint 06.0: le migrazioni 0020/0021 sono ora 0014/0015. Stato attuale in [sprint-06-alignment.md](sprint-06-alignment.md).

Prima implementazione su `feature/strategic-life-planner`, base locale `3c80401` dello Sprint 05.7. Sul checkout `dev` era presente lavoro 05.8, incluso un test non committato. Il ramo strategico ha un worktree indipendente.

## Percorsi operativi

- **Visione** salva sette categorie, data precisa, periodo civile o orizzonte indefinito. Sospensione, archivio e riattivazione mantengono le revisioni. I principi esistenti sono letti dal catalogo del Reattore.
- **Orizzonte** usa la stessa risposta HTTP per Universo temporale, Timeline e Mappa. Progetti, obiettivi e traguardi sono letti dai record esistenti. Gli obiettivi si aggiornano in `goals` e `goal_areas`; zero aree significa indipendente. La mappa mostra collegamenti canonici e relazioni di dipendenza, sinergia e conflitto. Le dipendenze cicliche sono rifiutate.
- **Indicatori** quantitativi e qualitativi hanno revisioni. Traguardi e frequenze interrogano milestone e occorrenze canoniche. Lo stato di una missione non determina il conseguimento dell'obiettivo.
- **Scenario Lab** supporta anteprima, scrittura esplicita, revisione, duplicazione e confronto. Tempo in minuti, saldo e riserva in centesimi di EUR, intervalli con varianti sfavorevole/centrale/favorevole. Un dato vuoto resta sconosciuto. La dimensione strategica può leggere le dipendenze dirette e indirette di un obiettivo, e la matrice registra impatti e probabilità dichiarate. Il salvataggio calcola una nuova base di confronto; le basi precedenti restano nello storico.
- **Stagioni, revisioni e decisioni** sono record persistenti e archiviabili. Le stagioni possono leggere frequenze, sovrapposizioni e disponibilità dallo stesso calendario. La revisione permette di impostare il prossimo checkpoint. Il diario tiene distinte aspettative e conseguenze osservate.

## Dati e integrazione

Le route sono in `apps/api/src/strategic` sotto `/strategic`. Il browser usa la stessa API HTTP dell'applicazione. Le migrazioni additive `0020_strategic_foundation` e `0021_strategic_indicators` creano record, revisioni e relazioni con FK verso gli obiettivi. Le API usano versioni attese per i record strategici e il timestamp PostgreSQL dell'obiettivo per i goal canonici. La preferenza della vista Orizzonte è l'unico dato locale al browser di questo modulo.

I contratti futuri JARVIS sono in `packages/contracts/strategy/strategic.d.ts`. Un eventuale collegamento deve passare dal runtime e dal Proposal Engine già esistenti. Lo Sprint 05.8 contiene già `0013`. I nomi strategici sono distinti, ma il journal Drizzle, la catena degli snapshot e `apps/api/src/app.ts` vanno riconciliati prima di applicare i due rami insieme. Verificare installazione pulita e upgrade dal ramo integrato. Nessuna migrazione sul personale durante questo lavoro.

## Demo su Windows

Dal worktree strategico avvia Docker Desktop, seleziona Node 24.22.3 e pnpm 11.25.0, poi esegui `pnpm install --frozen-lockfile` e `pnpm demo:start`. Apri [Strategia nella demo](http://127.0.0.1:5174/#/strategy). Il launcher usa il database Demo Universe e applica le migrazioni del checkout: usalo con un ambiente demo compatibile con questa base oppure dopo aver consolidato la catena con il 05.8. Se un'altra sessione usa già la demo, non sostituirla con questo launcher. Il collaudo di questo ramo è avvenuto invece in un database sintetico `audit`, su porte separate.

Per i test PostgreSQL mirati, imposta `THE_PLAN_STRATEGIC_TEST_DATABASE_URL` su un database usa e getta chiamato `audit`, dopo aver applicato le migrazioni a quell'indirizzo esplicito, poi esegui `pnpm --filter @the-plan/api test strategic.integration.test.ts`.

## Verifiche eseguite

- Con Node 24.22.3 e pnpm 11.25.0 sono passati lint, typecheck, test e build. Suite ordinaria: 81 test web e 62 API passati, 65 saltati senza le rispettive configurazioni di integrazione. Le prove unitarie strategiche coprono tutte le sette combinazioni, importi in centesimi, dati assenti, periodi civili e i giorni DST di 23 e 25 ore. Il nuovo modulo web viene caricato a richiesta (35,95 kB). Vite continua a segnalare il bundle iniziale sopra 500 kB.
- Migrazioni da zero e 3 test strategici passati anche sul PostgreSQL dedicato `the-plan-strategic-audit` in loopback sulla porta 5546. Una precedente ripetizione ha fallito per connessione rifiutata sulla porta 5434 dopo l'arresto della demo. Il nuovo collaudo ha usato un container indipendente. Verifiche: reload API, concorrenza 409, unico obiettivo multi-area, cicli, quattro tipi di indicatori, conteggio milestone, dipendenze in anteprima e zero scritture in missioni/sessioni durante la simulazione.
- Nel browser, su 5386 con API di prova, l'obiettivo sintetico multi-area è visibile in tutte le modalità. La voce Visione è rimasta dopo il reload. L'anteprima economica ha restituito 130,30 EUR e il salvataggio ha reso lo scenario visibile nell'elenco. Controllo mobile a 390 × 844 senza overflow orizzontale. La prova ha evidenziato scorrimento nei nodi lunghi della mappa, corretto nella build finale con titolo compatto e testo completo nel dettaglio. La correzione mobile finale non è stata ricontrollata visivamente.

## Limiti e prossima ripresa

- Scenario Lab usa totali dichiarati. Mancano ancora calendario reale come fonte della simulazione, flussi economici per data, sensibilità per variabile, alternative strutturate, proiezioni di liquidità intermedie e altri metodi avanzati. L'avviso sulla base usa date di aggiornamento aggregate e conteggi delle principali entità; non copre tutte le dipendenze o preferenze.
- Restano da aggiungere uno storico dedicato alle modifiche degli obiettivi strategici, risorse condivise, associazioni esplicite tra visione e obiettivi, revisione/abbandono dedicati, modifica o rimozione delle relazioni e panoramica oltre i primi 1.000 elementi.
- Le stagioni conservano priorità e vincoli dichiarati come testo. Non sono ancora confrontate con obiettivi specifici, soglie strutturate o tempo effettivo registrato. Revisione manuale e data del prossimo checkpoint persistono; ricorrenza automatica e controlli adattivi non sono attivi.
- La stanza è una pagina responsive del Living Universe. Non è ancora una proiezione del Window Manager. Il prossimo blocco dovrebbe consolidare la simulazione temporale canonica e la proiezione economica per data prima di ampliare il repertorio di metodi.
