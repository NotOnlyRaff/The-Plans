# Sprint 05 · Mind & Experience · punto di ripresa

Base comune: `6a2470d` sul branch `feature/jarvis-mind-experience`. Contratto: `docs/sprint-05-parallel-contract.md`. Nessun merge o push. Il database personale e le credenziali non sono stati consultati o modificati.

| Blocco | Stato | Risultato e limite |
| --- | --- | --- |
| Checkpoint condiviso | VERIFIED | Base `629b793` per 04+05.1, contratto `6a2470d`, due worktree separati. Pre-checkpoint lint/typecheck/build, 77 web e 39 API senza DB. |
| Memoria e SQL | IN PROGRESS | Contratto TypeScript, schema Drizzle e migrazione di sviluppo `0010_memory_foundation`, ricerca FTS italiana, route locali per lista/creazione/modifica/eliminazione con versioni. Sostituzione transazionale con riferimento alla versione precedente e revoca delle condivisioni ereditate, verificata in `audit_mind`. Route non montate nel composition root di Agency. Rilevamento delle contraddizioni e navigazione alle fonti richiedono completamento. |
| Context Engine | IN PROGRESS | Funzione tipizzata con cronologia limitata, memorie confermate condivise con la connessione, budget stimato e riferimenti. Rivalidazione delle autorizzazioni e dell'impronta dei messaggi prima dell'invio. Nessun collegamento al Gateway. Servizi operativi e temporali ancora da aggiungere. |
| Conversation search | IN PROGRESS | Ricerca per testo/titolo/data/autore e paginazione dei messaggi originali. Due scenari verificati su `audit_mind`; UI di ricerca e apertura del passaggio aggiunte, con typecheck/lint. Indici dedicati, browser check e prestazioni su grandi storici ancora da sviluppare. |
| Memory Center | IN PROGRESS | Nuova sezione nella proiezione JARVIS con ricerca, filtri, creazione, modifica, sospensione, sostituzione, cancellazione e condivisione per connessione. Collaudata nel browser con route montate solo in un harness temporaneo su `audit_mind`: creazione e modifica riuscite; ricordo sintetico eliminato dopo la prova. Etichette stato tradotte. Navigazione alle fonti e UX richiedono completamento. |
| Jarvis Experience e proposte | NOT STARTED | Superfici frontend e contratto eventi da verificare con Agency. |
| PDF e performance | DEFERRED | P1, dopo P0 e disponibilità di test isolati. |

Verifiche nel worktree Mind: typecheck API/web e lint mirato superati anche dopo la sostituzione. Migrazioni 0000–0010 applicate soltanto al database nuovo `audit_mind` nel server demo; tre test di integrazione superati per persistenza, sostituzione, ricerca conversazioni e paginazione. Nessuna modifica al database `ThePlanDemo` o personale. Docker ha richiesto il permesso di accesso del processo. Le route non sono ancora raggiungibili dall'applicazione normale finché Agency non le monta.

Ripresa: verificare la migrazione in audit isolato, completare API memoria con sostituzione/contraddizioni e gestione delle fonti, completare ricerca conversazioni e query canoniche, aggiungere rivalidazione delle autorizzazioni prima dell'invio, testare contesto lungo e cancellazioni, realizzare Memory Center e UI JARVIS, misurare prestazioni. Agency monta moduli e integra il Context Engine secondo il contratto. Nessuna modalità remota va attivata nei test.
