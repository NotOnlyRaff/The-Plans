# Foundation · Sprint 00

La Foundation stabilisce il percorso locale tra browser, API e database. La schermata React visualizza lo stato dei servizi e permette di ripetere i controlli manualmente.

## Decisioni tecniche

| Componente | Scelta |
| --- | --- |
| Workspace | pnpm con lockfile unico. Script in radice per le operazioni comuni. |
| Web | React, TypeScript, Vite, Tailwind CSS e Motion con l'impostazione di sistema per il movimento ridotto. Il proxy Vite inoltra `/api/*` all'API locale. |
| API | Fastify su Node.js. Le rotte sono testabili tramite `inject`. Il processo ascolta su loopback. |
| Contratti | `@the-plan/contracts` con tipi HTTP indipendenti da React, Fastify e Drizzle. Un futuro client mobile può usare la stessa API. |
| Database | PostgreSQL 17 in Compose con volume nominato e binding `127.0.0.1:5433`. L'API usa `pg` e Drizzle. Una futura migrazione a Supabase può partire dall'URI PostgreSQL e dalle migrazioni versionate. |

## Contratti HTTP

| Endpoint | Risposte |
| --- | --- |
| `GET /health` | `200` con `{"status":"ok"}` se il processo API serve la richiesta. |
| `GET /ready` | `200` con `{"status":"ready"}` se PostgreSQL risponde a `SELECT 1`, altrimenti `503` con `{"status":"unavailable"}`. |

## Migrazioni

Lo schema TypeScript è in `apps/api/src/db/schema.ts`. Drizzle Kit genera SQL e metadati in `apps/api/drizzle`. `pnpm db:migrate` applica le migrazioni tramite il migratore Drizzle per `pg`, con la stessa configurazione dell'API. La migrazione iniziale crea lo schema `the_plan`. Il registro `drizzle.__drizzle_migrations` tiene traccia delle migrazioni applicate.

Quando aggiungi o modifichi una tabella, aggiorna lo schema TypeScript, esegui `pnpm db:generate`, rivedi il diff SQL e applicalo al database di sviluppo con `pnpm db:migrate`. Versiona insieme SQL, metadati e schema.

## Criteri di verifica

1. Installazione dal lockfile e avvio locale di PostgreSQL, API e web seguendo il README.
2. Entrambi gli endpoint rispondono `200` con il DB disponibile. Con il DB fermo, l'API risponde ancora `200` su `/health` e `503` su `/ready`. Dopo il riavvio, `/ready` torna a `200` e la pagina riflette il risultato con **Aggiorna**.
3. La prima migrazione crea lo schema e registra una sola voce. Ripetendo il comando il registro conserva una voce. Un container sostitutivo con lo stesso volume vede lo stesso schema e lo stesso registro.
4. Lint, typecheck, test e build terminano con successo.

## Esito del collaudo su Windows

- `pnpm install --frozen-lockfile`, lint, typecheck, build e sei test Vitest sono passati con Node.js 24.22.3 e pnpm 11.25.0 anche in una copia pulita dei sorgenti, senza `.env` e senza dipendenze preinstallate nel workspace.
- PostgreSQL Compose è partito da un volume nuovo. Due applicazioni della migrazione hanno lasciato lo schema `the_plan` e una sola voce nel registro. Un secondo container ha letto lo stesso schema e lo stesso registro dal volume, poi è stato riavviato il container Compose originale.
- Chrome ha mostrato entrambi i servizi operativi. Arrestando PostgreSQL, `/health` ha mantenuto `200` e `/ready` è passato a `503`. Nella stessa pagina **Aggiorna** ha mostrato il guasto e poi il recupero a `200`.
- Le build compilate sono state avviate con `start` e `preview`. L'anteprima ha raggiunto l'API e PostgreSQL tramite il proxy.
- Per lo sviluppo dell'API è stata verificata la modalità di watch nativa di Node con il loader `tsx`. Nel collaudo Windows, il comando `tsx watch` lasciava l'API senza una porta in ascolto.
