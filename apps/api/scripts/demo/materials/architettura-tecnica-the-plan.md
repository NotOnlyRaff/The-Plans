# THE PLAN · Architettura tecnica (documento dimostrativo)

> Documento di esempio dell'universo demo. Descrive l'architettura a grandi linee, come la scriverebbe chi sviluppa il progetto: non sostituisce `docs/` del repository.

## 1. Obiettivo

Un sistema personale di comando che tiene insieme missioni, tempo e sei aree di vita (Università, Lavoro, Musica, Rap, Allenamento fisico, Lavoro mentale) con **un solo Task Engine** e **una sola fonte dati**.

## 2. Componenti

| Componente | Tecnologia | Responsabilità |
| --- | --- | --- |
| `apps/web` | React, TypeScript, Vite | Command Center, Mission Architect, aree, calendario |
| `apps/api` | Node.js, Fastify, TypeScript | Validazione, Task Engine, ricorrenze, allegati |
| `packages/contracts` | Tipi TypeScript | Contratto condiviso fra web e API |
| PostgreSQL | Schema `the_plan` | Unica fonte dati, migrazioni versionate |

Il browser parla **solo** con l'API HTTP (proxy `/api`). Credenziali e migrazioni appartengono all'API.

## 3. Flusso di una modifica

1. L'editor invia la modifica con la `version` che ha mostrato.
2. L'API valida campi, gerarchia (massimo 12 livelli), dipendenze e orari.
3. Se la versione è cambiata nel frattempo risponde **409** e non scrive nulla.
4. Ogni scrittura registra una voce nel registro attività della missione.

## 4. Scelte importanti

- **Ricorrenze**: la regola genera le occorrenze; le eccezioni (completata, saltata, spostata) sono salvate a parte e non vengono mai perse quando la serie cambia.
- **Completamento automatico**: un genitore si completa solo se almeno un sottotask è completato e tutti gli altri sono completati o annullati.
- **Allegati**: file binari fuori dal database, metadati in tabella; formati ammessi PDF, PNG, JPEG.

## 5. Rischi aperti

- Nessuna autenticazione: l'app è pensata per girare solo in locale.
- Un solo utente: niente gestione dei conflitti fra persone diverse oltre al controllo di versione.

## 6. Prossimi passi

- Pipeline CI con lint, typecheck e test su PostgreSQL di servizio.
- Rilascio 0.9 con checklist e backup verificato prima di ogni migrazione.
