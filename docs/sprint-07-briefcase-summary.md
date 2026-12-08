# Sprint 07.C · THE BRIEFCASE — consegna e passaggio di consegne

**Esito:** READY WITH NON-BLOCKING LIMITATIONS.

**Data di verifica:** 8 dicembre 2026
**Base:** `3a9b99ebc0c2c74126849c5771d6e8b1ad992ee3` (`origin/dev`, PR #2, THE BODY integrato). Checkpoint storico precedente: `8203a8ae8bc7f297a98f820d745753c87fdd7d4a`.
**Branch:** `feature/world-briefcase` nel worktree locale `the-plan-briefcase`.
**Integrazione concorrente:** Academy è un’attività separata. Il ramo non è stato unito né usato come dipendenza. Il DB personale è estraneo a sviluppo e collaudo.

## Job e prove disponibili

| Job | Risultato | Prova principale |
|---|---|---|
| 07.C.0 — Discovery | Ricerca in otto ambiti, direzione creativa, riuso tecnico e alternative | [Ricerca e fonti](sprint-07-briefcase-research.md) |
| 07.C.1 — Portale | Valigetta originale chiusa/aperta, dossier e laptop interattivi, taccuino, navigazione testuale, ripresa e modalità compatta | Browser dal Living Universe, tastiera, mobile emulato e movimento ridotto |
| 07.C.2 — Career Center | Esperienze, ruoli, progressi, cronologia, stati, preferenze, riferimenti canonici | Browser creazione/modifica/reload e API versioni |
| 07.C.3 — Workshop | Progetti canonici, dossier, stati, archiviazione, profilo, roadmap, missioni e documenti | Browser progetto e configurazione persistenti, nuovo traguardo e accesso al flusso missioni |
| 07.C.4A/B — Finanze | Registro canonico, lordo e netto, confronto periodi, costi e incassi, previsioni, ripartizioni e riconciliazioni | [Prove economiche e formule](sprint-07-briefcase-economics.md), fixture sintetiche e browser |
| 07.C.5A/B/C — Strumenti | Skill Tree, evidenze, procedure e ricerca, Toolkit, documenti della missione, collegamento al registro | Browser schede e ricerca, API associazioni e cicli |
| 07.C.6A/B/C — Archivi | Opportunità e candidature, portfolio privato, idee e conversione esplicita | Browser e risposta idempotente dell’API |
| 07.C.7A — JARVIS | Letture con permessi, console esistente, proposta di missioni, conferma e revoca | Test di simulazione con scrittura assente prima della conferma |
| 07.C.7B — Integrazione | Missioni, calendario, risorse, obiettivi, registro economico, Decision Lab e Scenario Lab | Contratti e UI dei servizi canonici |
| 07.C.8 — Verifica | Suite, migrazioni, browser e revisione visiva locale | Risultati qui sotto e [prestazioni](sprint-07-briefcase-performance.md) |

Il percorso browser salva 16 schermate reali in `.local/sprint-07-briefcase`, inclusi i due stati della valigetta, le viste operative e il telefono emulato. Le schermate contengono esclusivamente dati di prova. Sintetici anche i dati delle suite. Il test body preesistente del percorso Notion ora converte l’URL della fixture in un percorso Windows con la funzione standard di Node. La modifica riguarda esclusivamente il test.

## Decisioni e limiti

- Due immagini WebP originali sostituiscono un renderer 3D. La scena animata e la navigazione a oggetti sono integrate nello sfondo condiviso. [Design, wireframe e provenienza](sprint-07-briefcase-design.md)
- Le schede professionali sono versionate e archiviate in PostgreSQL. I documenti binari si gestiscono attraverso la missione collegata. Le proiezioni di calendario, missioni e strategia riusano le superfici esistenti. Le date dei registri diventano impegni quando l’utente li pianifica nel sistema canonico.
- L’albero offre una vista iniziale limitata a 100 schede. L’archivio sottostante è ricercabile e paginato. La selezione di un costo del Toolkit usa l’elenco iniziale del registro. Il portfolio resta privato e consultabile in app.
- Scenario Lab lascia scegliere all’utente le fonti economiche nella vista canonica. JARVIS legge estratti e aggregati esplicitamente autorizzati e propone nuove missioni. Il collaudo usa il simulatore. Per il collaudo su dispositivo fisico e la regressione congiunta con Academy occorrono gli ambienti corrispondenti.

## Avvio isolato da VS Code

Primo avvio nel worktree con Node 24, pnpm 11.25 e Docker Desktop in esecuzione. Impostare valori usa e getta per il solo collaudo.

```powershell
$env:POSTGRES_DB = "audit_briefcase"
$env:POSTGRES_PORT = "55673"
$env:POSTGRES_PASSWORD = "<password-di-collaudo>"
$env:DATABASE_URL = "postgresql://theplan:$([Uri]::EscapeDataString($env:POSTGRES_PASSWORD))@127.0.0.1:55673/audit_briefcase"
$env:API_PORT = "3031"
$env:WEB_PORT = "5201"
$env:PLAN_ATTACHMENT_DIR = Join-Path (Get-Location) ".local/attachments-briefcase"
pnpm install --frozen-lockfile
docker compose -p the-plan-briefcase-audit -f infra/compose.yaml up --detach --wait db
pnpm db:migrate
pnpm dev
```

Aprire `http://127.0.0.1:5201/#/mondo/briefcase`. Per il collaudo browser in un secondo terminale, valorizzare `THE_PLAN_TEST_URL=http://127.0.0.1:5201` e `THE_PLAN_TEST_DATABASE_URL` con l’URL PostgreSQL di collaudo, quindi eseguire `node apps/web/test/browser/briefcase-world.mjs`. La suite API completa usa un database separato, denominato `audit`, nello stesso container dedicato. Usare l’URL di `audit` per `THE_PLAN_TEST_DATABASE_URL` e per le varianti con `BRIEFCASE_`, `LIFE_`, `STRATEGIC_`, `DECISION_`, `ECONOMIC_`. Impostare anche `PLAN_ATTACHMENT_DIR` separato per i test.

## Integrazione su dev

Rileggere lo stato di `origin/dev` e di Academy prima di aprire l’integrazione. Applicare le istruzioni nel [rapporto architetturale](sprint-07-briefcase-architecture.md#passaggio-di-consegne), verificando in particolare journal, snapshot, vincoli e trigger differiti. Ripetere migrazione incrementale e da zero con entrambi i mondi. La branch non contiene push o merge su dev.

Proposta per `AI_CONTEXT.md`: aggiungere nel contesto dei Personal Worlds la valigetta dell’area Lavoro, le responsabilità delle due dashboard, le relazioni con i motori canonici e la distinzione tra lettura e proposta di JARVIS. Registrare soltanto la decisione tecnica.

Proposta per `docs/STATUS.md`: «Sprint 07.C · THE BRIEFCASE disponibile sul ramo specialistico. Career Center e Project Workshop separati, archivi professionali persistenti, attribuzioni economiche, portale interattivo e JARVIS con conferma. Migrazioni fino a 0024 su questa base. Integrazione con Academy da riconciliare su dev.»
## Verifiche e strumenti

Verifiche locali su Windows con Node 24.22.3 e PostgreSQL 17 isolato. Lint, typecheck e build passati. 97 test web passati. La regressione API ha superato 200 verifiche. La verifica aggiunta sul Toolkit è passata nella ripetizione mirata, dopo aver aggiunto la categoria obbligatoria alla voce economica sintetica. Installazione da zero fino a 0024 su `audit_briefcase_clean`. Upgrade da base THE BODY a 0023 e poi a 0024 su `audit_briefcase`. Browser Chrome sul portale, sui moduli operativi, sulla riconciliazione e sulle viewport emulata e desktop. I riferimenti agli asset e alle loro fonti sono nel documento di design.

Sono stati usati GitHub per verificare la visibilità pubblica e il repository canonico, Notion in sola lettura per la guida e il contesto dello Sprint 06, ricerca web su fonti primarie, ImageGen per l’illustrazione e i tre agenti Codex per ricerca e browser, portale, ed economia. Terminale, Git worktree, TypeScript, ESLint, Vitest, Vite, Docker, Drizzle e Chrome hanno fornito le verifiche di codice e applicazione. I riferimenti completi sono nella [ricerca](sprint-07-briefcase-research.md). Il simulatore ha coperto il flusso JARVIS, inclusa la revoca prima della conferma. Nessuna chiamata a un provider AI reale è stata usata per il collaudo.

Nella consegna sono inclusi sorgenti, contratti, documentazione tecnica e illustrazioni WebP. Screenshot, URL di database attivi, dati di prova locali e file di build rimangono in percorsi esclusi da Git. Nessun contenuto personale di Notion è stato importato.
