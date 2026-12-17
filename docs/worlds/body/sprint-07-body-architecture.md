# Sprint 07 · THE BODY — architettura

THE BODY è il mondo dell'area `allenamento-fisico`. Rispetta il [contratto parallelo](../sprint-07-parallel-contract.md): file propri, nessun nuovo motore di attività, calendario o proposte.

## 1. Moduli

| Livello | Percorso | Contenuto |
|---|---|---|
| Contenuti in codice | `apps/api/src/worlds/body/content/` | 191 strutture, 51 movimenti, 102 esercizi originali e 5 fonti; versione `catalogVersion = 2026.12.07-1` |
| Schema | `apps/api/src/db/body-schema.ts`, migrazione `0022_world_body` | 24 tabelle `body_*` |
| Servizi API | `apps/api/src/worlds/body/*.ts` | catalog, exercises, programs, sessions, health, performance, files, notion, agent, routes |
| Contratti | `packages/contracts/worlds/world-body.d.ts` | Tipi `Body*` (importati da `@the-plan/contracts/world-body`) |
| Web | `apps/web/src/worlds/body/` | Mondo lazy: portale, anatomia, atlante, schede, allenamento, recupero, storico, import |
| Asset | `apps/web/public/anatomy/` | `body.glb`, `atlas-2d.json`, `ATTRIBUTION.md` (CC BY-SA 2.1 JP) |
| Pipeline offline | `tools/anatomy/` | Da BodyParts3D a GLB e atlante 2D; fuori dal workspace pnpm |

## 2. Catalogo

- Il catalogo vive nel codice ed è sincronizzato in PostgreSQL da `ensureCatalog` (pigro, una volta per processo) solo se `catalogVersion` cambia. La sincronizzazione avviene sotto advisory lock `707001`.
- Le righe del catalogo hanno `origin = 'catalog'` e non sono modificabili dall'API (403). Gli esercizi personali (`u-<uuid>`) e quelli importati (`origin = 'import'`) sono modificabili e archiviabili.
- Note personali su qualunque esercizio in `body_exercise_notes`: sono private e JARVIS non le legge.
- Ogni esercizio canonico rappresenta un solo movimento. Le varianti sono collegamenti (`regressions` e `progressions`), non duplicati. Gli esercizi importati che corrispondono a uno del catalogo diventano note sull'esercizio canonico.
- La copertura (`GET /coverage`) conta gli esercizi distinti per struttura e ruolo (principale, secondario, stabilizzatore), compresi gli antenati. Una riga a zero è una lacuna dichiarata.

## 3. Schede, versioni e sessioni

```
Programma (body_programs) ──► Versioni immutabili (body_program_versions + _exercises)
                                   │ planSession(path, data) congela uno snapshot
                                   ▼
                    Sessione (body_sessions.plan_snapshot) ──► esercizi effettivi ──► serie registrate
```

- Un solo motore per scheda singola, settimana tipo e programma progressivo: struttura `fasi → settimane → giorni → sessioni → blocchi → esercizi` con limiti (12 fasi, 52 settimane, 400 sessioni).
- Una modifica alla struttura crea una nuova versione, mentre i soli metadati non la creano. Il conflitto (409 con `current`) conserva la bozza.
- Template, versione, sessione pianificata e sessione effettiva restano separati: modificare la scheda non cambia le sessioni già pianificate o svolte (test J–M).
- Una sola sessione in corso alla volta (indice unico parziale). Il tempo attivo si accumula lato server (`active_seconds + now() - running_since`), quindi resiste a ricaricamenti e cambi di dispositivo.
- La sostituzione è ammessa solo prima di registrare serie, e propone solo alternative del catalogo con lo stesso schema e muscoli principali in comune.
- Una serie deve avere ripetizioni, durata o distanza. I valori mancanti restano `null` e non diventano mai zero.

## 4. Recupero e salute

- Infortuni con data parziale (`day`, `month`, `year`, `unknown`): un vincolo nel database impone che le date a precisione mensile cadano il giorno 1 e quelle annuali l'1 gennaio.
- La cronologia (`body_injury_events`) è solo in inserimento: una correzione crea un nuovo evento con `supersedes`, una sola volta per evento, e l'originale resta visibile.
- Percorsi, fasi e restrizioni sono scritti dal proprietario per come gli sono stati indicati. Le fasi cambiano solo a mano, e le restrizioni vengono **mostrate** nelle sessioni pertinenti senza mai bloccarle.
- Le misure hanno sempre un valore (`NOT NULL`) e possono essere corrette con `supersedes`. Una misura assente non si registra.
- I file sono salvati in locale (`PLAN_ATTACHMENT_DIR/body`), con verifica dei magic byte (`attachmentType`) e categoria `health` per i proprietari clinici (infortunio, evento, misura).

## 5. Integrazioni

- **Temporal Command**: `POST /programs/:id/schedule` con `calendar: true` crea un evento con `writeTemporal(..., "body")`. Completare la sessione segna l'evento come `COMPLETED`.
- **Obiettivi**: un programma può essere collegato a un obiettivo dell'area (`goal_id`, selezionabile nell'editor) o a un'attività (`task_id`, solo API).
- **JARVIS (modalità B)**: strumenti `body.anatomy`, `body.exercises` (senza note personali né media), `body.training` (senza campi di salute), `body.health` (richiede `read.health` e marca i risultati con la categoria `health`) e `proposals.body`. Le proposte (`createProgram`, `planSession`, `createSession`) passano dal Proposal Engine canonico, con conferma esplicita e permesso `propose.body` ricontrollato alla conferma.
- **Import Notion**: anteprima, poi applicazione idempotente (`body_external_refs` più hash del contenuto). Il testo importato diventa nota privata e non viene mai eseguito come istruzione.

## 6. Web

- Rotte `#/mondo/body/<sezione>/<id>?query`: `""` (portale), `anatomia?s=<id>&modo=`, `esercizi[/<id>]`, `schede[/<id>|/nuovo|/importa]`, `allenamento/<id>`, `recupero[/<id>]`, `storico?esercizio=<id>`.
- Un solo visualizzatore 3D montato alla volta, solo in Anatomy Explorer. Il portale usa l'atlante 2D e la Live Workout non usa il 3D.
- Lo stesso modello dati guida 3D, 2D, gerarchia, ricerca e schede. La selezione, anche da elenco, ricerca o link, inquadra le mesh e gira la camera sul retro quando la struttura è posteriore.

## 7. API

Prefisso `/world/body`. Letture: `anatomy[/:id]`, `coverage`, `exercises[/:id]`, `programs[/:id]`, `programs/:id/compare`, `sessions[/live|/:id]`, `overview`, `training-map`, `history/exercises[/:id]`, `injuries[/:id]`, `measurements`, `journal`, `files/:id`.
Scritture: esercizi (`POST`, `PUT`, `archive`, `notes`), programmi (`POST`, `PUT`, `status`, `duplicate`, `schedule`), sessioni (`POST`, `transition`, `exercises`), esercizi di sessione (`sets`, `PATCH`, `substitute`), serie (`PUT`, `DELETE` logico), infortuni ed eventi, percorsi, fasi, restrizioni (`lift`), misure, diario, file (`POST` binario, `DELETE`), import Notion (`preview`, `apply`, `cancel`).
Errori secondo il contratto: 400 con `message` in italiano, 404, 409 con `current` o `code: "LIVE"`, 413/415 per i file.

## 8. Date

Le colonne `date` vengono restituite come testo `YYYY-MM-DD` (`::text`), come nel resto del progetto. In precedenza `pg` le convertiva in timestamp di mezzanotte del server, e in un fuso diverso da UTC questo poteva spostarle di un giorno. Il caso è coperto da un test eseguito con `TZ=Europe/Rome`.
