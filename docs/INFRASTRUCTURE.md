# THE PLAN — Infrastruttura, Avvio e Resilienza

Documento di riferimento operativo e architetturale consolidato da **HOTFIX INFRA-01**.

---

## 1. Guida rapida quotidiana (per l'utente)

Non serve ricordare sequenze lunghe di comandi né leggere i log a mano:

| Obiettivo | Comando (PowerShell nella root del repo) | Porta Web | Porta API | Database |
|---|---|---|---|---|
| **Controllo rapido problemi** | `pnpm doctor` | — | — | Verifica configurazione, porte, Docker/DB e migrazioni senza modificare nulla |
| **Uso personale quotidiano** | `pnpm dev` | `5173` | `3001` | Configurato in `.env` (`ThePlan`, Compose `5433` o nativo `5432`) |
| **Demo con dati fittizi** | `pnpm demo:start` | `5174` | `3101` | `ThePlanDemo` (`5434`, container `the-plan-demo`, isolato) |
| **Collaudo AI live isolato** | `pnpm live:start` | `5175` | `3102` | `ThePlanLive` (`5435`, container `the-plan-live`, vault e allegati dedicati) |
| **Fermare DB Compose** | `pnpm db:stop` / `pnpm demo:stop` / `pnpm live:stop` | — | — | Conserva i dati nei volumi Docker |

> [!TIP]
> Se PowerShell usa una versione di Node diversa dalla 24.x, attiva prima la versione locale con `. .\.local\usa-node-24.22.3.ps1`. Se `pnpm.ps1` è bloccato dalla ExecutionPolicy, usa `pnpm.cmd`.

### Cosa fare se compare un avviso nell'interfaccia
Apri **`Stato dei servizi`** (`#/stato` dalla barra in alto):
- **API non raggiungibile:** avvia `pnpm dev` (o `pnpm demo:start`) nel terminale. Se la pagina resta aperta, si riconnette automaticamente appena l'API parte.
- **PostgreSQL non raggiungibile:** verifica che Docker Desktop (container Linux) o il servizio PostgreSQL locale siano avviati; la pagina riprova automaticamente ogni 4 secondi.
- **Autenticazione fallita / Database non trovato:** controlla utente, password e nome database in `.env` (o `DATABASE_URL`).
- **Migrazioni richieste:** esegui `pnpm db:migrate` (previo backup se stai aggiornando un database personale con dati reali).

---

## 2. Architettura di affidabilità e isolamento

### 2.1 Validazione preventiva e isolamento degli ambienti (`config.ts`, `environment.ts`, `infra/cli.mjs`)
- **Identità canonica:** `personal`, `demo`, `live` e `test` vengono verificati incrociando `THE_PLAN_ENV`, marcatori (`demo_meta.environment`, `live_meta.environment`), nome DB (`audit`/`audit_*`), percorso allegati e vault DPAPI.
- **Protezione da variabili ereditate:** `pnpm dev` e `pnpm db:migrate` bloccano l'esecuzione se la shell ha ereditato `DATABASE_URL`, `POSTGRES_DB`, `POSTGRES_PORT`, `API_PORT` o `WEB_PORT` in conflitto con `.env`. I launcher `infra/cli.mjs` costruiscono un ambiente figlio pulito per i processi API e Vite.
- **Protezione nei worktree Git:** anche dentro un `git worktree` privo di `.env`, i controlli `demo` e `live` leggono i metadati del `.env` del checkout principale (senza mai esporre password) per impedire collisioni con il database personale.
- **Protezione dei test:** `apps/api/test/auditSetup.ts` (caricato globalmente da Vitest) rifiuta qualsiasi esecuzione di test se `THE_PLAN_TEST_DATABASE_URL`, `DATABASE_URL` o le varianti `THE_PLAN_*_TEST_DATABASE_URL` non puntano a `audit` o `audit_*` su loopback.

### 2.2 Smart Startup (`infra/cli.mjs`, `infra/preflight.mjs`, `apps/api/scripts/infra-check.ts`)
Ogni avvio (`pnpm dev`, `pnpm demo:start`, `pnpm live:start`) esegue in ordine:
1. Verifica Node.js e dipendenze del workspace (`node_modules`, `pg`, `tsx`, `vite`).
2. Verifica integrità del journal Drizzle (`meta/_journal.json` + hash SHA-256 dei file SQL).
3. Validazione configurazione e assenza di conflitti con variabili di sessione ereditate.
4. Controllo disponibilità delle porte `API_PORT` e `WEB_PORT` **senza terminare processi estranei**.
5. Verifica o avvio controllato di PostgreSQL (riutilizza l'istanza se già attiva, oppure verifica Docker Desktop prima di lanciare Compose) con attesa effettiva di connessione e autenticazione.
6. Controllo compatibilità migrazioni: in `personal` **non applica mai migrazioni automatiche** e avvisa l'utente; in `demo` e `live` prepara l'ambiente isolato.
7. Avvio API → attesa effettiva di `GET /ready` HTTP `200` → avvio Vite → verifica risposta Web → stampa `THE PLAN READY`.
8. Su `Ctrl+C` o arresto di uno dei due processi, arresta in modo pulito entrambi i figli avviati.

Per lo sviluppo avanzato dei singoli servizi restano disponibili `pnpm dev:raw` e `pnpm --filter @the-plan/api dev` / `@the-plan/web dev`.

### 2.3 Resilienza PostgreSQL (`apps/api/src/db/database.ts`, `errors.ts`)
- `connectDatabase()` imposta `keepAlive: true`, `connectionTimeoutMillis: 5000`, `query_timeout: 15000`, `idleTimeoutMillis: 30000` e registra **immediatamente** `pool.on("error")` per impedire crash del processo Node dopo sospensioni del PC o riavvii del DB.
- `classifyDatabaseError()` distingue errori temporanei (`ECONNREFUSED`, `ECONNRESET`, `57P01`, `57P03`, `08*`) da errori permanenti (`28P01` auth, `3D000` DB assente, `42P01` migrazioni mancanti, `42703` schema incompatibile).
- `withDbReadRetry()` applica backoff limitato **solo** alle letture idempotenti (avvio/probe); **nessuna scrittura** viene mai ritentata automaticamente.
- `dbTransaction()` usa `safeRollback()` e `safeRelease(client, failure)` (distrugge dal pool solo i socket rotti).
- Tutte le rotte (`/tasks`, `/strategic`, `/economic`, `/memory`, `/areas`, `/world/*`, `/ai`) mappano i guasti DB a `503` diagnostici sicuri senza esporre URI o stack trace.

### 2.4 Protezione migrazioni e `/ready` (`apps/api/src/db/migrations.ts`, `app.ts`, `server.ts`)
- `inspectMigrationState()` confronta `_journal.json`, hash SHA-256 SQL, `drizzle.__drizzle_migrations` e tabelle core (`tasks`, `ai_connections`, `strategic_records`, `body_programs`), rilevando `empty`, `pending`, `ahead` e `mismatch`.
- `GET /health` verifica la vitalità del processo API senza interrogare il DB.
- `GET /ready` verifica connessione PostgreSQL, identità dell'ambiente e allineamento delle migrazioni, restituendo `503` con stato granulare (`unreachable`, `auth_failed`, `database_missing`, `migrations_required`, `schema_incompatible`, `env_mismatch`) se non pronto.
- Il proxy Vite (`apps/web/vite.config.ts`) restituisce `503 { code: "api_unreachable" }` invece di `500` vuoto quando l'API è spenta.

---

## 3. Procedura sicura di aggiornamento dopo nuovi Sprint

1. Verifica stato repository e file modificati: `git status --short --branch` e `pnpm doctor`.
2. Se `pnpm doctor` segnala migrazioni pendenti sul database personale:
   - Ferma eventuali istanze API aperte su quel database (`Ctrl+C`).
   - Esegui il backup (`pg_dump` + archivio `.local/attachments/`, vedi [README](../README.md#backup-e-ripristino)).
   - Applica le migrazioni controllate: `pnpm db:migrate`.
   - Verifica che `pnpm doctor` riporti stato `ready`.
3. Avvia con `pnpm dev`. Per la demo puoi usare `pnpm demo:start` (e `pnpm demo:reset` per ripartire da dati sintetici puliti).

---

## 4. Infrastructure Reliability Contract (per tutti gli assistenti)

Chiunque modifichi schema Drizzle, migrazioni, configurazioni, rotte API, Docker, script di avvio, dipendenze infrastrutturali o Personal Worlds con persistenza **deve**:

1. **Preservare i confini di ambiente:** mai puntare test/demo/live al database personale; mai disabilitare `auditSetup.ts`, `decideEnvironment` o le guardie di porta/vault.
2. **Non riscrivere né alterare migrazioni già applicate o il journal:** generare solo nuove migrazioni incrementali, verificare `pnpm check:infra` e, per cambi schema, eseguire `pnpm verify:migrations` su PostgreSQL `audit_*` isolato.
3. **Usare i wrapper canonici:** usare `connectDatabase`, `dbTransaction` (`safeRollback` + `safeRelease`) e `httpDatabaseFailure` in ogni nuovo modulo o Personal World.
4. **Non nascondere errori di avvio o DB:** distinguere sempre processo API vivo (`/health`), disponibilità reale (`/ready`) ed errori permanenti (`28P01`, `3D000`, `42P01`) da guasti temporanei; mai usare `localStorage` o mock come ripiego silenzioso di PostgreSQL; mai ritentare automaticamente scritture fallite.
5. **Eseguire prima della consegna:** `pnpm lint`, `pnpm typecheck`, `pnpm check:infra`, `pnpm build` e la suite di test pertinente (su `audit` se si tocca persistenza/migrazioni).
