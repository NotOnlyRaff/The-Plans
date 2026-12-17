# Sprint 05 · Contratto di lavoro parallelo

Checkpoint di codice comune: `629b7937d2ba63fe43e8c964884a8a658a8b5f18` su `dev`. Questo documento è il solo accordo iniziale fra i branch. Il database personale e il vault restano fuori dai workspace.

## Proprietà e confini

| Area | Mind & Experience | Agency |
| --- | --- | --- |
| Backend | `apps/api/src/memory/**`, `apps/api/src/context/**`, schemi memoria e indice testuale | `apps/api/src/ai/**` gateway/runtime e rotte operative, servizi proposte/import/briefing |
| Frontend | `apps/web/src/jarvis/**`, integrazione nella console e nel Window Manager | Nessun file frontend senza accordo |
| Contratti | `packages/contracts/jarvis/memory.d.ts`, `context.d.ts`, `jarvis-experience.d.ts` | `packages/contracts/jarvis/agent.d.ts`, `proposals.d.ts`, `bridge.d.ts` |
| File condivisi | `apps/api/src/app.ts`, `apps/api/src/db/schema.ts`, `packages/contracts/index.d.ts`, journal Drizzle, `docs/STATUS.md` | Si modificano solo durante integrazione, da un responsabile unico |

Le route e il composition root esistenti sono di Agency. Mind consegna funzioni `registerMemoryRoutes`, `registerContextRoutes` e `composeContext` importabili, con test autonomi. Agency le monta una volta. Il browser comunica solo via HTTP/SSE con l'API.

## Contesto e runtime

`composeContext(input, signal)` è l'unico punto di selezione prima dell'invio al modello. Input tipizzato: identità locale e ambiente, ID e revisione della conversazione, messaggio corrente, connessione selezionata, preferenze, autorizzazioni e budget. Output: turni selezionati, frammenti autorizzati, riferimenti e revisioni, fonti consultate localmente, fonti effettivamente condivisibili, stima token, esclusioni, limiti e troncamento. Permessi verificati prima del recupero e subito prima dell'invio. Il runtime non riaggiunge la cronologia completa. Se il modulo non è disponibile, il fallback esplicito include solo messaggio corrente e istruzioni di base, senza fonti o memoria, e conserva le stesse verifiche di invio. Nessun fallback verso una connessione a pagamento.

La memoria usa un ID proprietario locale e un ID ambiente. `connectionId` e `model` descrivono il trasporto, senza possedere i dati. `SourceRef` comprende `kind`, ID canonico, versione o impronta, titolo, posizione o pagina, istante, ambiente, stato corrente/storico e policy applicata. Le citazioni della risposta devono risolversi a un riferimento realmente inviato. Record operativi e temporali si leggono dai servizi canonici.

## Contratti HTTP e streaming

Mind espone route locali paginate `GET /memory`, `POST /memory`, `PATCH /memory/:id`, `DELETE /memory/:id`, `GET /memory/search`, `GET /memory/sources/:kind/:id` e `POST /context/preview`, con filtri e versioni attese. Agency mantiene `/ai/conversations` e il suo SSE. I nuovi eventi SSE sono additivi e versionati: `activity` (tipo, stato, fonte), `sources` (riferimenti usati), `proposal` (ID, tipo, revisione/hash, anteprima, entità coinvolte, scadenza), `usage` (misurato/stimato e connessione), `done` ed `error` esistenti. Il client ignora tipi futuri sconosciuti e non scambia un evento `activity` per un'operazione conclusa. Errori strutturati contengono `code`, messaggio, ID operazione e dettagli sicuri. Nessun ragionamento interno viene sintetizzato dalla UI.

Le proposte hanno stati `draft`, `awaiting_confirmation`, `applied`, `rejected`, `expired`, `failed`. La conferma invia ID e versione/hash esatti e richiede rivalidazione transazionale. Anteprima, conferma e rifiuto appartengono alle rotte Agency. Mind rappresenta questi stati e preserva bozza e contesto. Le operazioni applicate sono eventi distinti dalle proposte. Token misurati, stimati, costo stimato e addebito confermato hanno campi separati. La modalità ChatGPT non eredita parametri API non supportati.

## Migrazioni, prove e integrazione

`0009_ai_foundation` è il punto di partenza. Mind prenota identificativi di sviluppo `0010_memory_*`; Agency usa `0020_agency_*` nei propri test isolati. Numeri distinti non risolvono conflitti di journal/snapshot. Ogni branch conserva SQL, schema e metadati insieme. Nell'integrazione finale un responsabile ricompone una sequenza lineare dal checkpoint, preserva i dati e verifica creazione da zero e upgrade da 0009 in `audit`.

Mind usa database `audit_mind`, porte API 3321 e web 5381. Agency usa `audit_agency`, API 3322 e web 5382. I database e i progetti Compose, se necessari, sono distinti; demo e personale non vengono copiati. Provider mock per test, mai richieste AI reali. I build output e i processi restano per-worktree.

Integrazione finale: confrontare i contratti, scegliere il responsabile del composition root e delle migrazioni, unire i branch solo su incarico esplicito, eseguire migrazioni e test in `audit` da zero e da 0009, verificare UI e SSE con mock, controllare che il personale non sia stato migrato, documentare i risultati. 05.3, 05.5 e 05.6 possono evolvere nel branch Agency. 05.7 richiede un incarico finale separato.
