# Architettura di THE PLAN

Riferimenti: [Foundation](foundation.md), [Task Engine](../sprints/sprint-03.1.md), [Temporal Command](../sprints/sprint-04-temporal-command.md), [AI Gateway](AI_GATEWAY.md).

## Confini

- `apps/web`: React, interazioni, proiezioni, editor, form e anteprime. Comunica soltanto con l'API HTTP.
- `apps/api`: validazione applicativa, transazioni, servizi, connessione PostgreSQL e migrazioni Drizzle.
- `packages/contracts`: contratti TypeScript condivisi; nessuna connessione al database.
- `infra`: PostgreSQL locale e avvio del Demo Universe isolato.
- `docs`: decisioni, stato e istruzioni riproducibili.

## Fonte autorevole del tempo

```mermaid
flowchart LR
  Architect[Mission Architect] --> API[Servizi HTTP]
  Calendar[Calendario / Time Navigation] --> API
  Areas[Sei aree filtrate] --> API
  Jarvis[Comandi locali Jarvis] --> Calendar
  API --> Task[Task universale]
  Task --> Blocks[Sessioni schedule_blocks]
  Task --> Rules[Regole e occorrenze esistenti]
  API --> Events[Eventi indipendenti]
  API --> Preferences[Disponibilità e routine]
```

Un task conserva identità, stato, scadenza, gerarchia e collegamenti. Le sue sessioni non sono copie del task.
Scadenza e pianificazione restano indipendenti. Gli eventi possono esistere senza task.

`scheduled_date` è una data civile; `starts_at/ends_at` sono istanti assoluti. Europe/Rome è il fuso applicativo.
Un giorno senza orario non occupa 24 ore; un evento a giornata intera occupa il relativo giorno locale, anche durante DST.
Gli intervalli temporali sono semiaperti: inizio incluso, fine esclusa. `end_date` degli eventi senza orario è invece un ultimo giorno civile incluso.

I campi storici `tasks.scheduled_on/starts_at/ends_at` vengono trasferiti in una sessione `origin=legacy`.
L'API missioni li proietta da quella sessione per compatibilità; i client precedenti modificano soltanto quella sessione.
Le altre sessioni rimangono indipendenti. Non devono essere utilizzate API precedenti alle migrazioni contro uno schema aggiornato.

Le chiavi delle occorrenze appartengono al motore 03.4.3: non esiste un secondo generatore.
Le sessioni che rappresentano un'occorrenza sincronizzano eccezione e completamento nella stessa transazione.
Una sessione senza chiave di occorrenza è un blocco di lavoro ordinario; completarla non completa la missione.

## Scritture e concorrenza

Aggiornamenti temporali con versione attesa, annullamento logico, storico di eventi e sessioni.
Il lock applicativo già impiegato per le missioni serializza anche le modifiche a ricorrenze, disponibilità e proposte.
Una proposta è soltanto un risultato di calcolo. L'accettazione rivalida uno snapshot dei dati e salva tutte le modifiche in una transazione.
Un'alternativa modifica ID e versione del blocco esistente; un impegno fisso rimane affidato alla modifica manuale.

I servizi `calendarRows`, `temporalInput`, `writeTemporal`, `planContext`, `propose` e `validateProposal` preparano operazioni controllate per futuri client.
Non sono presenti agenti AI, servizi cloud o accessi arbitrari al database esposti al browser.

## Persistenza e ambienti

PostgreSQL contiene task, ricorrenze, eventi, sessioni e preferenze temporali.
SessionStorage conserva soltanto contesto di navigazione e scorrimento. LocalStorage conserva preferenze grafiche e layout delle finestre.
Nessuno dei due viene usato come database dei task.

Personale, demo e audit hanno connessioni e allegati separati. Le migrazioni di questo sprint sono state applicate soltanto ad audit e demo.

## JARVIS AI (Sprint 05.1)

```mermaid
flowchart LR
  Console[Console Jarvis] -->|/api/ai · SSE| Gateway[AI Gateway · apps/api/src/ai]
  Gateway --> Engine[Conversation Engine]
  Engine --> Tables[(ai_connections, ai_conversations, ai_messages, ai_usage_events, ai_settings, ai_personas)]
  Gateway --> Providers[Provider: ChatGPT, OpenAI API, mock]
  Providers --> Vault[Vault DPAPI fuori dal repository]
  Providers --> OpenAI[api.openai.com · auth.openai.com]
```

Il browser parla solo con l'API locale su 127.0.0.1; token e chiavi restano nel vault DPAPI del backend.
Il Gateway costruisce il corpo della Responses API dalle capacità del provider (`store:false`, `stream:true`, persona in `instructions`,
cronologia completa da PostgreSQL in `input`). Nessun fallback automatico fra modalità o account.
JARVIS AI non ha strumenti: non legge né modifica task, calendario o altre aree. I comandi locali restano indipendenti dall'AI.
La demo usa solo il simulatore e non apre il vault. Dettagli in [AI_GATEWAY](AI_GATEWAY.md).
