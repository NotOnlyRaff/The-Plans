# Istruzioni per THE PLAN

- Mantieni i confini tra `apps/web`, `apps/api`, `packages/contracts`, `infra` e `docs`. Il browser comunica con l'API HTTP. Connessione, credenziali e migrazioni PostgreSQL appartengono all'API.
- Usa Node.js e pnpm nelle versioni definite in radice. I comandi documentati devono essere utilizzabili da PowerShell su Windows.
- Usa PostgreSQL e versiona SQL e metadati delle migrazioni insieme allo schema. Mantieni credenziali, dump e dati personali fuori da Git. Usa `.env.example` per documentare le variabili.
- Lo Sprint 00 riguarda la Foundation. UI cosmica, funzionalità di prodotto, integrazioni AI, servizi cloud e autenticazione remota richiedono un incarico successivo.
- Esegui `pnpm lint`, `pnpm typecheck`, `pnpm check:infra`, `pnpm test` e `pnpm build` quando pertinenti. Documenta risultati effettivi, verifiche mancanti e decisioni tecniche rilevanti.
- Esegui test e migrazioni di prova solo su PostgreSQL isolato (database `audit` / `audit_*` usa e getta) o sul Demo Universe; mai sul database indicato dal `.env` (`apps/api/test/auditSetup.ts` blocca automaticamente database non `audit*`). Vedi «Ambienti separati» nel README.
- **Infrastructure Reliability Contract** (`docs/INFRASTRUCTURE.md`): chi modifica schema, migrazioni, configurazioni, API, Docker, script di avvio o Personal Worlds con persistenza deve preservare isolamento ambienti e porte, non riscrivere migrazioni applicate/journal, usare `connectDatabase`/`dbTransaction`/`httpDatabaseFailure`, non mascherare guasti DB né ritentare scritture e verificare `pnpm check:infra` + `pnpm verify:migrations` (se cambia lo schema).
- Richiedi approvazione prima di push, deploy o operazioni distruttive.
- Durante l'onboarding leggi `AI_CONTEXT.md` (contesto, decisioni e stato corrente) e aggiornalo, senza accumulare cronologia, ai checkpoint significativi secondo il protocollo contenuto al suo interno.
