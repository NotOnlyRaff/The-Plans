# THE PLAN

THE PLAN è un Personal Command System sviluppato in locale. La Foundation comprende una pagina React che legge lo stato dell'API e di PostgreSQL.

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
pnpm db:up
pnpm db:migrate
pnpm dev
```

Apri `http://127.0.0.1:5173`. Per verificare direttamente l'API da un secondo terminale, esegui `Invoke-RestMethod http://127.0.0.1:3001/health` e `Invoke-RestMethod http://127.0.0.1:3001/ready`. Usa `Ctrl+C` nel terminale di sviluppo e `pnpm db:stop` per fermare i servizi. Il volume PostgreSQL conserva i dati tra gli avvii.

### PostgreSQL e pgAdmin

**Istanza Compose.** In pgAdmin puoi registrare un server con host `127.0.0.1`, porta `5433`, database `ThePlan`, utente `theplan` e password dal `.env`. Il valore di `POSTGRES_PASSWORD` inizializza il ruolo alla creazione del volume. Per cambiare la password su un volume già inizializzato, aggiornala nel database e poi in `.env`.

**Istanza PostgreSQL esistente.** `DATABASE_URL` permette di usare il database `ThePlan` che hai registrato in pgAdmin. Prendi host, porta e utente dalle proprietà del server in pgAdmin e imposta l'URI nel file `.env`, preservando maiuscole e minuscole del nome del database. Codifica con percent-encoding gli eventuali caratteri speciali di utente e password. In questa modalità esegui `pnpm dev` dopo aver verificato la connessione. Esegui `pnpm db:migrate` soltanto quando vuoi applicare lo schema di THE PLAN all'istanza indicata dall'URI. L'utente deve poter creare gli schemi di applicazione e delle migrazioni.

### Risoluzione dei problemi

- **PowerShell blocca `pnpm.ps1`.** Esegui `pnpm.cmd` al posto di `pnpm`.
- **Docker segnala che manca `dockerDesktopLinuxEngine`.** Apri Docker Desktop, seleziona i container Linux e attendi l'avvio del motore. Se utilizzi il backend WSL 2, verifica `wsl --status` in un PowerShell locale e che la virtualizzazione sia attiva.
- **Una porta è occupata.** Modifica `WEB_PORT`, `API_PORT` o `POSTGRES_PORT` in `.env` e riavvia i servizi interessati. PostgreSQL Compose usa `5433` sull'host per convivere con un'istanza nativa sulla `5432`.

## Comandi di verifica

| Comando | Risultato atteso |
| --- | --- |
| `pnpm lint` | Analisi statica dei sorgenti e delle configurazioni. |
| `pnpm typecheck` | Verifica TypeScript per web, API e contratti. |
| `pnpm test` | Test delle rotte e dello stato frontend. Funziona senza PostgreSQL. |
| `pnpm build` | Build Vite e compilazione Node.js in `dist` nei rispettivi workspace. |
| `pnpm db:generate` | Genera i file SQL e i metadati Drizzle dopo una modifica allo schema. |
| `pnpm db:migrate` | Applica le migrazioni pendenti al database configurato. |

Per avviare gli artefatti compilati, usa `pnpm --filter @the-plan/api start` e `pnpm --filter @the-plan/web preview` in terminali separati dopo la build. Vite indica l'indirizzo di anteprima.

La documentazione descrive architettura, migrazioni ed esito del collaudo. [Foundation](docs/foundation.md)
