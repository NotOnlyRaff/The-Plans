# Sprint 07.C · THE BRIEFCASE — architettura e integrazione

Base specialistica: `3a9b99e` con THE BODY e schema fino a `0022`. Base d’integrazione: `693fc2d`, con THE ACADEMY su `dev` e migrazione `0023`. Checkpoint specialistico `9b3f0f4`. Il registro e la World Shell dello Sprint 07.0 restano i punti di ingresso.

## Percorsi

| Responsabilità | Percorso |
|---|---|
| Living Universe | La sfera Lavoro risolve il manifest, `#/mondo/briefcase` |
| Presentazione | `apps/web/src/worlds/briefcase` con caricamento del mondo e finanza separati |
| API | `/world/briefcase` sul server locale esistente |
| Contratti | `@the-plan/contracts/world-briefcase` e `@the-plan/contracts/briefcase-finance` |
| Migrazioni | `0024_world_briefcase` e `0025_briefcase_tooling_links`, schema, journal e snapshot versionati |

Le schede hanno tipo, stato descrittivo, data, campi facoltativi validati per tipo e riferimenti PostgreSQL. Il progetto canonico mantiene nome, stato, date, obiettivi e traguardi. L’estensione della valigetta contiene uno solo profilo tecnico per progetto. Una duplicazione copia profilo e descrizione. Una conversione crea progetto e riferimento all’idea nella stessa transazione e una richiesta ripetuta restituisce il progetto già collegato.

Le mutazioni delle schede serializzano il controllo delle relazioni e usano una versione attesa. Il server risponde con 409 e versione attuale in caso di modifica concorrente. Le versioni storiche conservano il contenuto precedente. Il grafo delle competenze verifica insieme i legami gerarchici e i prerequisiti per impedire cicli. La ricerca nelle schede usa testo PostgreSQL, titolo e paginazione. Le liste di scelta dei riferimenti sono limitate nei form. Il browser rende note e codice come testo. I link esterni accettano HTTP(S) senza credenziali nell’URL, i collegamenti ad Academy accettano una destinazione interna.

## Riuso dei motori

- Progetti, obiettivi, risorse e milestone usano le rotte dell’area Lavoro. Project Mission Control proietta le missioni canoniche e rimanda al loro editor, alla Task Matrix e al calendario. Le fasi conservano riferimenti alla missione, all’obiettivo e al traguardo.
- Un documento della Knowledge Base può collegare risorse e missioni. Attraverso una missione associata, la scheda riusa lo stesso gestore di allegati PDF, PNG e JPEG. File, metadati e modifica restano sulla missione originale.
- Toolkit collega i costi per identificatore del registro, senza copiare l’importo. Il calendario è la destinazione per sessioni e impegni. Scenario Lab e Decision Lab rimangono le superfici strategiche canoniche.
- Il modulo finanza separa il movimento dalla sua attribuzione e riusa il materializzatore di Economic Intelligence. Formule e limiti sono nella [scheda economica](sprint-07-briefcase-economics.md).
- JARVIS usa il registro di strumenti già esistente. `briefcase.search`, `briefcase.projects` e `briefcase.finance` dichiarano categorie e permessi, funzionano in transazioni di sola lettura e restituiscono risultati limitati. Finance richiede anche Economia e Aree. `proposals.briefcase` prepara missioni canoniche, con conferma idempotente e ricontrollo delle autorizzazioni. I pulsanti della valigetta aprono la console canonica con una bozza da inviare manualmente. File e configurazioni locali del Toolkit non vengono letti dagli strumenti.

## Passaggio di consegne

Academy mantiene `0023_world_academy` con il suo snapshot originale. Le due migrazioni di Briefcase sono state rigenerate sopra questa base con SQL equivalente al ramo specialistico, incluso il trigger differito `briefcase_finance_entry_update`. Journal e snapshot su `dev` seguono la sequenza fino a `0025`. `AI_CONTEXT.md` e `docs/STATUS.md` descrivono il checkpoint comune.
