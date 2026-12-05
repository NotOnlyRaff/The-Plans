# Sprint 02B · Holographic Workspace Engine

## Uso

Apri il Reattore dalla Home. Su desktop la griglia di puntini nella cornice è la presa per spostare la proiezione. La presa nell'angolo inferiore destro ridimensiona la finestra. Con il focus su una presa, usa le frecce a incrementi di 8 px o Maiusc + freccia a incrementi di 32 px.

La cornice permette di minimizzare, chiudere ed entrare in Focus. Il dock porta davanti una finestra aperta, ripristina una finestra minimizzata e riapre una finestra chiusa. Il punto pieno indica una proiezione aperta, il punto vuoto e il bordo tratteggiato indicano una minimizzata. Escape annulla lo spostamento in corso, esce da Focus o richiude il Reattore, secondo lo stato corrente.

Sui viewport larghi fino a 850 px una sola proiezione selezionata occupa lo spazio sotto Jarvis. Il dock permette di cambiare modulo e conserva la geometria desktop. I viewport molto bassi possono scorrere per raggiungere il dock.

**Reset Workspace** apre una conferma con **Annulla** selezionato. Il ripristino torna a Mission Control e Time Navigation aperte nelle posizioni originali.

## Comandi locali

Il registro genera l'elenco di `help` e accetta maiuscole, spazi superflui e gli alias seguenti.

| Comando | Azione | Alias |
| --- | --- | --- |
| `help` | Elenca i comandi disponibili | `aiuto`, `?` |
| `apri priorità` | Apre o recupera Mission Control | `apri priorita`, `apri priorities`, `apri missioni` |
| `apri calendario` | Apre o recupera Time Navigation | `apri timeline` |
| `apri moduli` | Apre System Modules | `apri system modules` |
| `apri jarvis` | Apre la proiezione Jarvis | `apri console` |
| `focus priorità` | Espande Mission Control | `focus priorita`, `focus priorities`, `priorità`, `priorita`, `missioni`, `moduli` |
| `focus calendario` | Espande Time Navigation | `focus timeline`, `timeline`, `tempo`, `calendario` |
| `overview` | Torna alla panoramica | `panoramica`, `indietro` |
| `torna home` | Chiude il Command Center | `home`, `chiudi`, `esci` |
| `ripristina layout` | Chiede conferma prima del reset | `reset workspace`, `reset layout` |

I comandi sconosciuti suggeriscono `help`. La proiezione Jarvis rimanda al campo comandi della console circolare. La console opera in locale.

## Implementazione

- `workspaceLayout.ts` gestisce stato, geometria e ordine. L'area di lavoro tiene conto del viewport e dello spazio riservato al dock.
- `workspaceStorage.ts` legge e scrive il solo layout in un record `localStorage` versionato. Le coordinate sono salvate come proporzioni della scena. Un record non valido o uno storage indisponibile fanno partire il workspace con il layout iniziale.
- `useProjectionGestures.ts` aggiorna la geometria durante l'interazione e la registra al rilascio. La prospettiva si applica alla superficie interna. Le coordinate sono calcolate sulla cornice esterna.
- `HolographicCenter.tsx` e `CommandDock.tsx` collegano le azioni condivise a finestre, dock e registro Jarvis. `Projections.tsx` separa la cornice dal contenuto. Mission Control e Time Navigation conservano i loro stati di disponibilità, pronti per un futuro collegamento dati.

## Collaudo

Con Vite in esecuzione, avvia `node apps/web/test/browser/holographic-workspace.mjs` dalla radice. Il test usa Chrome installato su Windows e produce catture locali in `.local/sprint-02b/`.

Sono passati `pnpm lint`, `pnpm typecheck`, `pnpm build`, `git diff --check` e 46 test Vitest. Nel browser sono stati verificati trascinamento e ridimensionamento con puntatore, vincoli dopo il cambio del viewport, ordine delle finestre, frecce da tastiera, Focus e Overview, minimizzazione, recupero dal dock, reload, conferma e annullamento del reset e comandi di Jarvis. Durante i gesti il canvas è rimasto lo stesso e il renderer ha mantenuto la stessa modalità. La verifica manuale a 1440 × 900 ha confermato quattro proiezioni aperte insieme.

Il collaudo della composizione ha coperto anche 1366 × 768 e 390 × 844. Le regressioni Living Universe e Expanding Energy Spheres sono passate, incluso il ripristino del contesto WebGL. Su mobile è stata usata l'emulazione touch di Chrome. Le catture mostrano la panoramica, quattro proiezioni sovrapposte, Mission Control in Focus e Time Navigation su mobile.

## Limiti

Il layout è associato al browser e all'origine locale. Calendario, attività personali e AI richiedono le rispettive integrazioni. La verifica mobile è limitata all'emulazione.
