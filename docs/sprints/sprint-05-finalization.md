# Sprint 05.8 · JARVIS Finalization & Operational Readiness

Lavoro del 6 dicembre 2026 su `dev`, solo commit locali. Nessun push, `main` intatto, database personale non letto né
migrato, nessuna richiesta OpenAI reale, nessuna spesa. Sprint 06 non iniziato.

Stati: **Implementato**, **Verificato localmente**, **Verificato end-to-end con simulatore**,
**Verificato con provider reale**, **Bloccato**, **Rinviato**. Nessuna voce è «Verificato con provider reale».

## 1. Stato delle funzioni

| Funzione | Stato |
|---|---|
| Ambiente canonico (personale, demo, test, live), errori sulle contraddizioni, banner | Verificato localmente (test e demo non personali nel browser; personale solo con test puri) |
| Ambiente live: guardie, seed, API | Verificato localmente su PostgreSQL isolato; `pnpm live:start` con Docker mai eseguito |
| Import da testo incollato → proposta → conferma | Verificato end-to-end con simulatore |
| Import da file e da esportazione ChatGPT | Implementato; API coperta da test, interfaccia non provata con file reali |
| Memorie suggerite: accetta con modifica, rifiuta | Verificato end-to-end con simulatore |
| Briefing, settimana, suggerimenti (sospendi, richiedi proposta, apri missione) | Verificato localmente, zero chiamate AI |
| Sintesi facoltativa del briefing | Verificato con simulatore (test API) |
| Autorizzazioni e motivi di blocco | Verificato end-to-end con simulatore |
| Riepilogo consumi | Verificato con simulatore; conferma della modalità API implementata, non attivata |
| Sign in with ChatGPT reale | Bloccato: attende il consenso e la presenza di Raffaele |
| OpenAI API reale | Bloccato: autorizzazione separata e verifica del Billing |
| Documenti per JARVIS, rilevamento di contraddizioni fra ricordi, MCP | Rinviato |

Decisioni:
- **Conflitti fra memorie**: si mostrano i ricordi confermati simili (stesso tipo, ricerca testuale), non vere contraddizioni.
- **Nuovi suggerimenti di memoria**: solo da «Suggerisci come ricordo» su un tuo messaggio. Nessuna estrazione AI.
- **Limite di 4 azioni per passaggio**: invariato. Una proposta con molte sottoattività è una sola azione e un'esecuzione
  può avere più passaggi, quindi non blocca l'uso ordinario.
- **Token stimati**: non calcolati, mostrati come «Non disponibile».
- **Sintesi**: prima di 05.8 non controllava la condivisione di missioni e calendario; ora sì. Una sintesi già salvata
  resta leggibile in locale dopo una revoca, perché non invia nulla.

## 2. Verifiche

- `pnpm lint`, `pnpm typecheck`, `pnpm build` superati. **127 test API e 83 web superati.**
- La prima regressione aveva 2 test API falliti su 127. Uno dipendeva da un suggerimento sospeso a mano nel database
  `audit` durante le prove nel browser (riga rimossa). L'altro trovava una sintesi già in cache: il test ora crea fatti
  nuovi. Poi lint, typecheck e tutti i test sono stati rieseguiti; nessun codice di prodotto è cambiato fra le due corse.
- Browser, database `audit`, simulatore: A, B, C, E, F, G, H, I, J. `confirm()` è stato sostituito con «sì» nella pagina
  di prova perché il browser integrato non mostra i dialoghi. Mobile 375×812 senza scorrimento orizzontale.
- D (briefing con provider assente): solo test automatico. Navigazione completa da tastiera: non provata.
- Migrazione `0013_jarvis_live_environment` applicata su `audit` e sulla demo. `verify-migration-paths.ts` non è stato
  rieseguito con 0013.

| Bundle (minificato) | 05.7 | 05.8 prima del lazy loading | 05.8 finale |
|---|---|---|---|
| Console JARVIS | 42,33 kB | 76,06 kB | 37,27 kB |
| `index` | 555,52 kB | 555,84 kB | 555,85 kB |

`index` è composto soprattutto da react-dom e motion, usati dalla home. All'avvio la home legge solo `/ai/status` e non
scarica la Console se è chiusa. I tempi delle API non sono stati rimisurati: valgono quelli di 05.7
(briefing p50 141 ms, situazioni 108 ms).

## 3. Demo

Migrazione 0013 ed esempi aggiunti senza reset; seconda esecuzione `added: 0`. Il codice nuovo è stato verificato sui
dati demo da porte temporanee (API 3121, web 5191, ora chiuse). Su 3101/5174 sono rimasti i processi avviati il
5 dicembre con il codice vecchio: vanno chiusi con Ctrl+C nel loro terminale, poi `pnpm demo:start` e
`http://127.0.0.1:5174`.

## 4. Collaudo live con Sign in with ChatGPT (15 passi, solo con Raffaele)

Database `ThePlanLive` (5435), API 3102, web 5175, vault `%APPDATA%\ThePlan\live-secrets`, allegati `.local/live/attachments`.

1. Dare il consenso esplicito al collaudo in quel momento.
2. `. .\.local\usa-node-24.22.3.ps1`, poi `pnpm live:start`.
3. Aprire `http://127.0.0.1:5175` e controllare il badge «Collaudo live» e la fascia rossa.
4. In Autorizzazioni verificare che tutto sia disattivato; in Impostazioni che la modalità API sia disattivata.
5. Account → «Accedi con ChatGPT» e login personale sulla pagina ufficiale OpenAI.
6. Leggere e accettare, se d'accordo, l'utilizzo del piano.
7. Controllare account collegato ed elenco dei modelli.
8. Scegliere un modello per «Bilanciata».
9. Inviare un messaggio breve senza dati personali e osservare lo streaming.
10. Controllare in Consumi che risulti una sola richiesta, poi ricaricare la pagina.
11. Annullare una risposta in corso.
12. Rendere condivisibile il ricordo `[COLLAUDO]`, autorizzarlo, chiedere qualcosa che lo richiami, poi revocarlo.
13. Abilitare missioni (consultazione, condivisione, proposte) e chiedere una missione con sottoattività: nulla prima della conferma.
14. Confermare la proposta e controllare la missione.
15. Scollegare l'account, Ctrl+C, `pnpm live:stop`. Annotare gli esiti.

### OpenAI API (separato)

Serve una seconda autorizzazione esplicita. Prima: controllare saldo, ricarica automatica e limiti nella pagina Billing;
creare una chiave dedicata. Poi nell'ambiente live: collegare la chiave, impostare soglie di blocco basse e il listino,
abilitare la modalità API leggendo le condizioni, inviare un solo messaggio breve, confrontare Consumi e Billing,
disabilitare la modalità e revocare la chiave.

## 5. Futuro aggiornamento del database personale (non eseguito)

Non si presume quali migrazioni manchino. Ogni passo attende l'esito del precedente.

1. **Autorizzazione** esplicita di Raffaele per questa operazione.
2. **Identificazione certa**: Raffaele legge host, porta e nome del database in `.env` (`DATABASE_URL` ha la precedenza su
   `POSTGRES_*`). Nella stessa sessione non devono esserci variabili che puntano a demo, test o live.
3. **Controllo in sola lettura** con `psql`, dopo `set default_transaction_read_only = on;`:
   `select current_database(), inet_server_port(), version();`
   `select to_regclass('demo_meta.environment'), to_regclass('live_meta.environment');` (entrambi vuoti)
   `select id, hash, created_at from drizzle.__drizzle_migrations order by created_at;`
4. **Confronto** di ogni `created_at` con `when` in `apps/api/drizzle/meta/_journal.json` (0000–0013), e di ogni hash con
   lo SHA-256 del file SQL. Righe sconosciute, buchi o hash diversi: fermarsi.
5. **Stop** di tutte le API che usano quel database.
6. **Backup verificabile** di database e allegati (README, «Backup e ripristino»): ripristino in un database nuovo e
   confronto dei conteggi di missioni, sessioni, eventi e allegati.
7. **Prova** di `pnpm db:migrate` sulla copia ripristinata, con `DATABASE_URL` impostato sulla copia.
8. **Migrazione** del personale con `pnpm db:migrate`: applica le mancanti nell'ordine del journal.
9. **Integrità**: 14 migrazioni, stessi conteggi del passo 6.
10. **Riavvio** con `pnpm dev` e prova di home, missioni, calendario e allegati; nessun badge di ambiente.
11. **Recupero**: se qualcosa non torna, fermare le API e ripristinare il dump in un database nuovo, usando il codice
    precedente. Non cancellare l'originale.

## 6. Problemi residui

1. Gli eventi di tutto il giorno contano come 24 ore occupate nel briefing, anche «Giornata libera».
2. Time Navigation mostra le scadenze di missioni annullate.
3. Le proposte in chat non mostrano la fonte importata, che è salvata nella proposta.
4. `index` resta sopra i 500 kB.
