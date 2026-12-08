# Sprint 07.C · THE BRIEFCASE — architettura e integrazione

Base verificata: `origin/dev` a `3a9b99ebc0c2c74126849c5771d6e8b1ad992ee3`, merge di THE BODY, schema fino a `0022`. Il ramo di THE ACADEMY non fa parte di questa base. Branch `feature/world-briefcase` in worktree dedicato. Il registro e la World Shell dello Sprint 07.0 restano i punti di ingresso.

## Percorsi

| Responsabilità | Percorso |
|---|---|
| Living Universe | La sfera Lavoro risolve il manifest, `#/mondo/briefcase` |
| Presentazione | `apps/web/src/worlds/briefcase` con caricamento del mondo e finanza separati |
| API | `/world/briefcase` sul server locale esistente |
| Contratti | `@the-plan/contracts/world-briefcase` e `@the-plan/contracts/briefcase-finance` |
| Migrazioni | `0023_world_briefcase` e `0024_briefcase_tooling_links`, schema, journal e snapshot versionati |

Le schede hanno tipo, stato descrittivo, data, campi facoltativi validati per tipo e riferimenti PostgreSQL. Il progetto canonico mantiene nome, stato, date, obiettivi e traguardi. L’estensione della valigetta contiene uno solo profilo tecnico per progetto. Una duplicazione copia profilo e descrizione. Una conversione crea progetto e riferimento all’idea nella stessa transazione e una richiesta ripetuta restituisce il progetto già collegato.

Le mutazioni delle schede serializzano il controllo delle relazioni e usano una versione attesa. Il server risponde con 409 e versione attuale in caso di modifica concorrente. Le versioni storiche conservano il contenuto precedente. Il grafo delle competenze verifica insieme i legami gerarchici e i prerequisiti per impedire cicli. La ricerca nelle schede usa testo PostgreSQL, titolo e paginazione. Le liste di scelta dei riferimenti sono limitate nei form. Il browser rende note e codice come testo. I link esterni accettano HTTP(S) senza credenziali nell’URL, i collegamenti ad Academy accettano una destinazione interna.

## Riuso dei motori

- Progetti, obiettivi, risorse e milestone usano le rotte dell’area Lavoro. Project Mission Control proietta le missioni canoniche e rimanda al loro editor, alla Task Matrix e al calendario. Le fasi conservano riferimenti alla missione, all’obiettivo e al traguardo.
- Un documento della Knowledge Base può collegare risorse e missioni. Attraverso una missione associata, la scheda riusa lo stesso gestore di allegati PDF, PNG e JPEG. File, metadati e modifica restano sulla missione originale.
- Toolkit collega i costi per identificatore del registro, senza copiare l’importo. Il calendario è la destinazione per sessioni e impegni. Scenario Lab e Decision Lab rimangono le superfici strategiche canoniche.
- Il modulo finanza separa il movimento dalla sua attribuzione e riusa il materializzatore di Economic Intelligence. Formule e limiti sono nella [scheda economica](sprint-07-briefcase-economics.md).
- JARVIS usa il registro di strumenti già esistente. `briefcase.search`, `briefcase.projects` e `briefcase.finance` dichiarano categorie e permessi, funzionano in transazioni di sola lettura e restituiscono risultati limitati. Finance richiede anche Economia e Aree. `proposals.briefcase` prepara missioni canoniche, con conferma idempotente e ricontrollo delle autorizzazioni. I pulsanti della valigetta aprono la console canonica con una bozza da inviare manualmente. File e configurazioni locali del Toolkit non vengono letti dagli strumenti.

## Passaggio di consegne

Dopo che Academy sarà disponibile, riconciliare su una base comune i registri TypeScript e i vincoli dei permessi. Se lo stesso numero di migrazione è già usato su `dev`, rigenerare le migrazioni specialistiche sopra la nuova base come indicato nel [contratto dello Sprint 07](sprint-07-parallel-contract.md). Durante la rigenerazione conservare la funzione e i trigger differiti scritti a mano in `0023_world_briefcase.sql`. Verificare installazione pulita e upgrade con entrambi i mondi prima di unire. L’aggiornamento proposto per `AI_CONTEXT.md` e `docs/STATUS.md` è nel [rapporto](sprint-07-briefcase-summary.md).
