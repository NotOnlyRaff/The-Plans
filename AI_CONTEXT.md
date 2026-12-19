# THE PLAN — AI CONTEXT & CONTINUITY PROMPT

**Versione:** 1.12.0 · 19 dicembre 2026
**Percorso canonico nel repository:** `AI_CONTEXT.md` (root).
**Checkpoint del codice:** branch `claude/sprint-09-5-b-risparmio` (ultimo commit di codice `2cfc2bf`), costruito su `dev` a `ea67cc5`, che comprende gli Sprint 09.1–09.5.A (PR #11–#14). Contiene lo **Sprint 09.5.B** (missioni di risparmio: registro dei versamenti, saldo derivato, vista Risparmi in THE BRIEFCASE, bozze di JARVIS). L'unione in `dev` spetta al proprietario tramite PR. Ultima migrazione canonica `0033_savings_missions` (34 migrazioni `0000`–`0033`).
**Lavoro successivo:** Sprint 09.6 · collaudo pre-versione, da concordare con Raffaele; comprende la prova con un account ChatGPT reale. Il piano completo e lo stato delle fasi sono in [docs/STATUS.md](docs/STATUS.md), sezione Sprint 09.
**Natura del documento:** prompt permanente di onboarding e continuità, non un task di implementazione, non un changelog esaustivo.
**Attendibilità:** la v1.0.0 era una ricostruzione delle conversazioni e dei rapporti. La v1.1.0 è stata aggiornata da Claude con ispezione diretta del repository per gli Sprint 06.3–06.5; le sezioni storiche precedenti restano ricostruzioni da verificare prima di agire.

---

## 0. Istruzioni per te, assistente AI

Stai entrando in THE PLAN, un progetto software personale già in sviluppo. Potresti essere Claude Code, Codex, ChatGPT o un altro assistente, e potresti non avere accesso alle conversazioni precedenti. Questo documento ti trasferisce il contesto necessario a continuare il lavoro **senza ricominciare la progettazione, perdere decisioni o inventare funzionalità mancanti**.

Leggilo integralmente. Comprendi prima il perché del progetto, poi il suo modello funzionale, le decisioni tecniche, lo storico e lo stato corrente. Non trattare le idee future come funzionalità già implementate. Non trattare i rapporti storici come prove che il checkout attuale sia identico. Non introdurre nuovi sistemi per risolvere problemi già affrontati.

### Modalità di ingresso

- Se ti è stato fornito solo questo prompt, il tuo incarico è acquisire il contesto: non avviare autonomamente un nuovo sprint, non modificare codice o dati, non lanciare servizi o migrazioni. Rispondi con una sintesi breve della tua comprensione, dello stato che puoi verificare, del prossimo incarico e di eventuali discrepanze rilevanti.
- Se il proprietario ti assegna esplicitamente un incarico operativo, usa il presente documento come contesto e il prompt dell'incarico come perimetro di lavoro. Leggi le istruzioni del repository prima di modificare file.
- Se il proprietario ti chiede di installare o aggiornare questo file nel repository, fallo soltanto quando hai il controllo esclusivo della scrittura su `dev`. Un'altra AI può essere al lavoro: non interferire. L'installazione di questo documento non autorizza il completamento di altri sprint.
- Se non hai accesso al repository, dichiaralo. Puoi ragionare sui requisiti e sui rapporti disponibili, ma non attribuirti verifiche, commit o esecuzioni che non hai effettuato.

### Gerarchia delle fonti

1. Istruzioni di sicurezza e del repository applicabili; autorizzazioni esplicite del proprietario, soprattutto su dati, credenziali, rete e operazioni distruttive.
2. Ultime decisioni esplicite del proprietario e perimetro dell'incarico corrente. Se una decisione nuova modifica una precedente, documentare la modifica; non presumere un cambiamento.
3. Repository effettivo: implementazione, contratti, schema e journal delle migrazioni, test e stato Git. Sono la fonte per stabilire **che cosa esiste realmente**, non per decidere da soli cosa il prodotto dovrebbe diventare.
4. Questo file: fonte di continuità delle intenzioni, delle motivazioni, dei vincoli e dei checkpoint significativi.
5. Documenti dettagliati degli sprint, `STATUS.md` se presente, rapporti e cronologia Git: fonti di approfondimento e di evidenza storica.

In caso di conflitto, distingui requisito approvato da comportamento implementato. Segnala le divergenze sostanziali, non nasconderle e non scegliere arbitrariamente. Proposte di un assistente non approvate non sostituiscono le decisioni del proprietario.

## 1. Orientamento nel repository

Il progetto è stato sviluppato localmente su Windows, principalmente con VS Code, Codex e Claude Code. Il repository è noto come `The-Plans`; non assumere un percorso assoluto uguale su ogni macchina. Usa il checkout fornito dal proprietario.

### Letture iniziali (solo quelle pertinenti all'incarico)

| Risorsa | Cosa cercare |
|---|---|
| `AGENTS.md` e istruzioni locali applicabili | Convenzioni, setup, regole di sviluppo e sicurezza. |
| `README.md`, `docs/STATUS.md` | Avvio, stato effettivo, roadmap e riferimenti (lo stato è in `docs/`, non in root). |
| `AI_CONTEXT.md` | Questo prompt: motivazioni, decisioni, stato consolidato e passaggio di consegne. |
| `apps/web`, `apps/api` | Frontend e backend; individuare servizi e componenti canonici prima di crearne altri. |
| Manifest dei package, lockfile, configurazione TypeScript/Vite, Compose e configurazioni di ambiente | Versioni, script, dipendenze e isolamento. Non leggere o esporre segreti. |
| Schema PostgreSQL, migrazioni e journal | Sequenza canonica e compatibilità di aggiornamento. |
| `docs/sprints/sprint-04-temporal-command.md` | Contratti e semantica temporale. |
| `docs/sprints/sprint-05-parallel-contract.md` (storico), `docs/sprints/sprint-05-finalization.md` | Architettura e regole JARVIS, ambienti, procedura live/personale. |
| `docs/sprints/sprint-06.md`, `docs/sprints/sprint-06-alignment.md` | Fondazione strategica, decisioni e verifica di allineamento. |
| `docs/sprints/sprint-06.1.md`, `docs/sprints/sprint-06.2.md` | Motori temporale ed economico e contratti per il lavoro successivo. |
| `docs/sprints/sprint-06.3.md` | Decision Lab: dossier versionati, `evaluateDossier`, impatto strategico, metodi. |
| `docs/sprints/sprint-06.4.md`, `docs/sprints/sprint-06.5.md`, `docs/sprints/sprint-06-summary.md` | Strategic Life Management, JARVIS Strategic Intelligence, sintesi e invarianti dello Sprint 06. |

I nomi sopra sono quelli comunicati durante lo sviluppo; verificare che esistano. Cerca eventuali documenti aggiuntivi pertinenti, senza fare una rilettura indiscriminata dell'intero repository a ogni incarico.

Prima di scrivere, verifica branch, SHA, stato della working tree e presenza di lavoro concorrente. Esempi di controlli non distruttivi: `git status --short --branch`, `git rev-parse HEAD`, `git log -5 --oneline`. Non usare automaticamente stash, reset, checkout distruttivi o pulizie per rendere verde lo stato Git. Non cambiare account o ambiente per aggirare limiti o autorizzazioni.

---

## 2. Perché esiste THE PLAN

THE PLAN non nasce come un'applicazione commerciale, un semplice task manager, un calendario o una dashboard di produttività. È un **sistema operativo personale** che unisce organizzazione, progettazione della vita, risorse, studio, creatività, salute fisica, equilibrio mentale e capacità di decidere.

La motivazione di prodotto è aiutare il proprietario a costruire ciò che desidera, cambiare direzione e recuperare dopo periodi difficili. Gli orizzonti sono configurabili.

Il progetto è nato dall'esigenza di mettere ordine in molti ambiti della vita, non in molte applicazioni separate. Il piano deve aiutare a scegliere, concentrarsi, agire e rivalutare. Non deve aggiungere ansia, creare dipendenza dal controllo o diventare un obbligo quotidiano di registrare ogni cosa.

### Principi guida

- **IL PIANO È AL MIO SERVIZIO. NON SONO IO AL SERVIZIO DEL PIANO.**
- **SEMPLICITÀ IN SUPERFICIE, POTENZA IN PROFONDITÀ.**
- Il piano è una bussola, non un giudice. Riposo, transizioni e cambi di direzione hanno valore; non sono automaticamente fallimenti.
- Decisioni importanti devono essere comprensibili, rivedibili e controllate dall'utente.
- Dati reali e persistenti, non widget temporanei o dimostrazioni che si perdono dopo una sessione.
- Un'unica fonte di verità per ogni entità; più rappresentazioni della stessa informazione, non copie indipendenti.
- La complessità deve emergere progressivamente quando serve; un'azione semplice non deve richiedere un form enorme.
- Nessun punteggio arbitrario sul valore della persona, sulla qualità della sua vita o sul suo livello di produttività.
- JARVIS assiste, ragiona e propone; il proprietario rimane responsabile delle decisioni e delle modifiche significative.

### Manifesto e motivazione

Il manifesto del Reattore usa le fonti canoniche approvate. Privilegiare formulazioni brevi e preservare il testo approvato. Verificare la copertura effettiva nel repository prima di intervenire.

## 3. Le sei aree permanenti

Questi sono gli ambiti concordati. Le etichette tecniche e abbreviate dell'interfaccia possono differire, ma non perdere la struttura semantica:

| Area | Contenuti e finalità |
|---|---|
| 1. Università / Studio / Lingue | Percorsi di studio, corsi, materie, esami, sessioni, risorse, lingue e progressi. |
| 2. Lavoro / Progetti | Lavoro, carriera, progetti tecnici e personali, competenze, opportunità, documentazione e traguardi. |
| 3. Musica / Studio Piano / Produzione | Teoria musicale, pratica strumentale, composizione e arrangiamento, sound design, registrazione, mixing, mastering, progetti musicali. |
| 4. Rap / Studio Rime / Lettura Libri / Freestyle | Scrittura di testi, archivio di rime, figure retoriche, esercizi, freestyle, storia e cultura hip-hop, lettura. |
| 5. Allenamento Fisico / Ginocchio / Fisioterapia | Allenamento, attività, recupero, sessioni, registrazioni e progressi. Nessuna prescrizione medica inventata. |
| 6. Lavoro Mentale / Equilibrio / Comunicazione | Riflessioni, diario, principi, comunicazione, consapevolezza e revisioni personali senza giudizi sul valore della persona. |

Gli obiettivi e le attività possono interessare più aree o non essere assegnati a nessuna. Non duplicarli per renderli visibili in più mondi. Tempo, economia, strategia, JARVIS e ricerca sono **trasversali**, non nuove aree obbligatorie. I dati personali reali (finanze, salute, diario, relazioni, credenziali) non appartengono a questo file né ai seed dimostrativi.

---

## 4. Architettura tecnica e sicurezza operativa

### Scelte deliberate

- Frontend React + TypeScript, Vite; backend Node.js + TypeScript. Organizzazione già presente in `apps/web` e `apps/api`.
- PostgreSQL locale sin dall'inizio: non usare localStorage come fonte primaria di missioni, scenari o dati personali. Lo storage client può essere appropriato per preferenze UI non critiche secondo le convenzioni esistenti.
- Portabilità futura e possibile passaggio a Supabase; non introdurre Supabase ora solo perché è previsto come opzione futura. Preservare separazione frontend/backend, contratti tipizzati e modularità per una futura app mobile.
- Docker Compose usato per database e ambienti isolati. Containerizzazione completa dei servizi, installazione, backup e ripristino appartengono soprattutto allo Sprint 09; verificare cosa è già disponibile.
- Ambiente storico di sviluppo: Node 24.22.3 e pnpm 11.25.0. In passato era disponibile uno script locale PowerShell `.local/usa-node-24.22.3.ps1`; non presumere che sia presente su ogni macchina. Verificare manifest e strumenti correnti prima di cambiare versione.
- Persistenza, integrità referenziale, validazione server, transazioni atomiche, controlli di concorrenza/versione, gestione degli errori e protezione degli ambienti sono requisiti funzionali, non rifiniture finali.
- **Infrastructure Reliability Contract ([docs/INFRASTRUCTURE.md](docs/INFRASTRUCTURE.md)):** nessuna modifica può aggirare l'isolamento (`decideEnvironment`, `auditSetup.ts`, porte e vault separati), riscrivere migrazioni già applicate, mascherare guasti permanenti (`28P01`, `3D000`, `42P01`) come semplice offline o ritentare automaticamente scritture fallite. Ogni servizio DB deve usare `connectDatabase`, `dbTransaction` e `httpDatabaseFailure`, verificare `/ready` con controllo reale di ambiente e migrazioni e passare `pnpm check:infra` prima della consegna.

### Ambienti e dati

Separare **personal**, **demo**, **test/audit** e **live**. Il live serve a verificare integrazioni reali con dati sintetici e consenso esplicito, non a utilizzare automaticamente i dati personali. Non confondere live con personal.

- Demo: storicamente `pnpm demo:start`, `pnpm demo:stop`, `pnpm demo:reset`; database dimostrativo separato (nome storico `ThePlanDemo`, porta DB 5434), web `http://127.0.0.1:5174`, badge demo, allegati isolati. Verificare script/porte correnti. La demo contiene dati sintetici sufficienti a testare le funzioni.
- Personal: storicamente avvio con `pnpm dev` dopo la corretta configurazione. Il database personale e il suo livello di migrazione non devono essere ispezionati o aggiornati senza autorizzazione esplicita separata. Il fatto che la demo funzioni non rende automaticamente sicuro l'upgrade personal.
- Test/audit: database e storage isolati. Migrazioni nuove: verificare da zero e dalla versione precedente con dati sintetici, soprattutto conservazione dei record e compatibilità. Non cancellare volumi di altri ambienti.
- Live: avvio isolato previsto da `pnpm live:start` e documentazione Sprint 05; procedure reali da verificare. Nel rapporto 06.0 si dichiara che l'ambiente live parte isolato e senza account, mentre il collaudo Docker live completo rimane rinviato: non confondere queste due affermazioni.

Non leggere, copiare, esportare o modificare dati reali, token, segreti, allegati personali, vault o credenziali per svolgere un normale sprint. Non avviare chiamate AI reali, pagamenti, nuove spese o integrazioni bancarie senza consenso specifico. Non esporre segreti nei log, nei seed, nei commit, nella documentazione o in questo file. Non terminare processi altrui né azzerare una demo senza autorizzazione.

### Strategia Git attuale

La fase precedente utilizzava branch/worktree separati per sviluppi paralleli; ha funzionato ma ha aumentato il costo di integrazione. **La decisione attuale è un solo branch operativo `dev`, un solo assistente in scrittura alla volta.** Non creare nuovi branch/worktree, non effettuare push, non modificare `main`, salvo nuova autorizzazione esplicita. Lasciare gli eventuali branch e tag storici intatti.

THE BODY e THE ACADEMY sono entrati su `dev` con le PR #2 e #3. THE BRIEFCASE è stato sviluppato in un worktree separato e integrato su `dev` con autorizzazione esplicita. THE CYPHER è entrato con la PR #4, HOTFIX INFRA-01 con la PR #5, THE MIND con la PR #6 e THE BREAK (con l'integrazione finale dei sei mondi) con la PR #7 (`fc3fe52`). Per gli incarichi successivi resta valido il lavoro con un solo assistente in scrittura, salvo diversa indicazione del proprietario.

Commit locali durante gli incarichi. Alla conclusione di ogni sprint principale, pubblicare un checkpoint remoto solo dopo autorizzazione esplicita, controllo dei segreti e dati personali nella cronologia in uscita e verifica delle divergenze. Nessun force push e nessun merge automatico in `main`.

Codex e Claude si alternano in base alla continuità tecnica. Una nuova AI deve verificare se l'assistente precedente ha finito prima di scrivere. Analisi di documenti già consolidati in sola lettura è possibile, ma non giustifica modifiche concorrenti a sorgenti, migrazioni, lockfile o configurazione.

---

## 5. Esperienza utente: Living Universe e Command Center

L'identità non è una dashboard amministrativa tradizionale. Il riferimento estetico è un universo personale vivo, futuristico, immersivo, con HUD ispirati a Tony Stark/JARVIS, senza sacrificare leggibilità, accessibilità e controllo.

### Living Universe (home)

- Universo a viewport intera, stelle/nebule e movimento controllato; energia al centro, non un insieme di card rettangolari.
- La sfera chiusa apre il Reattore. Mostra Oggi con la missione da seguire, la sua ragione, il passo che la spiega e gli impegni del calendario; poi Attive con «N principali · M passi aperti»; poi una frase con accesso alla fonte. Se oggi non c'è nulla si parte da Attive. Su telefono e in finestra stretta la sfera tiene l'essenziale e il perché sta in una scheda in basso.
- Sei piccole sfere sotto il Core, non card: sobrie a riposo; espansione naturale al passaggio, focus o touch; nome del mondo, numero di missioni principali e una missione da riprendere con la ragione, dalla stessa lettura della Home e senza richieste al passaggio. Nessuna sovrapposizione illeggibile o hitbox instabile.
- Palette concettuale: blu studio, ambra lavoro, viola musica, magenta rap, teal fisico, ciano chiaro equilibrio. Sono direzioni estetiche, non una specifica immutabile di valori RGB.
- Il proprietario aveva richiesto una riduzione mirata del Core (~8–12%) e piccoli dettagli energetici/HUD, non una riprogettazione completa. Le decisioni estetiche definitive devono essere valutate da lui.
- Il click sul Core apre il Command Center, non una classica dashboard statica.

### Command Center

- Esperienza immersiva a finestre HUD indipendenti; JARVIS come console contestuale, non un ingombrante sidebar fisso.
- Mission Control, Temporal Navigation, accessi alle funzioni strategiche, dock e proiezioni devono condividere il contesto e le entità canoniche.
- Window Manager con finestre trascinabili, ridimensionabili, riposizionabili, minimizzabili, chiudibili, focus e più finestre contemporanee; layout personalizzabili e persistenti, preset da completare dove necessario.
- Un'entità aperta da una proiezione deve riferirsi al medesimo record usato dalla pagina completa. Non creare editor divergenti.
- Responsive, navigazione da tastiera, motion ridotto, fallback grafici sensati e gestione di finestre fuori schermo. Su mobile non riprodurre ciecamente il desktop.
- Comandi locali deterministici funzionanti anche senza provider AI. Non presentare una risposta simulata come chiamata a un modello reale.

Il prototipo è stato iterato molte volte; non congelare le schermate storiche come design finale. Le rifiniture visive, animazioni non essenziali, performance grafica e approvazione estetica del proprietario rientrano nella fase di consolidamento. Una UI funzionante, leggibile e non ingannevole è comunque obbligatoria ora.

## 6. Universal Task Engine e Personal Worlds: modello fondamentale

La missione, il task e il sottotask sono la stessa entità con uguali capacità. La differenza è il contesto gerarchico. Un task non dovrebbe perdere funzionalità perché ha un padre o dei figli.

### Regole del dominio

- Titolo come unico requisito minimo di creazione; area facoltativa (Inbox/nessuna area), una o più aree quando utile. Un record unico, conteggi globali deduplicati.
- Gerarchia a profondità arbitraria ragionevole, senza cicli. Non creare dipendenze incoerenti fra antenati e discendenti. Gestire spostamenti, ripristini e riferimenti legacy.
- Stati canonici riportati: `TODO`, `IN_PROGRESS`, `WAITING`, `BLOCKED`, `COMPLETED`, `CANCELLED`. I primi quattro sono attivi; completato non equivale ad annullato. I record nel cestino sono esclusi dai conteggi operativi.
- Priorità `CRITICAL`, `HIGH`, `MEDIUM`, `LOW`; modalità manuale e mista con suggerimenti. Non sovrascrivere una priorità manuale senza richiesta. Non rendere obbligatori classificazioni o campi di importanza avanzati; preservarli se già esistono.
- Deadline (data limite) e sessioni pianificate sono concetti diversi. Una missione può avere nessuna, una o molte sessioni. Durata stimata e durata effettiva non sono la stessa cosa. Ricorrenze e frequenze desiderate sono distinte.
- Note, tag/etichette, checklist, allegati, dipendenze, obiettivi, progetti, milestone, risorse e argomenti sono relazioni/capacità facoltative. Non obbligare l'utente a definire una gerarchia di pianificazione completa.
- Soft delete, ripristino e storico. Completare, cancellare o eliminare un padre non implica automaticamente la modifica di tutti i figli: distinguere azione sul solo padre, scelta di discendenti, intero ramo e riallocazione esplicita quando pertinente. L'auto-completamento è opt-in; richiede figli non annullati effettivamente completati, non scatta senza figli o con tutti annullati, e non va applicato indiscriminatamente a missioni ricorrenti.
- Missioni annullate: scadenze e ricorrenze future escluse dal calendario, ripristinabili; le sessioni già pianificate possono rimanere secondo la scelta di cancellazione concordata, preservando passato e completato. Non eliminare la storia. Gestire conflitti al ripristino.
- Concorrenza: versioni/expectedUpdatedAt o contratti equivalenti, conflitti 409 senza perdere la bozza, operazioni atomiche, preservare le modifiche concorrenti non in conflitto.
- Ricorrenze: modifiche con data di efficacia, preservare storico e occorrenze completate, gestire eccezioni/ritiri senza duplicazioni; non ricreare tutto il passato. Ogni seduta ha stato, passi e progresso propri; una seduta trascorsa torna operativa solo con «Ripianifica».
- Missioni in primo piano: un solo ordine per Home, mondi e pannello Missioni, in `apps/api/src/mission/focus.ts`. Fascia di oggi, poi priorità, «In corso», data più vecchia, tipo di ragione, orario, creazione e id. Un passo urgente fa salire il padre; dentro il ramo resta l'ordine manuale. Contare sempre distinti principali e passi. Una missione pianificata per un giorno passato, senza scadenza né date future, è un arretrato di oggi («Pianificata il …, non svolta») e non va mai chiamata scaduta. Non creare un secondo ordinamento nel frontend.

### Superfici e navigazione

Mission Architect: editor modulare e gerarchico, non un form monolitico; struttura padre/figli visibile, creazione inline, proprietà essenziali immediatamente accessibili, dettagli avanzati progressivi. Mission Tree e Task Matrix riusano lo stesso modello. L'editor pagina/proiezione è condiviso. Apertura e ritorno devono preservare filtri, ricerca confermata e contesto dove supportato. Le proiezioni sono indipendenti nelle bozze, ma devono rispettare l'identità/versione canonica e i conflitti di scrittura. Non reintrodurre limiti silenziosi nei risultati o conteggi parziali.

I mondi personali hanno già una base di contenuti specialistici (obiettivi, progetti, milestone, argomenti, risorse e registrazioni). Lo Sprint 07 li approfondisce senza ripartire da zero e senza sei database o sei task engine: un framework comune dei mondi (07.0: registro web/API, `WorldShell`/`WorldHost`, permessi e proposte di mondo, migrazione `0021`) e un mondo per area che estende le entità canoniche (`topics`, `resources`, `calendar_events` tramite Temporal Command, `tasks`) invece di duplicarle. Vedi sezione roadmap.

## 7. Temporal Command (Sprint 04)

La pianificazione è basata su sessioni e vincoli reali, non soltanto sulle scadenze.

- `schedule_blocks` è il concetto canonico riportato per le sessioni di una missione, con occorrenza, versione, stato/cancellazione logica e storico; `calendar_events` per appuntamenti/eventi; `time_preferences` e `temporal_history` per preferenze e storico. Riutilizzare i servizi esistenti e verificare schema effettivo.
- Calendario giornaliero, settimanale, mensile, sessioni multiple, eventi indipendenti, disponibilità esplicita e pianificazione. La deadline solo data non occupa un intervallo orario.
- Timezone storico `Europe/Rome`, settimane lunedì–domenica, intervalli semiaperti, gestione dell'ora legale (giorni da 23/24/25 ore, fasce duplicate distinte), all-day con semantica canonica di data finale inclusiva riportata. Non assumere sempre 24 ore o convertire impropriamente date locali.
- Classificazione eventi introdotta in 06.0: impegno, informativo, riposo protetto. Un evento informativo non occupa tempo; una giornata libera non significa automaticamente disponibilità per altro lavoro. Un evento esistente non classificato resta impegno secondo la migrazione; non modificare automaticamente il piano personale.
- Tempo non allocato ≠ disponibilità dichiarata. Non considerare tutto il tempo non occupato come liberamente pianificabile. Non conteggiare due volte sovrapposizioni e missioni multi-area.
- Smart Planning deterministico: considera disponibilità, durata, vincoli e dipendenze, esclude missioni bloccate/in attesa/con prerequisiti aperti/non pianificabili, non sposta impegni fissi, preserva riposo, supporta split se consentito e alternative. Produce proposte e non modifica il piano automaticamente; applicazione esplicita e atomica con controllo della fotografia/versione.
- Comandi locali: oggi, settimana, mese, conflitti, non pianificate e pianificazione; non richiedono chiamate AI.
- API storicamente riportate: `/calendar` con intervallo massimo 366 giorni; risorse per schedule blocks, calendar events, time preferences; `planning/propose` e `planning/apply`. Verificare prefissi e contratti nel codice. Non duplicarli nel simulatore temporale.

Lo Sprint 06.1 ha costruito sopra questo dominio un motore di simulazione, non un secondo calendario. Vedi sezione 9.

---

## 8. JARVIS Intelligence (Sprint 05)

JARVIS è l'interfaccia intelligente e l'assistente operativo di THE PLAN, ma la sua infrastruttura non deve sostituire le funzionalità locali deterministiche. L'app deve funzionare senza OpenAI o connessione esterna.

### Architettura e responsabilità

- Un solo composer e una Conversation Engine persistente (PostgreSQL), streaming, cancellazione e storico. Evitare chat engine duplicati per ciascun ambito.
- Gateway provider, runtime limitato, registri di strumenti, Context Engine, memoria locale, Proposal Engine, autorizzazioni, audit/usage ledger. Riutilizzare questi servizi nello Sprint 06.5 e in futuro.
- Le chiamate al provider devono essere esplicite e controllate; niente loop incontrollati o duplicazione di chiamate per simulare più agenti.
- Funzioni locali (briefing, oggi/settimana, suggerimenti deterministici, ricerca e comandi di navigazione) non devono consumare AI per principio.
- Memoria strutturata e ricerca locale (storicamente PostgreSQL FTS/tsvector e GIN, con configurazioni italian/simple). Non introdurre embeddings, OCR o copie integrali delle conversazioni come soluzione predefinita. Memorie versionate con origine, sensibilità, validità, distinzione fra confermato e inferito; accettazione/rifiuto delle proposte di memoria. Revoca e cancellazione della fonte devono invalidare i derivati secondo i contratti esistenti; non promettere cancellazione da provider remoti senza evidenza.
- Import di testo/Markdown e ZIP, proposte di import con origine visibile, storico, briefing e riepilogo consumi. Consultazione generalizzata di documenti e MCP sono rinviati/da rivalutare, non presumere che siano implementati.

### Tre livelli di permessi

1. Lettura locale autorizzata.
2. Condivisione di fonti/dati con uno specifico provider/account autorizzata separatamente.
3. Proposta di modifica, distinta dall'esecuzione; ogni azione significativa richiede conferma esplicita e controllo di versione/precondizioni/idempotenza.

Con il 06.5 i livelli sono quattro: consultazione locale (`read.*`), condivisione con il provider (`share.*`), preparazione di proposte (`propose.*`, ora anche `propose.strategy`) e **approvazione concreta**, riservata al proprietario e mai concedibile. Le categorie includono `strategy` ed `economy`; i dati derivati conservano la categoria della fonte (le parti economiche di scenari, dossier, stagioni e segnali non escono senza `share.economy`). Nel personale tutto è negato per impostazione. **Eccezione approvata nel 09.5.B:** `propose.economy` permette a JARVIS di preparare versamenti, prelievi, correzioni e missioni di risparmio, applicati solo con la conferma del proprietario; mai pagamenti, entrate o uscite.

L'accesso locale non equivale al diritto di inviare dati a un modello. La possibilità di proporre modifiche non equivale alla loro autorizzazione. Controllare i permessi anche immediatamente prima della trasmissione/esecuzione, inclusa revoca durante un flusso. In caso di modifica obsoleta, non applicare silenziosamente. Usare limiti di azioni per passo secondo i contratti del runtime (storicamente quattro, un sottoalbero missione può essere una proposta atomica); non indebolirli per comodità.

### Connessioni AI e consumo

Sono state progettate due modalità: uso tramite account/plan ChatGPT ove ufficialmente supportato e OpenAI API separata, disabilitata per impostazione iniziale. Il disegno prevede connessioni isolate, consenso, gestione segreti locale (storicamente vault Windows DPAPI), scelta modello/profilo per connessione, streaming e ledger con dati misurati/stimati/confermati. Non ruotare account, non eseguire fallback verso un altro account o API a pagamento senza consenso. Non promettere accesso gratuito, disponibilità di modelli, costi, quote o compatibilità di un login senza verificare la documentazione ufficiale attuale e l'effettivo supporto. Non usare endpoint privati/non autorizzati. Non dichiarare una soglia locale come limite di spesa garantito dal provider.

**Stato (Sprint 08, `a384afc`):** con il simulatore sono verificati il protocollo d'invio (chiave stabile, replay, conflitto 409, Interrompi mirato, ripresa dopo ricarica), la selezione fissata all'invio con conferma se cambia, l'attribuzione di connessione·modello·ragionamento per risposta (migrazione `0031`) e i livelli di ragionamento solo per i modelli documentati. Raffaele ha confermato il buon esito della prima connessione reale. Il perimetro del collaudo con provider reale è riportato in [STATUS](docs/STATUS.md). Per le prove successive usare la procedura concordata in `docs/sprints/sprint-05-finalization.md`.

---

## 9. Strategic Life Planner (Sprint 06): decisioni di prodotto

THE PLAN deve permettere non soltanto di organizzare il presente, ma di capire **dove si vuole arrivare, quali alternative esistono e quali risorse rendono sostenibile una scelta**.

### Vision, Horizon, Roadmap

- Life Vision: valori, principi, aspirazioni, direzioni, priorità e vincoli. Orizzonti flessibili (1/3/6 mesi, 1/3/5 anni, personalizzato, indefinito). Distinguere date esatte, periodi indicativi e assenza di data. Supportare sospensione, archiviazione e riattivazione con storia.
- Life Horizon: approvato il modello ibrido a tre viste: Universe (presente al centro, orbite), Timeline (zoom e filtri), mappa/grafo delle relazioni strategiche. Stesse entità e modifiche coerenti fra viste. Non attribuire date arbitrarie agli obiettivi indefiniti.
- Roadmap: obiettivi singoli, multi-area o indipendenti; relazioni di dipendenza, sinergia, conflitto, risorse condivise e conseguenze. Gerarchia facoltativa Vision → Goals → Projects → Milestones → Missions → pianificazione. Un obiettivo non deve esistere in tre copie perché riguarda tre aree.
- Indicatori misti, zero o più per obiettivo: quantitativi con baseline/attuale/target/unità/storia; milestone reali; qualitativi senza percentuali arbitrarie; continuità e frequenza basate su sessioni effettive. Completare task non significa automaticamente raggiungere l'obiettivo.

### Strategic Balance e stagioni

Stagioni con periodo di efficacia, priorità relative, condizioni minime, disponibilità e risorse; modalità Focus, Balance, Growth, Recovery, Transition, Custom. Non esiste un equilibrio universale inteso come distribuire equamente il tempo fra tutte le aree. Distinguere priorità, pianificato, effettivo, disponibilità e frequenze. Attivare una stagione non deve riscrivere automaticamente calendario, missioni o risorse. I vincoli testuali vanno resi espliciti prima di poterli valutare numericamente.

### Scenario Lab / Intelligence Room / War Room

Tre dimensioni indipendenti e combinabili: **tempo, economia, strategia**. Il proprietario ha approvato tutte le sette combinazioni non vuote. Una dimensione disattivata è invariata/non analizzata, non un effetto nullo dimostrato. Segnalare effetti trasversali sconosciuti e incompatibilità di orizzonte.

Gli scenari conservano una fotografia versionata delle fonti, ipotesi separate, risultati, confronto, duplicazione e indicazione di fonti mutate. Distingui sempre reale, registrato, pianificato, stimato, ipotetico e sconosciuto. Le relazioni fra dimensioni devono essere esplicite: non derivare uno stipendio dalle ore lavorate senza una regola fornita. Non inventare probabilità, dati mancanti o causalità. Salvare o scegliere uno scenario non modifica il piano reale; l'applicazione totale/parziale richiederà proposte versionate, consenso e verifica atomica.

Modalità approvate: Quick Analysis, Advanced Analysis e futura Guided Analysis con JARVIS, tutte sullo stesso motore. Le modalità non sono tre implementazioni indipendenti.

### 06.1 — Temporal Intelligence (consegnato)

Tre livelli collegati al motore temporale:

- Macro: carico aggregato, tempo non allocato, disponibilità dichiarata, vincoli, categorie, ipotesi, sovrapposizioni senza doppio conteggio.
- Micro: calendario simulato, aggiungere/spostare/rimuovere impegni ipotetici, protezione dei fissi, conflitti, riposo e fuori disponibilità. Non modifica eventi originali.
- Dinamico: routine, sospensioni, variazioni di carico con date di efficacia, raggruppamento giorno/settimana/mese/anno. Integrazione con stagioni e fonti versionate.

Contratti comunicati: `TimeSnapshot`, `TimeHypotheses`, `TimeAnalysis`, `evaluateTime`, API di acquisizione/verifica fotografia. Persistenza negli scenari PostgreSQL, duplicazione e confronto fino a quattro alternative, fonte modificata rilevabile. Orizzonte 366 giorni, Micro 31. Stagioni usate come contesto versionato; vincoli testuali richiedono configurazione esplicita. Restano griglia drag/drop, estensione di orizzonte, accessibilità/mobile e carichi elevati.

### 06.2 — Economic Intelligence (consegnato)

Decisioni approvate: sistema economico **e strategico integrato** (non solo un calcolatore), gestione **ibrida** aggregata e analitica, manuale e privata. Nessuna banca o contabilità obbligatoria. Economia trasversale alle sei aree.

Economic Center: conti, contanti, rilevazioni dei saldi, movimenti, entrate/uscite, budget, crediti, debiti e accantonamenti; distinguere liquidità, patrimonio, posizione netta quando calcolabile, reddito e somme liberamente utilizzabili. Un saldo osservato non è una nuova entrata, un trasferimento interno non cambia il consolidato, un accantonamento non è automaticamente una spesa. Riconciliare aggregati/consuntivi, budget/previsioni e movimenti effettivi senza doppio conteggio. Le operazioni a due conti devono essere atomiche.

Flussi per data, ricorrenti o straordinari, date di efficacia, variazioni e sospensioni; movimenti effettivi, previsti, stimati e ipotetici distinti. Debt Intelligence: capitale residuo, rate, ammortamento teorico quando i dati lo consentono, rimborsi extra ed estinzioni. TAEG distinto dal TAN; non inventare costi di estinzione o interessi. Savings Intelligence: obiettivi di risparmio collegati agli obiettivi canonici, riserve, proiezioni.

Macro/Micro/Dinamico economici: situazione aggregata, singoli movimenti e traiettorie; proiezioni in centesimi di EUR, saldo minimo e prima violazione della riserva, confronto prudente/favorevole/sfavorevole. Non attribuire automaticamente valore zero ai dati mancanti. Distinguere saldo giornaliero e liquidità infragiornaliera se l'ordine dei movimenti non è noto. Varianti non equivalgono a intervalli di confidenza statistici.

Contratti comunicati: `EconomicSnapshot`, `EconomicHypotheses`, `EconomicAnalysis`, `captureEconomicSnapshot`, `evaluateEconomy`. Limiti attuali 1.830 giorni (circa cinque anni), 366 con Tempo attivo. Estinzione simulata alla data di una rata; tassi variabili e ripartizione contrattuale delle rate effettive ancora aperti. Le funzioni elencate qui sono specifiche approvate e sintesi della consegna; consultare codice/test e `docs/sprints/sprint-06.2.md` per la copertura esatta di ogni requisito, senza presumere che ogni variante sia già implementata.

### 06.3 — Strategic Decision Lab (consegnato)

Modello approvato: **Strategic Decision Dossier** ibrido (singolo strumento rapido o fascicolo persistente modulare, senza sezioni obbligatorie, collegato al diario senza duplicare). La decisione registrata non è un comando di applicazione. Consegnato: dossier versionati con fonti fissate a revisioni esatte (`strategic_decision_sources`, migrazione `0018`), `evaluateDossier` unico per analisi rapida, avanzata e salvataggio, Strategic Impact Engine (`captureImpactSnapshot`/`evaluateImpact`, cicli, riferimenti fuori fotografia), matrice con pesi facoltativi e vincoli inderogabili, backcasting e percorso critico, albero decisionale, sensibilità sui motori deterministici, rischi strutturati e condizioni `met`/`unmet`/`unknown`. Contratti in `decision-lab.d.ts` e `strategic-impact.d.ts`; dettagli e limiti in `docs/sprints/sprint-06.3.md`.

### 06.4 — Strategic Life Management (consegnato)

Obiettivi con data precisa, periodo indicativo (`goals.horizon`: breve/medio/lungo) o senza scadenza; singoli, multi-area o indipendenti; sospensione, archiviazione, riattivazione e cambio di direzione con storico append-only (`strategic_events`). Visione collegata agli obiettivi (`VisionData.goalIds`). Relazioni dipendenza, sinergia, conflitto, risorsa condivisa e conseguenza con modifica, rimozione, cicli e riferimenti obsoleti. Indicatori misti con natura del dato (effettivo, previsto, stima, ipotesi, mancante) e nessuna percentuale inventata. Stagioni Focus/Balance/Growth/Recovery/Transition/Custom con desiderato/pianificato/osservato: attivarle non modifica il piano. Revisioni settimanali…personalizzate e straordinarie, manuali/periodiche/adattive valutate localmente all'accesso con `DecisionCondition`/`evaluateDossier` (segnali persistenti in `strategic_signals`, nessuna AI in background), Review Workspace congelato, diario decisionale collegato a versioni dei dossier. Sette proiezioni nel Command Center. Migrazione `0019`. Recuperato dal checkpoint intermedio `8a835a3` e completato; dettagli in `docs/sprints/sprint-06.4.md`.

### 06.5 — JARVIS Strategic Intelligence (integrato localmente)

Un solo JARVIS con quattro **modalità** (Observer, Advisor, Architect, Strategic Guardian: solo Architect propone) e sette **prospettive** (Architect, Analyst, Strategist, Red Team, Opportunity Scout, Mediator, Advisor) applicate nella stessa generazione, mai sette chiamate. Strumenti `strategy.*` nel Tool Registry canonico che riusano `TimeSnapshot`/`evaluateTime`, `EconomicSnapshot`/`evaluateEconomy`, `DecisionCondition`/`evaluateDossier` e i segnali del 06.4 in sola lettura. Proposte `kind: "strategy"` nel Proposal Engine canonico: operazioni chiuse sui servizi dell'interfaccia, anteprima con valori precedenti e dipendenze, parti non supportate dichiarate, applicazione totale o parziale chiusa sulle dipendenze, ricontrollo di permessi, versioni dello scenario e revisioni degli obiettivi alla conferma (superata → rivalutare), atomicità e idempotenza; nessuna eliminazione, nessun pagamento, flussi economici solo previsti/stimati. Guided Analysis come terzo modo dello Scenario Lab (record `analysis`, salva/pausa/riprendi, scenari e dossier per versione, la conversazione JARVIS esistente come dialogo). Strategic Advisor locale deterministico. Migrazione `0020`. Dettagli in `docs/sprints/sprint-06.5.md`.

---
## 10. Roadmap generale e punto di arrivo

La roadmap è un percorso di consolidamento, non una scadenza immutabile né una percentuale di qualità. L'ordine attuale è quello concordato dal proprietario. Non introdurre nuovi sprint o rinumerare quelli approvati autonomamente.

| Sprint | Nome | Stato al checkpoint di questa versione |
|---|---|---|
| 00 | Foundation | Fondazione consegnata secondo i rapporti. |
| 01 | Living Universe | Base consegnata e iterata; approvazione estetica finale aperta. |
| 02 | Command Center | Base consegnata; personalizzazione e integrazioni ulteriori in roadmap. |
| 03 | Universal Task Engine | Base funzionale e iterazioni consegnate; comprende fondazione Personal Worlds. |
| 04 | Temporal Command | Base temporale consegnata. |
| 05 | JARVIS Intelligence | Implementazione mock/locale e consolidamento consegnati; collaudo reale e alcuni ampliamenti aperti. |
| 06 | Strategic Life Planner | 06.0–06.5 integrati e collaudati. Chiusura e verifiche in [sprint-06-summary.md](docs/sprints/sprint-06-summary.md). |
| 07 | Personal Worlds | **Completato su `dev`** (PR #7, `fc3fe52`): fondamenta 07.0 e tutti e sei i Personal Worlds integrati (THE BODY, THE ACADEMY, THE BRIEFCASE, THE CYPHER, THE MIND, THE BREAK), `29` migrazioni canoniche (`0000`–`0028`). |
| 08 | Personalization Experience | Temi, preferenze, layout e personalizzazione trasversale. |
| 09 | Missioni, tempo e Reattore pre-versione | Gerarchie, ricorrenze, Timeline, JARVIS, mondi e collaudo; preservare gli impegni di infrastruttura e portabilità. |
| 10 | THE PLAN 1.0 | Consolidamento, verifiche profonde, UX approvata, ottimizzazioni e documentazione finale. |

### Sprint 07 — Personal Worlds

I sei mondi devono diventare ambienti realmente utili, specializzati senza perdere l'universalità del Task Engine. Riutilizzare obiettivi, progetti, argomenti, risorse, note e registrazioni già implementati. Possibili approfondimenti coerenti con le conversazioni (la specifica esatta di ciascun mondo andrà discussa con il proprietario prima dei prompt): percorsi universitari/esami/lingue, carriera e progetti/competenze, teoria musicale/pratica/produzione, testi/rime/freestyle/cultura, sessioni e recupero fisico, diario/equilibrio/comunicazione. Non introdurre prescrizioni mediche, classifiche personali, contenuti inventati come dati dell'utente o sei sistemi di pianificazione indipendenti. La base non è da ricostruire; fare un controllo mirato di cosa manca.

Stato alla chiusura dello Sprint 07 (9 dicembre 2026, PR #7 integrata su `dev` a `fc3fe52`):

- **THE BODY** (area `allenamento-fisico`, `0022`, PR #2): riprogettato nello Sprint 07.15. Cinque sezioni (`Corpo 3D`, `Esercizi`, `Schede`, `Recupero`, `Missioni`) e un solo corpo 3D interattivo, con gli addominali visibili e selezionabili. 24 gruppi muscolari in 6 regioni (`muscleGroups.ts`) ordinano corpo, catalogo, selettore e modulo degli esercizi. Lo storico è dentro Schede; i vecchi indirizzi di anatomia e storico restano validi. Senza WebGL i muscoli si scelgono dall’elenco. Database e route API invariati. JARVIS separa i permessi di allenamento e salute. [Sintesi della versione originale](docs/worlds/body/sprint-07-body-summary.md) e [stato](docs/STATUS.md).
- **THE ACADEMY** (area `universita`, `0023`, PR #3) conserva il Libro della Conoscenza con copertina, sfoglio, segnalibri, editor a blocchi con formule e codice, PDF locali, esercizi e tentativi, Error Journal, ripasso, Exam Lab e sessioni con timer del server. Il [design integrato](docs/worlds/academy/sprint-07-academy-design.md) riunisce Libro, Materie, Agenda e Missioni. Lezioni, appelli e sessioni restano nel calendario canonico. Le missioni di argomenti e piani d’esame sono quelle del Task Engine. JARVIS Tutor opera in modalità B con proposte confermate. [Sintesi originale](docs/worlds/academy/sprint-07-academy-summary.md) e [architettura](docs/worlds/academy/sprint-07-academy-architecture.md).
- **THE BRIEFCASE** (area `lavoro`, `0024`–`0025`): valigetta interattiva, Career Center e Project Workshop separati, archivi professionali e competenze. Le dashboard usano i movimenti canonici di Economic Intelligence e preservano attribuzioni, riconciliazioni e assenza di doppio conteggio. JARVIS legge soltanto dati autorizzati e propone missioni da confermare. [Sintesi](docs/worlds/briefcase/sprint-07-briefcase-summary.md), [architettura](docs/worlds/briefcase/sprint-07-briefcase-architecture.md).
- **THE CYPHER** (area `rap`, `0026`, `0030`): riprogettato nello Sprint 07.12 e rifinito nel 07.12.1 come *Midnight Writer's Desk*. Quattro destinazioni in un'unica barra: **Studio** (il microfono SVG è un unico comando: riprende l'ultima pagina o ne apre una nuova), **Taccuino** (`Testi · Barre Sparse · Progetti`, importazione, archivio reversibile ed eliminazione definitiva con conferma, editor con salvataggio automatico e conflitti `409`, commenti sulla pagina o su un verso, strumenti a richiesta dal menu `Pagina`), **Retorica** (atlante di 47 voci più figure personali, stato `Neutro / Da approfondire / Nel mio arsenale`, esempi e appunti propri) e **Missioni** (canoniche, area `rap`). Figure, stati ed esempi personali sono record `technique-note` in `cypher_records` distinti da `details.type`, senza migrazioni. I commenti sono `cypher_annotations` di tipo `nota`: i versi non hanno identità, quindi l'API segue l'indirizzo `<sezione>:<indice>` a ogni salvataggio (`anchors.ts`) e, nel dubbio, stacca il commento conservando la citazione. Analisi, Performance, Revisioni e il motore linguistico non esistono più nel frontend; snapshot e `overrides` restano nel database. Freestyle, Mic, Flow, Lexicon, Dashboard, Journal, Archives e Artist non hanno più interfaccia; tabelle, dati e route API restano intatti, il vecchio diario si legge in Barre Sparse e gli indirizzi dismessi reindirizzano. JARVIS mentore in modalità B. [Consegna storica](docs/worlds/cypher/sprint-07-cypher-summary.md).
- **THE MIND** (area `lavoro-mentale`, `0027`, PR #6): riprogettato nello Sprint 07.13 come *Calm Lunar Sanctuary* ("Lunar Stillness"). Barra unica a **4 pilastri** (`Sanctuary`, `Observatory`, `Quiet Room`, `Missioni`) più *Whisper Controls* flottanti silenziosi (`◐ Discreto`, `Vault`, `JARVIS`); rimosse dal frontend le 6 stanze dismesse (`ThoughtUniverseRoom`, `MirrorRoom`, `JournalRoom`, `ConnectionRoom`, `PhilosophyRoom`, `MemoryPalaceRoom`) con redirect gentile a `Sanctuary` e preservazione integrale di DB, migrazioni e route API `/world/mind/**`. **Sanctuary** integra l'opera lunare (`sanctuary.jpg` ottimizzata) fusa nello `StarField` via maschera radiale morbida, 3 zone interattive sulla scultura (*Sfera lunare* → `Quiet Room`, *Anelli dell'astrolabio* → `Observatory`, *Specchio d'acqua* → `Missioni`) e Sanctuary Card minimale. **The Observatory** offre un check-in gentile ("Momento di ascolto" con 3 percezioni primarie a punti lunari, cassetto chiuso *Altre sfumature*, grafico SVG ad onde Bézier morbide *Onde Lunari*, barre orizzontali leggere e link rapido a `+ Crea una Missione per il tuo equilibrio`). **The Quiet Room** è uno spazio senza cornici con 3 modalità (`Quiete`, `Respiro`, `Presenza`), globo di respiro continuo multi-alone, 3 preset a un tocco (`4·2·6`, `4·4·4`, `5·0·7`), dock fluttuante e suono Web Audio con fade-in/fade-out `1.2s` senza click. **Missioni** usa la vista canonica condivisa + `WorldMissionSheet` in overlay con palette indaco-lunare sincronizzata con Mission Control. [Ricerca storica](docs/worlds/mind/sprint-07-mind-research.md), [architettura](docs/worlds/mind/sprint-07-mind-architecture.md), [sintesi](docs/worlds/mind/sprint-07-mind-summary.md).
- **THE BREAK** (area `musica`, `0028`–`0029`): riprogettato nello Sprint 07.11 in chiave *Warm Analog Listening Room*. Giradischi interattivo intatto con 4 solchi (`01 Libri`, `02 Ascolti`, `03 Glossario`, `04 Missioni`) e Sleeve Card editoriale; barra unica (`Giradischi · Biblioteca · Missioni` + accesso secondario `Archivio & Import`); Biblioteca con **Libri** (`2:3`, raccolte `Rap`/`Piano`/personalizzate con appartenenza multipla e stato unico, copertine via URL o upload locale in `break_cover_files`), **Ascolti** (`1:1`, Album e Brani) e **Glossario** (`A–Z`, catalogo + voci personali). Moduli frontend dismessi (`labs/`, `Dashboard`, `School`, `Workshop`) rimossi preservando integralmente i dati DB e le route audio `/world/break/audio/**` (dal 07.12 senza più un lettore in THE CYPHER). [Consegna storica](docs/worlds/break/sprint-07-break-summary.md).
- **Reattore aperto · Sprint 08 e 09.4.** In `HolographicCenter` la chat JARVIS è la superficie centrale. Dal 09.4 JARVIS è il pulsante centrale del Dock (`CommandDock.tsx`) e `/` riporta alla chat. Il Dock richiama anche Missioni, Timeline, Connessioni (solo account) e i Dossier aperti; il menu Strumenti (`DockTools.tsx`) raccoglie Strategia, Task Matrix, Calendario, gli strumenti di JARVIS (`jarvisTools.ts`) e la disposizione della plancia. Moduli 3D è ritirato: `workspaceStorage.ts` scarta la proiezione `modules` dai layout salvati. Le finestre conservano posizione, dimensioni, Focus, Minimizza, Ordina e Reset. La Timeline separa blocchi, eventi e scadenze e usa `TemporalEditor` per pianificare.
- **Missioni trasversali (Sprint 07.11 / 07.11.1 / 08.1):** accesso diretto `#/mondo/<id>/missioni` integrato in `WorldShell`/`WorldHost` su tutti e sei i Personal Worlds e **Mission Control** nel Reattore aperto (`Projections.tsx`), entrambi con gerarchia espandibile **Missione Padre → Missioni Figlie** (`buildMissionHierarchy`, anti-ciclo, anti-sparizione con filtri/ricerca, stato rami in `sessionStorage`, paginazione per radici in Mission Control) e 4 controlli rapidi inline armonizzati con le palette dei 6 mondi e dell'HUD (`○/✓` con conferma inline per padre con figlie attive, Stato e Priorità interattivi accessibili, `+ Figlia` inline). Cliccando una missione o `+ Nuova con dettagli` si apre la scheda editoriale in overlay `WorldMissionSheet` (`?task=<id>` / `?task=new` / `?parent=<id>`) con banner padre e selettore «Missione padre» anti-ciclo (`descendantIdsOf`), nel mondo. Il Reattore usa `MissionProjection` per il Dossier e mantiene `#/task/:id` per l’editor completo. La creazione rapida in Missioni parte dal solo titolo, senza area. Le figlie completate restano nel ramo attivo senza aumentare il totale.
- Regole confermate: nessuna percentuale o previsione inventata, pianificato e svolto separati, JARVIS mai in scrittura diretta, fixture sintetiche, nessun dato personale nel repository pubblico.

### Sprint 08 — Personalization Experience

Personalizzazione effettiva del sistema: temi, palette, modalità di visualizzazione, layout/preset del Window Manager, preferenze per area, impostazioni di JARVIS e comportamenti contestuali. Persistenza e coerenza delle preferenze. Non confondere personalizzazione funzionale con approvazione grafica definitiva. Le scelte dettagliate non sono ancora tutte approvate.

### Sprint 09 — Missioni, tempo e Reattore pre-versione

Per fasi, priorità proposte, criteri di accettazione e decisioni da confermare, consultare [il piano in STATUS](docs/STATUS.md). Il precedente filone Infrastructure & Portability è mantenuto qui come impegno di rilascio.

Installazione riproducibile, containerizzazione completa dove appropriato, configurazione chiara, migrazioni affidabili, gestione degli ambienti, backup/ripristino testati, esportazione dei dati, protezione dei segreti, portabilità su altra macchina e predisposizione a mobile e futuri provider. PostgreSQL resta la scelta attuale; Supabase è un'opzione futura, non una migrazione autorizzata. Evitare di risolvere la portabilità compromettendo isolamento e sicurezza.

### Sprint 10 — THE PLAN 1.0

Consolidamento con test funzionali e di regressione approfonditi, controllo dei rischi per i dati e delle autorizzazioni, stress test, backup/ripristino, accessibilità, browser e dispositivi reali, performance, UX, animazioni, bug residui, packaging e documentazione. Valutazione delle schermate con il proprietario e rifiniture secondo il suo gusto, non secondo una preferenza autonoma dell'assistente.

### Visione futura oltre la 1.0 — Sprint 11–13 (solo visione, NON autorizzati)

Il proprietario ha indicato tre direzioni successive alla 1.0. Sono registrate qui solo come orientamento: non implementarle, non predisporre schema o codice dedicato, non anticiparne parti dentro altri sprint. Perimetro, priorità e sicurezza andranno discussi con lui prima di qualsiasi prompt operativo.

- **Sprint 11 · AI Control Center** — autenticazione persistente di più account, provider, modelli e risorse, con autorizzazioni e controllo dei consumi.
- **Sprint 12 · Agent Orchestration** — sessioni multiple, comunicazione, delega e coordinamento degli assistenti con approvazioni esplicite.
- **Sprint 13 · Project Intelligence** — gestione di progetti, repository, documentazione e memoria contestuale.

Restano valide tutte le regole attuali: nessuna chiamata reale, spesa o accesso a dati personali senza consenso specifico.

**Punto di arrivo:** un sistema locale realmente utilizzabile nella vita quotidiana, capace di unire pianificazione, apprendimento, creatività, risorse economiche e strategia, con dati persistenti, interfaccia personale e JARVIS sotto il controllo dell'utente. Una v1.0 non deve fingere di poter fare tutto, né dichiarare superato un collaudo non eseguito. Ogni limite residuo va reso comprensibile e accettato esplicitamente quando significativo.

---

## 11. Storico consolidato delle implementazioni

Questo storico conserva gli snodi tecnici importanti, non tutti i commit o le micro-correzioni. Le evidenze sono **rapporti ricevuti dagli assistenti**, non verifiche dirette eseguite dal redattore della v1.0. I numeri dei test sono fotografie di quel checkpoint e non si sommano per ottenere una percentuale di copertura. Una build riuscita non equivale a tutti i percorsi funzionali verificati.

### 00–02: Foundation, Living Universe e Command Center

Prima fondazione locale e progressiva costruzione dell'identità grafica, del Core, delle sfere delle aree e del Command Center. La home è stata iterata per evitare un'interfaccia convenzionale a card. Il proprietario ha respinto una console rettangolare tradizionale e ha scelto finestre HUD indipendenti e configurabili. Le successive integrazioni con il Task Engine e il calendario hanno reso il sistema più concreto. Non si dispone in questa ricostruzione di SHA e rapporti completi per ogni sottosprint iniziale: consultare Git e i documenti del repository se necessari. Non inventare questi checkpoint.

### 03: Universal Task Engine

- Iterazioni 03.1–03.3: Mission Architect, Mission Tree, Task Matrix, relazione padre/figli, modello canonico, fix di paginazione/conteggi e conflitti concorrenti. Prove storiche su 318 missioni di area, oltre 250 discendenti e gerarchia profonda; nessuna truncation silenziosa. Preservazione bozze e gestione conflitto 409.
- 03.4: navigazione contestuale, filtri/ritorno, editing inline e dipendenze, autocomplete, ricorrenze segmentate, storico e risoluzione di eccezioni; editor unico in pagina e proiezioni. Migrazione `0003` additiva riportata. Gestione delle finestre e delle bozze indipendenti, deduplicazione della stessa missione, ritorno alla matrice. Vecchie prove browser della home avevano ancora alcuni fallimenti preesistenti: verificare lo stato corrente solo se pertinente.
- 03.5: demo sintetica con missioni/ricorrenze, obiettivi, progetti, milestone, risorse, argomenti, registrazioni specialistiche e allegati. Non usare contenuti reali come seed; mantenere isolamento.
- 03.6: semplificazione UX dei campi, priorità a quattro livelli, data limite distinta dalle sessioni, dettagli avanzati non obbligatori, ricorrenza più semplice e preparazione per calendario con più sessioni.

### 04: Temporal Command

Checkpoint storico riportato `f5e0829`. Migrazioni `0004`–`0008`; installazione da zero/upgrade da `0003`, persistenza dopo riavvio PostgreSQL. Motore temporale, calendario, disponibilità, eventi e sessioni, ricorrenze, pianificazione deterministica, conflitti, proposte e applicazione esplicita, integrazione Command Center. Rapporti: 72 test web + 34 API, lint/typecheck/build; prove browser di drag/resize, conferme e conflitti. Prove su molti blocchi senza truncation silenziosa e gestione ora legale. Bundle storico circa 550 kB (171 kB gzip), warning Vite; WebGL headless con fallback Canvas/Eco, GPU/dispositivi fisici non verificati. Non assumere che queste dimensioni siano ancora attuali. Dettagli: `docs/sprints/sprint-04-temporal-command.md`.

### 05: JARVIS Intelligence

- 05.1: Conversation Engine, connessioni distinte, streaming, cancellazione, storico, usage ledger, vault locale, interfaccia Chat/Account/Consumi/Impostazioni; migrazione `0009`. Provider reali non verificati. Costi e disponibilità del provider non derivabili automaticamente dai soli dati locali.
- 05.2 e iterazioni: Context Engine e memoria locale, fonti versionate, autorizzazioni e ricerca, Proposal Engine. Si è scelto uno sviluppo parallelo controllato fra Agency e Mind Experience su branch/worktree separati (approccio storico, oggi superato). Contratto storico `6a2470d`, `docs/sprints/sprint-05-parallel-contract.md`.
- 05.7: integrazione su `dev` (`8e3a733`, documentazione `3c80401`), branch originali preservati, checkpoint di ritorno `backup/pre-05.7-dev`. Migrazioni consolidate fino a `0012`. Risolti problemi di condivisione hardcoded, chiamate duplicate, revoca e protezioni delle route. 118 API + 81 web riportati superati. Browser: chat persistente, proposte missione e figli, permessi, cancellazione/ripristino. Test di installazione, upgrade e riavvio isolati. Misure locali di briefing e contesto non costituiscono benchmark di carico.
- 05.8: `9ea331b`, migrazione `0013_jarvis_live_environment`. Isolamento personal/demo/test/live, import e proposte, memoria, briefing, permessi e consumi, home offline. 127 API + 83 web riportati superati dopo correzioni di test/isolamento; lint/typecheck/build. Percorsi browser desktop e mobile mirati, non collaudo completo. Procedure live/personale in `docs/sprints/sprint-05-finalization.md`. Test OpenAI reale, avvio Docker live completo, documenti per JARVIS e MCP non conclusi. Nessun dato personale coinvolto.

### 06: Strategic Life Planner

**Prima fondazione strategica — Codex.** Branch storico `feature/strategic-life-planner`, SHA `3544f6660309cacc699ecea68aa5ad2dbb7b6d14`, partito da `3c80401` prima del consolidamento di 05.8. Vision, Horizon a tre viste, obiettivi multi-area e indicatori, stagioni, Scenario Lab manuale su tre dimensioni, diario. Migrazioni originarie `0020`/`0021` poi rinumerate in integrazione. Alcuni test erano saltati per ambiente DB mancante: non trattarli come fallimenti funzionali né come copertura, sono stati eseguiti successivamente in 06.0. Documentazione `docs/sprints/sprint-06.md`.

**06.0 — Alignment & Integration (Claude).** Esito riportato `READY WITH NON-BLOCKING LIMITATIONS`, checkpoint `e3fd301`, merge `8c1e4c2`, backup `backup/pre-06.0-dev`. Conflitti solo nel journal migrazioni e `STATUS.md`; sequenza canonica `0014` e `0015` (ex `0020` e `0021`), `0016` per classificazione degli eventi. Installazione da zero e upgrade da `0013` verificati su dati sintetici. 143 API + 83 web superati, nessuno saltato; i 65 test non eseguiti prima sono ora passati; lint/typecheck/build e nove percorsi browser essenziali. Correzioni: giornata libera/informativo/riposo protetto, scadenze/ricorrenze future delle missioni annullate, origine conversazione delle proposte importate. Limitazioni allora rilevate: Scenario Lab su totali manuali, vincoli stagionali testuali, relazioni non modificabili/rimovibili, rischi senza soglie/checkpoint, revisioni manuali, storico obiettivi/metodi avanzati/Guided Analysis/JARVIS Advisor mancanti. Alcuni di questi punti sono oggetto dei successivi incarichi, non tutti ancora risolti. Riferimento `docs/sprints/sprint-06-alignment.md`.

**06.1 — Temporal Intelligence (Codex).** Checkpoint `25f7516100621670d76d0e3cec0b60bd073bd6f7`, checkout pulito, nessuna migrazione. Macro, Micro, Dinamico; importazione fotografia, ipotesi e risultati persistenti, duplicazione e confronto, rilevamento cambiamenti della fonte, calendario reale invariato. Lint/typecheck/build e 22 test mirati su audit riportati superati; browser import/anteprima/salvataggio/reload/verifica fonte/duplicazione/confronto. Limiti: 366 giorni, Micro 31, stagioni contestuali con vincoli testuali da configurare esplicitamente, drag/drop e collaudi profondi rinviati. Contratti e istruzioni in `docs/sprints/sprint-06.1.md`.

**06.2 — Economic Intelligence (Codex).** Checkpoint `8350eddbbc2fb9621888ceae341011a154e5518a`, checkout pulito, migrazione `0017_economic_foundation`. Economic Center con conti, contanti, rilevazioni saldi, movimenti, budget, debiti, crediti, accantonamenti; trasferimenti atomici e consolidato neutro; riconciliazioni previsione/effettivo. Scenario Lab economico con fotografia, proiezioni in centesimi di EUR, varianti, soglia riserva e confronto con altre dimensioni. Ammortamento teorico, rimborsi extra, estinzione a data di rata e accantonamenti collegabili agli obiettivi. Lint/typecheck/build e 29 test mirati, sette combinazioni; migrazione da zero e da `0016` con conservazione scenario preesistente. Browser: conto sintetico, saldo iniziale 1.000,25 €, proiezione prudente finale 700,10 €, salvataggio, reload, duplicazione e confronto. Questi importi sono test sintetici, non finanze del proprietario. Limiti: 1.830 giorni, 366 con Tempo attivo; tassi variabili, ripartizione contrattuale delle rate effettive e mobile approfondito aperti. DB personale dichiarato intatto. `docs/sprints/sprint-06.2.md`.

**06.3 — Strategic Decision Lab (Codex).** Commit `c76d651` su `dev`, migrazione `0018_decision_lab` verificata da zero e dalla `0017`. Dossier, impatto strategico, matrice, rischi e metodi locali; 32 test pertinenti e percorso browser fino alla riapertura del dossier. `docs/sprints/sprint-06.3.md`.

**06.4 — Strategic Life Management (Claude).** Avviato in locale e pubblicato dal proprietario come checkpoint intermedio `8a835a3` («Checkpoint in-progress»), poi recuperato da Claude Code Web: stato trovato classificato requisito per requisito, completati periodo indicativo, visione → obiettivi, workspace di revisione e rinvio dei segnali, corretto il test browser che non arrivava mai in fondo. Commit `73453fa`, migrazione `0019_strategic_life` invariata. `docs/sprints/sprint-06.4.md`.

**06.5 — JARVIS Strategic Intelligence (Claude).** Commit `9f1c921` (backend) e `8d83cc5` (interfaccia e verifiche), migrazione `0020_jarvis_strategic`. A fine sprint: lint/typecheck/build, 184 test API (1 saltato: DPAPI solo Windows), 93 web, percorsi browser 06.4 e 06.5 con simulatore, migrazioni da zero e da `0003`/`0008`/`0009`/`0013`/`0018`/`0019` con schema identico e dati sintetici conservati. Nessuna AI reale, nessun dato personale. `docs/sprints/sprint-06.5.md`, sintesi `docs/sprints/sprint-06-summary.md`.

---

## 12. Stato corrente, passaggio di consegne e backlog

Questa sezione è **la prima da aggiornare a un checkpoint significativo**. Se il repository è già più avanti, preservare la storia e sostituire i campi correnti sulla base delle evidenze. Non lasciare più "prossimi incarichi" contraddittori in sezioni diverse.

### Stato corrente v1.12.0

- **Sprint 09.5.B** (`8d79580`–`2cfc2bf`, branch `claude/sprint-09-5-b-risparmio`, PR verso `dev`). Migrazione `0033_savings_missions`. Una missione ha al più una posizione `savings` (`task_id`); con un registro (`opening_cents` non nullo) il saldo deriva dai versamenti in `savings_contributions` e non si scrive a mano. Codice in `apps/api/src/savings/` e `apps/web/src/savings/`. La cifra raccolta resta distinta dai passi e non completa mai la missione da sola. Baseline `274/274` Web e 422 test API (64 file). Il database personale richiede un backup e poi `pnpm db:migrate`.
- **Sprint 09.5.A** (`8a73671`, branch `claude/project-thread-jg0hnj`, PR verso `dev`). Nessuna migrazione. Schede THE BODY create da JARVIS: i nomi degli esercizi sono risolti dal server (`worlds/body/match.ts`: trovati, da scegliere, mancanti; stessa regola per l'Atlante), la bozza è una scheda leggibile (`world.body`, `BodyDraftView`), si corregge in chat sulla stessa bozza (`reviseWorldProposal`, `proposals.body.revise`), gli esercizi mancanti diventano personali solo su richiesta, e `mission` su `createProgram` crea nella stessa transazione la missione collegata (padre ricorrente o una figlia per sessione, esercizi come passi, `body_programs.task_id`). Baseline `266/266` Web e `394` API (8 saltati).
- **Sprint 09.4** (`d1905e2`–`9a12dfe`, branch `claude/project-thread-x4zhmm`, PR verso `dev`). Nessuna migrazione. JARVIS al centro del Dock e menu Strumenti; Moduli 3D ritirato. Permessi mancanti con `permission_required` e `GET /ai/conversations/:id/outcomes`. Bozze di modifica con prima → dopo (`ProposalFieldChange`); proposte di THE BODY nella chat con esercizi non trovati; «Nessuna modifica è stata fatta» quando una risposta dichiara una modifica senza proposta. Connessioni ridisegnate. Bozza del composer conservata dopo la ricarica. Collaudo browser 9/9. Limiti in [STATUS](docs/STATUS.md).
- **Sprint 09.1 e 09.2** (`356b4cc`–`ab5859b`, branch `claude/sprint-09-2-su-091`). Migrazione `0032_recurrence_sessions`, introdotta dal 09.1; il 09.2 non ne aggiunge. Route `GET /missions/overview`, `/missions/focus` e `/missions/focus/:id/steps`. Baseline `234/234` Web e `375/375` API. Il database personale richiede un backup e poi `pnpm db:migrate`. Dettagli, misure e limiti in [STATUS](docs/STATUS.md).
- **Reattore e chat** (`984660a`). JARVIS distingue le chat aperte, le bozze per conversazione e la nuova chat di ciascun account. Le proposte di missione richiedono conferma. Piano dello Sprint 09 ed esiti del collaudo in [STATUS](docs/STATUS.md).

- **Sprint 08 · JARVIS operativo** (`a384afc`, Step 0 `864c44b`), pubblicato su `dev`. Invio con stati espliciti e chiave stabile, ripresa dopo ricarica, Interrompi mirato, timeout e `Retry-After`, selezione connessione·profilo·modello·ragionamento fissata all'invio, rendering sicuro, cronologia paginata. Migrazione `0031_ai_reasoning_effort` (32 in tutto). Baseline `184/184` Web e `286/286` API. Prima connessione reale riuscita secondo Raffaele. Dettagli e misure in [STATUS](docs/STATUS.md).
- **THE BODY (Sprint 07.15) e THE ACADEMY integrati su `dev` locale** (`9484012`), senza push. `WorldMissionsView` passa alla scheda condivisa il titolo indicato nell’indirizzo. La baseline è `162/162` Web e `263/263` API su Windows.
- **THE ACADEMY, redesign** (`bc4a724`). Verificati alias, ripresa, Agenda, piano esistente e stessa missione con `topicId` fra Libro, Mission Control e JARVIS simulato. `academy.book` separa i dati di studio dalle missioni, lette tramite `missions.search` con i permessi di lettura e condivisione. Esiti e limiti in [STATUS](docs/STATUS.md).

- **Sprint 07 integrato su `dev` (`ad963f7`, PR #8)** con **THE BODY**, **THE ACADEMY**, **THE BRIEFCASE**, **THE CYPHER**, **THE MIND**, **THE BREAK** e **HOTFIX INFRA-01**. Lo Sprint 07.9 ha verificato l’ascendenza e rimosso cinque worktree integrate e sei branch locali conclusi, preservando `dev`, `main` e il backup Git. I rischi residui e le verifiche di regressione sono nel [rapporto Sprint 07.9](docs/sprints/sprint-07.9-repository-cleanup-report.md).
- **Sprint 07.10 (riordino completo, chiuso; nessuna modifica funzionale o visiva):** Step 07.10.3: `apps/web` importa i contratti solo come `@the-plan/contracts/<nome>` e gli shim temporanei sono stati eliminati; `src/missions/world-profiles/` (ex `missions/worlds/`); mind, body, break e briefcase organizzati in `portal/`, `rooms/` (`panels/` per mind) con `manifest.ts`, router, `api.ts`/config e CSS principale nella radice del mondo; test web in `apps/web/test/{infra,worlds,unit,browser}`. Smoke Chrome su 58 rotte senza errori.
- **Sprint 07.10.2 (riordino, nessuna modifica funzionale):** contratti in `packages/contracts/{core,jarvis,strategy,worlds}/` (import `@the-plan/contracts/<nome>` invariati), schemi DB in `apps/api/src/db/{core,worlds}/`, test API in `apps/api/test/{infra,worlds,unit,integration}/`, catalogo BREAK in `apps/api/src/worlds/break/data/legacy-catalog.ts`. Migrazioni non toccate.
- **Sprint 07.10.1 (riordino, nessuna modifica applicativa):** `docs/` ha ora solo `STATUS.md` e `INFRASTRUCTURE.md` in radice; documenti di fondazione in `docs/core/`, Sprint 07 per mondo in `docs/worlds/<mondo>/` (con `docs/worlds/sprint-07-parallel-contract.md`), Sprint 01–06 e rapporto 07.9 in `docs/sprints/`. `.local/` conserva solo `attachments/`, `backups/` (con `archive/`), `demo/` e `usa-node-24.22.3.ps1`.
- **Migrazioni canoniche pubblicate (`29` file, `0000`–`0028`):** `0022_world_body`, `0023_world_academy`, `0024_world_briefcase`, `0025_briefcase_tooling_links`, `0026_world_cypher`, `0027_world_mind`, `0028_world_break`. Il vincolo dei permessi `ai_agent_permission_key` comprende tutti e sei i mondi; il trigger differito di Briefcase è preservato; `pnpm verify:migrations` (`A`–`M`) e `pnpm check:infra` sono superati.
- **Integrazione BREAK–CYPHER & fixture economiche:** con lo Sprint 07.12 THE CYPHER non ha più Flow né `BeatSource`; `bpm` e `beatRef` (`break:<versionId>`) già salvati nei testi restano nel database e l'editor non li modifica; l'isolamento delle fixture economiche (`briefcase` ↔ `economic`) è corretto e verificato in entrambi gli ordini (`3/3`). Il collegamento facoltativo BREAK–MIND resta nel backlog.
- **CI (`.github/workflows/ci.yml`):** include `THE_PLAN_BREAK_TEST_DATABASE_URL`, `THE_PLAN_CYPHER_TEST_DATABASE_URL` e `THE_PLAN_MIND_TEST_DATABASE_URL` per eseguire le suite di tutti i mondi. La baseline dopo lo Sprint 07.12.1 è `138/138` Web e `263/263` API su Windows, compreso DPAPI. In Ubuntu DPAPI è saltato (un test in meno).
- **Avvio isolato:** con pnpm 11.25.0 usa `pnpm run doctor` per la diagnostica applicativa. Su una demo nuova `demo:start` fallisce prima di creare il marker. Il launcher, la navigazione e i sei mondi sono stati verificati con Chrome dopo la preparazione canonica su una Demo Universe sintetica dedicata. L’avvio e lo schema del database personale restano fuori da questa verifica.
- I provider AI reali, i test hardware fisici (MIDI/microfono) e il database personale (`5432`) restano fuori dal collaudo automatico.

### Piano operativo dello Sprint 06 (approvato: opzione B, specializzazione tecnica)

| Step | Assistente | Stato |
|---|---|---|
| 06.0 Alignment & Integration | Claude | Consegnato |
| 06.1 Temporal Intelligence | Codex | Consegnato |
| 06.2 Economic Intelligence | Codex | Consegnato |
| 06.3 Strategic Decision Lab | Codex | Consegnato (`c76d651`) |
| 06.4 Strategic Life Management | Claude | Consegnato (`73453fa`, PR verso `dev`) |
| 06.5 JARVIS Strategic Intelligence | Claude | Integrato in locale (`8d83cc5`, PR #1) |

La numerazione alternativa suggerita nel rapporto 06.0 non è quella adottata dal proprietario. Non sviluppare insieme sul medesimo branch. Il prossimo prompt operativo (Sprint 07) dovrà partire dallo stato di `dev` dopo il merge della PR dello Sprint 06.

### Backlog di consolidamento e limiti noti

| Tema | Stato e destinazione |
|---|---|
| JARVIS: collaudo OpenAI reale | Prima connessione riuscita secondo Raffaele. I singoli scenari con provider reale restano da documentare; per decisione di Raffaele la prova con un account ChatGPT reale è nel 09.6. Protocollo, selezione e ripresa verificati con il simulatore nello Sprint 08. |
| Missioni in primo piano (09.2) | Da provare su telefono reale, con lettore di schermo e sui dati del proprietario. |
| Script browser del Reattore | `reactor-console.mjs` corretto nel 09.4 (17/17). `jarvis-strategic.mjs`, `mission-projections.mjs` e `holographic-workspace.mjs` attendono ancora la disposizione precedente al 09.0: aggiornarli o ritirarli. |
| JARVIS 09.4 | Account ChatGPT reale nel 09.6. Manca un test d'integrazione per un permesso revocato durante una risposta. I comandi locali di testo non hanno un punto d'ingresso nell'interfaccia. Tabella Autorizzazioni stretta nella finestra JARVIS. |
| Risparmi 09.5.B | Versamenti automatici ricorrenti fuori perimetro. Account ChatGPT reale nel 09.6. |
| THE BODY 09.5.A | L'allenamento live non spunta i passi della seduta della missione collegata. JARVIS non modifica schede già salvate. Account ChatGPT reale nel 09.6. |
| Docker live completo | Verifica end-to-end rinviata; isolamento senza account riportato in 06.0. |
| Consultazione documenti, MCP, gestione più ricca delle contraddizioni di memoria | Estensioni aperte, da rivalutare; non improvvisare nuove integrazioni. |
| Orizzonte temporale 366 giorni, Micro 31 | Limiti dichiarati 06.1; rivalutare supporto pluriennale coerente, senza calcoli inventati. |
| Griglia simulata con drag/drop | Rinviata dal 06.1; editing funzionale già riportato. |
| Stagioni e vincoli testuali | Regole e condizioni strutturate consegnate nel 06.4; la valutazione considera al massimo 366 giorni. |
| Economia: tassi variabili e ripartizione contrattuale rate | Aperto 06.2; non fingere precisione contrattuale. |
| Relazioni, storico obiettivi, revisioni adattive, diario e Window Manager | Consegnati nel 06.4. Periodo indicativo limitato a breve/medio/lungo termine (un intervallo di date richiederebbe una migrazione). |
| Guided Analysis, permessi strategici e applicazione scenari | Consegnati nel 06.5. Dallo scenario si applicano solo cambiamenti su obiettivi e relazioni fra obiettivi; il resto è dichiarato non supportato. Riconoscimento economico basato su campi e metriche dei contratti, non su testo libero. Qualità del ragionamento generativo non collaudata con provider reali. |
| Sensibilità multivariabile, backcasting con disponibilità reale, personalizzazione avanzata | Aperti: i primi due estendono il Decision Lab (oggi una variabile alla volta, backcasting su durate e dipendenze), il terzo è Sprint 08. |
| Manifesto completo e grafica | Verificare fonti, completare solo con contenuti approvati; valutazione personale del proprietario. |
| Test mobile/accessibilità completi, browser reali/GPU, grandi dataset, bundle, benchmark | Consolidamento Sprint 10; verifiche mirate di usabilità obbligatorie durante lo sviluppo. |
| Installazione/backup/ripristino/portabilità | Sprint 09 e collaudo finale; non rinviare difetti concreti che mettono a rischio i dati. |
| Personal Worlds (Sprint 07): hardware MIDI/microfono reali, Safari/Firefox, cifratura applicativa THE MIND, collegamento facoltativo BREAK–MIND | Limiti non bloccanti dichiarati; prove hardware sul dispositivo del proprietario, cifratura a riposo e backup nello Sprint 09, collegamento BREAK–MIND in backlog. |

Il backlog non è un contenitore per nascondere bug. Un errore di calcolo, una violazione di permessi, perdita di dati, un flusso principale non funzionante o una migrazione incompatibile devono essere risolti o dichiarati bloccanti prima di procedere. Le limitazioni funzionali che incidono sul prossimo incarico vanno affrontate nel relativo perimetro, non rinviate automaticamente allo Sprint 10.

---

## 13. Metodo di lavoro concordato con il proprietario

Il proprietario vuole incarichi con confini e risultati chiari, evitando mega-prompt, audit ripetitivi e branch paralleli. La chat Master è il punto di confronto per THE PLAN. Per ogni scelta da fare, il Master dà il proprio parere e usa domande mirate, esempi o, quando aiutano, immagini e presentazioni. La decisione si prende insieme, con la conferma esplicita di Raffaele. Dopo l'accordo si sceglie insieme l'AI destinataria e si prepara il prompt operativo. Sono disponibili Codex, Claude e Antigravity, tutti con piano Pro secondo Raffaele.

Per lo stato del progetto, usare il repository locale e GitHub. Notion serve solo come riferimento al percorso già salvato per THE PLAN.

Per ogni incarico:

1. Leggere questo contesto, le istruzioni e solo i documenti pertinenti; verificare checkpoint e disponibilità esclusiva di `dev`.
2. Individuare entità, componenti, contratti e servizi canonici. Evitare duplicazioni e riprogettazioni non autorizzate.
3. Implementare concretamente il perimetro: frontend, backend, persistenza, validazione, migrazioni solo se necessarie e flussi utilizzabili. Nessun placeholder spacciato per funzione completa.
4. Test mirati, regressione dei percorsi toccati, lint/typecheck/build secondo gli script correnti; prova browser essenziale quando cambia l'interfaccia; fresh/upgrade isolato se cambia lo schema. Non ripetere l'intero audit storico per un cambiamento piccolo; ampliare le verifiche se il rischio lo richiede.
5. Correggere difetti bloccanti e rischi concreti. Dichiarare limiti, test saltati e motivi, problemi di ambiente e comportamenti non verificati. Non abbassare la qualità per aumentare il numero di funzionalità dichiarate.
6. Documentare contratti, migrazioni e istruzioni d'uso aggiornando e sintetizzando i file esistenti. Prima di creare o aggiungere al repository un nuovo file `.md`, discutere con Raffaele cosa serve e dove conservarlo, poi attendere il suo accordo. Consolidare `AI_CONTEXT.md` ai checkpoint significativi e mantenere `STATUS.md` allineato allo stato effettivo del progetto.
7. Commit locali autorizzati dal perimetro dell'incarico, working tree pulita o spiegazione del lavoro preesistente. Nessun push/main. Consegna breve ma verificabile con SHA finale effettivo, implementato, testato, non verificato, migrazioni, limitazioni e prossimo passo.

I collaudi approfonditi, le rifiniture grafiche da valutare con il proprietario e le ottimizzazioni non indispensabili vengono concentrate nella fase finale. Non significa rimandare correttezza, sicurezza, integrità, architettura modulare, riuso, usabilità fondamentale o documentazione essenziale.

Linguaggio di lavoro preferito: italiano, nomi di prodotto/tecnici in inglese dove già adottati, chiarezza e precisione. Il proprietario può chiamare il coordinatore Jarvis; il prodotto JARVIS è una componente software distinta dall'assistente che sta leggendo. Per i prompt da affidare ad altri assistenti, proporre configurazione di modello/effort solo quando richiesta e disponibile; non inventare opzioni dei menu o disponibilità dei modelli.

---

## 14. Protocollo permanente di manutenzione di AI_CONTEXT.md

**Questa è una richiesta esplicita del proprietario:** il file deve rimanere un prompt autonomo da trasferire a un altro account o assistente, non un diario infinito. L'assistente che svolge un incarico significativo è responsabile di consolidare il contesto prima della consegna. L'AI successiva deve poter leggere questo file, consultare le fonti pertinenti e riprendere il lavoro senza avere accesso alle chat originali.

### Quando aggiornare

- Alla conclusione di uno sprint o sottosprint significativo (in particolare ciascuna consegna operativa 06.3, 06.4, 06.5, poi 07–10 secondo i checkpoint concordati).
- Quando cambia una decisione di prodotto, architettura, sicurezza, dati, workflow Git, roadmap o responsabilità fra assistenti.
- Quando una nuova funzionalità/contratto/migrazione o un limite noto è indispensabile per il prossimo assistente.
- Quando un problema rilevante viene risolto o modifica il piano successivo.

Non aggiornare ad ogni piccolo commit, test isolato, cambio di colore, refactor interno o correzione senza impatto sulla continuità. Se non c'è un cambiamento significativo, indicare nel rapporto finale che il contesto è ancora valido. Non fare crescere il file per il solo fatto che è passato tempo.

### Come aggiornare

1. Leggere la versione corrente e confrontarla con codice, documentazione e rapporto reale del proprio incarico. Identificare i cambiamenti che contano per un assistente nuovo.
2. Aggiornare intestazione, versione/data, ultimo checkpoint consegnato, stato corrente, assegnazioni e prossimo passo. Correggere i riferimenti obsoleti in tutto il file.
3. Integrare le nuove decisioni nella sezione di dominio corretta **sostituendo o consolidando** i paragrafi superati. Non aggiungere un nuovo riassunto generale in fondo a ogni consegna. Non cancellare motivazioni o vincoli permanenti senza una decisione del proprietario.
4. Aggiungere allo storico solo lo snodo significativo, con breve descrizione, commit/riferimento, migrazioni, verifiche, limiti. I dettagli tecnici minori, log, test completi, prompt dei singoli incarichi e changelog vanno nei documenti specifici e in Git. Non copiare migliaia di righe di output.
5. Aggiornare il backlog: chiudere ciò che è stato risolto, spostare ciò che è stato assegnato, conservare i limiti non risolti. Separare esplicitamente implementato, verificato, proposto e rinviato.
6. Verificare che un assistente nuovo capisca ancora perché il progetto esiste, cosa non deve cambiare, dove cercare, cosa è stato fatto e che cosa deve fare dopo. Rimuovere duplicazioni e contraddizioni. Mantenere una lunghezza proporzionata ai concetti realmente nuovi.
7. Committare il documento insieme alla consegna o con un commit documentale locale separato. Non inventare l'hash del commit che conterrà il file: un commit non può contenere in modo affidabile il proprio SHA definitivo. Indicare il checkpoint del codice già esistente (o un riferimento stabile) nel documento; riportare l'eventuale SHA finale documentale nel rapporto di consegna. Non creare una catena di commit solo per auto-aggiornare l'hash.

### Versionamento e struttura

Convenzione proposta per questo file: versione maggiore quando cambia sostanzialmente la struttura o il protocollo; minore ai checkpoint di implementazione significativi; patch per correzioni documentali rilevanti. Git conserva le versioni storiche: non creare copie `AI_CONTEXT_v2`, `AI_CONTEXT_final`, ecc. nella root. Non introdurre un secondo prompt canonico concorrente.

Conservare queste sezioni logiche anche se vengono riorganizzate: istruzioni di ingresso, fonti, visione/principi, domini e architettura, UX, roadmap, storico consolidato, stato corrente/backlog, metodo e manutenzione. Una breve nota in `AGENTS.md` può rimandare a `AI_CONTEXT.md` se compatibile con le istruzioni già presenti e autorizzata nel task; non duplicare il documento in AGENTS.md.

Conservare esclusivamente il contesto tecnico, funzionale e progettuale. Tenere i dati personali reali, le conversazioni private e le credenziali separati dal repository. La pubblicazione richiede l'autorizzazione del proprietario.

### Controllo di consegna del contesto

Alla fine di un incarico significativo, aggiungi nel rapporto:

- `AI_CONTEXT.md`: aggiornato / non necessario (motivo) / non aggiornabile (blocco).
- Versione risultante e sezioni modificate.
- Checkpoint codice e SHA finale della consegna, senza confondere i due se esiste un commit documentale successivo.
- Eventuali discrepanze ancora da verificare e prossimo incarico.

### Risposta di onboarding attesa da una nuova AI

Dopo aver letto questo file, se non hai ricevuto un incarico operativo, rispondi in modo conciso con:

- Che cos'è THE PLAN e quali principi non devono essere persi.
- Stato corrente, ultima versione/checkpoint verificabile e lavori ancora in corso.
- Documenti/contratti che consulterai per il prossimo incarico.
- Eventuali discrepanze sostanziali fra questo file e il repository, se hai potuto verificarlo.
- Conferma che non hai modificato il codice, i dati o gli ambienti senza autorizzazione.

Non riscrivere il file in chat. Non chiedere al proprietario di raccontarti di nuovo l'intero progetto. Non avviare alcuno sprint non assegnato.

**IL PIANO È AL MIO SERVIZIO. NON SONO IO AL SERVIZIO DEL PIANO.**

**SEMPLICITÀ IN SUPERFICIE, POTENZA IN PROFONDITÀ.**
