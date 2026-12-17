# THE PLAN · Sprint 07.9

Audit del repository e dell’ambiente Windows · 16 dicembre 2026 · `NotOnlyRaff/The-Plans`

## A. Executive Summary

L’audit è partito da `dev` a `ad963f7`, allineato al branch remoto, con working tree pulita, sei worktree registrate, nove branch locali e zero stash. Lo Sprint 07 era già integrato. Le PR [#5](https://github.com/NotOnlyRaff/The-Plans/pull/5) e [#6](https://github.com/NotOnlyRaff/The-Plans/pull/6) risultano unite a `dev` anche su GitHub.

Sono state rimosse cinque worktree integrate, sei branch locali conclusi, le dipendenze delle worktree dismesse e le build e cache Vite individuate nel checkout principale. La build è stata rigenerata e il checkout principale su `dev` rimane l’unica worktree. Il codice, i contratti, le migrazioni e il lockfile corrispondono al checkpoint iniziale. Il commit di consegna contiene soltanto la documentazione dello Sprint 07.9 ed è locale.

Il problema principale è preesistente. `demo:start` si ferma su un database dimostrativo vuoto perché il controllo dell’identità richiede il marker demo prima che la preparazione possa crearlo. In un ambiente sintetico separato, la preparazione canonica ha consentito al launcher di arrivare a `/ready`, con navigazione e sei mondi caricati in Chrome. PostgreSQL personale, `.env`, backup e tutte le risorse Docker preesistenti sono stati preservati.

## B. Elementi eliminati

`<progetto>` è `~/Documents/Project/ThePlan` e `<codex>` è `~/.codex/worktrees`, con `~` risolto a `%USERPROFILE%`. I conteggi delle worktree raggruppano checkout e artefatti locali e sono quelli dell’inventario immediatamente precedente alle rimozioni. I reparse point sono riportati a parte e le loro destinazioni sono rimaste escluse dalla scansione e dalla cancellazione.

| Percorso | Tipologia | Dimensione logica | Motivazione | Recuperabilità |
| --- | --- | ---: | --- | --- |
| `<progetto>/The-Plans-infra` | Worktree, build, dipendenze e `.local/` vuota | 277.323.193 B · 18.122 file · 747 link | Integrazione PR #5 e controlli locali superati | SHA in `dev`, dipendenze dal lockfile, build rigenerabile |
| `<progetto>/The-Plans-mind` | Worktree, build e dipendenze | 278.446.592 B · 18.192 file · 747 link | Integrazione PR #6 e controlli locali superati | SHA in `dev`, dipendenze dal lockfile, build rigenerabile |
| `<codex>/jarvis-agency/The-Plans` | Worktree, build e dipendenze | 208.731.254 B · 13.223 file · 725 link | Integrazione Sprint 05.7 | SHA in `dev`, dipendenze dal lockfile, build rigenerabile |
| `<codex>/jarvis-mind-experience/The-Plans` | Worktree, build e dipendenze | 212.786.891 B · 13.228 file · 725 link | Integrazione Sprint 05.7 | SHA in `dev`, dipendenze dal lockfile, build rigenerabile |
| `<codex>/strategic-life-planner/The-Plans` | Worktree, build e dipendenze | 214.186.378 B · 13.301 file · 725 link | Integrazione Sprint 06.0 | SHA in `dev`, dipendenze dal lockfile, build rigenerabile |
| `.git/worktrees/{The-Plans-infra,The-Plans-mind,The-Plans,The-Plans1,The-Plans2}` | Registrazioni locali Git | Gestite da Git | Rimosse da `git worktree remove` insieme alle worktree | Ricreabili con `git worktree add` |
| `.git/refs/heads` e reflog associati, limitatamente ai sei riferimenti della sezione C | Riferimenti locali Git | Gestiti da Git | Branch conclusi e integrati | Riferimenti ricreabili dagli SHA della sezione C |
| `The-Plans/apps/api/dist/` | Build TypeScript precedente | 1.856.589 B · 189 file | Verifica di una build da zero | Ricreata da `pnpm build` |
| `The-Plans/apps/web/dist/` | Build Vite precedente | 6.033.107 B · 161 file | Verifica di una build da zero | Ricreata da `pnpm build` |
| `The-Plans/apps/api/node_modules/.vite/` | Cache Vitest | 3.965 B · 1 file | Risultati locali rigenerabili | Ricreabile eseguendo i test |
| `The-Plans/apps/web/node_modules/.vite/` | Cache Vite/Vitest | 11.785.062 B · 52 file | Prebundle e risultati locali rigenerabili | Ricreabile con Vite e Vitest |
| `The-Plans/apps/{api,web}/node_modules/.vite-temp/` | Due directory di cache vuote | 0 B · 0 file | Directory temporanee | Ricreabili da Vite |

Nelle cinque worktree secondarie, le categorie generate erano `node_modules/`, `apps/api/node_modules/`, `apps/web/node_modules/`, `apps/api/dist/` e `apps/web/dist/`. I link sono stati scollegati prima di rimuovere le directory generate. Git ha rimosso le worktree con `git worktree remove`, senza `--force`. Il controllo `git worktree prune --dry-run --verbose` non ha trovato registrazioni residue.

Fuori dal repository sono state rimosse anche le copie sintetiche create per questo incarico, `sprint079/shadow/` (65.304.564 B, 909 file e 3 junction), `sprint079/install-check/` (292.106.530 B, 17.918 file e 747 link) e `sprint079/checkpoint.tar` (15.206.400 B). Sono ricreabili dal commit `ad963f7`, dai seed e dal lockfile. Questi elementi sono esclusi dalle misure dei checkout della sezione D.

## C. Worktree e branch

| Nome | SHA iniziale | Integrato in `dev` | Azione | Motivazione |
| --- | --- | --- | --- | --- |
| `dev` · `The-Plans` | `ad963f70caf5bd05cab368f954b62ec9fcee16cc` | Sì | Preservato, commit locale di consegna | Checkout principale e branch di sviluppo |
| `main` | `5fa866c09747410fe17b1ff1ca44f6d91b5de7aa` | Sì | Preservato | Branch principale, un commit dietro `origin/main` |
| `backup/pre-05.7-dev-branch` | `6a2470d2133d21678618d8eea2934346efb428a8` | Sì | Preservato | Backup Git esplicito |
| `fix/infrastructure-reliability` | `10d5286a9d7792a89c6816790a7c03027c114de5` | Sì | Worktree e branch locale rimossi | PR #5, merge `72e9f7d` |
| `feature/world-mind` | `3f53c75b326f36000afec848069df08672621100` | Sì | Worktree e branch locale rimossi | PR #6, merge `12663f9` |
| `feature/jarvis-agency` | `296651a601f1b1b176103c3f45e492c0697460c3` | Sì | Worktree e branch locale rimossi | Merge `9cc41c0` |
| `feature/jarvis-mind-experience` | `402a06d3e6d7659d1533a781fae00b120940909a` | Sì | Worktree e branch locale rimossi | Merge `fdfd418` |
| `feature/strategic-life-planner` | `3544f6660309cacc699ecea68aa5ad2dbb7b6d14` | Sì | Worktree e branch locale rimossi | Merge `8c1e4c2` |
| `docs/sprint-07-closure` | `5515ce349f701b35f15fc472ad95ccaa06c7a43a` | Sì | Branch locale rimosso con `git branch -d` | PR [#8](https://github.com/NotOnlyRaff/The-Plans/pull/8), senza worktree associata |

Per ciascuna worktree secondaria sono stati verificati percorso assoluto, Git comune, branch, tip, reflog di `HEAD`, stato con tutti gli untracked e lista degli ignorati. I tip e tutte le voci di `HEAD` presenti nei reflog erano raggiungibili da `dev`. Gli ignorati erano esclusivamente gli artefatti della sezione B. Non risultavano processi collegati ai percorsi secondari o chat Codex attive associate. I dieci branch pubblicati corrispondevano ai riferimenti locali `origin/*` prima e dopo l’audit. Soltanto `origin/main` aveva un commit esclusivo rispetto a `dev`, `182ad17`, che aggiunge il documento di continuità originario. I tre tag sono stati preservati. `git fsck --connectivity-only --no-dangling` è terminato con esito positivo.

## D. Spazio recuperato

| Misura | Iniziale | Finale |
| --- | ---: | ---: |
| Checkout nel perimetro, byte logici | 6 · 2.040.827.124 B · 1.946,28 MiB | 1 · 855.064.610 B · 815,45 MiB |
| Checkout principale `The-Plans` | 849.351.990 B | 855.064.610 B |
| `.local/` del checkout principale | 547.883.086 B | 547.883.086 B |
| `node_modules/` in radice | 259.301.746 B | 259.301.746 B |
| `apps/` compresi build e nodi locali | 33.015.428 B | 38.978.360 B |
| `.git/` | 8.180.977 B | 7.910.869 B |
| `docs/` | 565.090 B | 584.249 B |
| `packages/` · `infra/` · `tools/` | 127.405 · 21.335 · 42.116 B | 127.405 · 21.335 · 42.116 B |

La fotografia finale del repository è stata scattata dopo la ricompilazione, con il rapporto in stesura e prima del commit documentale. Le build API e Web ricreate occupavano rispettivamente 1.856.589 B e 6.033.107 B. Le cache attive Vite/Vitest sono state ricreate dai collaudi. La riduzione logica del perimetro, al netto della nuova build e delle cache, era di 1.185.762.514 B.

Le worktree rimosse valevano 1.191.474.308 B logici nell’inventario pre-rimozione. Il totale conteggia 1.100.819.553 B in file con più hard link. Un file di pnpm campionato in ciascun checkout aveva dieci link NTFS prima della pulizia. Gli artefatti cancellati nel checkout principale valevano 19.678.723 B lordi al momento dell’operazione, dopo i collaudi iniziali e prima della ricompilazione.

Lo spazio disponibile osservato su `C:` è salito di **127.537.152 B** durante la rimozione delle worktree e di **20.615.168 B** durante la pulizia del checkout principale. La somma dei due intervalli è **148.152.320 B (141,29 MiB)**, misurati prima di ricreare build e cache. Sono variazioni del volume durante le operazioni, soggette alle altre scritture sulla macchina. La somma delle dimensioni logiche dei file rimossi non rappresenta i blocchi effettivamente liberati dagli hard link. Il volume aveva 264.032.333.824 B disponibili all’inventario iniziale e 264.614.068.224 B alla fotografia finale del repository. Questa differenza comprende attività esterne al repository e file temporanei di collaudo.

## E. Risultati dei test

| Test | Prima | Dopo | Esito e note |
| --- | --- | --- | --- |
| Ambiente e dipendenze | Node `24.22.3`, pnpm `11.25.0`, 30 dipendenze dirette elencate nei 4 workspace | Stesse versioni e `pnpm-lock.yaml` identico a `node_modules/.pnpm/lock.yaml` | `pnpm -r list --depth 0` riuscito dall’host. Il primo tentativo nella sandbox falliva sull’indice SQLite del suo store. La shell ordinaria espone Node `26.14.0` e il wrapper globale pnpm `12.26.0`. L’audit ha selezionato i runtime richiesti già installati. |
| Installazione riproducibile isolata | Lockfile e dipendenze presenti | Superata, 292 pacchetti riusati e zero download | `pnpm install --frozen-lockfile --offline --ignore-scripts` in una copia temporanea. SHA-256 del lockfile identico prima e dopo. |
| `pnpm doctor` integrato in pnpm | Superato dall’host con un avviso | Superato dall’host con lo stesso avviso | La directory dei bin globali di pnpm è fuori da `PATH`. Il binario pnpm riporta il proprio Node incorporato `26.0.0`. La sandbox impediva le prove di cache, rete e installazione del comando. |
| Diagnostica di THE PLAN (`pnpm run doctor`) | Configurazione sintetica, journal valido, rifiuto atteso su porta senza DB | Stesso rifiuto atteso su `55731` | Usato `.env` sintetico nella copia isolata. La prima esecuzione via pnpm voleva riconciliare il workspace della copia. Il tentativo finale ha usato il controllo dipendenze in modalità avviso. `doctor demo` ha poi confermato API 200 e schema demo allineato. |
| `pnpm lint` e `pnpm typecheck` | Superati | Superati | Typecheck di Web, API e contratti. |
| Test unitari Web | 175/175 · 22 file | 175/175 · 22 file | Baseline Sprint 07 confermata, zero test saltati. |
| API Windows, incluse integrazioni PostgreSQL e DPAPI | 258/258 · 49 file | 258/258 · 49 file | Baseline Sprint 07 confermata, zero test saltati. Impostate le nove variabili di test PostgreSQL previste dalla CI, con copertura di tutti i mondi. |
| `pnpm build` | Superato | Superato con lo stesso avviso | Avviso Vite preesistente sopra 500 kB. `index` 571,17 kB e `Body3D` 669,44 kB, minificati in entrambe le build. |
| `pnpm check:infra` | 23/23 API + 7/7 Web | 23/23 API + 7/7 Web | Comprende Migration Guard, salute, identità d’ambiente e resilienza. |
| Migrazione da zero su `audit` e `pnpm verify:migrations` | 29/29, `0028_world_break`, percorsi A–M superati | 29/29 e percorsi A–M superati | Aggiornamento incrementale, dati sintetici preservati, idempotenza e permessi storici. |
| Launcher demo con database vuoto | Errore di identità riprodotto | La preparazione canonica consente il collaudo | Il difetto precede la pulizia. La fase `prepare` usa il guard demo, scrive il marker e applica le migrazioni nella copia sintetica. Nessun cambiamento applicativo. |
| Smoke applicativo, navigazione e Command Center | API e Web pronti su demo preparata. Command Center aperto. Il primo harness Chrome in sandbox non partiva. Nella prova host il controllo di navigazione restituiva un nodo DOM non serializzabile | Chrome superato su Home, stato, strategia, Task Matrix, calendario, ritorno a Home e dock del Command Center | Corretto soltanto il predicato del test temporaneo, che ora restituisce un booleano. `/health`, `/ready`, identità ambiente e proxy HTTP verificati. |
| Caricamento Personal Worlds | Integrati a `ad963f7` | 6/6 in Chrome | THE BODY, THE ACADEMY, THE BRIEFCASE, THE CYPHER, THE MIND e THE BREAK. I moduli caricati superano lo smoke dei portali. |
| JARVIS con simulatore | Dieci endpoint rispondono 200 su Demo | Dieci endpoint rispondono 200 su Demo | Conversazioni, stato, catalogo strumenti, permessi, proposte, briefing, sintesi settimanale, situazioni, consumi e memoria. Le suite API coprono anche stream, contesto, azioni, conferme e permessi con il simulatore. |
| Scenari browser del repository | Eseguiti a fine intervento | 15/21 superati, 1 bloccato dai prerequisiti, 5 ancora in errore dopo le ripetizioni | Risultati dettagliati sotto. |

I collaudi PostgreSQL hanno usato cluster locali PostgreSQL 18.3 su `127.0.0.1`, porta `55719` prima e `55720` dopo per Vitest e migrazioni. I browser hanno usato una copia dei file tracciati, un `.env` sintetico e porte dedicate. Il Demo Universe su `55729` conteneva soltanto i seed del repository. Per gli scenari browser con scritture è stato usato un altro cluster, `55739`, con database `audit` e `audit_break`; i test storici di THE BREAK richiedono API `3032` e Web `5202`. Verifiche senza provider AI reali, account, allegati o credenziali personali. Prove hardware MIDI e microfono fisico, Safari e test AI live restano fuori dal collaudo.

**Scenari Chrome del repository superati.** `academy-world`, `body-world`, `break-world`, `briefcase-world`, `context-navigation`, `data-integrity`, `jarvis-strategic`, `mind-world`, `mission-experience`, `mission-priority`, `mission-projections`, `mission-stability`, `strategic-life`, `temporal-command` e `temporal-visual`. Briefcase è passato usando `audit_briefcase`, il nome richiesto dal test. JARVIS Strategic e Data Integrity sono passati al secondo tentativo su una copia pulita, con Canvas e timeout CDP esteso per il collaudo. Il primo tentativo si fermava rispettivamente su una cattura e sull’attesa del salvataggio della frequenza.

| Scenario residuo | Esito e diagnosi |
| --- | --- |
| `cypher-world` | `MODULE_NOT_FOUND` per `playwright`, prerequisito esterno del test. Le suite API e lo smoke mirato del portale THE CYPHER sono passati. |
| `holographic-command-center` | In due copie, fallisce l’asserzione storica sulla stringa «Nessun dato» nell’anteprima. Lo smoke corrente verifica apertura, dock e navigazione. |
| `holographic-workspace` | Prima esecuzione ferma sul recupero di `priorities` a 1024×700. Nella copia pulita si ferma prima, sulla riapertura del centro. Il comportamento di dettaglio resta da verificare. |
| `mission-properties` | In due copie, il test tenta di fare clic su `.architect-time-saved button`, assente in quel punto del flusso. Test mirati API e Web superati. |
| `expanding-energy-spheres` | Fallisce la misura della larghezza durante l’animazione. Riprodotto su copia pulita anche senza API collegata. |
| `living-universe` | Il campione di 30 secondi non osserva due testi distinti nella fase di lettura. Riprodotto su copia pulita senza API collegata. I test unitari del ciclo dei principi sono passati. |

I cinque esiti residui si manifestano anche partendo dall’archivio di `ad963f7`, con un’installazione indipendente dal checkout ripulito. I due esiti del test `holographic-workspace` differiscono per punto di arresto. Le ripetizioni escludono una dipendenza dagli artefatti delle worktree dismesse, mentre le cause di dettaglio restano da isolare.

## F. Elementi conservati per sicurezza

- `.env`, gli altri file locali di configurazione, gli URL e i materiali di sessione in `.local/`, gli allegati e le sottocartelle Demo o personali. Verifica basata su metadati dei file e stato Git. I dati sono rimasti esclusi dal collaudo.
- Backup in `.local/`, cluster PostgreSQL storici `pg-*` e directory di aggiornamento `temporal-upgrade-*`, screenshot, script e log delle vecchie sessioni. Pur essendo ignorati, possono contenere evidenza di test, configurazioni o dati e il mandato protegge tutti i database preesistenti. Le directory nascoste `ThePlan/.local`, `ThePlan/.vscode` e `ThePlan/AppData` contenevano soltanto una struttura di directory vuote, conservata perché lo scopo non era accertato.
- Dipendenze attive del checkout principale e store pnpm condiviso. Tutti i file tracciati del progetto sono recuperabili da Git. Nessun branch remoto e nessuno stash è stato rimosso.
- PostgreSQL nativo `postgresql-x64-18` in ascolto su `5432`. Le verifiche si sono limitate ai metadati del processo e delle porte. Nessun comando di diagnostica o collaudo si è connesso a questa porta.
- Docker Desktop `29.4.3`, Compose `v5.1.3`, contesto `desktop-linux`. Ispezionati 13 container del progetto, tutti arrestati, l’immagine `postgres:17-bookworm` e 13 volumi montati (6 nominati e 7 anonimi). I mapping previsti sono `5433` per il container personale e `5434` per il Demo. `5435` è la porta configurata per il collaudo live, per il quale non è stato rilevato un container. Le risorse audit storiche usano `5546`–`5552`, `55673`–`55675` e un mapping casuale ora inattivo. Il container storico `the-plan-sprint06-final-audit` era uscito con codice 137. Nessuna risorsa individuata puntava alle cinque worktree dismesse. Tre progetti Compose audit si riferiscono a checkout separati fuori da `<progetto>`. Tutte queste risorse sono state preservate. I cluster sintetici avviati dall’audit sono stati arrestati e i loro file sono rimasti nell’area temporanea del sistema.

## G. Debito tecnico

| Priorità | Evidenza | Raccomandazione |
| --- | --- | --- |
| 🔴 Critica | Zero blocchi nelle suite canoniche e nello smoke su demo preparata. | Nessun intervento bloccante individuato per sviluppare con un ambiente sintetico già preparato. |
| 🟠 Alta | Un database demo vuoto viene classificato come personale durante `ensurePostgreSqlReady`. Il controllo avviene prima di chiamare `prepare`. | Correggere il bootstrap di una nuova Demo Universe con una prova che conservi il rifiuto di un database personale o già popolato. Riesaminare il ramo live, che condivide l’orchestrazione, con un incarico separato. |
| 🟠 Alta | Con pnpm `11.25.0`, `pnpm doctor` avvia il comando del package manager. La diagnostica applicativa descritta nel README e in `docs/INFRASTRUCTURE.md` è lo script `doctor` del workspace. | Documentare `pnpm run doctor` per THE PLAN e la selezione delle versioni richieste sulla macchina Windows. |
| 🟠 Alta | Lo script browser di THE CYPHER richiede `playwright`, che non è nelle dipendenze del workspace. THE BREAK impone anche API `3032`, Web `5202` e nome `audit_break`. | Rendere ripetibile il collaudo browser con dipendenze e porte esplicite e isolate, senza affidarlo a installazioni implicite. |
| 🟠 Alta | Gli scenari olografici si fermano dopo un ridimensionamento o durante la riapertura. Le prove storiche su testo, animazione e selettori dell’Architect hanno aspettative da ricontrollare. | Stabilizzare le prove browser del Command Center prima di usarle come base per la personalizzazione. Aggiornare le altre asserzioni storiche solo dopo avere verificato il comportamento atteso. |
| 🟡 Media | Il guard dei test controlla loopback e nome `audit*`. La sola combinazione di host e nome non identifica il cluster fisico. Il verificatore delle migrazioni esclude tre porte note e usa nomi `audit_mig_*` fissi. | Consolidare un launcher di test che ammetta solo cluster dedicati e indirizzi approvati per quella sessione. Aggiungere una prova di rifiuto della porta personale anche quando il nome richiesto inizia con `audit`. |
| 🟡 Media | I chunk `index` e `Body3D` superano l’avviso di 500 kB del bundler. | Misurare il costo di caricamento e rivedere il confine dei chunk dopo aver individuato le dipendenze maggiori. |
| 🟡 Media | Override `react-hooks/exhaustive-deps` in `PageEditor.tsx`, `Analysis.tsx` e `HolographicCenter.tsx`, con dipendenze intenzionalmente parziali. Nei test esistono deroghe mirate per risposte eterogenee. | Documentare gli invarianti dei tre componenti e riesaminare questi punti durante il consolidamento dell’interfaccia. |
| 🟡 Media | `*.sql` ignora anche fixture SQL nuove fuori da `apps/api/drizzle/`. Mancano regole per `test-results/`, `playwright-report/` e le directory locali `tools/anatomy/stl/` e `tools/anatomy/out/`. | Restringere il pattern SQL salvaguardando dump e migrazioni. Aggiungere regole per le directory generate quando viene consolidato il relativo flusso. |
| 🟢 Bassa | Zero gruppi di duplicati esatti tra gli 800 file tracciati iniziali. I typecheck aggiuntivi con `--noUnusedLocals --noUnusedParameters` sono passati in tutti e tre i package TypeScript. `tools/anatomy` e `tools/break` sono pipeline offline con output canonici tracciati. | Verificare periodicamente gli export non raggiungibili partendo dagli entry point, tenendo conto dei manifest caricati con `import.meta.glob`. Documentare i prerequisiti dei tool offline vicino ai rispettivi comandi. |

L’analisi statica non ha prodotto candidati documentati da rimuovere fra codice, import, dipendenze dichiarate o configurazioni. L’inventario dei moduli senza importatori statici ha identificato l’entry point Web, lo schema referenziato da Drizzle, i manifest caricati per glob e due file Vitest. Le configurazioni dei package estendono la base TypeScript e aggiungono scopi distinti. I tool offline e i test browser storici hanno diversi prerequisiti.

## H. Stato di preparazione allo Sprint 08

**READY WITH WARNINGS.** I test Web, API e infrastruttura e la build da zero riproducono il checkpoint Sprint 07. Il percorso di sviluppo isolato è utilizzabile su `dev`, con tutti e sei i mondi e i servizi principali di JARVIS verificati. Restano aperti il bootstrap della demo vuota, la riproducibilità di alcuni test browser e le verifiche di dettaglio sul layout. Prima di pianificare collaudi dello Sprint 08 che richiedano un avvio demo da zero, trattare il bootstrap come prerequisito operativo.

`AI_CONTEXT.md` è stato consolidato alla versione `1.7.1` nell’intestazione e nello stato corrente. `docs/STATUS.md` rimanda a questo audit. Il checkpoint del codice resta `ad963f7`. Il commit documentale, successore locale di quel checkpoint, è identificabile con `git log -1 --oneline` in `dev`. Lo Sprint 08 richiede ancora l’incarico esplicito del proprietario.
