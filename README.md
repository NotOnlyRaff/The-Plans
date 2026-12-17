# THE PLAN

THE PLAN è un Personal Command System sviluppato in locale. La Home è il Cosmic Command Center, con un Reattore che alterna principi e anteprime delle missioni e sei sfere navigabili. Aprendo il Reattore compare il workspace olografico. La voce **Stato dei servizi** apre la vista della Foundation dedicata all'API e a PostgreSQL.

## Avvio su Windows

Apri PowerShell 7 nella radice del repository. Servono Git, Node.js 24 LTS (almeno 24.22.3), pnpm 11.25.0 e Docker Desktop con container Linux. Se pnpm manca, puoi installare la versione del progetto con `npm.cmd install --global pnpm@11.25.0` da un'installazione di Node che includa npm. Avvia Docker Desktop e verifica che `docker info` mostri anche i dati del server.

Crea il file `.env` al primo avvio. Il secondo comando usa una password casuale per l'istanza Compose locale.

```powershell
Copy-Item .env.example .env
$thePlanPassword = [Convert]::ToHexString([System.Security.Cryptography.RandomNumberGenerator]::GetBytes(24))
(Get-Content .env) -replace '^POSTGRES_PASSWORD=$', "POSTGRES_PASSWORD=$thePlanPassword" | Set-Content -Encoding utf8 .env
Remove-Variable thePlanPassword
```

```powershell
pnpm install --frozen-lockfile
pnpm doctor
pnpm db:migrate
pnpm dev
```

`pnpm doctor` verifica prerequisiti, porte, Docker/PostgreSQL e migrazioni senza modificare nulla. `pnpm dev` avvia PostgreSQL Compose (se configurato in `.env` e non già attivo), verifica che le migrazioni siano allineate (senza mai migrare automaticamente il database personale), attende `/ready` dell'API e apre il frontend. Per avviare manualmente i servizi senza orchestratore è disponibile `pnpm dev:raw`.

Apri `http://127.0.0.1:5173`. La Home funziona anche avviando solo Vite con `pnpm --filter @the-plan/web dev`. Per verificare direttamente l'API da un secondo terminale, esegui `Invoke-RestMethod http://127.0.0.1:3001/health` e `Invoke-RestMethod http://127.0.0.1:3001/ready`. Usa `Ctrl+C` nel terminale di sviluppo e `pnpm db:stop` per fermare i servizi. Il volume PostgreSQL conserva i dati tra gli avvii. Guida operativa completa in [Infrastruttura e resilienza](docs/INFRASTRUCTURE.md).

Per il centro operativo seleziona **Apri reattore** nella sfera. Su desktop trascina dalla cornice HUD e ridimensiona dall'angolo inferiore destro. Il dock apre e recupera le proiezioni. Il layout viene salvato nel browser e **Reset** chiede conferma prima di ripristinarlo. Digita `help` in Jarvis per vedere i comandi locali disponibili.

### PostgreSQL e pgAdmin

**Istanza Compose.** In pgAdmin puoi registrare un server con host `127.0.0.1`, porta `5433`, database `ThePlan`, utente `theplan` e password dal `.env`. Il valore di `POSTGRES_PASSWORD` inizializza il ruolo alla creazione del volume. Per cambiare la password su un volume già inizializzato, aggiornala nel database e poi in `.env`.

**Istanza PostgreSQL esistente.** `DATABASE_URL` permette di usare il database `ThePlan` che hai registrato in pgAdmin. Prendi host, porta e utente dalle proprietà del server in pgAdmin e imposta l'URI nel file `.env`, preservando maiuscole e minuscole del nome del database. Codifica con percent-encoding gli eventuali caratteri speciali di utente e password. In questa modalità esegui `pnpm dev` dopo aver verificato la connessione. Esegui `pnpm db:migrate` soltanto quando vuoi applicare lo schema di THE PLAN all'istanza indicata dall'URI. L'utente deve poter creare gli schemi di applicazione e delle migrazioni.

### Risoluzione dei problemi

- **PowerShell blocca `pnpm.ps1`.** Esegui `pnpm.cmd` al posto di `pnpm`.
- **Docker segnala che manca `dockerDesktopLinuxEngine`.** Apri Docker Desktop, seleziona i container Linux e attendi l'avvio del motore. Se utilizzi il backend WSL 2, verifica `wsl --status` in un PowerShell locale e che la virtualizzazione sia attiva.
- **Una porta è occupata.** Modifica `WEB_PORT`, `API_PORT` o `POSTGRES_PORT` in `.env` e riavvia i servizi interessati. PostgreSQL Compose usa `5433` sull'host per convivere con un'istanza nativa sulla `5432`.

## Ambienti separati

| Ambiente | Database | Allegati | Avvio |
| --- | --- | --- | --- |
| Personale | `DATABASE_URL` nel `.env` | `.local/attachments/` | `pnpm dev` (5173, API 3001) |
| Demo | ThePlanDemo, progetto Compose `the-plan-demo`, porta 5434, `infra/demo/demo.env` | `.local/demo/attachments/` | `pnpm demo:start`, `demo:reset`, `demo:check`, `demo:stop` (5174, API 3101) |
| Collaudo live | ThePlanLive, progetto Compose `the-plan-live`, porta 5435, `infra/live/live.env` | `.local/live/attachments/` | `pnpm live:start`, `live:check`, `live:stop` (5175, API 3102) |
| Test | PostgreSQL usa e getta con database `audit` | cartella temporanea (`PLAN_ATTACHMENT_DIR`) | variabili `DATABASE_URL`, `API_PORT`, `WEB_PORT`, `THE_PLAN_TEST_DATABASE_URL`, `THE_PLAN_TEST_URL` |

Le variabili d'ambiente hanno la precedenza sul `.env`. I test di integrazione API partono solo con `THE_PLAN_TEST_DATABASE_URL`; gli scenari Chrome in `apps/web/test/browser/` rifiutano un database che non si chiami `audit`. Non eseguire mai test o migrazioni di prova sul database del `.env`.

## Backup e ripristino

Un backup completo comprende il database e la cartella degli allegati (`PLAN_ATTACHMENT_DIR`, di default `.local/attachments/`): i file sono salvati con l'id della riga `the_plan.attachments` come nome. Gli strumenti `pg_dump` e `pg_restore` devono avere una versione maggiore o uguale a quella del server (ad esempio `C:\Program Files\PostgreSQL\18\bin`). Ferma l'API durante il backup, così database e allegati restano allineati.

```powershell
$pg = "C:\Program Files\PostgreSQL\18\bin"
$stamp = Get-Date -Format "yyyyMMdd-HHmm"
$dest = ".local\backup\$stamp"
New-Item -ItemType Directory -Force $dest | Out-Null
& "$pg\pg_dump.exe" --format=custom --no-owner --file "$dest\ThePlan.dump" "<DATABASE_URL>"
Compress-Archive -Path ".local\attachments\*" -DestinationPath "$dest\attachments.zip"
```

Per il ripristino crea un database **nuovo e vuoto**, ripristina il dump, estrai gli allegati in una cartella nuova e controlla prima di sostituire quella in uso. `pnpm db:migrate` sul database ripristinato non deve applicare nulla.

```powershell
& "$pg\createdb.exe" -h 127.0.0.1 -p <porta> -U <utente> ThePlanRestore
& "$pg\pg_restore.exe" --no-owner --exit-on-error -d "<URL del database ThePlanRestore>" "$dest\ThePlan.dump"
Expand-Archive "$dest\attachments.zip" -DestinationPath ".local\attachments-restore"
```

Per l'istanza Compose si possono usare gli stessi comandi verso la porta 5433. La procedura è stata provata nello Sprint 03.7 su un database di test isolato (conteggi, registro migrazioni, hash dei file e download tramite API identici). Dump e archivi restano fuori da Git (`.local/`, `*.dump`, `*.zip`).

## Comandi di verifica

| Comando | Risultato atteso |
| --- | --- |
| `pnpm lint` | Analisi statica dei sorgenti e delle configurazioni. |
| `pnpm typecheck` | Verifica TypeScript per web, API e contratti. |
| `pnpm test` | Test delle rotte e dello stato frontend. Funziona senza PostgreSQL; con `THE_PLAN_TEST_DATABASE_URL` esegue anche i test di integrazione. |
| `pnpm build` | Build Vite e compilazione Node.js in `dist` nei rispettivi workspace. |
| `pnpm db:generate` | Genera i file SQL e i metadati Drizzle dopo una modifica allo schema. |
| `pnpm db:migrate` | Applica le migrazioni pendenti al database configurato. |

Per avviare gli artefatti compilati, usa `pnpm --filter @the-plan/api start` e `pnpm --filter @the-plan/web preview` in terminali separati dopo la build. Vite indica l'indirizzo di anteprima.

La documentazione descrive architettura, migrazioni ed esito del collaudo. [Foundation](docs/core/foundation.md)

La guida Expanding Energy Spheres descrive l'interazione corrente dei satelliti. Living Universe descrive l'ambiente e il collaudo del renderer. [Sfere espandibili](docs/sprints/sprint-01.3.md) · [Living Universe](docs/sprints/sprint-01.2.md) · [Home orbitale](docs/sprints/sprint-01.1.md) · [Sprint 01](docs/sprints/sprint-01.md)

Lo [stato del progetto](docs/STATUS.md) e la [guida al workspace dello Sprint 02B](docs/sprints/sprint-02b.md) descrivono le funzioni attuali. Lo [Sprint 02A](docs/sprints/sprint-02a.md) documenta la composizione visiva di partenza.

La revisione dell'esperienza missioni è descritta in [Sprint 03.2](docs/sprints/sprint-03.2.md), [Prodotto](docs/core/PRODUCT.md), [Design](docs/core/DESIGN.md) e [Componenti condivisi](docs/core/COMPONENTS.md). Lo stato aggiornato al checkpoint dello Sprint 03.7 è in [STATUS](docs/STATUS.md).

## Temporal Command · Sprint 04

Il calendario usa gli stessi task dell'Architect e delle sei aree. Supporta giorno, settimana, mese, agenda,
più sessioni per missione, eventi indipendenti, ricorrenze, routine e proposte locali da confermare.

Per provarlo nell'ambiente dimostrativo isolato, con Node 24.22.3, pnpm 11.25.0 e Docker Desktop:

```powershell
pnpm demo:start
```

Apri [Temporal Command demo](http://127.0.0.1:5174/#/calendar), oppure usa `apri calendario` dalla console locale.
Chiudi prima eventuali precedenti istanze demo dai relativi terminali se la porta è occupata.
La preparazione applica le migrazioni demo e aggiunge gli esempi temporali mancanti senza ripristinare quelli esistenti.
`demo:reset` non è necessario per usare il calendario.

Dal modulo Tempo dell'Architect, **Sessioni pianificate → Aggiungi giorno** consente più date per lo stesso task.
Dal calendario, **+ Crea** apre evento, nuova missione o pianificazione di una missione esistente.
Routine e Smart Planning sono richiudibili: le proposte non salvano nulla prima della conferma.

Il database personale richiede le migrazioni **0004–0008** prima di usare questa versione.
Prima dell'aggiornamento occorrono backup e riavvio delle API precedenti; le operazioni sul personale richiedono approvazione esplicita.
Questo sprint è stato verificato soltanto su audit e demo e non ha migrato il database personale.

[Rapporto, verifiche e screenshot Sprint 04](docs/sprints/sprint-04-temporal-command.md) ·
[Architettura](docs/core/ARCHITECTURE.md) · [Roadmap](docs/core/ROADMAP.md).
