# Istruzioni per THE PLAN

- Mantieni i confini tra `apps/web`, `apps/api`, `packages/contracts`, `infra` e `docs`. Il browser comunica con l'API HTTP. Connessione, credenziali e migrazioni PostgreSQL appartengono all'API.
- Usa Node.js e pnpm nelle versioni definite in radice. I comandi documentati devono essere utilizzabili da PowerShell su Windows.
- Usa PostgreSQL e versiona SQL e metadati delle migrazioni insieme allo schema. Mantieni credenziali, dump e dati personali fuori da Git. Usa `.env.example` per documentare le variabili.
- Lo Sprint 00 riguarda la Foundation. UI cosmica, funzionalità di prodotto, integrazioni AI, servizi cloud e autenticazione remota richiedono un incarico successivo.
- Esegui `pnpm lint`, `pnpm typecheck`, `pnpm test` e `pnpm build` quando pertinenti. Documenta risultati effettivi, verifiche mancanti e decisioni tecniche rilevanti.
- Esegui test e migrazioni di prova solo su PostgreSQL isolato (database `audit` usa e getta) o sul Demo Universe; mai sul database indicato dal `.env`. Vedi «Ambienti separati» nel README.
- Richiedi approvazione prima di push, deploy o operazioni distruttive.
- Contesto di progetto, decisioni, stato e passaggio di consegne fra assistenti: leggi `AI_CONTEXT.md` (root) prima di un incarico e aggiornalo ai checkpoint significativi secondo il suo protocollo. Non duplicarlo qui.
