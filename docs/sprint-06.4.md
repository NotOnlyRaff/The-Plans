# Sprint 06.4 · Strategic Life Management

Implementazione su `dev` dalla base `c76d6515353d83324e669f4f425b9262dcd2b3d8` (06.3). Nessun push, nessun nuovo branch, database personale non toccato, nessuna chiamata OpenAI. Tutte le valutazioni sono locali, eseguite all’accesso, e non modificano mai il piano reale.

## Come provarlo

1. Avvia la demo con `pnpm demo:start` (Node 24.22.3) e apri `http://127.0.0.1:5174/#/strategy`.
2. **Orizzonte**: crea un obiettivo. Nel dettaglio trovi il percorso (Sospendi, Riattiva, Segna come raggiunto, Archivia, Ripristina) con motivo facoltativo e l’opzione «cambio di direzione, non un fallimento», lo **Storico**, le **relazioni** (dipendenza, sinergia, conflitto, risorsa condivisa, conseguenza: modificabili e rimovibili con conferma) e gli **Indicatori**. «Mostra obiettivi archiviati» li rende visibili nelle tre viste (Universo, Timeline, Mappa), che leggono gli stessi dati.
3. **Indicatori**: quantitativo (unità, iniziale, corrente, target, soglie con «che cosa rivalutare»), qualitativo, traguardi reali, costanza. Ogni dato dichiara se descrive un’attività o un risultato e se è effettivo, pianificato, stima, ipotesi o mancante.
4. **Stagioni**: modalità, periodo, obiettivi, risorse, frequenze desiderate, vincoli misurabili (tempo libero, sovrapposizioni, liquidità minima…), vincoli e note qualitative, condizioni di rivalutazione. «Situazione» mostra desiderato, pianificato e osservato separati e le incompatibilità.
5. **Revisioni**: crea un *piano di revisione* (cadenza, periodica e/o adattiva). Le segnalazioni compaiono in «Da rivedere» (con il motivo e quante volte sono state viste); si possono avviare, rimandare o archiviare. «Avvia una revisione ora» apre il Review Workspace con la situazione corrente e le differenze dalla revisione precedente; «Concludi e congela» ne conserva la fotografia.
6. **Decisioni**: diario con esito atteso/osservato, condizioni di rivalutazione e collegamenti. Dal **Decision Lab**, «Registra nel diario» crea una voce che punta alla versione esatta del dossier; «Esito archiviato e attuale» li mostra affiancati.
7. **Command Center** (Apri reattore): il dock «Strategia» e l’elenco System Modules aprono sette proiezioni (Life Horizon e Obiettivi, Indicatori, Stagioni, Revisioni, Scenario Lab, Decision Lab, Economic Center). Comandi locali: «apri life horizon», «apri indicatori», «apri stagioni», «apri revisioni», «apri scenario lab», «apri decision lab», «apri economic center».

## Modello dei dati (migrazione `0019_strategic_life`)

- `strategic_records.kind` accetta anche `review-plan`. `strategic_goal_relations` ha `note`, `created_at`, `updated_at` e i tipi `shared-resource`, `consequence`.
- `strategic_events`: storico append-only di obiettivi e relazioni. `strategic_signals`: segnalazioni di revisione deduplicate per chiave. `strategic_links`: collegamenti a revisioni esatte (diario↔dossier, revisione↔fonti).
- Stagioni, indicatori, revisioni e diario restano record versionati con revisioni immutabili: i record precedenti (testuali) restano validi e leggibili.

## Servizi e API (`apps/api/src/life`, `strategic/goals.ts`)

| Area | Servizio | Endpoint |
| --- | --- | --- |
| Obiettivi | stato, archivio/ripristino, storico con motivo e cambio di direzione | `PATCH /strategic/goals/:id`, `POST /strategic/goals/:id/archive|restore`, `GET /strategic/goals/:id/history`, `GET /strategic/horizon?archived=1` |
| Relazioni | creazione, modifica, rimozione, coerenza (riferimenti obsoleti, cicli di dipendenza, coppie in conflitto, prerequisiti in ritardo o sospesi) | `/strategic/relations` (POST, PATCH, DELETE), `/strategic/relations/check` |
| Indicatori | `indicatorStatuses`: baseline/corrente/target, residuo, soglie, scadenza della rilevazione, traguardi e costanza derivati dai dati canonici | `GET /strategic/indicators` |
| Stagioni | `seasonSituation`: tempo ed economia dai motori 06.1/06.2, regole strutturate, condizioni, incompatibilità | `GET /strategic/seasons/:id/situation` |
| Segnalazioni | `evaluateSignals`: periodiche, checkpoint, adattive (solo con un piano adattivo attivo); riuso di `observedCondition` ed `evaluateDossier` | `POST /strategic/signals/evaluate`, `GET /strategic/signals`, `PATCH /strategic/signals/:id` (rimanda, non ora, riapri) |
| Revisioni | `captureWorkspace`, differenze, fotografia congelata, segnalazioni gestite | `GET /strategic/review/workspace`, record `kind=review` |
| Diario | `readDecision`, `decisionFromDossier`, `dossierOutcome`, `recordLinks` | `POST /strategic/decision-journal/from-dossier`, `GET /strategic/dossiers/:id/outcome`, `GET /strategic/records/:id/links` |
| Contesto per il 06.5 | `readStrategicLife` (sola lettura) | `GET /strategic/life/context?sections=` |

Una condizione non valutabile (fonte assente, dato mancante) è riportata a parte e non è mai «soddisfatta» né «non soddisfatta». Ogni modifica via API invalida la breve cache condivisa della valutazione delle segnalazioni.

## Contratti e servizi per il 06.5

`packages/contracts/strategic-life.d.ts` (indicatori, stagioni, revisioni, segnalazioni, esito dei dossier, `StrategicLifeContext`). `readStrategicLife(pool, sezioni)` restituisce contesto tipizzato con la sensibilità di ogni sezione e `sharedWithProvider: false`: la lettura locale non autorizza alcun invio a un provider. Nessun nuovo strumento AI né flusso di autorizzazione è stato introdotto.

## Verifiche

- Node 24.22.3. `lint`, `typecheck` (api e web) e `vite build` superati; build API (`tsc -p tsconfig.build.json`) superata.
- API: 171 test in 32 file su PostgreSQL `audit` isolato (incluse regressioni di strategia, tempo, decisione ed economia); `life.test.ts` (puri) e `life.integration.test.ts` (obiettivi, relazioni con storico e cicli, indicatori, stagioni strutturate che non scrivono sul piano, segnalazioni deduplicate/rimandate/non valutabili, fotografia congelata, diario↔dossier, esito archiviato vs corrente, reload con seconda istanza, protezione Origin). Web: 92 test (layout del Window Manager retrocompatibile, comandi locali).
- Migrazioni: `verify-migration-paths.ts` su PostgreSQL 18 isolato: installazione da zero (20 migrazioni), riesecuzione idempotente, aggiornamento dalla `0018` con relazione, stagione testuale e indicatore sintetici conservati e schema identico all’installazione completa.
- Browser (`apps/web/test/browser/strategic-life.mjs`, API reale su `audit`): obiettivo → sospensione/riattivazione con storico → indicatore quantitativo → stagione con condizione di rivalutazione sull’indicatore → piano adattivo → segnale visibile dopo reload → revisione dal segnale, conclusa con fotografia congelata → l’obiettivo cambia dopo e la fotografia no, il segnale risulta gestito → sette proiezioni nel Command Center.
- Funzionamento senza AI: nessuna delle funzioni usa il provider (ambiente di test con simulatore).

## Limiti e rinvii

- Le tre viste di Life Horizon condividono dati e pannello di dettaglio; non c’è modifica per trascinamento.
- «Obiettivi» e «Life Horizon» sono un’unica proiezione. Le proiezioni sono 7 e il dock strategico si sovrappone in parte alle finestre laterali su schermi stretti; rifiniture estetiche allo Sprint 08.
- Le stagioni confrontano tempo, economia e frequenze con i motori 06.1/06.2 entro i loro limiti (366/1.830 giorni); un periodo più lungo è ridotto ai primi 365 giorni e lo dichiara.
- Le condizioni autonome (stagioni, diario) supportano data, indicatore, stato obiettivo e traguardo; quelle economiche e temporali si valutano tramite regole delle stagioni e dossier. Le segnalazioni adattive sulle fotografie degli scenari sono limitate a 10 scenari e 30 dossier.
- Nessun collaudo mobile/accessibilità approfondito, nessuna prova ad alto volume; bundle iniziale ancora oltre 500 kB.
- Rinviati: Guided Analysis, permessi strategici e applicazione degli scenari (06.5).
- `life.integration.test.ts` presuppone un database `audit` senza revisioni preesistenti: il percorso browser `strategic-life.mjs` lascia record sintetici (revisioni, stagioni, segnalazioni). Ripulire `audit` o ricrearlo prima di rieseguire i test API dopo il browser.
