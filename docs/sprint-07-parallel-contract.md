# Sprint 07 · Personal Worlds — contratto di sviluppo parallelo

**Versione del contratto:** 1.5.0 · 9 dicembre 2026 (1.0.0 al checkpoint comune)
**Responsabile dell'integrazione:** il proprietario (Raffaele) o l'assistente che lui incarica del merge su `dev`.
**Mondi coperti:** THE BODY (area `allenamento-fisico`), THE ACADEMY (area `universita`), THE BRIEFCASE (area `lavoro`), THE CYPHER (area `rap`), THE MIND (area `lavoro-mentale`) e THE BREAK (area `musica`, proposto su `feature/world-break`).

> **Aggiornamento del 7 dicembre 2026.** Il proprietario ha sospeso lo sviluppo parallelo: THE ACADEMY è stato sviluppato da un solo assistente, in sequenza dopo THE BODY. Quindi la migrazione è direttamente la `0023_world_academy` (nessuna rigenerazione all'integrazione), il ramo è quello di sessione `claude/project-thread-4wevh7` invece di `feature/world-academy`, e l'unico file di THE BODY toccato è `body/notion.ts`, per spostare il parser CSV in `apps/api/src/worlds/csv.ts`, condiviso dai due import. Vedi la [sintesi di THE ACADEMY](sprint-07-academy-summary.md). Le regole di proprietà qui sotto restano valide per un'eventuale ripresa dello sviluppo parallelo.

Su `dev` la sequenza canonica pubblicata è `0022_world_body`, `0023_world_academy`, `0024_world_briefcase`, `0025_briefcase_tooling_links`, `0026_world_cypher` e `0027_world_mind`; il ramo di integrazione `feature/world-break` propone `0028_world_break`. Le sezioni sullo sviluppo parallelo mantengono il contesto storico e le istruzioni per un eventuale uso futuro. Lo Sprint 06 non va riprogettato: i mondi si appoggiano ai motori esistenti.

## 1. Checkpoint

| Riferimento | SHA | Contenuto |
|---|---|---|
| Base | `8203a8ae8bc7f297a98f820d745753c87fdd7d4a` (`origin/dev`) | Sprint 06 chiuso, migrazioni fino alla `0020` |
| **Checkpoint comune** | indicato in §11 (commit «Sprint 07.0») | Fondamenta condivise di questo contratto, migrazione `0021_personal_worlds` |

THE ACADEMY deve partire dal **checkpoint comune**, non da `dev` né dal ramo di THE BODY. Il checkpoint è pubblicato sul ramo remoto di lavoro di THE BODY (vedi §11): un ambiente remoto può raggiungerlo solo dopo quel push.

Stato di partenza verificato nel cloud (PostgreSQL 16 isolato, database `audit`): 184 test API superati e 1 saltato (DPAPI, solo Windows), 93 test web, lint, typecheck e build. Node 22 nel container (il progetto chiede 24: solo avviso di `engines`).

## 2. Branch, worktree e isolamento

| | THE BODY | THE ACADEMY |
|---|---|---|
| Branch specialistico | `feature/world-body` (pubblicato come `claude/project-thread-vux9vd`, nome imposto dall'ambiente cloud) | `feature/world-academy` |
| Worktree locale (Windows) | `..\The-Plans-body` | `..\The-Plans-academy` |
| Database di sviluppo/test | `audit_body` | `audit_academy` |
| `API_PORT` / `WEB_PORT` | 3011 / 5181 | 3021 / 5191 |
| `PLAN_ATTACHMENT_DIR` | `.local/attachments-body` | `.local/attachments-academy` |

- I nomi `audit_*` sono riconosciuti come test dall'ambiente canonico (`isAuditDatabaseName`): il simulatore JARVIS è ammesso, i provider reali no.
- Mai il database personale, mai `ThePlanDemo` condiviso durante lo sviluppo parallelo.
- Comandi (PowerShell, dal worktree):

```powershell
git worktree add ..\The-Plans-academy -b feature/world-academy <SHA checkpoint comune>
$env:DATABASE_URL = "postgresql://theplan:<password>@127.0.0.1:5433/audit_academy"
$env:THE_PLAN_TEST_DATABASE_URL = $env:DATABASE_URL   # più le varianti STRATEGIC/LIFE/ECONOMIC/DECISION
$env:API_PORT = "3021"; $env:WEB_PORT = "5191"; $env:PLAN_ATTACHMENT_DIR = ".local\attachments-academy"
pnpm db:migrate; pnpm test; pnpm dev
```

Il database `audit_academy` si crea una volta sola nello stesso container PostgreSQL (`createdb`), senza toccare i volumi degli altri ambienti.

## 3. Architettura condivisa (già nel checkpoint)

### 3.1 Registrazione dei mondi — web

- `apps/web/src/worlds/registry.ts`: scopre i mondi con `import.meta.glob("./*/manifest.ts")`. **Aggiungere un mondo non modifica `App.tsx` né il registro.**
- Ogni mondo crea `apps/web/src/worlds/<id>/manifest.ts` che esporta `manifest: WorldManifest` (id, area, titolo, sezioni, accento, `load: () => import("./<Mondo>")`). Il manifest resta minuscolo: niente import pesanti, il mondo si carica solo quando viene aperto.
- Route: `#/mondo/<id>/<sezione>/…?query`. `App.tsx` delega a `WorldHost` (lazy), che monta la `WorldShell` condivisa, il componente del mondo (lazy, un chunk per mondo) e un error boundary.
- Living Universe: la sfera dell'area di un mondo registrato apre il mondo (`worldForArea`). La pagina d'area esistente (`#/settori/<area>`: missioni, obiettivi, progetti, note) resta raggiungibile dal link «Area ↗» della shell, e la pagina d'area mostra «Entra in <mondo>». Nessuna nuova sfera, nessun cambiamento dello sfondo.

### 3.2 Registrazione dei mondi — API

- `apps/api/src/worlds/registry.ts`: elenco `worldModules` con uno slot per mondo, già scritto (`bodyWorld`, `academyWorld`). THE ACADEMY sostituisce `null` in `src/worlds/academy/index.ts`: nessun altro file centrale da toccare.
- `WorldApiModule = { descriptor, binaryRoutes?, register(app, pool) }`. `createApp` chiama `registerWorldModules` e aggiunge `binaryRoutes` alla protezione locale (upload `application/octet-stream`).
- Ogni mondo possiede il prefisso `/world/<id>/*` (singolare: le rotte storiche `/worlds/:areaId` della fondazione Sprint 03 restano invariate). `GET /world-registry` elenca i descrittori.
- Convenzioni in `apps/api/src/worlds/http.ts`: `worldRoute` (errori `MissionError` → `{ message, ...details }`, 409 con `current`, codici PostgreSQL mappati da `missionFailure`) e `worldTransaction`. Validazione con gli helper di `mission/validation.ts`.

### 3.3 Contratti TypeScript

- `packages/contracts/world-registry.d.ts`: `WorldId`, `WorldDescriptor`, `WorldErrorBody`, `WorldPage<T>`, `ContentProvenance`.
- Ogni mondo aggiunge **un proprio file** `packages/contracts/world-<id>.d.ts`, importato per sottopercorso (`@the-plan/contracts/world-body`). Non si aggiunge a `index.d.ts`.
- `proposals.d.ts`: `ProposalKind` include `"world"`, payload `WorldProposalPayload { worldId, operations, unsupported }`, risultato `ProposalApplyResult.world`.
- `agent.d.ts`: categorie `body`, `health`, `academy`; chiavi `propose.body`, `propose.academy`.

### 3.4 JARVIS

- Un solo JARVIS. Gli strumenti di un mondo si registrano con `registerTool` (Tool Registry canonico, letture READ ONLY) dal modulo del mondo; nomi `<id>.*`.
- Proposte: `registerWorldProposalHandler({ worldId, permission, parse, prepare, apply })` in `apps/api/src/worlds/proposals.ts`. Il Proposal Engine canonico conserva impronta, conferma esplicita idempotente, ricontrollo dei permessi alla conferma (anche delle categorie dichiarate da `prepare`, es. `health`), transazione unica e registro delle operazioni. Il mondo crea proposte con `createWorldProposal`.
- Permessi: nel personale tutto è negato per impostazione; demo e test concessi (solo simulatore). `share.*` richiede `read.*`. I dati derivati (riepiloghi, aggregati, avvisi) portano la categoria della fonte.
- Nessuna chiamata a provider reali nei test.

### 3.5 Integrazioni canoniche (riuso obbligatorio, nessun duplicato)

| Esigenza | Servizio da riusare |
|---|---|
| Attività da fare | Universal Mission Engine (`tasks`, `createTaskRecord`), `areaId` del mondo |
| Calendario e sessioni | Temporal Command (`writeTemporal`, `schedule_blocks`, conflitti, riposo protetto) |
| Obiettivi, milestone, indicatori | `goals`, `milestones`, indicatori strategici (`strategic_records kind=indicator`) |
| Allegati | storage `PLAN_ATTACHMENT_DIR`, `attachmentType` (verifica del contenuto), nomi validati; sottocartella per mondo |
| Ricerca | PostgreSQL FTS (`simple`/`italian`) sulle tabelle del mondo |
| Proiezioni del Command Center | Window Manager esistente: solo collegamenti, nessun pannello aperto automaticamente |

### 3.6 Design token condivisi

`apps/web/src/worlds/shell/world-shell.css`: `--world-accent`, `--world-ink`, `--world-muted`, `--world-line`, `--world-panel`, `--world-panel-strong`, `--world-serif`, `--world-radius`. Lo sfondo resta quello del Living Universe (StarField sempre montato). Ogni mondo definisce i propri colori dentro `[data-world="<id>"]`; nessuna modifica della palette globale.

## 4. Migrazioni PostgreSQL

- `0021_personal_worlds` (condivisa, nel checkpoint): permessi `read/share.body`, `read/share.health`, `propose.body`, `read/share.academy`, `propose.academy`; `ai_proposals.kind = 'world'` con colonna `world jsonb`. Solo vincoli e una colonna nullable.
- Schema per mondo: `apps/api/src/db/body-schema.ts` e `academy-schema.ts`, già esportati da `schema.ts`. Tabelle con prefisso `body_` / `academy_`. Nessuna modifica a tabelle condivise senza passare dal responsabile dell'integrazione.
- THE BODY possiede `0022_world_body`. THE ACADEMY genera la propria migrazione sul suo ramo (`drizzle-kit generate --name world_academy`, sarà anch'essa `0022`).
- **All'integrazione** il secondo ramo unito rigenera la propria migrazione: rimuove il proprio `00xx_*.sql`, lo snapshot e la voce del journal, unisce gli schema, esegue `pnpm db:generate` (diventa `0023`) e verifica installazione da zero e upgrade dalla `0022` dell'altro mondo. Mai due migrazioni con lo stesso numero su `dev`, mai riscrivere una migrazione già applicata altrove.

## 5. Proprietà dei file

| Categoria | File |
|---|---|
| Solo THE BODY | `apps/web/src/worlds/body/**`, `apps/api/src/worlds/body/**`, `apps/api/src/db/body-schema.ts`, `packages/contracts/world-body.d.ts`, `apps/api/test/body*.test.ts`, `apps/web/test/body*.test.ts`, `apps/web/test/browser/body*.mjs`, `apps/web/public/anatomy/**`, `tools/anatomy/**`, `docs/sprint-07-body-*.md` |
| Assegnabili a THE ACADEMY | `apps/web/src/worlds/academy/**`, `apps/api/src/worlds/academy/**`, `apps/api/src/db/academy-schema.ts`, `packages/contracts/world-academy.d.ts`, test e documenti `academy*` |
| Comuni congelati (v1.0.0) | `apps/web/src/worlds/registry.ts`, `WorldHost.tsx`, `shell/**`, `apps/api/src/worlds/registry.ts`, `http.ts`, `proposals.ts`, `packages/contracts/world-registry.d.ts`, `apps/api/drizzle/0021_*`, la parte Sprint 07 di `agent.d.ts`, `proposals.d.ts`, `permissions.ts`, `ai/agency/proposals.ts`, `agency-schema.ts` |
| Solo responsabile dell'integrazione | `package.json` radice, `pnpm-lock.yaml`, `apps/*/package.json`, `App.tsx`, `app.ts`, `infra/**`, `apps/api/drizzle/meta/_journal.json` (in conflitto), `AI_CONTEXT.md`, `docs/STATUS.md`, `README.md`, seed demo (`apps/api/scripts/demo/**`) |

- **Dipendenze**: THE BODY aggiunge `three` ad `apps/web` (motore anatomico, caricato solo nel chunk del mondo). Ogni altra dipendenza si dichiara nel rapporto e il lockfile si risolve all'integrazione rigenerandolo (`pnpm install`), mai unendo a mano.
- **Aggiornamenti di `AI_CONTEXT.md` e `STATUS.md`**: ogni mondo li prepara nel proprio `docs/sprint-07-<mondo>-summary.md`; il responsabile dell'integrazione li consolida una volta sola.
- Una modifica a un file comune congelato richiede una nuova versione del contratto (minor) annotata qui.

## 6. Test

- Vitest come oggi. Test di integrazione API saltati senza `THE_PLAN_TEST_DATABASE_URL` e rifiutati se il database non si chiama `audit*`.
- Ogni mondo crea i propri dati sintetici con un tag univoco e non dipende dal database vuoto.
- Prove browser con Playwright, file `apps/web/test/browser/<mondo>-*.mjs`, stesse utilità degli script esistenti. In cloud: Chromium headless con SwiftShader (non è una prova su GPU reale né su dispositivi mobili reali).
- Regressione completa (`pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build`) prima della consegna; la verifica congiunta delle migrazioni dei due mondi si fa all'integrazione su `dev`.

## 7. Regole d'integrazione

1. Nessun mondo modifica il ramo dell'altro. Nessun merge automatico: le PR verso `dev` le unisce il proprietario.
2. Ordine consigliato: il primo mondo pronto entra su `dev`; il secondo si aggiorna da `dev` con un merge (niente rebase o force push), rigenera la migrazione (§4) e ripete la regressione.
3. Repository pubblico: nessun dato sanitario reale, referto, foto privata, URL firmato, credenziale o contenuto personale importato in codice, test, fixture, seed o documenti.
4. Asset con licenza: provenienza e attribuzione in `docs/sprint-07-<mondo>-content-sources.md` e accanto ai file.

## 8. Errori e risposte

- 400 validazione (`message` in italiano), 404 record assente, 409 conflitto di versione con `current` (la bozza del client resta), 413/415 file troppo grande o non supportato, 503 database non disponibile.
- Le scritture concorrenti usano `version` (intero) e `expectedVersion` nel corpo.
- Nessun dato sensibile nei log o nei messaggi d'errore.

## 9. Convenzioni grafiche

- Il Living Universe resta lo sfondo: nessun nuovo ambiente a tutto schermo, nessuna palette globale nuova.
- Identità del mondo attraverso contenuti, tipografia (serif `--world-serif` per i titoli), accento dell'area, pannelli e dettagli.
- Progressive disclosure, nessuna animazione necessaria per raggiungere una funzione, `prefers-reduced-motion` e qualità grafica Eco rispettati.

## 10. Avviare THE ACADEMY senza interferire

1. Leggere `AGENTS.md`, `AI_CONTEXT.md` e questo contratto; ricevere la specifica di THE ACADEMY dal proprietario.
2. Creare `feature/world-academy` dal checkpoint comune (§11) in un worktree separato, con database, porte e allegati di §2.
3. Creare `apps/web/src/worlds/academy/manifest.ts` (area `universita`) e il componente lazy; sostituire `null` in `apps/api/src/worlds/academy/index.ts`; tabelle in `academy-schema.ts`; contratti in `world-academy.d.ts`.
4. Strumenti JARVIS `academy.*` con categoria `academy`, proposte con `registerWorldProposalHandler({ worldId: "academy", permission: "propose.academy", … })`.
5. Non modificare file comuni congelati o del responsabile dell'integrazione; dichiarare nel rapporto ogni eccezione inevitabile.

## 11. Stato del checkpoint

Vedi la sezione «Checkpoint comune» in fondo a questo file, aggiornata dopo il commit delle fondamenta.

## Checkpoint comune

- **SHA da usare per THE ACADEMY: `31f3113cf1be22ed3f397480b27371dbbefc0560`** («Sprint 07.0: Personal Worlds parallel contract and shared foundations»), figlio diretto di `8203a8a` su `dev`.
- Viene pubblicato con il ramo di lavoro di THE BODY (`claude/project-thread-vux9vd` nell'ambiente cloud; `feature/world-body` in locale). Usare lo SHA, non la punta del ramo, che contiene anche il lavoro specialistico di THE BODY.
- Fondamenta verificate su PostgreSQL 16 isolato: migrazione `0021` applicata, 184 test API (1 saltato, DPAPI) e 95 test web superati, lint e typecheck puliti.

## Modifiche del contratto

- **1.1.0** (ramo di THE BODY): `WorldErrorBody` in `world-registry.d.ts` usa `message` invece di `error`, come già inviato da `worldRoute`. `attachmentName` viene esportata da `mission/attachmentRoutes.ts` per il riuso. Il blocco ESLint per `tools/**/*.mjs` resta comune. THE ACADEMY, partito dalla 1.0.0, si allinea leggendo `message` negli errori. I dettagli sono in [sprint-07-body-summary.md](sprint-07-body-summary.md) §6.

- **1.2.0** (ramo di THE BRIEFCASE): il registro API e `WorldId` includono `briefcase`. Ai permessi si aggiungono `read.briefcase`, `share.briefcase` e `propose.briefcase`. Il mondo usa il worktree specialistico, `audit_briefcase`, API 3031, web 5201 e `.local/attachments-briefcase`. Le migrazioni del ramo specialistico sono state rinumerate `0024` e `0025` su `dev` dopo Academy, con journal e snapshot coerenti e il trigger differito dell’attribuzione preservato. Vedi [architettura](sprint-07-briefcase-architecture.md) e [consegna](sprint-07-briefcase-summary.md).

- **1.3.0** (ramo di THE CYPHER, `claude/project-thread-6bvs5r`): il registro API e `WorldId` includono `cypher`. Ai permessi si aggiungono `read.cypher`, `share.cypher` e `propose.cypher`, con il vincolo `ai_agent_permission_key` aggiornato in `0026_world_cypher`. Nuova route binaria `/world/cypher/takes` (audio in `PLAN_ATTACHMENT_DIR/cypher`). THE BREAK, in sviluppo parallelo, può generare anch'esso una `0026` e riscrivere lo stesso vincolo: il ramo che entra per secondo rigenera la migrazione (§4) e include le chiavi di entrambi. Il collegamento ai beat passa dall'interfaccia `BeatSource` di THE CYPHER. Vedi [architettura](sprint-07-cypher-architecture.md) e [consegna](sprint-07-cypher-summary.md).

- **1.4.0** (ramo di THE MIND, `feature/world-mind`): il registro API e `WorldId` includono `mind` (area `lavoro-mentale`). Ai permessi si aggiungono `read.mind`, `share.mind` e `propose.mind`, con il vincolo `ai_agent_permission_key` aggiornato in `0027_world_mind`. Nuova route binaria `/world/mind/entries/:id/files` (allegati PDF/PNG/JPEG in `PLAN_ATTACHMENT_DIR/mind`). `CORE_TABLES` in `apps/api/src/db/migrations.ts` include `mind_entries`. Nessuna dipendenza npm aggiunta. Vedi [ricerca](sprint-07-mind-research.md), [architettura](sprint-07-mind-architecture.md) e [consegna](sprint-07-mind-summary.md).

- **1.5.0** (integrazione finale proposta, `feature/world-break`): `origin/dev` a `12663f9` contiene i primi cinque mondi e INFRA-01. THE BREAK aggiunge `break` al registro, ai contratti, ai permessi e alle tabelle fondamentali. La migrazione specialistica `0026_world_break` viene riconciliata come `0028_world_break` con journal e snapshot aggiornati. Il collegamento musicale a THE CYPHER deve distinguere un file disponibile da un riferimento a un beat o a un pattern. Questo checkpoint rimane sul ramo della PR finché il proprietario non autorizza il merge. [Consegna](sprint-07-break-summary.md).
