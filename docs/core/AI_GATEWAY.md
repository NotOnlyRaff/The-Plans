# JARVIS AI Gateway · Sprint 05.1 FASE B

Fondamenta dell'intelligenza di JARVIS: AI Gateway locale, collegamento account, Conversation Engine su PostgreSQL,
trasparenza dei consumi e chat nella proiezione «Console Jarvis». Lavoro del 6 dicembre 2026 sul branch `dev`,
sopra lo Sprint 04 non committato, con Node 24.22.3 e pnpm 11.25.0. Nessun commit o push.

**Stato:** implementato e verificato **solo con simulatore e risposte OpenAI finte**. Nessuna richiesta AI reale è stata
eseguita, nessun account reale è stato collegato. Il collaudo reale spetta a Raffaele (vedi «Collaudo reale»).
La migrazione `0009_ai_foundation` è applicata **solo** al database di test `audit`; il database personale non è stato toccato.

## Architettura

```mermaid
flowchart LR
  UI[Console Jarvis · React] -->|/api/ai/* · SSE| API[API Fastify · solo 127.0.0.1]
  API --> GW[AI Gateway]
  GW --> CE[Conversation Engine]
  CE --> PG[(PostgreSQL · ai_*)]
  GW --> P1[openai-chatgpt-plan]
  GW --> P2[openai-api · disattivata di default]
  GW -. solo test/demo .-> P3[mock · nessuna AI reale]
  P1 --> V[Vault DPAPI · %APPDATA%\ThePlan\secrets]
  P2 --> V
  P1 -->|Bearer| OA[api.openai.com/v1 · models, responses]
  P2 -->|Bearer| OA
  P1 -->|OAuth| AU[auth.openai.com]
```

- **Provider** (`apps/api/src/ai/providers`): interfaccia minima `listModels(connection)`, `stream(request, signal)`,
  `getStatus(connection)` più `capabilities` e `allowedFields`. Il corpo della Responses API è costruito da
  `buildResponsesBody` solo con i campi ammessi dal provider: `model`, `instructions`, `input`, `store:false`, `stream:true`
  (più `reasoning` solo in modalità API e solo se scelto). Messaggi `role:system` rifiutati.
- **Nessun fallback**: se la connessione scelta non è utilizzabile la richiesta fallisce con il suo stato. Il Gateway non passa mai
  da ChatGPT all'API né da un account all'altro. Nessun acquisto, ricarica o attivazione di billing.
- **Tentativi**: nessun SDK (fetch nativo, quindi zero retry impliciti). Solo errori dichiarati ritentabili (503 temporanei,
  429 di frequenza in modalità API con `Retry-After`) e solo prima di ricevere testo: al massimo 2 tentativi, attesa ≤ 8 s con jitter.
  Mai su quota, billing, limiti d'uso, idoneità o autorizzazioni. Un 401 provoca un solo refresh forzato del token.
- **Esito**: successo solo con `response.completed`. `response.failed`, `response.incomplete`, `error` o stream chiuso prima del
  completamento = fallimento; il testo già ricevuto viene salvato come `partial`, mai presentato come completo.
- **Ambienti**: personale = ChatGPT + API (API usabile solo dopo abilitazione esplicita); Demo Universe = solo simulatore, vault mai
  aperto, Sign in with ChatGPT non disponibile; test = simulatore attivabile con `THE_PLAN_AI_MOCK=1` **solo** su un database `audit`.

## Modalità disponibili

| Modalità | Provider | Chi paga | Stato |
| --- | --- | --- | --- |
| Abbonamento ChatGPT (preferenziale) | `openai-chatgpt-plan` · Sign in with ChatGPT | Abbonamento ChatGPT esistente | Implementata, verificata con mock; **non verificata realmente** |
| OpenAI API | `openai-api` · chiave di progetto | Credito API a consumo | Disattivata di default; implementata, verificata con mock |
| Simulatore | `mock` | Nessuno | Solo test e demo, etichettato «nessuna AI reale» |

Rapida / Bilanciata / Approfondita sono **associazioni per connessione** a un modello scelto dall'utente dall'elenco dinamico
(`/v1/models`). Nessun modello viene scelto automaticamente; Bilanciata è la modalità predefinita e senza modello l'invio è bloccato.
Il reasoning effort **non** è esposto in modalità ChatGPT (non documentato); in modalità API è facoltativo per singola associazione.

## Dati locali e dati trasmessi a OpenAI

| Resta locale | Trasmesso a OpenAI |
| --- | --- |
| Conversazioni, messaggi, stati, consumi, impostazioni, persona (PostgreSQL `the_plan.ai_*`) | Per ogni richiesta: persona JARVIS come `instructions` e la **cronologia completa della conversazione** corrente in `input` |
| Token OAuth, chiavi API, Admin key, ID token: solo nel vault DPAPI fuori dal repository | `Authorization: Bearer` verso `api.openai.com` (token del piano o chiave API) |
| Missioni, calendario, sei aree, diario, finanze, salute: **mai** inviati | Durante il login: `ext_agent_host_id` (UUID dell'installazione), nome «THE PLAN», PKCE/state/nonce |
| `ext_agent_host_id` e `client_id` rilasciato | Elenco modelli: richiesta `GET /v1/models` quando la console apre una connessione collegata |

Nessun segreto in browser, localStorage, log, messaggi d'errore, Git o PostgreSQL (verificato dal test «nessun segreto in risposte,
log o PostgreSQL»). Il browser riceve per le chiavi solo le ultime 4 cifre. L'URL di autorizzazione completo (con eventuale
`id_token_hint`) non compare mai in JSON: il browser passa dal redirect locale `/api/ai/auth/attempts/:id/start`.
`store:false`: OpenAI non conserva le conversazioni come stato lato server (nessun `previous_response_id`).

## Configurazione

- Nessuna variabile obbligatoria. Facoltative (documentate in `.env.example`):
  `THE_PLAN_SECRETS_DIR` (cartella del vault, deve stare fuori dal repository) e, solo per test, `THE_PLAN_AI_MOCK=1`.
- Vault: un file cifrato `<id-connessione>.dpapi` per connessione, scrittura atomica (file temporaneo + rename), DPAPI
  `CurrentUser` con entropia applicativa, eseguito tramite `powershell.exe` (nessuna dipendenza nativa). `installation.json`
  contiene solo l'`ext_agent_host_id` (`urn:uuid:…`), generato una volta.
- Database: migrazione `apps/api/drizzle/0009_ai_foundation.sql` (tabelle `ai_connections`, `ai_conversations`, `ai_messages`,
  `ai_usage_events`, `ai_settings`, `ai_personas`). Senza 0009 l'app funziona; le rotte AI rispondono 503 «applica la migrazione 0009»
  e la console circolare mostra «AI non collegata».

### Applicare 0009 al database personale (NON eseguito)

Richiede approvazione esplicita di Raffaele. Il personale deve già avere 0004–0008 (Sprint 04).

1. Fermare l'API personale in esecuzione.
2. Backup come da README «Backup e ripristino» (`pg_dump --format=custom` + allegati).
3. Con il `.env` personale: `pnpm db:migrate` (applica solo le migrazioni mancanti, incluse 0004–0008 se non ancora applicate).
4. Verificare: `select count(*) from drizzle.__drizzle_migrations` = 10 e presenza delle tabelle `the_plan.ai_*`.
5. Riavviare `pnpm dev`. Rieseguire `pnpm db:migrate` non deve applicare nulla.

## Procedure di autenticazione

**Collegare ChatGPT** (Console Jarvis → Account → «Collega ChatGPT»):
1. L'API crea la connessione (stato «Autenticazione in corso»), genera `state`, `nonce` e PKCE S256 nuovi e avvia il listener
   `http://127.0.0.1:1455/auth/callback` (porta casuale se la 1455 è occupata; mai `localhost`) **prima** di aprire il browser.
2. Si apre la pagina ufficiale OpenAI (`auth.openai.com/api/accounts/authorize`, `client_id=dynamic_agent_client`,
   `ext_agent_host_id`, `agent_name_hint=THE PLAN`, scope `openid profile email offline_access resource.invoke chatgpt.tokens.use.direct`,
   `resource=https://api.openai.com/v1`). La password non passa da THE PLAN.
3. Al ritorno: verifica di `state`, salvataggio del `client_id` rilasciato, scambio del codice senza client secret, verifica dell'ID token
   (firma RS256 con JWKS OpenAI, `iss`, `aud` = client_id, scadenza, `nonce`), controllo dello scope `chatgpt.tokens.use.direct`.
   Senza quello scope: «Utilizzo del piano non autorizzato» (login riuscito ≠ uso del piano autorizzato) e nessuna inferenza.
4. Lo stesso account non può essere collegato due volte: si usa «Riconnetti» sulla connessione esistente.

**Token**: access token ~1 h, refresh 30 giorni con rotazione. Refresh 2 minuti prima della scadenza, serializzato per connessione
(due richieste → un solo refresh), sostituzione atomica di access token, scadenza, scope e refresh token, nessuno `scope` nel refresh.
Errori terminali (`invalid_grant`, `refresh_token_expired`, `refresh_token_reused`, …) → «Credenziali scadute», token cancellati,
registrazione conservata. Errori transitori → credenziali conservate, «Connessione indisponibile».

**Riconnetti**: stesso `client_id`, `ext_agent_host_id`, `id_token_hint` (se presente) e `login_hint`; scegliere un account diverso
da quello della connessione viene rifiutato. **Scollega**: revoca del refresh token (`revocation_endpoint` dalla discovery,
`token_type_hint=refresh_token`, `client_id`), cancellazione di token e ID token, registrazione e host ID conservati; se OpenAI non
conferma la revoca viene detto esplicitamente (si può scollegare anche dalle impostazioni di ChatGPT). **Rimuovi**: scollega,
cancella il file del vault e nasconde la connessione; i messaggi conservano etichetta e modello usati.

**OpenAI API**: Impostazioni → abilitare la modalità a consumo (conferma esplicita) → Account → chiave di progetto `sk-…`
(cifrata nel vault, mostrata come «…1234»). Facoltativa una Admin key `sk-admin-…` in sola lettura per leggere
`GET /v1/organization/costs` («costo registrato da OpenAI», mai presentato come addebito).

## Conversazioni

`ai_conversations` / `ai_messages` con stati `pending`, `streaming`, `completed`, `partial`, `failed`, `cancelled`.
Rotte: elenco, crea, apri, rinomina, elimina (logica, rifiutata durante una generazione), invio con SSE
(`accepted`, `delta`, `done`, `error`), annulla. Un solo stream per conversazione (controllo in memoria + indice unico parziale),
chiave di idempotenza per messaggio (stesso invio → 409 `duplicate`, nessun duplicato). Se il browser si chiude la generazione
continua e viene salvata; dopo il ricaricamento la console aggiorna la conversazione fino al termine. Messaggi rimasti in corso
da un processo precedente vengono chiusi come «interrotti». Ogni messaggio registra connessione, etichetta, provider, modello e modalità.

Persona JARVIS predefinita in `apps/api/src/ai/persona.ts`, modificabile dalle impostazioni (tabella `ai_personas`), inviata solo
come `instructions`. JARVIS non ha strumenti: non legge né modifica missioni o calendario.

## Errori e stati

| Codice OpenAI | Effetto |
| --- | --- |
| `subscription_sharing_usage_limit_exceeded` (429) | «Limite raggiunto», link a chatgpt.com/settings/usage, nessuna stima del reset, nessun retry |
| `subscription_sharing_usage_unavailable` / `subscription_sharing_user_unavailable` (503) | Backoff limitato, credenziali conservate, «Connessione indisponibile» |
| `subscription_sharing_invalid_user` (401) | Un refresh forzato e un nuovo tentativo, poi «Errore» |
| `subscription_sharing_user_not_eligible` (403) | «Errore», nessun retry |
| `subscription_sharing_unsupported_capability` (400) | Nessun reinvio identico |
| `chatpass_v2_*` (403), scope mancante | «Utilizzo del piano non autorizzato» |
| refresh terminali | «Credenziali scadute», riautenticazione |
| `insufficient_quota`, `credit_balance_exhausted`, `*_spend_limit_exceeded` (API) | «Limite raggiunto», mai ritentati |
| 429/503 API con `Retry-After` | Backoff limitato con jitter |
| `model_not_found` / modello assente dall'elenco | Rifiutato prima dell'invio, «aggiorna l'elenco» |

## Consumi e soglie

Pannello «Consumi» con colonne separate **misurato / stimato / confermato**:
- ChatGPT: solo il conteggio locale delle richieste; quota residua «Non disponibile» + link a chatgpt.com/settings/usage.
- API: token da `usage` della risposta (input, output, cache, reasoning), intestazioni `x-ratelimit-*`, costo **stimato** da listino
  configurabile con data (USD per 1M token); costo **registrato da OpenAI** solo con Admin key.
- Crediti promozionali, crediti acquistati e addebiti reali: «Non disponibile» + link a OpenAI Billing (nessuna API pubblica individuata).
- Soglie per connessione: avvisi e blocchi duri su richieste/giorno, token/mese, costo stimato/mese (Europe/Rome), verificati prima di ogni invio.
- Avviso permanente per le connessioni API: il limite di spesa del progetto OpenAI non è verificabile da THE PLAN; avviso se manca un blocco locale.

## Verifiche eseguite (6 dicembre 2026)

Database: cluster PostgreSQL 18 usa e getta nello scratchpad, porta 55491, database `audit`. Migrazioni 0000–0008, poi 0009
(percorso di aggiornamento), seconda esecuzione senza effetti (10 voci nel registro).

- `pnpm lint`, `pnpm typecheck`, `pnpm build`: superati (bundle web circa 576 kB, avviso Vite già noto).
- `pnpm test` con `THE_PLAN_TEST_DATABASE_URL`: **77 test web e 68 API** superati (prima dello sprint: 72 web, 34 API).
  Nuovi: `apps/api/test/ai-gateway.test.ts` (19), `apps/api/test/ai-conversations.integration.test.ts` (15), `apps/web/test/unit/jarvis-ai.test.ts` (5).
  Senza database: 39 API superati, 25 di integrazione saltati.
- Coperti: creazione e persistenza, streaming, abort, rinomina ed eliminazione, idempotenza, un solo stream, troncamento/incomplete
  (parziale), limite d'uso, 401, 503 con retry, scadenza credenziali, modello non disponibile o non scelto, cambio account e
  isolamento, soglie locali, nessun fallback a pagamento, login completo con ID token firmato e callback HTTP locale reale, scope
  mancante, refresh serializzato e rotazione, refresh terminale, revoca, riautenticazione, account duplicato, demo solo mock, messaggi
  interrotti, DPAPI reale, assenza di segreti in risposte/log/database, comandi locali.
- Browser (API 3491 + Vite 5491 su `audit`, simulatore): collegamento, chat in streaming, cronologia dopo ricaricamento, annulla,
  consumi, vista mobile 375×812. Scenari Chrome esistenti superati: `mission-stability`, `context-navigation`, `mission-projections`,
  `temporal-command`, `holographic-workspace` (fallito una volta al primo avvio, poi 3/3: instabilità già nota).

**Non verificato realmente**: Sign in with ChatGPT con un account vero, elenco modelli reale, inferenza reale, revoca reale,
chiave API e Admin key reali. Le risposte OpenAI sono state simulate seguendo la documentazione SIWC.

## Collaudo reale (Raffaele)

1. Applicare 0009 (procedura sopra) oppure provare su un database di prova con `DATABASE_URL`.
2. `pnpm dev`, aprire il Reattore, comando `apri jarvis`, sezione **Account** → **Collega ChatGPT**.
3. Verificare «Collegato» e l'email; in **Chat** scegliere connessione, modalità e un modello dall'elenco; inviare un messaggio breve.
4. Provare **Annulla**, ricaricamento, **Scollega** (revoca) e **Riconnetti**. Controllare `%APPDATA%\ThePlan\secrets`.
5. Solo se desiderato: abilitare l'API con limite di spesa già impostato su OpenAI e soglie locali.

## Limitazioni note

- Nessun DevKit `@siwc/local` trovato nella documentazione ufficiale: flusso HTTP implementato direttamente.
- `usage` non documentato in modalità piano: per ChatGPT si contano solo le richieste.
- La cronologia inviata include tutti i messaggi completati: conversazioni molto lunghe aumentano il contesto (nessun troncamento automatico).
- I messaggi utente di uno scambio fallito restano nella cronologia inviata alle richieste successive.
- DPAPI tramite `powershell.exe`: circa 0,5 s per operazione (lettura poi in cache nel processo).
- Una sola autenticazione ChatGPT alla volta; l'elenco modelli viene letto quando si apre la console su una connessione collegata.
- Sweep dei messaggi interrotti pensato per una sola API per database.

## Punto di ripresa

Sprint 05.1 FASE B completata e verificata con mock. Prossimi passi possibili: collaudo reale di Raffaele; applicazione di 0009
al personale con approvazione; revisione e commit. Lo Sprint 05.2 non è iniziato.

## File

API: `apps/api/src/ai/` (`auth.ts`, `errors.ts`, `gateway.ts`, `persona.ts`, `responses.ts`, `routes.ts`, `runtime.ts`, `siwc.ts`,
`store.ts`, `usage.ts`, `vault.ts`, `providers/{types,http,chatgptPlan,openaiApi,mock}.ts`), `apps/api/src/db/ai-schema.ts`,
`apps/api/drizzle/0009_ai_foundation.sql`, `apps/api/drizzle/meta/0009_snapshot.json`; modifiche additive a `apps/api/src/app.ts`,
`apps/api/src/db/schema.ts`, `apps/api/drizzle/meta/_journal.json`. Test: `apps/api/test/ai-support.ts`, `ai-gateway.test.ts`,
`ai-conversations.integration.test.ts`. Contratti: `packages/contracts/jarvis/ai.d.ts` (+ export in `index.d.ts`).
Web: `apps/web/src/jarvis/{JarvisAiPanel.tsx,aiClient.ts,jarvis-ai.css}`, aggancio in `cosmic/command/Projections.tsx` e stato
sintetico in `cosmic/command/JarvisConsole.tsx`; test `apps/web/test/unit/jarvis-ai.test.ts`. Documentazione: questo file, `STATUS.md`,
`ARCHITECTURE.md`, `ROADMAP.md`, `.env.example`.
