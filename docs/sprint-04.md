# Sprint 04 · Temporal Command

## Stato

Fase A parziale. Nessun calendario operativo è stato dichiarato completo. La verifica del Task Engine dello Sprint 03 e l'applicazione delle migrazioni su PostgreSQL restano prerequisiti per le viste reali.

## Modello iniziale

- `the_plan.tasks` rimane il record universale della missione, con scadenza indipendente dalla pianificazione.
- `the_plan.schedule_blocks` contiene intervalli assoluti e un FK obbligatorio verso `tasks.id`. Più blocchi possono puntare allo stesso task. `occurrence_key` è predisposto, ma il collegamento a una ricorrenza non è ancora validato dal servizio e quindi non viene accettato dalle API di creazione.
- `the_plan.calendar_events` contiene appuntamenti con collegamenti facoltativi a task e progetto. Gli intervalli possono attraversare la mezzanotte. Gli istanti richiedono un offset esplicito; l'interfaccia locale italiana e i giorni DST vanno ancora implementati.
- `recurrence_rules` e `recurrence_exceptions` dello Sprint 03 rimangono la fonte delle ricorrenze. Non vengono creati nuovi task per le occorrenze.

La migrazione `0002_temporal_core.sql` è additiva e segue `0001_universal_missions.sql`. Non inserisce eventi, task o disponibilità inventati.

## API iniziali

- `GET /calendar?from=<ISO>&to=<ISO>[&areaId=<id>]`: intervallo massimo 366 giorni; restituisce `blocks`, `events`, `conflicts`. `from` e `to` sono istanti ISO con offset esplicito e l'estremo finale è esclusivo. La risposta è limitata a 2000 record per tipo: la paginazione è ancora da implementare.
- `POST /schedule-blocks`: `{taskId, startsAt, endsAt, flexibility?}`. Il task deve esistere e non essere nel cestino.
- `POST /calendar-events`: `{title, notes?, taskId?, projectId?, startsAt, endsAt, flexibility?}`.
- `PATCH /schedule-blocks/:id` e `PATCH /calendar-events/:id`: modifica dell'intervallo e/o della flessibilità.
- `DELETE /schedule-blocks/:id` e `DELETE /calendar-events/:id`: rimozione del record temporale. Per ora non esiste un cestino temporale.

`FIXED` e `FLEXIBLE` sono i due valori disponibili. Le sovrapposizioni sono segnalate senza bloccare il salvataggio. I filtri per area coprono l'area primaria e l'appartenenza diretta del task, ma devono ancora includere tutte le relazioni indirette con progetti e obiettivi.

## Rimandato allo Sprint 04 (checkpoint 03.7)

- Pianificazione di una missione su più giorni: oggi `tasks.scheduled_on` è un solo giorno e `schedule_blocks` accetta solo intervalli con orario. Serve una decisione di modello (più blocchi, intervallo di date o occorrenze pianificate) prima dell'implementazione.
- Time Navigation nel Command Center mostra «Eventi del calendario non ancora collegati»: la lettura di `GET /calendar` è parte delle viste calendario.

## Prossimi incrementi

1. Verificare su un database isolato entrambe le migrazioni e il Task Engine dello Sprint 03. Completare Task Matrix e dettaglio task.
2. Collegare i blocchi alle occorrenze con validazione della chiave, conservare lo storico e introdurre disponibilità e preferenze locali.
3. Implementare viste giorno, settimana e mese con query per intervallo, fascia senza orario e modalità mobile.
4. Aggiungere modifica accessibile, trascinamento, anteprima dei conflitti e conferma delle proposte.
5. Integrare Time Navigation, sei aree e comandi Jarvis sullo stesso servizio.
6. Eseguire i 28 scenari richiesti e lo scenario Musica su dati di test isolati, poi ispezionare visivamente desktop e mobile.

## Verifiche di questa sessione

Le compilazioni TypeScript API e web, la build TypeScript API e la build Vite web sono riuscite tramite gli eseguibili locali. ESLint è passato. I test API hanno superato 15 casi, inclusi due controlli di input temporale; i test web preesistenti hanno superato 43 casi. Il comando `pnpm` nel terminale dell'agente non ha restituito output entro il timeout, quindi le verifiche sono state eseguite con gli eseguibili locali equivalenti. La generazione SQL tramite Drizzle è riuscita. PostgreSQL non è stato raggiunto perché Docker Desktop non era avviato. Nessun dato personale è stato modificato.
