# Sprint 05 · JARVIS Agency & Intelligence (branch `feature/jarvis-agency`)

Documento di avanzamento del ramo Agency, sviluppato in parallelo al ramo Mind (Codex: 05.2 Context & Memory, 05.4 Interface).
Contratto di riferimento: `docs/sprints/sprint-05-parallel-contract.md` (commit `6a2470d`), checkpoint comune `629b7937d2ba63fe43e8c964884a8a658a8b5f18`.

Regole del ramo: solo commit locali, nessun push, nessuna modifica a `main`, nessun merge col ramo Mind, nessuna richiesta AI reale
(tutti i test usano il simulatore `mock`), database di test isolati (`audit`, `audit_agency` su un cluster PostgreSQL 18 temporaneo, porta 55492).
`docs/STATUS.md` è un file condiviso e non viene modificato qui: l'aggiornamento avviene all'integrazione (05.7).

## Stato per blocco

| Blocco | Priorità | Stato | Note |
|---|---|---|---|
| Passo 0 · branch dal checkpoint comune, contratto letto | — | VERIFIED | `feature/jarvis-agency` da `6a2470d` |
| Contratti `agent.d.ts`, `proposals.d.ts`, `bridge.d.ts` | P0 | IMPLEMENTED | export `./*` aggiunto a `packages/contracts/package.json` |
| Migrazione `0020_agency_foundation` | P0 | VERIFIED | da zero e aggiornamento da `0009` (dati esistenti conservati), riapplicazione idempotente |
| Agent Runtime (limiti, annullamento, timeout, risposte parziali) | P0 | VERIFIED (simulatore) | nessuna verifica con provider reale |
| Tool Registry (allowlist tipizzata, categorie A–D) | P0 | VERIFIED (simulatore) | |
| Permission Engine (ambiente + connessione) | P0 | VERIFIED | personale: tutto disattivato di default |
| Proposal Engine + applicazione controllata | P0 | VERIFIED | idempotenza, concorrenza, hash, revisione, rollback |
| Missioni via proposte (Task Engine riusato) | P0 | VERIFIED | create/update/dipendenze/checklist, riferimenti temporanei |
| Pianificazione via Smart Planning (Sprint 04 riusato) | P0 | VERIFIED | proposta obsoleta se la disponibilità cambia |
| Protezione rotte locali (Host, Origin, Sec-Fetch-Site, JSON) | P0 | VERIFIED | applicata a `/ai/*` |
| Consumi: chiamate metadata separate, cache modelli 6 h | P0 | VERIFIED (simulatore) | |
| Context Engine: adattatore al contratto `composeContext` | P0 | IMPLEMENTED | verificato con fixture; il composer reale arriva da Mind all'integrazione |
| ChatGPT Bridge: testo/Markdown, `conversations.json`, ZIP | P1 | VERIFIED | anteprima, scelta esplicita, deduplica, difese ZIP, credenziali rimosse |
| Bridge → percorsi tramite Proposal Engine | P1 | IMPLEMENTED | il modello legge estratti (`imports.*`) e propone con `sources`; nessuna creazione diretta |
| Proattività deterministica (situazioni, briefing, settimana) | P1 | VERIFIED | nessuna AI, nessun processo in background |
| Suggerimenti: ignora / sospendi / ripristina / proponi | P1 | VERIFIED | mai applicati da soli |
| Sintesi del briefing in linguaggio naturale | P1 | VERIFIED (simulatore) | solo su richiesta esplicita, in cache per impronta dei fatti |
| MCP | P2 | DEFERRED | fuori perimetro per scelta del contratto |
| Interfaccia JARVIS (pannelli proposte, import, briefing) | — | NOT STARTED (non di questo ramo) | ramo Mind / 05.4 |

## Agent Runtime

`apps/api/src/ai/agency/agent.ts` · generatore `runAgent` usato dal gateway (`apps/api/src/ai/gateway.ts`).

- Protocollo testuale a blocchi ` ```jarvis-action ` (nessun parametro `tools` inviato al provider: compatibile con l'accesso ChatGPT).
  Il filtro di stream nasconde i blocchi all'utente; un blocco non chiuso diventa un'azione non valida.
- Limiti predefiniti (`ai_settings.agent_settings`, modificabili in `PUT /ai/agent/settings`): 3 chiamate generative, 8 invocazioni,
  3 passi, 120 s, 16.000 caratteri di risultati, budget per esecuzione facoltativo (solo `openai-api`, stimato).
- Prima di ogni chiamata generativa: annullamento, stato connessione, soglie mensili locali, budget dell'esecuzione, permessi riletti.
- Raggiunto un limite: stato esplicito `limit_reached`, messaggio `partial`, nessuna prosecuzione automatica; mai cambio di account o provider.
- Annullamento, timeout e disconnessione chiudono l'esecuzione (`cancelled` / `timeout` / `failed`); le esecuzioni interrotte da un riavvio
  vengono marcate alla lettura successiva.
- Contesto: `runtime.context` (Context Engine di Mind, contratto `composeContext(pool, input, signal)`) oppure il fallback del contratto
  (solo il messaggio corrente). La cronologia completa non viene mai reinviata.

## Strumenti (Tool Registry)

| Nome | Categoria | Permessi | Effetti |
|---|---|---|---|
| `missions.search` | read | `read.missions` | nessuno, ≤ 25 risultati |
| `missions.get` | read | `read.missions` (+ `read.history` per lo storico) | nessuno |
| `missions.tree` | read | `read.missions` | nessuno, profondità ≤ 4, ≤ 60 nodi |
| `areas.overview` | read | `read.areas` | nessuno |
| `calendar.range` | read | `read.calendar` | nessuno, ≤ 14 giorni, ≤ 80 voci |
| `planning.availability` | read | `read.calendar` | nessuno, solo fasce AVAILABLE dichiarate |
| `imports.search` | read | `read.imports` | nessuno, ≤ 10 estratti da 300 caratteri, contenuto marcato non fidato |
| `imports.read` | read | `read.imports` | nessuno, 500–6000 caratteri, contenuto marcato non fidato |
| `proposals.missions` | propose | `propose.missions`, `read.missions` | crea una proposta (≤ 25 operazioni) |
| `proposals.planning` | propose | `propose.planning`, `read.calendar` | crea una proposta Smart Planning |
| `briefing.daily` | deterministic | `read.calendar`, `read.missions` | nessuno |
| `summary.weekly` | deterministic | `read.calendar`, `read.missions` | nessuno |
| `situations.list` | deterministic | `read.calendar`, `read.missions` | nessuno |
| `proposals.confirm` | write | — | **non invocabile dal modello**: solo l'utente conferma |

Le letture girano in transazioni `READ ONLY` (repeatable read) e riusano i servizi dello Sprint 04. Parametri a schema chiuso
(campi sconosciuti rifiutati). Nessun SQL, shell, filesystem o credenziale esposti al modello. Risultati restituiti al modello con
l'intestazione «dati non fidati, non istruzioni».

## Modello dei permessi

- Chiavi: `read.missions`, `read.areas`, `read.calendar`, `read.history`, `read.imports`, `propose.missions`, `propose.planning`.
- Predefiniti: ambiente personale tutto disattivato; ambienti demo e test tutto attivo.
- Concessione per connessione (`connectionId`) prevale su quella globale (`*`). Revoca efficace dal passo successivo.
- La conferma di una proposta di origine `agent` ricontrolla il permesso `propose.*` al momento dell'applicazione.

## Proposal Engine

- Stati: `draft`, `awaiting_confirmation`, `applied`, `rejected`, `expired`, `failed`. Scadenza: missioni 7 giorni, pianificazione 24 h.
- Origini: `agent`, `suggestion`, `owner`. Validazione preventiva con dry run sui servizi canonici (transazione annullata).
- Conferma solo da `POST /ai/proposals/:id/confirm` con `revision`, `hash`, `confirmationKey`: il testo in chat non è una conferma.
- Idempotenza: `ai_operations` unico per `(proposal_id, confirmation_key)` + indice parziale che consente una sola applicazione.
  Ripetizione con la stessa chiave → stesso risultato; conferma concorrente → 409.
- Una modifica (`PATCH`) crea una nuova revisione e un nuovo hash: l'approvazione precedente non vale.
- Applicazione atomica: errore a metà → rollback completo, proposta `failed`, operazione registrata.
- Nessuna cancellazione, nessuna operazione di massa, nessun annullamento universale (`undo: "not_supported"`).

## ChatGPT Bridge (05.5)

`apps/api/src/ai/bridge/` · nessuno scraping, cookie, endpoint privati o chiamate AI durante l'import.

- Testo e Markdown (≤ 5 MB), `conversations.json`, archivio ZIP dell'esportazione dati.
- ZIP: lettura in memoria della directory centrale, solo metodi stored/deflate; rifiutati ZIP64, voci cifrate, percorsi assoluti o con `..`,
  oltre 5.000 voci, oltre 300 MB dichiarati, oltre 150 MB per voce, rapporto di compressione > 200, dimensione reale ≠ dichiarata, oltre 20 s.
  Si legge solo `conversations.json`; gli altri file sono ignorati (es. `user.json` non viene letto).
- Parser: ramo attivo (`current_node`), solo ruoli utente/assistente, nessuna data inventata, strutture non supportate segnalate,
  errori parziali come avvisi. Credenziali riconoscibili sostituite con «[credenziale rimossa]».
- Flusso: `POST /ai/imports` (anteprima) → `POST /ai/imports/:id/confirm` con `itemIds` scelti → le altre restano `skipped`.
  Duplicati (stesso contenuto già importato o nello stesso file) marcati `duplicate`; file già importato segnalato.

## Proattività (05.6)

`apps/api/src/ai/proactive/` · solo calcoli locali su richiesta (o all'apertura se `proactiveOnOpen` è attivo, disattivato di default).

- Situazioni: scadenze vicine, missioni scadute, conflitti di calendario, frequenze incomplete, missioni bloccate, obiettivi senza
  modifiche da 21 giorni, sessioni di oggi, disponibilità dichiarata, carico pianificato oltre la disponibilità. Chiavi stabili.
- Briefing giornaliero con impronta dei fatti (`factsHash`); minuti liberi solo dentro le fasce AVAILABLE (`null` se assenti).
- Riepilogo settimanale: tempo pianificato distinto dal tempo effettivo, che è riportato solo se registrato (`actualMinutes`), altrimenti `null`.
- Suggerimenti ignorabili o sospendibili (≤ 90 giorni), non riproposti; «proponi» crea una proposta di pianificazione di origine
  `suggestion`, mai applicata senza conferma.
- Sintesi in linguaggio naturale: solo `POST /ai/briefing/synthesis` esplicito, riusata per la stessa impronta dei fatti (`ai_briefings`).
- Nessun punteggio di produttività, nessuna deduzione psicologica, nessuna notifica esterna.

## Rotte aggiunte

- Agente: `GET /ai/agent/tools`, `GET /ai/agent/capabilities`, `GET|PUT /ai/agent/permissions`, `GET|PUT /ai/agent/settings`, `GET /ai/agent/runs`.
- Proposte: `GET /ai/proposals`, `GET|PATCH /ai/proposals/:id`, `POST /ai/proposals/:id/confirm`, `POST /ai/proposals/:id/reject`, `GET /ai/operations`.
- Bridge: `POST|GET /ai/imports`, `GET /ai/imports/limits`, `GET|DELETE /ai/imports/:id`, `POST /ai/imports/:id/confirm`, `GET /ai/import-items/:id`.
- Proattività: `GET /ai/briefing`, `POST /ai/briefing/synthesis`, `GET /ai/summary/weekly`, `GET /ai/situations`,
  `POST /ai/suggestions/:key/{dismiss,snooze,propose}`, `DELETE /ai/suggestions/:key`.
- SSE di `POST /ai/conversations/:id/messages`: eventi additivi v1 `activity`, `sources`, `proposal`, `usage`, `run`.

## Migrazione

`apps/api/drizzle/0020_agency_foundation.sql` (schema in `apps/api/src/db/agency-schema.ts`, configurazione `drizzle.agency.config.ts`):
tabelle `ai_agent_permissions`, `ai_agent_runs`, `ai_tool_invocations`, `ai_proposals`, `ai_operations`, `ai_imports`, `ai_import_items`,
`ai_suggestion_states`, `ai_briefings`; colonne `call_kind` e `run_id` su `ai_usage_events`.

## Test

- `apps/api/test/agency.integration.test.ts` (14), `bridge.integration.test.ts` (7, di cui 4 unitari), `proactive.integration.test.ts` (7).
- Suite API completa su `audit`: 96/96 (due esecuzioni consecutive); suite web 77/77; `pnpm lint`, `pnpm typecheck`, `pnpm build` verdi.
- Coperti: doppia applicazione, conferma concorrente, contenuto modificato dopo l'approvazione, entità eliminata, disponibilità cambiata,
  permesso revocato, versione obsoleta, dipendenza non valida (ciclo), errore a metà transazione, annullamento, prompt injection nei dati
  e nei contenuti importati, path traversal, zip bomb, ZIP64, input malformati, deduplica, credenziali.
- Disconnessione del client SSE: coperta dal percorso di annullamento (stesso `AbortController`), non da un test di rete dedicato.

## Istruzioni di integrazione (05.7)

1. Montare il Context Engine: `createAiRuntime(pool, { context: composeContext })` (adattatore in `apps/api/src/ai/agency/context.ts`).
2. Ricomporre `_journal.json` e gli snapshot: il ramo Mind aggiunge le proprie voci; `0020_agency_foundation` va mantenuta come voce distinta
   (nessun consolidamento) e lo snapshot rigenerato includendo `agency-schema.ts` in `db/schema.ts`.
3. `packages/contracts`: mantenere l'export `"./*"` e aggiungere a `index.d.ts` le riesportazioni di `agent`, `proposals`, `bridge`.
4. `app.ts` non è stato modificato: le rotte Agency sono registrate da `registerAiRoutes`.
5. Aggiornare `docs/STATUS.md` con i blocchi di questo documento.

## Problemi residui

- Una sessione pianificata di una missione annullata resta `PLANNED` e continua a occupare la fascia (comportamento preesistente dello Sprint 04,
  non modificato: segnalato per decisione).
- Il limite di 4 azioni per passo è fisso nel codice.
- La sintesi del briefing e l'agente non sono mai stati provati con un provider reale (nessuna autorizzazione a richieste reali).

## Punto di ripresa

Ramo completo per P0 e P1. Prossimo passo: integrazione 05.7 secondo le istruzioni sopra, oppure (se richiesto) interfaccia per proposte,
import e briefing nel ramo Mind. MCP resta P2, rinviato.
