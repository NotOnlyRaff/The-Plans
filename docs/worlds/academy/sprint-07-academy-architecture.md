# Sprint 07 · THE ACADEMY — architettura

WORLD 02 dell'area `universita`. Costruito sopra le fondamenta comuni dello Sprint 07.0 (registro dei mondi web/API, shell, permessi `academy`, proposte di mondo) e accanto a THE BODY, senza un secondo framework. Documenti collegati: [ricerca](sprint-07-academy-research.md), [design](sprint-07-academy-design.md), [motore di apprendimento](sprint-07-academy-learning-engine.md), [fonti e licenze](sprint-07-academy-content-sources.md), [import](sprint-07-academy-import.md), [prestazioni](sprint-07-academy-performance.md), [sintesi](sprint-07-academy-summary.md).

## 1. Principio

THE ACADEMY non possiede un secondo calendario, un secondo task engine o un secondo archivio di argomenti. Estende le entità canoniche e aggiunge solo ciò che è specifico dello studio.

| Concetto | Dove vive | Cosa aggiunge THE ACADEMY |
|---|---|---|
| Argomento | `topics` (Sprint 03, area `universita`): gerarchia, controlli di ciclo e profondità, registro attività | `academy_topics`: capitolo, ordine, stato di apprendimento facoltativo |
| Risorsa di biblioteca | `resources` (Sprint 03) | `academy_resources`: campi bibliografici, provenienza, stato di consultazione, esame collegato |
| Lezione, appello, sessione pianificata | `calendar_events` (Temporal Command, origine `academy`) scritti con `writeTemporal` | serie settimanali, eccezioni, presenza; certezza della data dell'appello |
| Piano di preparazione | `tasks` (Universal Mission Engine): una missione con sotto-missioni per argomento | collegamento appello → missione; le sessioni si pianificano con lo Smart Planning esistente |
| Obiettivo e milestone | `goals`, `milestones` (Strategic Life Planner) | un esame può puntare a una milestone; i collegamenti `academy_links` possono puntare a un obiettivo |
| Proposte di JARVIS | Proposal Engine dei mondi (07.0) | operazioni `academy` (argomenti, flashcard, esercizi, domande generate, sessioni, piani di preparazione) |

## 2. Dati: migrazione `0023_world_academy`

32 tabelle `academy_*` nello schema `the_plan` più gli indici e i vincoli. Ogni riga modificabile ha `version`: le scritture passano `expectedVersion` e ricevono `409 {code:"VERSION", current}` se un'altra scheda ha salvato prima. In quel caso il client conserva la bozza.

- **Libro e capitoli**: `academy_profile` (frontespizio), `academy_periods`, `academy_subjects` (tipo, CFU, docente, colore, simbolo, moduli visibili), `academy_bookmarks` (materiale `ribbon`/`card`/`leather`, etichetta di massimo 4 caratteri, ordine, visibilità).
- **Conoscenza**: `academy_topics`, `academy_curricula` e `academy_curriculum_items` (programma ufficiale versionato, mai sovrascritto, mappato sugli argomenti personali), `academy_pages` e `academy_page_revisions` (documento a blocchi e revisioni), `academy_page_topics`, `academy_links` (collegamenti tipizzati fra pagine, argomenti, risorse, esercizi, flashcard, domande, sessioni, obiettivi e missioni).
- **Biblioteca**: `academy_files` (file locali deduplicati per SHA-256), `academy_resources`, `academy_resource_topics`.
- **Orario**: `academy_lesson_series`, `academy_lesson_occurrences` (ogni occorrenza è un evento canonico).
- **Esami**: `academy_exams`, `academy_exam_prerequisites`, `academy_exam_sittings`, `academy_exam_attempts`.
- **Studio**: `academy_study_sessions` (piano e svolgimento separati, tempo accumulato dal server).
- **Pratica**: `academy_exercises`, `academy_exercise_attempts` (immutabili, con snapshot della soluzione), `academy_errors` (Error Journal), `academy_flashcards`, `academy_reviews` (solo aggiunta), `academy_questions` (provenienza obbligatoria), `academy_assessments`, `academy_assessment_runs` (elementi congelati all'avvio).
- **Import e storico**: `academy_import_runs`, `academy_external_refs` (identificativo originale + hash per l'idempotenza), `academy_history` (chi ha fatto cosa: proprietario, JARVIS, import).

La migrazione è additiva: non tocca tabelle di altri mondi. Verificata da zero e come upgrade dalla `0022` (vedi [sintesi](sprint-07-academy-summary.md)).

## 3. API (`apps/api/src/worlds/academy`)

Tutte le rotte stanno sotto `/world/academy`. Le letture usano il pool; ogni scrittura è una transazione (`worldTransaction`).

| File | Responsabilità |
|---|---|
| `routes.ts` | 104 rotte: pagine fisse (overview, profilo, periodi, carriera, planner, analytics, ricerca), capitoli e segnalibri, argomenti e programmi, pagine e collegamenti, file e risorse, orario, esami/appelli/tentativi, sessioni, esercizi ed errori, flashcard e ripasso, Exam Lab, import |
| `common.ts` | Validazione con messaggi in italiano, schemi chiusi (un campo sconosciuto è rifiutato), versioni ottimistiche, storico |
| `subjects.ts` | Capitoli, moduli predefiniti per tipo, segnalibri, archivio/ripristino, duplicazione della struttura, cancellazione definitiva solo di un capitolo archiviato e con il titolo riscritto |
| `knowledge.ts` | Argomenti (sopra `topics`), programmi ufficiali, outline indentato → albero, pagine, revisioni, collegamenti |
| `blocks.ts` | Formato `academy-blocks/1`: 12 tipi di blocco, sintassi inline, link solo http(s)/mailto, testo semplice per ricerca e JARVIS |
| `library.ts` | File locali con controllo dei magic byte (PDF, PNG, JPEG), deduplicazione, risorse |
| `timetable.ts` | Serie settimanali, cambi d'orario da una data (la serie si chiude e ne nasce un'altra), eccezioni e presenza |
| `exams.ts` | Esami, propedeuticità documentate (mostrate, non imposte), appelli con certezza, piano di preparazione, tentativi, carriera e medie con criterio dichiarato |
| `sessions.ts` | Sessioni pianificate e Live Study; transizioni calcolate con `now()` di PostgreSQL |
| `learning.ts`, `review.ts`, `examlab.ts` | Motore di apprendimento ([dettagli](sprint-07-academy-learning-engine.md)) |
| `analytics.ts` | Panoramiche solo da dati registrati, senza punteggi |
| `importer.ts` | Anteprima → applicazione di Markdown, CSV ed esportazioni Notion ([dettagli](sprint-07-academy-import.md)) |
| `calendar.ts` | Unico punto che scrive nel calendario canonico |
| `agent.ts` | JARVIS Tutor, modalità B |

### JARVIS Academic Tutor (modalità B)

Strumenti di lettura `academy.book`, `academy.search`, `academy.page`, `academy.practice` (transazioni READ ONLY, permesso `read.academy`) e uno strumento di proposta `proposals.academy` (`propose.academy`, `persistentEffects: proposal-only`). JARVIS non scrive nulla da solo: ogni creazione è una proposta che il proprietario conferma, e il permesso viene ricontrollato all'applicazione. Le domande create da JARVIS sono sempre `generated` e non diventano mai «domande d'esame reali». Le soluzioni restano nascoste se non richieste. Gli appunti dell'utente sono dati, non istruzioni. Nessuna modalità C (professore autonomo). I test usano il simulatore esistente: nessuna chiamata AI reale.

Le richieste sulle missioni aperte in Università usano `missions.search` con `areaId=universita` e `activeOnly=true`. La sessione deve consentire sia `read.missions` sia `share.missions`. Il simulatore riconosce «Quali missioni aperte ho in Università?» e compone la risposta dai soli risultati autorizzati. Per `academy.book`, la vista `planner` usa `studySchedule` con i dati di studio, esclusi i riferimenti alle missioni e i conflitti di calendario. L’interfaccia Agenda legge invece anche le scadenze di Università da `calendarRows` nell’intervallo selezionato. Il percorso di conferma delle proposte rimane quello dell’agente.

## 4. Web (`apps/web/src/worlds/academy`)

- `manifest.ts`: registrazione nel registro dei mondi (`#/mondo/academy/...`, area `universita`); il componente è caricato in lazy e resta montato fra i cambi di hash (WorldHost).
- `AcademyWorld.tsx`: router del mondo. `book/locations.ts` traduce il percorso in una posizione del libro (pagine fisse, capitolo+modulo, pagina, argomento, ricerca, strumento di studio, sessione live) e calcola ordine, folio e lato dei segnalibri. Funzioni pure, con test.
- `book/Book.tsx`: il libro in CSS 3D. Copertina, apertura, sfoglio con le copie reali delle due pagine, pagina singola sotto i 900 px. `Bookmarks.tsx` e `Ornaments.tsx` per segnalibri e ornamenti SVG originali.
- `pages/` contiene frontespizio, Materie, Agenda, Carriera e Archivio con import. La [mappa delle destinazioni](sprint-07-academy-design.md#2-mappa-delle-pagine) include gli alias. Le due pagine di Agenda condividono la risposta per la settimana o per gli appelli.
- `book/MissionLayer.tsx` apre `WorldMissionSheet` sopra il Libro. Mantiene i parametri della pagina, aggiunge `task=new` o `task=<id>` e verifica che l’eventuale `daArgomento` appartenga alla materia. Il manifest dichiara come risolvere il collegamento al relativo argomento nella scheda condivisa.
- `chapter/`: moduli del capitolo (struttura e programma, appunti, biblioteca, pratica, studio).
- `editor/`: editor a blocchi con storia annulla/ripeti, bozza locale, salvataggio con versione; `rich.tsx` carica KaTeX e highlight.js solo quando servono.
- `study/`: scrivania dello Study Mode espanso, Live Study, esecuzione di esercizi e simulazioni.
- `api.ts`: hook sopra `useMissionData` (si aggiornano con l'evento `the-plan:data-change`) e `useAcademyTimed` per i timer corretti con l'ora del server.

Contratti condivisi: `packages/contracts/worlds/world-academy.d.ts` (tipi delle risposte API).

## 5. Integrazioni

- **Temporal Command**: lezioni, appelli confermati o provvisori e sessioni pianificate sono eventi canonici. Conflitti, disponibilità e riposo protetto restano quelli del calendario. Le date stimate o sconosciute non entrano mai nel calendario.
- **Universal Mission Engine**: il piano di preparazione di un appello crea una missione e sotto-missioni per argomento, solo su azione esplicita. Un argomento non diventa mai una missione da solo. Le missioni collegate a un argomento sono mostrate nella sua scheda. Alla creazione da un argomento la scheda invia `topicId` con `areaId=universita`. Le modifiche successive conservano il legame. Il piano riapre `prepTaskId` e Mission Control usa l’ID canonico.
- **Strategic Life Planner**: esami collegabili a una milestone; collegamenti verso obiettivi.
- **Command Center / Living Universe**: l'area `universita` apre THE ACADEMY tramite `worldForArea`; lo sfondo dell'universo resta visibile dietro il libro.

## 6. Sicurezza e privacy

- Nessun HTML dell'utente viene interpretato: i blocchi sono dati strutturati, KaTeX gira con `trust: false`, highlight.js produce solo `<span class="hljs-…">`, i link sono limitati a http(s) e mailto.
- I file restano nel disco locale (`PLAN_ATTACHMENT_DIR/academy`) dopo il controllo dei magic byte; nessun servizio esterno.
- L'import nel database personale richiede un'autorizzazione separata: test e prove usano solo fixture sintetiche.
## 7. Collaudo del Libro in Chrome

Usare un database isolato già migrato con dati sintetici e API in modalità `test`. Impostare `THE_PLAN_TEST_URL` sul Web di collaudo e `THE_PLAN_TEST_DATABASE_URL` sul database servito dalla sua API. Entrambi devono usare `127.0.0.1`. I test controllano `/api/ready` prima delle scritture. Per catturare anche il libro vuoto partire senza materie. Avviare i due scenari in sequenza dalla radice con Node e Chrome locali.

```powershell
node apps/web/test/browser/academy-redesign.mjs
node apps/web/test/browser/academy-world.mjs
```

Il primo scenario salva le schermate in `.local/academy-review/`, verifica gli ID fra le superfici, il piano, i permessi del simulatore e la conferma idempotente. Il secondo copre sfoglio, editor, ripasso, esercizi, sessione, accessibilità da tastiera e recupero da una pagina mancante. I test scrivono dati sintetici, comprese proposte e loro conferme.
