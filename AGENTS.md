# Istruzioni per THE PLAN

## Direzione del progetto e metodo di lavoro

THE PLAN è il sistema di comando personale di Raffaele. Il Reattore collega JARVIS, missioni e sei mondi. Ispirati al JARVIS di Iron Man attraverso spazio, profondità e luce, con un’identità originale. Principio guida: **semplicità in superficie, potenza in profondità**. Missione e task indicano la stessa entità.

- **Metodo** — Analizza il progetto reale prima di proporre modifiche. Per le scelte di prodotto, fai domande mirate, mostra un esempio quando serve e proponi una direzione motivata. Decidi insieme a Raffaele, poi scegliete l’AI e scrivete il prompt operativo. In esecuzione procedi in autonomia entro il perimetro concordato.
- **Frontend** — Ragiona da senior frontend e product designer. Parti da cosa vuole fare l’utente nella schermata. Dai priorità a un’azione chiara, una gerarchia leggibile e una navigazione senza duplicati. Usa il 3D per orientare l’utente. Verifica tastiera, mobile, fluidità e stati di attesa, vuoto ed errore.
- **Backend** — Progetta da senior engineer. Organizza il codice per dominio, con responsabilità chiare e moduli coesi. Misura latenza e query prima di ottimizzare. Cura integrità dei dati, concorrenza e recupero dagli errori. Applica minimo privilegio, validazione degli input e protezione di segreti e dati personali.
- **Contesto** — Escludi Notion dal tracciamento del progetto. Concorda con Raffaele la creazione di nuovi file `.md`.

## Livelli dei prompt

Scegli il livello in base a portata e rischio.

- **Breve** — Per una correzione circoscritta o un push autorizzato, indica obiettivo e verifica.
- **Medio** — Per una modifica articolata, un debug o un intervento grafico complesso, descrivi flusso, vincoli e test mirati.
- **Lungo** — Per un intervento ampio, specifica comportamenti, casi limite, test e criteri di accettazione.
- **Masterprompt** — Per uno sprint o una riprogettazione, dettaglia contesto, esperienza desiderata, architettura, spazio per innovare, fasi, prestazioni e collaudo end-to-end.

## Regole operative del repository

- Mantieni i confini tra `apps/web`, `apps/api`, `packages/contracts`, `infra` e `docs`. Il browser comunica con l'API HTTP. Connessione, credenziali e migrazioni PostgreSQL appartengono all'API.
- Usa Node.js e pnpm nelle versioni definite in radice. I comandi documentati devono essere utilizzabili da PowerShell su Windows.
- Usa PostgreSQL e versiona SQL e metadati delle migrazioni insieme allo schema. Mantieni credenziali, dump e dati personali fuori da Git. Usa `.env.example` per documentare le variabili.
- Lo Sprint 00 riguarda la Foundation. UI cosmica, funzionalità di prodotto, integrazioni AI, servizi cloud e autenticazione remota richiedono un incarico successivo.
- Esegui `pnpm lint`, `pnpm typecheck`, `pnpm check:infra`, `pnpm test` e `pnpm build` quando pertinenti. Documenta risultati effettivi, verifiche mancanti e decisioni tecniche rilevanti.
- Esegui test e migrazioni di prova solo su PostgreSQL isolato (database `audit` / `audit_*` usa e getta) o sul Demo Universe; mai sul database indicato dal `.env` (`apps/api/test/auditSetup.ts` blocca automaticamente database non `audit*`). Vedi «Ambienti separati» nel README.
- **Infrastructure Reliability Contract** (`docs/INFRASTRUCTURE.md`): chi modifica schema, migrazioni, configurazioni, API, Docker, script di avvio o Personal Worlds con persistenza deve preservare isolamento ambienti e porte, non riscrivere migrazioni applicate/journal, usare `connectDatabase`/`dbTransaction`/`httpDatabaseFailure`, non mascherare guasti DB né ritentare scritture e verificare `pnpm check:infra` + `pnpm verify:migrations` (se cambia lo schema).
- Richiedi approvazione prima di push, deploy o operazioni distruttive.
- Durante l'onboarding leggi `AI_CONTEXT.md` (contesto, decisioni e stato corrente) e aggiornalo, senza accumulare cronologia, ai checkpoint significativi secondo il protocollo contenuto al suo interno.
