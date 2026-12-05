# Sprint 03.2 · Mission Experience Overhaul

Stato: **parzialmente implementato e verificato; non pronto per approvazione finale**. L'incarico è rimasto sul branch `dev`. Il repository aveva già modifiche non committate degli sprint precedenti; questa sessione non le ha eliminate e non ha eseguito push.

## Audit iniziale

La Task Matrix e il Task Detail dello Sprint 03.1 esistevano, ma l'editor era una form lineare, i sottotask apparivano in liste poco gerarchiche e le pagine di area usavano una navigazione tradizionale. Gli endpoint universali del Task Engine, le relazioni e il log audit erano già presenti. L'universo cosmico, il Window Manager e i cataloghi specialistici sono stati conservati. La Fase A dello Sprint 04 era già presente all'inizio: non è stata estesa.

## Avanzamento per fasi

| Fase | Stato | Evidenza e limite |
|---|---|---|
| A · Audit e struttura | Eseguita | Inventario di API, editor, aree, Reactor e dati; `PRODUCT.md`, `DESIGN.md`, `COMPONENTS.md`. |
| B · Mission Architect | Parziale | Sei moduli, un editor per nuovo/modifica, creazione contestuale, modifiche preservate fra moduli, selettore visivo della priorità, feedback di salvataggio. La pagina non è ancora proiezione WM; alcune proprietà avanzate restano poco guidate. |
| C · Mission Tree | Parziale | Componente condiviso con livelli, collasso, creazione inline, ordine e spostamento. Testati tre livelli e aggiunta mobile. Mancano breadcrumb di ramo e gestione a caricamento progressivo. |
| D · Completamento/cestino | Parziale | Completamento individuale, conferma con figli, scelta `only`/`branch`, ripristino transazionale e vista Cestino. Manca completamento selettivo dei discendenti in una singola operazione. |
| E · Living Reactor | Implementazione verificata visivamente | Sequenza principio → attive → principio → completate; dati API reali o stato vuoto, pausa e transizioni interne. Non è stato collaudato con un insieme ampio di task completati. |
| F · Sei mondi | Parziale | Overview orbitali con sei accessi, colori/motivi distinti, Focus compatto, cataloghi esistenti conservati. Le viste Focus usano ancora molta geometria comune; percorsi specialistici non tutti testati. |
| G · Sincronizzazione/accessibilità | Parziale | Evento di invalidazione condiviso, controlli nativi, sessionStorage per rami, responsive. Ritorno al contesto e protezione globale del dirty state incompleti. |
| H · Test e visual | Parziale | Test PostgreSQL isolato, E2E Chrome e screenshot a tre viewport. Scenari UX A–I non tutti coperti. |

## API e integrità

- `GET /tasks/:id/tree` restituisce una gerarchia ricorsiva dello stesso Task Engine.
- `GET /tasks/preview?state=active|completed` riusa `listTasks` e non inventa statistiche.
- `DELETE /tasks/:id?scope=only|branch` esige una scelta per missioni con discendenti. `only` stacca i figli diretti; `branch` manda il ramo nel cestino. Il log audit conserva lo scope e gli ID per il ripristino.
- `POST /tasks/:id/restore?scope=only|branch` recupera il task o il ramo e, dove possibile, la gerarchia originale.
- Il modello PostgreSQL e le migrazioni degli sprint precedenti sono stati riutilizzati senza una nuova migrazione 03.2.

## Test realmente eseguiti

Su un container PostgreSQL temporaneo con volume non persistente, porta locale 55433 e credenziali conservate solo in `.local/`, sono state applicate le migrazioni esistenti `0000`, `0001`, `0002`. Il test di integrazione `mission-experience.integration.test.ts`, attivato con `THE_PLAN_TEST_DATABASE_URL`, ha superato creazione di tre livelli, una sola identità per task, aggiornamento, rifiuto dell'eliminazione ambigua, distacco/ripristino del genitore e cestino/ripristino dell'intero ramo. La prova manuale precedente ha controllato anche statistiche e anteprime. Nessuna prova ha scritto sul DB personale.

Chrome headless, su frontend di test 5373 collegato ad API di test 3301, ha verificato:

- creazione rapida con il solo titolo nel contesto Musica e aggiornamento del Mission Tree;
- creazione avanzata con selezione della priorità prima del titolo, validazione del titolo, persistenza della priorità e successiva modifica delle note;
- upload, download, rimozione e ripristino di un PNG di test tramite il modulo Materiali;
- creazione inline di un sottotask da un'area, persistenza della gerarchia e apertura/richiusura del ramo;
- tre modalità del Reattore con dati reali di test per le attività attive e stato vuoto autentico per le completate;
- sei Overview a 1440×900, Overview Musica a 1366×768 senza scrolling, Mission Architect e Mission Tree a 390×844, Focus specialistico Musica.

Ultima esecuzione dei controlli automatici: API Vitest **16/16**, web Vitest **43/43**, ESLint senza errori, typecheck API e web senza errori, build API e Vite riuscite. Sono stati usati i binari locali `tsc`, `eslint`, `vitest` e `vite`: non si dichiara di aver eseguito `pnpm lint/typecheck/test/build`. Il Node disponibile nella sessione è v26.14.0, mentre il progetto dichiara Node 24.22.3–24.x; resta da ripetere i comandi ufficiali nell'ambiente supportato.

Gli screenshot reali sono nella directory ignorata da Git `.local/sprint-03-2/`. Fra i file: `home-principle-1440x900.png`, `home-active-1440x900.png`, `home-completed-1440x900.png`, `mission-tree-1440x900.png`, `mission-tree-collapsed-1440x900.png`, `world-musica-1366x768.png`, `world-musica-390x844.png`, `world-musica-specialist-1440x900.png` e un Overview per ciascuna delle sei aree.

## Scenari UX richiesti

| Scenario | Risultato |
|---|---|
| A · Creazione rapida | Verificata in browser con il solo titolo e contesto Musica persistito. |
| B · Configurazione avanzata | Priorità e note verificate E2E; importanza, frequenza, tag e scadenza non percorse insieme. |
| C · Gerarchia complessa | Tre livelli e aggiunta inline verificati; non testata la matrice completa 1+3+6+1. |
| D · Modifica sottotask | API e editor condivisi; frequenza del sottotask non verificata E2E. |
| E · Completamento | Singolo task supportato; progresso e scelta collettiva non verificati a sufficienza. |
| F · Eliminazione | Scope `only` e `branch` verificati su PostgreSQL; scelta UI acquisita in screenshot, non eseguita interamente nel browser. |
| G · Reattore | Sequenza e dati attivi reali verificati; nessun completato nel DB isolato. |
| H · Sei aree | Tutti gli Overview acquisiti; solo Focus Musica collaudato. |
| I · Mobile | Architect e Mission Tree a 390×844 acquisiti; alcuni contenuti richiedono scroll. |

## Da completare prima dell'approvazione

Completamento selettivo dei discendenti con controllo delle ricorrenze; percorso di navigazione e dirty state su ogni uscita; integrazione del dettaglio con Window Manager; collaudo degli editor specialistici in tutte le aree; verifica della gerarchia profonda e della paginazione oltre 250 task; prove visive con record completati e con dati reali non personali più vari. Il calendario dello Sprint 04 resta fuori da questo incarico.
