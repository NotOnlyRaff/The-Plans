# Sprint 03.1 · Universal Mission Engine

## Diagnosi

Le sei pagine creavano task e mostravano collegamenti `#/task/:id` e `#/tasks`, ma il router di `App.tsx` non gestiva queste route. Per questo una missione appena creata non poteva essere aperta e modificata. Mission Control conteneva testo e valori statici. Le sfere ricevevano statistiche solo tramite una proprietà mai alimentata; non avevano una query per la preview. Il Reattore non leggeva statistiche. Le API `PATCH /tasks/:id`, `GET /tasks/:id`, `GET /areas/stats` e le tabelle erano già presenti; non era necessario duplicare il modello task.

La documentazione richiesta `PRODUCT.md`, `DESIGN.md`, `ARCHITECTURE.md` e una specifica autonoma Sprint 03 non sono presenti in `docs/`. L'audit usa i file effettivi del repository e la specifica Sprint 03.1 ricevuta dall'utente.

## Incremento implementato

- `Task Matrix` espone ricerca testuale, filtri per area e vista, creazione rapida e link al record persistente.
- `Task Detail` legge lo stesso ID e usa un form esplicito con `version` per impedire sovrascritture silenziose. Salva titolo, descrizione, note, area principale e aree aggiuntive, priorità, modalità, stato, importanza, classificazione, date, durate, ordine, tag e link. Crea sottotask, aggiorna checklist, modifica ricorrenze tramite l'editor esistente e mostra dipendenze, allegati e cronologia. La chiusura tramite il link interno avvisa in caso di modifiche non salvate; la protezione degli altri percorsi di navigazione è ancora incompleta.
- `GET /tasks/stats` conta i task per ID una sola volta, esclude il cestino e distingue attivi, completati, in corso, ad alta priorità, scaduti e annullati. Le occorrenze non vengono sommate ai task.
- `GET /areas/:id/preview` restituisce fino a tre task attivi ordinati per importanza, priorità, scadenza, ordine manuale e data di creazione. L'appartenenza multi-area usa la query canonica già impiegata nelle liste e nelle statistiche per area.
- Mission Control, Reattore e sfere usano API HTTP e l'evento `the-plan:data-change` per ricaricare dopo i salvataggi. Una risposta API mancante non viene mostrata come zero.
- La query della vista `recurring` e l'autocompletamento del genitore ora considerano soltanto regole ricorrenti attive.

## Matrice di conformità

| Requisito | Stato | Evidenza o limite |
|---|---|---|
| Task universale e sotto-task con stessa API | Implementata ma non verificata su PostgreSQL | `tasks.parent_id`, API di creazione e modifica condivise |
| Creazione rapida con solo titolo | Implementata ma non verificata su PostgreSQL | Task Matrix e pagine delle aree |
| Apertura e modifica priorità, stato, note, tag e date | Implementata ma non verificata su PostgreSQL | Route `#/task/:id`, form e `PATCH` con versione |
| Sottotask, checklist e ricorrenze | Parziale | Controlli principali presenti; spostamento e riordino ancora assenti nell'UI |
| Dipendenze e allegati | Parziale | Lettura nel dettaglio; gestione completa ancora assente nell'UI |
| Statistiche globali e per area | Implementata ma non verificata su PostgreSQL | Query aggregate, nessun numero fittizio |
| Energy Spheres con conteggi e preview | Implementata ma non verificata con dati reali | Screenshot offline; API distinta per preview |
| Reattore con contatori | Implementata ma non verificata con dati reali | Telemetria HUD periferica |
| Mission Control con dati reali | Implementata ma non verificata con dati reali | Query globali e lista priorità; dettaglio task apre una pagina |
| Task Detail come proiezione indipendente | Mancante | La route è una pagina dedicata, non una finestra del Window Manager |
| Sei aree specializzate | Parziale | Cataloghi e editor presenti; nessuna verifica PostgreSQL dei percorsi specialistici |
| Persistenza dopo reload e sincronizzazione fra viste | Bloccata da dipendenza | Docker Desktop e database di test non disponibili |
| Scenario end-to-end a 31 passi | Bloccata da dipendenza | Non eseguito; nessun dato personale modificato |

## Sei aree

Università, Lavoro, Musica, Rap, Fisico ed Equilibrio hanno pagine e cataloghi specialistici distinti. I tipi di record, le API di creazione e modifica e i collegamenti ai task sono presenti nel codice, ma non sono stati verificati con un database di test. Non sono quindi classificati come completi. Date di esame, BPM/tonalità, programmi fisici e principio collegato richiedono un collaudo per ogni flusso.

## Test eseguiti

Typecheck API e web, lint completo e build API e web riusciti. Test unitari API: 15 superati. Test unitari web: 43 superati. Screenshot reali del frontend a 1440×900, 1366×768 e 390×844, più sfera Musica espansa desktop/mobile e Task Matrix mobile. Le schermate erano **offline**, senza API PostgreSQL: verificano disposizione e messaggi d'errore, non i dati reali. Lo scenario end-to-end, i test di integrazione PostgreSQL, la prova di due dettagli concorrenti e gli screenshot con task persistenti restano da eseguire.
