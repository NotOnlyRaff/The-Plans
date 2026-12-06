# Sprint 05.7 · Integrazione JARVIS su `dev`

Lavoro del 6 dicembre 2026, direttamente su `dev` (nessun branch intermedio, per decisione di Raffaele).
Nessun push, `main` intatto, branch originali conservati, database personale **non** migrato e **non** letto.

Legenda stati: **IMPLEMENTED** (codice presente), **VERIFIED** (provato end to end), **VERIFIED WITH MOCK**
(provato con il simulatore, nessuna AI reale), **BLOCKED** (serve un'azione del proprietario), **DEFERRED** (rinviato).

## 1. Commit e sicurezza del punto di partenza

| Elemento | SHA |
|---|---|
| `dev` prima dell'integrazione | `6a2470d` (tag `backup/pre-05.7-dev`, branch `backup/pre-05.7-dev-branch`) |
| `feature/jarvis-agency` integrato | `296651a601f1b1b176103c3f45e492c0697460c3` |
| `feature/jarvis-mind-experience` integrato | `402a06d3e6d7659d1533a781fae00b120940909a` |
| Merge agency (`--no-ff`) | `9cc41c0` |
| Merge mind | `fdfd418` |
| Integrazione Context Engine, permessi a tre livelli, sicurezza | `bda9be5` |
| Verifica migrazioni e tipi dei test | `c7c9091` |
| Comandi del simulatore e messaggio sessioni nell'Architect | `739a15c` |
| Demo Universe JARVIS | `f7af59f` |

Copie di sicurezza in `.local/backup-pre-05.7/` (ignorata da git): bundle git con `dev`, i due branch e `main`;
dump della demo `ThePlanDemo` prima dell'aggiornamento.

## 2. Conflitti risolti (semantici, nessun ours/theirs globale)

- **Journal Drizzle**: agency aveva `0020_agency_foundation`, mind `0010_memory_foundation`. Agency rinumerata in
  `0011_agency_foundation`, snapshot 0011 unito (contiene anche `personal_memories`), `prevId` collegato a 0010.
- **Configurazioni Drizzle separate** (`drizzle.memory.config.ts`, `drizzle.agency.config.ts`) rimosse: `schema.ts`
  riesporta `memory-schema` e `agency-schema`; `drizzle-kit generate` → «No schema changes».
- **Due composer di contesto**: resta uno solo, il Context Engine di mind (`createContextComposer`), usato dall'Agent
  Runtime di agency. I tipi di agency sono alias dei contratti `ContextInput`/`ContextResult`.
- **Due guardie di rete**: sostituite da una protezione unica per tutte le rotte (vedi 6.4).
- **Rotte memoria**: registrate dentro le rotte AI con l'ambiente del runtime (personale/demo/test).

## 3. Migrazioni finali

`0000`–`0009` invariate, poi `0010_memory_foundation`, `0011_agency_foundation`, `0012_jarvis_permission_tiers`
(vincolo a 16 permessi e copia `read.*` → `share.*` per conservare il significato dei permessi già concessi).

Verifica su un cluster PostgreSQL 18 isolato (porta 55457), script `apps/api/scripts/verify-migration-paths.ts`:

| Percorso | Esito |
|---|---|
| A · installazione completa | VERIFIED · 13 migrazioni |
| B · da 0003 | VERIFIED · schema identico ad A, dati conservati (missione, gerarchia, sessione, ricorrenza) |
| C · da 0008 | VERIFIED · come B |
| D · da 0009 | VERIFIED · come B, più conversazione AI |
| E · permessi 0011 → 0012 | VERIFIED · `read.missions=true` → `share.missions=true`; `read.calendar=false` → `share.calendar=false` |
| F · riesecuzione | VERIFIED · nessuna duplicazione, schema invariato |
| G · riavvio reale di PostgreSQL (`pg_ctl stop/start`) | VERIFIED · 13 migrazioni, 2 missioni, 2 messaggi, 1 sessione ancora presenti |
| Demo `ThePlanDemo` (9 → 13) | VERIFIED · additivo, rieseguito con `added: 0` |
| Database personale | BLOCKED · non letto e non migrato (vedi §12) |

## 4. Collegamento Memory · Context · Runtime · Tools · Gateway · Conversation

IMPLEMENTED e VERIFIED WITH MOCK. Un solo punto di composizione: l'Agent Runtime chiama `composeContext` (ricerca
full-text OR ordinata per rilevanza su ricordi condivisi con la connessione, più la cronologia della conversazione),
poi `authorizeContextForEgress` prima di ogni invio. `allowConversation` e `allowPersonalMemories` derivano dai
permessi (`share.conversations`, `share.memory`), non sono più fissi a `true`.

## 5. Correzioni della revisione

- **6.1 chiamate duplicate** · VERIFIED WITH MOCK. Il messaggio corrente non viene più aggiunto due volte; il contatore
  del simulatore misura una chiamata per una domanda semplice (tabella §8).
- **6.2 condivisione per categoria** · VERIFIED WITH MOCK. Uno strumento è offerto al modello solo se ogni categoria che
  legge ha `read.*` **e** `share.*`; i risultati di categorie non condivisibili vengono sostituiti da un segnaposto.
- **6.3 rivalidazione prima di ogni trasferimento** · VERIFIED WITH MOCK. Prima di ogni chiamata e di ogni nuovo
  tentativo (`preflight` in `streamWithRetry`): annullamento, connessione ancora uguale, stato inviabile, modalità API
  ancora abilitata, permessi ancora concessi, fonti ancora autorizzate. Testati: revoca di una fonte, di un permesso e
  revoca fra un 503 e il nuovo tentativo.
- **6.4 protezione centralizzata** · VERIFIED. Hook `onRequest` unico su tutte le rotte: Host di loopback,
  `Sec-Fetch-Site` solo `same-origin`/`none`, Origin solo dall'interfaccia di questo ambiente (`WEB_PORT`), corpo JSON
  obbligatorio per le scritture (binario solo sugli allegati). La demo usa la sua porta (5174): la pagina della demo
  non può scrivere sull'API personale e viceversa. Nessuna intestazione CORS viene emessa.

## 6. Funzioni 7.1–7.3

- **7.1 annullamento missione** · VERIFIED (UI e test). Nell'Architect, scegliendo «Annullato»: «solo la missione»
  oppure «anche le sessioni future non completate». Le sessioni non vengono mai cancellate (stato `CANCELLED`, storia
  temporale e audit), le serie ricorrenti non vengono toccate e sono contate. Riaprendo, «Ripristina le sessioni»
  controlla passato, occupazione dell'occorrenza e sovrapposizioni con sessioni ed eventi. Tutto in una transazione.
- **7.2 permessi a tre livelli** · VERIFIED WITH MOCK. Consultazione locale (`read.*`), condivisione con il modello
  (`share.*`), proposte (`propose.missions`, `propose.planning`). Personale: tutto disattivato di default. Il modello
  non può modificare i permessi (nessuno strumento li scrive; test di auto-approvazione superato).
- **7.3 UI autorizzazioni** · VERIFIED. Scheda «Autorizzazioni» nella Console Jarvis: ambito tutte le connessioni o
  una connessione, consultazione e condivisione per categoria, proposte; ogni modifica è salvata sul backend e
  ricaricata dopo il refresh.

## 7. Modalità OpenAI

IMPLEMENTED, non provate con richieste reali. Sign in with ChatGPT e OpenAI API restano due provider distinti,
selezionabili a mano nella scheda Account; la modalità API è disattivata di default e va abilitata in Impostazioni.
Nessun fallback: se il provider scelto non è disponibile la richiesta fallisce con un messaggio, senza passare all'altro
(scenario «J.nessun_fallback», 0 chiamate).

## 8. Scenari con simulatore e chiamate misurate

`apps/api/test/integration-0507.integration.test.ts`, chiamate al provider simulato per scenario:

| Scenario | Chiamate |
|---|---|
| A domanda semplice | 1 |
| B risposta con memoria · consultazione locale | 1 · 0 |
| I revoca fonte · revoca permesso · revoca prima del nuovo tentativo | 1 · 1 · 1 |
| J nuovo tentativo dopo 503 | 2 (un invio, un nuovo tentativo) |
| G anteprima import · proposta da import · conferma | 0 · 1 · 0 |
| H briefing · situazioni · briefing con provider assente | 0 · 0 · 0 |
| J limite raggiunto · lettura e risposta · nessun fallback | 1 · 2 · 0 |

## 9. Regressione

- `pnpm lint`, `pnpm typecheck`, `pnpm build`: superati. Avviso Vite noto sul bundle (`index` 555.5 kB; Console Jarvis
  caricata a parte, 42.3 kB).
- Test: **web 81/81**, **API 118/118** (19 file) con `THE_PLAN_TEST_DATABASE_URL` sul database `audit` isolato.
- Browser (API e interfaccia isolate, simulatore): home senza AI, Console Jarvis, messaggio inviato e persistito dopo il
  ricaricamento, Memory Center con dati reali, Autorizzazioni salvate sul backend, `#mock:propose` → anteprima senza
  scritture → conferma → missione reale con 2 figlie, annullamento con sessioni future e ripristino dall'Architect.
  Viewport 1440×900, 1280×800, 375×812 senza scorrimento orizzontale; nessun errore in console oltre al 409 atteso di
  un conflitto di versione provocato apposta.
- Demo: interfaccia demo su una porta di prova con il database demo ripristinato in isolamento; dati JARVIS visibili,
  messaggio `#mock:search` completato, origine estranea rifiutata.

## 10. Prestazioni (locale, nessuna AI)

Su `audit` con 302 missioni, 570 messaggi, 28 ricordi; 25 misure dopo 5 di riscaldamento (`inject`, senza rete):

| Operazione | p50 | p95 |
|---|---|---|
| `composeContext` | 0.7 ms | 1.1 ms |
| `GET /tasks?limit=50` | 3.8 ms | 4.3 ms |
| `GET /ai/conversations` | 1.2 ms | 1.6 ms |
| `GET /ai/situations` | 108 ms | 115 ms |
| `GET /ai/briefing` | 141 ms | 151 ms |

Briefing e situazioni sono calcoli locali deterministici ma i più lenti; da tenere d'occhio con molti dati.
Nessuna elaborazione AI in background: il briefing non chiama il provider.

## 11. Demo Universe

VERIFIED WITH MOCK. `pnpm demo:start` applica le migrazioni 0009–0012 e aggiunge, una sola volta, esempi «[DEMO]»:
una connessione Simulatore (nessuna AI reale, nessun vault), tre ricordi condivisi col simulatore, una conversazione con
una proposta in attesa di conferma, un import Markdown sintetico. Le modifiche fatte a mano non vengono sovrascritte.

Come provarla: `pnpm demo:start`, poi `http://127.0.0.1:5174` → «Apri reattore» → Console Jarvis. Comandi del
simulatore: `#mock:propose <titolo>` (proposta di missione con due passi e una dipendenza) e `#mock:search <testo>`.

## 12. Collaudo reale con OpenAI (da eseguire solo dal proprietario)

Preparazione: backup del database personale (`pg_dump`), chiusura delle API personali, controllo in sola lettura
delle migrazioni applicate:
`docker exec the-plan-db-1 psql -U <utente> -d <database> -Atc "select count(*) from drizzle.__drizzle_migrations"`
(13 = aggiornato; 9 = mancano 0009–0012). Se mancano: `pnpm db:migrate` con approvazione esplicita, poi `pnpm dev`.

1. Collegamento ufficiale: Console Jarvis → Account → «Accedi con ChatGPT», accesso nel browser (callback su 127.0.0.1).
2. Consenso all'utilizzo del piano nella pagina ufficiale di OpenAI.
3. Recupero dei modelli (elenco nella scelta del modello, cache per connessione).
4. Selezione del modello per la modalità bilanciata.
5. Primo messaggio breve; in Consumi deve risultare una sola richiesta.
6. Verifica dello streaming (testo progressivo, stato completato dopo il ricaricamento).
7. Memoria autorizzata: abilitare `share.memory`, condividere un ricordo con la connessione, chiedere qualcosa che lo
   richiami; revocarlo e verificare che la richiesta successiva non lo usi.
8. Proposta operativa su dati di prova (abilitare `propose.missions` e la categoria Missioni): nessuna scrittura prima
   della conferma.
9. Approvazione e verifica della missione reale nell'Architect.
10. Annullamento di una generazione in corso.
11. Scollegamento e riconnessione dell'account: conversazioni e memoria locale restano.
12. Verifica dei consumi: richieste e token misurati/stimati; costi reali «Non disponibile» se non forniti ufficialmente.

La modalità API non fa parte di questo collaudo: richiede un'autorizzazione separata e la verifica preventiva del Billing.

## 13. Stato e residui

**Verificata**: merge, migrazioni A–G, Context Engine nel runtime, fix 6.1–6.4, 7.1–7.3, scenari A–J con simulatore,
regressione, demo.

**Implementata ma non verificata**: richieste reali ChatGPT/OpenAI API; costi reali.

**Parziale/difettosa** (per gravità):
1. Livello `read.*` senza `share.*`: oggi nessun consumatore puramente locale lo usa oltre agli strumenti; utile ma poco
   visibile.
2. L'endpoint `/memory/proposals` (ricordi proposti dal modello) non è usato dall'interfaccia.
3. `GET /environment` risponde «personal» anche quando il runtime AI è in modalità test (solo database `audit`).
4. Limite di 4 azioni per passaggio non configurabile.
5. Bundle principale oltre 500 kB (avviso noto).

**Mancante / DEFERRED**: rilevamento di contraddizioni fra ricordi, categoria «documenti», MCP, interfaccia dedicata
per import e briefing (oggi solo API e Console).

**Bloccata**: migrazioni 0009–0012 sul database personale (richiede il proprietario, §12).
