# Sprint 05 · Mind & Experience · punto di ripresa

Base comune: `6a2470d` sul branch `feature/jarvis-mind-experience`. Contratto: `docs/sprint-05-parallel-contract.md`. Nessun merge o push. Il database personale e le credenziali non sono stati consultati o modificati.

| Blocco | Stato | Risultato e limite |
| --- | --- | --- |
| Checkpoint condiviso | VERIFIED | Base `629b793` per 04+05.1, contratto `6a2470d`, due worktree separati. Pre-checkpoint lint/typecheck/build, 77 web e 39 API senza DB. |
| Memoria e SQL | IN PROGRESS | Contratto TypeScript, schema Drizzle e migrazione di sviluppo `0010_memory_foundation`, ricerca FTS italiana, route locali per lista/creazione/modifica/eliminazione con versioni. Persistenza verificata in `audit_mind`; route non montate nel composition root di Agency. Contraddizioni, sostituzioni e fonti richiedono completamento. |
| Context Engine | IN PROGRESS | Funzione tipizzata con cronologia limitata, memorie confermate condivise con la connessione, budget stimato e riferimenti. Nessun collegamento al Gateway. Servizi operativi e temporali ancora da aggiungere. |
| Conversation search e Memory Center | NOT STARTED | Recupero paginato, UI e navigazione alle fonti ancora da sviluppare. |
| Jarvis Experience e proposte | NOT STARTED | Superfici frontend e contratto eventi da verificare con Agency. |
| PDF e performance | DEFERRED | P1, dopo P0 e disponibilità di test isolati. |

Verifiche nel worktree Mind: typecheck API/web superati, lint mirato superato, 6 test unitari mirati superati. Migrazioni 0000–0010 applicate soltanto al database nuovo `audit_mind` nel server demo; test di creazione, ricerca, aggiornamento con versione e cancellazione logica superato. Nessuna modifica al database `ThePlanDemo` o personale. Docker ha richiesto il permesso di accesso del processo. La route non è ancora raggiungibile dall'applicazione normale finché Agency non la monta.

Ripresa: verificare la migrazione in audit isolato, completare API memoria con sostituzione/contraddizioni e gestione delle fonti, completare ricerca conversazioni e query canoniche, aggiungere rivalidazione delle autorizzazioni prima dell'invio, testare contesto lungo e cancellazioni, realizzare Memory Center e UI JARVIS, misurare prestazioni. Agency monta moduli e integra il Context Engine secondo il contratto. Nessuna modalità remota va attivata nei test.
