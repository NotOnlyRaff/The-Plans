# Stato di THE PLAN

## Sprint 09 · Missioni, tempo e Reattore prima della prima versione

Piano di prodotto richiesto da Raffaele. Le fasi sotto ordinano il backlog e i collaudi; l'implementazione e la scelta degli agenti saranno concordate per fase. La base è il consolidamento dello Sprint 08 a `984660a`. Il precedente impegno su infrastruttura e portabilità resta nel piano di rilascio.

| Fase | Risultato atteso | Prova di accettazione proposta |
|---|---|---|
| 09.1 · Serie, date e gerarchia | Creazione di una serie dal Dossier e da JARVIS, con giorni fissi, inizio e fine. Ogni data ha stato, passi e progresso propri. Storico delle sedute completate, parziali e trascorse senza completamento. Distinguere giorno pianificato e scadenza. Modifica della singola data o delle successive con anteprima. Riordino delle figlie tra sorelle anche da tastiera; conservare padre e ordine al ricaricamento. | Serie lun/mer/ven dal 21/12/2026 al 10/01/2027: nove occorrenze. Lunedì completata, mercoledì parziale o saltata, venerdì aperta allo 0%. Spostare venerdì lascia consultabili lunedì e mercoledì. Le figlie completate restano sotto il padre. |
| 09.2 · Missioni in primo piano | Home e Reattore contano distintamente missioni principali e passi. La sintesi iniziale mostra i padri rilevanti oggi; una figlia richiamata come prossimo passo mantiene il riferimento al padre. Vista Missioni con dettaglio del ramo, stato e priorità leggibili, riordino, filtro mondo compatto e transizioni brevi. Ridisegnare le anteprime dei sei mondi su hover, focus e touch. | Con missioni multi-mondo, figlie completate e più di una pagina, verificare conteggi distinti e ordine stabile. Dal riepilogo al dettaglio e ritorno si mantengono filtro, punto di lettura e gerarchia. |
| 09.3 · Timeline | Settimana iniziale mobile da oggi a oggi + 6. Mantenere navigabili passato e futuro, distinguere arretrati, senza data, sedute previste, parziali e concluse. Dashboard con carico previsto per giorno e confronto previsto/completato, ricavate dalle stesse occorrenze del Dossier. | Aprendo di giovedì si vedono giovedì–mercoledì. Selezionare un giorno o una barra apre gli elementi che spiegano il totale. Verificare date al cambio di mese, assenza di dati e mobile. |
| 09.4 · JARVIS, strumenti e mondi | Pulsante JARVIS al centro del Dock e ritorno alla chat con un gesto. Ritirare dalla navigazione Moduli 3D e conservare accesso a Strategia negli Strumenti e compatibilità dei layout. Ridisegnare Connessioni e collaudare collegamento, cambio account, revoca e recupero. Spiegare i permessi mancanti per account e rendere gestibili le proposte dei mondi. JARVIS deve produrre bozze verificabili di modifiche alle date, serie e schede THE BODY, con esito esplicito per esercizi assenti. | Con permesso revocato la chat indica il requisito e porta al controllo giusto. Con autorizzazione, la conferma produce la scheda o la modifica mostrata e rimanda al record reale. |
| 09.5 · Missioni specifiche dei mondi | THE BRIEFCASE: per una missione di risparmio registrare incrementi con importo e data, storico e progresso verso la cifra obiettivo; verificare il riuso dei movimenti esistenti. Facoltativo THE BODY: missione padre collegata a una scheda o a esercizi del catalogo, con esecuzione per seduta. | Due incrementi alimentano un solo totale; una correzione è tracciabile. Per BODY le spunte di una seduta lasciano intatti scheda originale e storico. |
| 09.6 · Collaudo pre-versione | Verifica integrata Home → mondo → Missioni → Timeline → JARVIS, desktop e mobile, aggiornamento dati preesistenti, prestazioni con molte missioni e prove su ambiente isolato. Conservare il lavoro di installazione, export, backup/ripristino e portabilità già previsto; concordare i requisiti indispensabili al rilascio. | Ripetere i casi delle fasi precedenti su una stessa base integrata, provare ripristino e concordare con Raffaele i difetti bloccanti prima di dichiarare pronta una versione. |

**Ordine approvato da Raffaele per Home e Reattore.** Mostrare per prime le missioni da svolgere o in scadenza oggi e gli arretrati ancora aperti. In questo gruppo ordinare per criticità decrescente. A parità di criticità precede una missione «In corso». Una figlia urgente fa emergere il padre, con il passo urgente visibile sotto il titolo. Esempio di collaudo: una missione critica in scadenza oggi precede una media iniziata ieri, che resta raggiungibile con «Riprendi».

**Decisione approvata in 09.1 (riallineata):** il recupero di una seduta trascorsa avviene **solo su azione esplicita «Ripianifica»**, che conserva data originaria, data di recupero ed esito reale (`Completata`, `Parziale · k/n`, `Prevista e non svolta`) senza trasformare le sedute saltate in arretrato automatico della Home.

### Sprint 09.1 · Missioni ricorrenti, date, storico e ordine delle sottomissioni (`356b4cc`, correzione `bb88448`, sul branch `claude/sprint-09-2-su-091` a partire da `1c03793`)

- **Database e migrazione additiva (`0032_recurrence_sessions`, 33 migrazioni `0000`–`0032`):** aggiunte `step_snapshot jsonb` e `rescheduled_at timestamptz` su `the_plan.recurrence_exceptions` e nuova tabella `the_plan.recurrence_occurrence_steps` (stato completamento per singola seduta + snapshot immutabile dei passi al primo avanzamento/chiusura/ripianificazione). Nessuna modifica a migrazioni preesistenti (`0000`–`0031`).
- **Motore ricorrenze, storico e riordino figlie (`recurrence.ts`, `recurrenceRoutes.ts`, `taskRead.ts`, `taskWrite.ts`, `taskRoutes.ts`):**
  - Nuove route: `POST /tasks/:id/recurrence/preview`, `PATCH /tasks/:id/occurrences/:key/steps/:stepId`, `PUT /tasks/:id/children/order`. Estese `PUT /tasks/:id/recurrence` (`effectiveFrom` per modifiche da una data in poi), `GET /tasks/:id/occurrences` (`asOf`, `includeMoved`, idratazione passi in batch O(1) query) e `PATCH /tasks/:id/occurrences/:key` (`reschedule`, `allowOutsideRange`, guardie `409 OCCURRENCE_COLLISION` e `409 OUTSIDE_SERIES`).
  - `autoCompleteChildren` su una serie completa automaticamente solo la singola seduta al 100%, mai il padre globale né le sedute future; senza opzione attiva la seduta attende la spunta finale.
  - `reorderChildren` riordina sorelle con `move` (`up`/`down`/`beforeId`/`afterId`/`toIndex`) o `orderedIds` preservando sorelle filtrate/nascoste alle loro posizioni relative, figlie completate al loro posto, campi intatti e controllo concorrenza `409 VERSION` (`childrenOrderToken`).
- **Dossier, 6 Mondi e JARVIS (`MissionRecurrencePanel.tsx`, `MissionStepsList.tsx`, `recurrencePreview.ts`, `MissionProjection.tsx`, `WorldMissionSheet.tsx`, `proposals.ts`, `tools.ts`, `protocol.ts`, `mock.ts`, `MissionDraftCard.tsx`):**
  - Dossier del Reattore e `WorldMissionSheet` dei 6 Mondi condividono lo stesso pannello (`Seduta`, `Storico` con ripristino scroll, `Regola` con anteprima date live e portata `Solo questa seduta` / `Questa e le successive`), la distinzione esplicita tra 5 date (`Pianificata per`, `Scadenza`, `Data della seduta`, `Termine della serie`, `Data di completamento`) e il riordino dei passi (drag + `Sposta su`/`Sposta giù`).
  - JARVIS estende `MissionOperation` con `scheduledOn`, `setRecurrence` e `patchOccurrence`: `MissionDraftCard` mostra mondo, priorità, frequenza, numero occorrenze, prima e ultima seduta e chip date; revisioni in chat aggiornano la stessa bozza; modifica+conferma non auto-applica; rollback atomico verificato anche su guasto di `recurrence_rules`.
- **Verifiche (PostgreSQL 18 isolato `audit` / `audit_qa` su loopback, zero accesso a `5432`/`5433`/`5434`):** `pnpm verify:migrations` (`33/33` migrazioni e 13 percorsi di aggiornamento), `pnpm lint`, `pnpm typecheck`, `pnpm check:infra` (`23/23` API + `7/7` Web), `pnpm --filter @the-plan/web test` (`225/225` su 31 file), `pnpm --filter @the-plan/api test` (`336/336` attivi su 45 file, inclusi tutti gli 11 scenari di `sprint-09-1-recurrence-order.integration.test.ts`), `pnpm build` e Visual QA reale nel browser Desktop `1440×900` + Mobile `390×844` (`0` errori console).
- **Correzione dopo la revisione di Antigravity (`bb88448`):** una seduta passata nata senza passi resta senza passi (`0/0`), anche se alla serie si aggiungono figlie in seguito. Le sedute passate mai toccate usano solo i passi esistenti a quella data. Lo snapshot si fissa alla chiusura della seduta e alla ripianificazione. Il caso è nel test d'integrazione `7b`, che prima della correzione falliva. `613c7b1` rende il collaudo JARVIS «9–10» indipendente dalle missioni lasciate da altri file.

### Sprint 09.2 · Missioni in primo piano (`5b43e48`, `332f775`, `ab5859b`, stesso branch del 09.1; unione in `dev` a cura di Raffaele)

Nessuna migrazione, nessuna dipendenza nuova. Home, anteprime dei mondi e pannello Missioni usano un solo ordine e gli stessi conteggi.

- **Lettura canonica (`apps/api/src/mission/focus.ts`, `focusRead.ts`, `focusRoutes.ts`; contratti in `packages/contracts/core/focus.d.ts`).** La regola è una funzione pura con data controllata Europe/Rome (`asOf`). Route in sola lettura:
  - `GET /missions/overview`: Home e sei mondi in una sola richiesta;
  - `GET /missions/focus`: elenco paginato, con `areaId` (anche `none`) e `q`;
  - `GET /missions/focus/:id/steps`: passi del ramo nell'ordine manuale del 09.1, con le completate al loro posto; per una serie, la seduta di oggi.
- **Ordine.** Prima la fascia di oggi: scadute, in scadenza, ripianificate per oggi, sedute di oggi, previste oggi, arretrati pianificati. Dentro ogni fascia contano, nell'ordine, la priorità del candidato, «In corso», la data più vecchia, il tipo di ragione (scadenza, poi seduta, poi pianificazione) e l'orario. Lo spareggio finale usa la data di creazione della principale e poi l'id, quindi l'ordine è totale e stabile fra le pagine. Il candidato può essere la principale o un suo passo: un passo urgente fa salire il padre e ne spiega il posto. Dentro il ramo, a parità, vale l'ordine manuale.
- **Arretrati pianificati (decisione di Raffaele, `332f775`).** Una missione aperta, pianificata per un giorno passato, senza scadenza né altre date future, entra in oggi come «Pianificata il 14 dic, non svolta», distinta da «Scaduta». Non vale per le serie e i loro passi: lì serve «Ripianifica».
- **Home (`Reactor.tsx`, `FocusReadout.tsx`).** Oggi mostra principale, ragione con il passo, priorità, mondo e quante altre ne restano. Attive mostra «N principali · M passi aperti». Gli impegni del calendario restano. Caricamento, errore e vuoto reale sono distinti. Fino a 1000 px di larghezza o 620 di altezza la sfera tiene titolo e ragione breve; il resto passa in una scheda in basso.
- **Anteprime dei mondi (`OrbitalNavigation.tsx`).** Nome del mondo, principali nell'ambito, una missione con la ragione, «Entra nel mondo». Nessuna richiesta al passaggio. Su touch il primo tocco sceglie il mondo, il pulsante della scheda entra.
- **Pannello Missioni (`MissionsPanel.tsx`).** Sezioni «Oggi» e «Altre attive», venti righe per volta. Un solo controllo del mondo, con «Senza mondo». Priorità con barre e parola. Stato, priorità e «+ Passo» rapidi nel menu «⋯». Con un mondo filtrato la nuova missione nasce lì e il composer lo dice. La spunta di una serie conclude solo la seduta di oggi e chiede conferma se restano passi aperti. Mondo, ricerca, rami e posizione sopravvivono alla chiusura del pannello e al ricaricamento della scheda.
- **Dossier.** La riga di una serie apre la seduta giusta. Alla chiusura il pannello riprende dalla riga di partenza, o da quella rimasta al suo posto se la riga è uscita dall'elenco.
- **Verifiche (19 dicembre 2026, PostgreSQL 18 su loopback, solo database `audit*`).** `pnpm lint` e `pnpm typecheck` senza errori, check:infra `23/23` API e `7/7` Web, API `375/375`, Web `234/234`, build API e Web. Nel browser, a 1440×900, 390×844 e in finestra stretta: tastiera, touch, titolo lungo, movimento ridotto, errore di rete, più pagine, e riepiloghi dopo completamento, scadenza, priorità e ripianificazione. Nessun overflow orizzontale negli header mobili dei sei mondi.
- **Misure prima e dopo** (453 righe di prova, stessi dati):

  | Voce | Prima | Dopo |
  |---|---|---|
  | richieste della Home | 5 | 3 |
  | richieste passando sui sei mondi | 6 | 0 |
  | richieste all'apertura di Missioni | 6 | 1 |
  | dati dell'elenco | 342,8 kB (tutto) | 13,2 kB (prima pagina) |
  | API per l'elenco, mediana | 75,1 ms | 9,4 ms |
  | clic → prima riga | 141–151 ms | 139–141 ms |

- **Limiti.**
  - Non provati: un telefono reale, un lettore di schermo, i dati personali.
  - `pnpm verify:migrations` non è stato rieseguito dopo `356b4cc`: il 09.2 non cambia lo schema e la `0032` è stata applicata più volte da zero su database vuoti.
  - `reactor-console.mjs` si ferma al passo «Account da ricollegare» anche con il frontend precedente al 09.2, perché preme Invio con il fuoco ancora sul menu account. Con un'attesa di 350 ms in una copia dello script passano 17 passi su 17. Lo script nel repository va ancora corretto.
  - Il database personale richiede la `0032`: prima un backup, poi `pnpm db:migrate`.
- **Base per il 09.3 · Timeline.** Riusare le occorrenze del Dossier (`GET /tasks/:id/occurrences`), il vocabolario di `FocusReasonKind` e le parole di `apps/web/src/missions/focusLabels.ts`, così arretrati, ripianificate e sedute hanno lo stesso nome ovunque. `GET /missions/focus` risponde su oggi e non è una lettura per intervallo: la settimana oggi + 6 parte da `GET /calendar`.

### Sprint 09.4 · JARVIS, strumenti e mondi (`d1905e2`, `16f0695`, `1be5cf7`, `a12fd7d`, `d4d7274`, `9a12dfe`, branch `claude/project-thread-x4zhmm` su `dev` a `317d375`)

Nessuna migrazione, nessuna dipendenza nuova. Masterprompt approvato da Raffaele con quattro scelte: gli strumenti di JARVIS passano al menu Strumenti del Dock insieme a Strategia, Connessioni tiene solo gli account; per THE BODY solo il percorso minimo; `/` torna alla chat; la prova con un account ChatGPT reale passa al 09.6.

- **Dock e Strumenti (`CommandDock.tsx`, `DockTools.tsx`, `jarvisTools.ts`, `dock.css`, `HolographicCenter.tsx`).** JARVIS è il pulsante centrale e resta al centro con qualunque numero di Dossier: con più di un Dossier aperto compare il menu «Dossier · N», nel Dock compatto il resto passa in «Altro». Strumenti raccoglie le sette viste di Strategia e la pagina Strategia, Task Matrix e Calendario, gli strumenti di JARVIS (Briefing, Memoria, Import, Autorizzazioni, Consumi, Impostazioni, Consulenza strategica) e la disposizione della plancia. Il menu si usa da tastiera ed Escape torna sul pulsante. `/` fuori da un campo di testo riporta alla chat con il fuoco nel composer.
- **Moduli 3D ritirati.** `Modules.tsx` è stato rimosso. I layout salvati che contengono la proiezione `modules` vengono caricati senza di essa (`retiredProjectionIds`). Il comando locale «apri moduli» risponde che la vista è stata ritirata.
- **Permessi mancanti nella chat.** Il contratto `permission_required` e `GET /ai/conversations/:id/outcomes` dicono quale capacità manca e per quale account. `PermissionNeedCard` porta ad Autorizzazioni con la riga evidenziata; dopo la concessione il riquadro diventa «Permesso concesso» e «Riprova la richiesta» rimette il testo nel composer. Autorizzazioni raggruppa i permessi per area e mostra anche le colonne delle proposte dei mondi. Il protocollo indica a JARVIS le capacità non concesse e gli vieta di dire al passato modifiche che non ha fatto.
- **Bozze verificabili.** Le modifiche a missioni esistenti mostrano prima → dopo per campo (`previewChanges.ts`, `ProposalFieldChange`): scadenza, priorità, stato, mondo, regola della serie e singola seduta, con il numero di sedute coinvolte e da quale data vale. La scheda distingue «Nuove missioni» e «Modifiche a missioni esistenti» e dopo l'applicazione offre «Apri la missione».
- **THE BODY dalla chat.** Le proposte dei mondi compaiono nella chat sotto il messaggio che le ha prodotte (`WorldProposalCard`). La bozza elenca gli esercizi trovati per nome e, a parte, quelli non trovati nel catalogo; un id inventato non produce alcuna proposta. Solo «Salva in THE BODY» scrive; dopo il salvataggio la scheda porta alla sessione o alla scheda creata.
- **Esito onesto.** Se una risposta completata dice di aver cambiato qualcosa ma nella conversazione non esiste una proposta né un permesso mancante, sotto compare «Nessuna modifica è stata fatta» con l'invito a chiedere la bozza (`replyOutcome.ts`).
- **Connessioni (`Connections.tsx`, `connectionCapabilities.ts`).** Account in uso in evidenza con ciò che JARVIS può fare con quell'account e i pulsanti per concedere quello che manca. Scollega e Rimuovi chiedono conferma dentro la scheda, senza finestre del browser. Altri account e «Collega un account» stanno sotto. «Torna alla chat» in alto.
- **Composer e script.** La bozza del messaggio sopravvive alla ricarica (`composerDrafts.ts`, chiave `the-plan.jarvis-drafts.v1`, al massimo 40 bozze per 30 giorni). `reactor-console.mjs` ora attende la chiusura del menu prima di inviare: il limite segnalato nel 09.2 è risolto (17 passi su 17).
- **Verifiche (19 dicembre 2026, PostgreSQL 18 su loopback, solo database `audit*`, simulatore).** `pnpm lint`, `pnpm typecheck`, `pnpm check:infra` (`23/23` API e `7/7` Web), Web `261/261` (36 file), API `377` superati e 8 saltati (59 file), `pnpm build`. Nuovi test: `sprint-09-4-permissions` e `sprint-09-4-drafts` (API), `sprint-09-4-chat-outcomes`, `sprint-09-4-connections`, `composer-drafts` e casi nuovi in `mission-drafts` (Web).
- **Collaudo nel browser (9 passi su 9).** JARVIS al centro con cinque Dossier aperti a 1440, 1024, 700 e 390 px: scarto massimo 0,01 px, nessuno scorrimento orizzontale. Menu Strumenti da tastiera, `/`, permesso mancante → Autorizzazioni → concessione → riprova, bozza THE BODY salvata e aperta, bozza di modifica con prima → dopo, risposta senza modifiche, Connessioni con conferma interna, bozza del composer dopo la ricarica. Nessun errore di pagina e nessuna finestra di dialogo del browser.
- **Limiti.**
  - Non provati: un account ChatGPT reale (rinviato al 09.6), un telefono reale, un lettore di schermo, i dati personali.
  - Nessun test d'integrazione per un permesso revocato mentre JARVIS sta rispondendo.
  - I comandi locali di testo (`resolveLocalCommand`) non hanno ancora un punto d'ingresso nell'interfaccia: la risposta su Moduli è verificata solo da test unitario.
  - Nella finestra JARVIS larga 620 px la tabella Autorizzazioni è stretta.
  - Gli script browser `jarvis-strategic.mjs`, `mission-projections.mjs` e `holographic-workspace.mjs` si fermano su attese superate già dal 09.0 (chat come proiezione, editor, due proiezioni all'apertura); `holographic-command-center.mjs` e `temporal-visual.mjs` non sono stati rieseguiti.

### Sprint 09.5.A · Schede THE BODY con JARVIS (`8a73671`, branch `claude/project-thread-jg0hnj` su `dev` a `4650ab4`)

Nessuna migrazione, nessuna dipendenza nuova. Masterprompt approvato da Raffaele con la parte facoltativa «missione collegata» (senza la sincronizzazione dall'allenamento live).

- **Nomi degli esercizi risolti dal server (`worlds/body/match.ts`).** Minuscole, senza accenti, parole in qualunque ordine, plurali semplici, alias italiani e inglesi, esercizi personali compresi, archiviati esclusi. Esito per nome: `found` (nome identico o candidato chiaro con tutte le parole chieste), `ambiguous` (fino a tre candidati vicini, per esempio «affondi»), `missing`. Soglie dichiarate in `matchThresholds` e coperte da test. La stessa regola filtra la ricerca dell'Atlante e di `body.exercises`. Nuovo strumento in sola lettura `body.exercises.match`.
- **Bozza come una scheda (`worlds/body/draft.ts`, contratto `BodyDraftView` in `world.body`).** JARVIS può scrivere gli esercizi per nome (`{name}`), per id o per riferimento (`{exerciseRef:$x}`). Il server sostituisce i nomi trovati con gli id e toglie dalla scheda gli ambigui e i mancanti, che restano elencati; le operazioni salvate contengono solo id. `BodyDraftView.tsx` mostra giorni della settimana, sedute, esercizi con dose («4 × 6–8 · rec. 2 min»), «Da scegliere», «Non nel catalogo», «Nuovi esercizi personali» e la missione collegata. Con scelte aperte JARVIS riceve l'esito e chiede quale esercizio usare (`followUp`).
- **Correzione in chat.** `proposals.body` aggiorna la bozza THE BODY già aperta nella conversazione (stesso titolo o unica aperta); `proposals.body.revise` la aggiorna per id. Il motore generale ha `reviseWorldProposal` con lo stesso controllo di revisione delle missioni; la conferma di una revisione superata è rifiutata (`proposal_changed`). La scheda mostra «Aggiornata · …» con esercizi aggiunti, tolti e prescrizioni cambiate (`diffBodyViews`). Le istruzioni di JARVIS ricevono le bozze THE BODY della chat.
- **Esercizi mancanti.** Solo se Raffaele lo chiede, `createExercise` (esercizio personale, storico con autore `agent`) nasce nella stessa conferma della scheda.
- **Missione collegata (F6).** `mission` su `createProgram`: con una sola sessione una missione padre ricorrente nei giorni della scheda con gli esercizi come passi; con più sessioni una figlia ricorrente per sessione. Usa le operazioni canoniche delle missioni (`applyMissionOperations`) nella stessa transazione e scrive `body_programs.task_id`. Ogni seduta ha il proprio progresso (09.1), la scheda resta alla versione 1. Senza `propose.missions` la bozza con missione è rifiutata con il motivo. Dossier del Reattore e scheda dei mondi mostrano «Scheda THE BODY · apri in THE BODY»; Schede mostra «Missione collegata». `GET /world/body/programs?taskId=`.
- **Casi difficili.** Un esercizio archiviato fra bozza e conferma blocca la conferma («Esercizi archiviati dopo la bozza…»), nulla è scritto. Doppia conferma con la stessa chiave: una sola scheda. Gli strumenti di THE BODY sincronizzano il catalogo prima di leggerlo: su un database nuovo, prima di aprire THE BODY, tutti gli esercizi risultavano mancanti (difetto presente anche nel 09.4).
- **Simulatore.** `#mock:scheda [missione]` (scheda lun/mer/ven con un esercizio da scegliere e uno mancante) e `#mock:scheda-rivedi` (4 serie sullo squat, affondi scelti, missione). `#mock:body` usa ora «Salto con la corda» come esercizio mancante: «Hip thrust con elastico» è correttamente «da scegliere».
- **Verifiche (19 dicembre 2026, PostgreSQL 16 su loopback, solo database `audit` e `audit_qa`, simulatore).** `pnpm lint`, `pnpm typecheck`, `pnpm check:infra` (`23/23` API e `7/7` Web), API `394` superati e 8 saltati (61 file), Web `266/266` (37 file), `pnpm build`. Nuovi test: `sprint-09-5-body.integration` (5 scenari) e `sprint-09-5-body-match` (API), `sprint-09-5-body-draft` (Web).
- **Collaudo nel browser (Playwright, 8 passi su 8).** Su database nuovo: richiesta → bozza con giorni e dosi → JARVIS chiede quale affondo → correzione in chat sulla stessa bozza → salvataggio → «Apri la scheda» e «Apri la missione» → Schede e scheda della missione collegate. Bozza a 700×900 e 390×844 senza scorrimento orizzontale. Nessun errore di pagina. Schermate nella cartella del progetto `sprint-09-5-a/`.
- **Limiti.**
  - Non provati: un account ChatGPT reale (09.6), un telefono reale, un lettore di schermo, i dati personali.
  - Completare un esercizio nell'allenamento live non spunta il passo della seduta della missione (variante esclusa dal perimetro).
  - JARVIS non modifica schede già salvate: si modificano in Schede.
  - La missione collegata vale per schede settimanali con giorno della settimana su ogni giorno; le fasi progressive diventano una sola serie per sessione.

### Sprint 09.5.B · Missioni di risparmio (`8d79580`–`2cfc2bf`, branch `claude/sprint-09-5-b-risparmio` su `dev` a `ea67cc5`)

Migrazione additiva `0033_savings_missions` (34 migrazioni `0000`–`0033`), nessuna dipendenza nuova. Il lavoro era stato iniziato da Antigravity, che aveva scritto il solo SQL della 0033 (`39f9801`). Decisioni approvate da Raffaele: una missione ha un solo risparmio, in qualunque mondo; raggiungere la cifra propone il completamento senza applicarlo; si può superare l'obiettivo; i versamenti automatici ricorrenti restano fuori.

**Verificata**

- **Registro dei versamenti.** La posizione `savings` del Centro Economico resta l'unica fonte e si collega alla missione (`economic_positions.task_id`). Con un registro il saldo deriva da saldo iniziale, versamenti e prelievi attivi; un vincolo del database impedisce saldi diversi dal registro. Correzioni e storni restano nello storico con il valore precedente. Ogni scrittura controlla la versione della posizione (`409 VERSION`). Prelievi oltre il saldo rifiutati (`OVERDRAW`).
- **Nessun doppio conteggio.** Un versamento può indicare l'entrata effettiva da cui proviene: l'entrata non cambia, la somma dei versamenti collegati non può superarla (`SOURCE`) e non può poi essere ridotta o annullata sotto quella quota. L'accantonato del Centro Economico è lo stesso numero della vista Risparmi.
- **API.** `GET /savings`, `/savings/sources`, `/savings/mission/:taskId`, `/savings/:id/contributions`; scritture per collegare, modificare, scollegare, versare o prelevare, correggere, stornare. `GET /missions/focus` aggiunge `savings` con una sola query, senza cambiare l'ordine 09.2.
- **Interfaccia.** «Obiettivo economico» (`savings/SavingsGoal.tsx`) uguale in Dossier, scheda dei mondi e THE BRIEFCASE: «150 / 1.000 € · 15%», cifra mancante, scadenza, ritmo necessario, «+ Versamento», prelievo, storico con «Corretto il … da 150 € a 120 €», «Obiettivo raggiunto» con «Completa la missione». Nuova vista «Risparmi» in Carriera & Finanze con le missioni di tutti i mondi e il totale. Centro Economico: collegamento alla missione e saldo in sola lettura. Home, pannello Missioni e lista dei mondi mostrano gli euro separati dai passi.
- **JARVIS.** Legge risparmi e storico; prepara versamenti, prelievi, correzioni e missioni di risparmio. La bozza mostra importo, data e saldo prima e dopo; nulla è scritto prima della conferma, e una doppia conferma scrive una sola riga. Nuovo permesso `propose.economy`, negato per impostazione nel personale. È un'eccezione dichiarata alla regola del 06.5: riguarda solo i versamenti, mai pagamenti, entrate o uscite.
- **Verifiche (19 dicembre 2026, PostgreSQL 18 su loopback, solo database `audit*`, simulatore).** `pnpm verify:migrations` (34 migrazioni, percorso P da 0032 con risparmi manuali e permessi conservati), lint, typecheck, `check:infra` (`23/23` API e `7/7` Web), build. API: 422 test in 64 file, eseguiti in quattro parti su database separati; i file che chiedono un nome di database preciso sono stati rieseguiti su quello (21 file, 81 test). Nessun fallimento residuo. Web `274/274` (38 file).
- **Collaudo nel browser.** `savings-missions.mjs`: 8 passi su 8 a 1440×900 e 390×844, nessun errore in console né contenuto tagliato. `jarvis-mission-drafts.mjs`: 17 passi su 17, dopo aver aggiornato un selettore superato dal 09.2.

**Implementata ma non verificata**

- Account ChatGPT reale (09.6), telefono reale, lettore di schermo, dati personali.

**Limiti**

- Il database personale richiede un backup e poi `pnpm db:migrate` per la 0033.
- `mission-projections.mjs` attende ancora la disposizione precedente al 09.0 e `briefcase-world.mjs` quella precedente al nuovo THE BRIEFCASE: non rieseguiti.

## Sprint 08 · Consolle continua, bozze e Missioni · 19 dicembre 2026

Il checkpoint `984660a` segue la PR #9 (`3f944f9`). La superficie centrale di JARVIS conserva le chat aperte e separa le bozze per conversazione e account. La chiusura di una scheda conserva la cronologia. Le bozze di missione introdotte in `dfeaf80` si possono rivedere prima della conferma. La lista Missioni offre ricerca e creazione rapida con il solo titolo. Il mondo si può assegnare dal Dossier. Il Dock distingue JARVIS da Connessioni.

**Verifica pre-push** su Windows con Node 24.22.3 e pnpm 11.25.0. Sono passati `pnpm lint`, `pnpm typecheck`, `pnpm check:infra` (23 API e 7 Web), `pnpm test` (215 Web e 341 API) e `pnpm build`. Sul database sintetico `audit` in ascolto solo su loopback alla porta 55869 sono state applicate 32 migrazioni su 32. Nessun cambio di schema o dipendenze in questo checkpoint. Solo simulatore e fixture. Il collaudo browser dello Sprint 08.3 precede la console attuale e non certifica la nuova disposizione.

Il JS iniziale misura 604,92 kB, 189,98 kB gzip (+1,82 kB gzip rispetto allo Sprint 08.2). I chunk dei pannelli misurano 26,84 kB gzip per JARVIS, 3,82 per il Dossier, 1,77 per la Timeline e 1,02 per Moduli. Vite segnala `index` e `Body3D` sopra 500 kB minificati e gli import sia statici sia dinamici di `Comments.tsx` e `DeskTools.tsx` in THE CYPHER.

## Sprint 08 · JARVIS operativo (pubblicato su `dev`)

Step 0: `864c44b` (lavoro 08.3 di Codex verificato, più due correzioni lint). Sprint 08: `a384afc`. Migrazione nuova: `0031_ai_reasoning_effort` (una colonna testuale facoltativa su `ai_messages`, 32 migrazioni `0000`–`0031`).

**Aggiornamento del 18 dicembre 2026.** Raffaele ha confermato che la prima connessione reale a JARVIS è stata testata con successo. La punta di `dev` su GitHub è stata verificata a `cdcc3c1`. Il seguito concordato è esaminare i difetti visivi del Reattore aperto.

**Verificata** (simulatore, PostgreSQL 18 isolato su `55432` con `audit`, `audit_qa` e `audit_before`; nessun accesso a `5432`/`5433`/`5434` né a `.env`):

- **Protocollo d'invio.** Stati accettato → in attesa → in corso → completato, interrotto o fallito. Ogni invio ha una chiave stabile: la stessa chiave con lo stesso contenuto restituisce lo stato salvato (anche dopo la fine), con contenuto diverso risponde `409 idempotency_conflict`. Messaggio utente e risposta nascono nella stessa transazione, con una sola generazione per conversazione.
- **Ripresa.** Dopo una ricarica o un cambio di vista JARVIS riapre l'ultima conversazione e riconcilia l'invio rimasto in sospeso. Lo stato arriva dalla cronologia con un polling limitato (da 0,8 a 5 secondi, al massimo 15 minuti). Chiudere la vista non interrompe la generazione.
- **Interrompi.** Colpisce la generazione giusta (per messaggio, o per chiave prima della conferma) e restituisce `stopping`, `not_running` o `already_finished`. Funziona anche dopo una ricarica, da una scheda che non ha lo stream.
- **Trasporto.** Attesa della prima risposta 45 s, inattività 120 s, ping SSE ogni 15 s, scollegamento oltre 1 MiB in coda. Nuovo tentativo solo prima del primo byte e solo per errori sicuri (connessione, 429, 5xx), rispettando `Retry-After` fino a 8 s. Uno stream troncato è un esito ambiguo, mai ripetuto. Il catalogo modelli ha un timeout di 15 s.
- **Selezione.** Connessione, profilo (Rapida, Bilanciata, Approfondita), modello e livello di ragionamento sono distinti. I livelli compaiono solo per i modelli che li documentano (OpenAI API: `gpt-6.3-astra` e `gpt-6.2-sol` da basso a massimo, `gpt-6.1-terra` e `gpt-6-luna` anche «nessuno»; ChatGPT non riceve il parametro). Suggerimenti per profilo: Approfondita `gpt-6.3-astra`, Bilanciata `gpt-6.2-sol`, Rapida `gpt-6.1-terra`. Il server fissa la selezione all'invio; se nel frattempo è cambiata il messaggio non parte e compare «La selezione è cambiata» con «Invia con questa selezione» o «Lascia nella bozza». Ogni risposta conserva connessione, modello e ragionamento, anche se la selezione cambia dopo.
- **Connessioni.** Il catalogo è caricato e memorizzato per connessione: l'interfaccia mostra solo l'elenco letto per la connessione attiva, quindi i modelli di un altro account non compaiono nemmeno per un istante. Se il catalogo non è disponibile resta visibile il modello configurato. Stati leggibili e azione di recupero per accesso in corso, non collegata, piano non autorizzato, credenziali scadute, non verificabile, limite raggiunto, errore, modello non scelto. Il re-login ChatGPT chiede di nuovo il consenso (`prompt=consent`) quando il piano non era stato autorizzato. Nessun fallback automatico fra connessioni.
- **Interfaccia.** In testa: chi risponde (connessione · modello · ragionamento) e fase. Area laterale compatta quando il pannello è più stretto di 536 px («Chat e account»). Un solo composer con Invia e Interrompi, Invio e Maiusc+Invio, nessun invio durante la composizione IME. Il testo resta nel composer se l'invio fallisce; «Invio non confermato» offre «Riprova» con la stessa chiave, senza duplicati. Nessuno scorrimento forzato, con «↓ Ultima risposta». Blocchi di codice e link solo `http`/`https` (`noopener noreferrer nofollow`); `javascript:` resta testo. Regione live separata senza un annuncio per ogni delta, movimento ridotto rispettato, cronologia paginata a 40 messaggi. Consumo per risposta indicato come misurato, non fornito o stimato.
- **Missioni.** «Quali missioni aperte ho in Università?» restituisce le stesse missioni del Reattore, con i permessi di lettura e condivisione.
- **Controlli.** `pnpm lint`, `pnpm typecheck`, `pnpm check:infra` (`23/23` API, `7/7` Web), Web `184/184`, API `286/286` su 51 file, `pnpm build`, `pnpm verify:migrations`. Prima delle modifiche 7 degli 8 nuovi test d'integrazione fallivano. Verifica visiva a 1440×900, 390×844 e 700×900.
- **Misure prima e dopo** (simulatore, mediana / p95 in ms, stesso database; «prima» è `864c44b`):

  | Intervallo | Prima | Dopo |
  |---|---|---|
  | clic → accettato | 8,8 / 16,0 | 7,7 / 9,8 |
  | accettato → avvio provider (server) | non misurato | 10 / 13 |
  | avvio provider → primo delta (server) | non misurato | 4 / 4 |
  | primo delta → testo nel DOM | 0,4 / 1,6 | 0,6 / 1,0 |
  | clic → stato finale salvato | 164,1 / 172,4 | 157,6 / 165,8 |
  | Interrompi → stato finale | 7,8 / 12,9 | 7,2 / 9,8 |
  | Interrompi → «Interrotta» visibile | 21,7 / 22,7 | 11,3 / 13,9 |
  | mutazioni DOM per risposta lunga (~1.240 delta) | 1.223 | 245 |

**Implementata ma non verificata:**

- Restano da documentare i singoli scenari di collaudo con OpenAI reale, oltre alla prima connessione confermata dal proprietario. I modelli e i livelli vengono dalla documentazione ufficiale letta il 18 dicembre 2026.
- Tempo fino al frame dipinto: non misurabile in modo affidabile, perché il pannello del browser usato era nascosto (circa 2 frame al secondo). Le misure sopra si fermano al testo nel DOM.

**Parziale/difettosa:**

- Una bozza lasciata nel composer non sopravvive alla ricarica della pagina (sopravvive al cambio di vista e agli errori d'invio).
- ChatGPT non documenta i consumi: le risposte mostrano «non forniti».

**Bloccata:**

- App personale: dopo questo Sprint l'API personale (in `--watch` sul checkout `dev`) segnala `migrations_required`. Serve un backup del database personale e poi `pnpm db:migrate`.

## Sprint 08.2 (Fase 1) · Rifondazione Grafica & Architetturale del Reattore Aperto: Plancia Olografica 3D (chiuso localmente su `dev`)

- **Pulizia radicale della scena (`HolographicCenter.tsx`, `CommandDock.tsx`):** rimossi il vecchio cerchio centrale da `420px` (`git rm JarvisConsole.tsx`, mantenendo intatto `localCommands.ts` per i test), la colonna fissa destra dei 7 bottoni Strategia (`.cc-strategy-dock`), la colonna verticale sinistra separata (`.cc-mission-dock`), la scritta volante `Comando locale ↗` e la lista duplicata `System Modules`.
- **Plancia 3D & Tab Spaziali Spostabili (`command.css`, `projection-content.css`, `Projections.tsx`, `useProjectionGestures.ts`):**
  - Top HUD minimale `.cc-topbar` (`THE PLAN // CORE HUD`, conteggio live missioni attive, `Chiudi ESC`), con scomparsa pulita di `.site-header` quando il Reattore è aperto (`cosmic.css`) e campo prospettico `OrbitalField` con parallasse GPU disattivabile con `prefers-reduced-motion`.
  - **Tab Spaziali 3D** animate con `motion/react` e icone vettoriali `lucide-react` (`strokeWidth={1.6}`): tab attiva a `translateZ(24px)` perfettamente dritta (`0°`) in vetro scuro ad alto contrasto con micro-angoli Stark e luce speculare perimetrale sul puntatore (`--pointer-x/--pointer-y`, zero re-render); tab in secondo piano a `translateZ(-24px) scale(0.978) rotateY(±2deg)`; **fisica 3D in trascinamento** (`translateZ(40px)` + inclinazione dinamica `±6°` basata sulla velocità del puntatore con smorzamento `rAF` GPU e ritorno a molla al rilascio). `Escape` esce prima dalla modalità Focus e poi chiude il Reattore.
  - **Apertura iniziale ampia e azione `arrange` (`workspaceLayout.ts`):** il Reattore si apre pulito su una singola tab **`Missioni`** centrata e ampia (`62%` su desktop) con tutta la gerarchia e i controlli inline dello Sprint 08.1 ben ariosi; `Moduli 3D` ospita la nuova tela radar HUD dei 6 Personal Worlds con conteggi live (griglia simmetrica `3×2`, pronta per Three.js Fase 4).
- **Dock Olografico Unico (`CommandDock.tsx`):** singola barra flottante traslucida in basso con `Universo`, i 4 pilastri (`Missioni`, `Timeline`, `JARVIS`, `Moduli 3D`) con micro-indicatori di stato, eventuali pillole integrate delle proiezioni missione, **`Ordina`** (`arrange` automatico senza sovrapposizioni per 1, 2, 3 o 4+ tab) e **`Reset`**.
- **Verifiche (zero modifiche a `apps/api/**` o migrazioni):** `pnpm lint` (`0` errori), `pnpm typecheck` (`3/3`), `pnpm check:infra` (`23/23` API + `7/7` Web), `pnpm --filter @the-plan/web test` (`166/166` su 25 file, inclusi 9 test in `workspace-layout.test.ts` con `arrange`), `pnpm build` (`index` `599.07 kB` / `188.16 kB` gzip, `+4.0 kB` gzip per `lucide-react` + `motion/react` + Radar HUD) e Visual QA reale nel browser Desktop `1440×900` + Mobile `390×844` su PostgreSQL 18 isolato `audit_qa` (`0` errori console/pagina, `0` HTTP `4xx/5xx`, `0` overflow orizzontali su mobile, `0` sovrapposizioni header).

## Sprint 08.1 · Gerarchia Visiva delle Missioni (Padre → Figlie) e Controlli Rapidi Inline nei 6 Mondi e nel Reattore (chiuso localmente su `dev`)

- **Gerarchia condivisa (`apps/web/src/missions/missionHierarchy.ts`):** `buildMissionHierarchy` costruisce alberi `Padre → Figlie` stabili (`sortOrder` → ordine query → `createdAt` → titolo) e anti-ciclo a partire dai dati canonici `TaskSummary` senza nuove migrazioni DB (`31` migrazioni `0000`–`0030` invariate). Regola anti-sparizione garantita con filtri e ricerca: le figlie attive con padre completato o fuori area restano visibili a livello radice con indicatore contestuale (`↳ <padre>` / `↳ Sotto-missione`), mentre la ricerca mantiene visibili ed espansi i rami padre-figlia corrispondenti. Stato espanso/compresso persistito in `sessionStorage` per mondo/vista; profondità indentata con cap sicuro per desktop e mobile `390px`.
- **Controlli rapidi inline accessibili (`MissionInlineControls.tsx` + `mission-inline.css`):** pillole custom da tastiera (`listbox`, `Escape`, click-outside, auto-allineamento anti-clipping) armonizzate automaticamente con tutte e 6 le palette dei mondi (`BREAK`, `CYPHER`, `MIND`, `BRIEFCASE`, `BODY`, `ACADEMY`) e con l'HUD ciano di Mission Control: **Spunta `○ / ✓`** (con striscia inline *Solo la missione padre / Padre e figlie attive (N) / Annulla* via `/tasks/:id/tree` e `POST /tasks/:id/complete`), **Stato** (`Da fare · In corso · In attesa · Bloccata`), **Priorità** (`Bassa · Normale · Alta · Critica`) e **`+ Figlia`** con form inline indentato che eredita `areaId` e `projectId` del padre. Gestione per-riga degli errori e dei conflitti `409` (`VERSION` e `OPEN_DEPENDENCIES`).
- **Scheda `WorldMissionSheet` & Reattore `Mission Control`:** `WorldMissionSheet.tsx` aggiunge il banner gerarchico (`↳ Missione figlia di…` con salto `Apri missione padre ↑`), il selettore **«Missione padre»** anti-ciclo (`descendantIdsOf`) e il supporto completo di `parentId` in `buildMissionPatchPayload` e `?parent=` in `WorldHost.tsx`. `Projections.tsx` porta l'intero albero espandibile e i 4 controlli rapidi inline dentro Mission Control con paginazione per radici visibili, conteggi deduplicati intatti e zero scrollbar orizzontale.
- **Verifiche (PostgreSQL 18 isolato `audit` / `audit_qa`, zero accesso a `5432`/`5433`/`5434`):** `pnpm lint`, `pnpm typecheck`, `pnpm check:infra` (`23/23` API + `7/7` Web), `pnpm verify:migrations` (`31/31` migrazioni), `pnpm --filter @the-plan/web test` (`165/165` su 25 file, inclusi 7 test in `world-missions.test.tsx`), `pnpm --filter @the-plan/api test` (`263/263` su 49 file), `pnpm build` e Visual QA reale nel browser Desktop `1440×900` + Mobile `390×844` su `THE BREAK`, `Reattore → Mission Control`, `THE CYPHER` e `THE MIND` (`0` errori console/pagina, `0` HTTP `4xx/5xx`, `0` overflow orizzontali nelle viste Missioni, sincronizzazione 1:1 verificata dopo reload).

## Sprint 07.15 · Redesign di THE BODY e integrazione con THE ACADEMY (chiuso localmente su `dev`)

- **Integrazione.** `feat/body-redesign` (`6d58bd9`) e `codex/academy-redesign` (`a0c976e`) sono uniti in `dev` a `9484012`, senza conflitti e senza push. Nessuna migrazione nuova: restano 31 (`0000`–`0030`).
- **THE BODY, cinque sezioni:** `Corpo 3D`, `Esercizi`, `Schede`, `Recupero`, `Missioni`. Un solo corpo 3D interattivo sostituisce portale, sagome 2D e pagina Anatomia. I vecchi indirizzi (`anatomia?s=`, `storico`) portano alla pagina corrispondente. Senza WebGL i muscoli si scelgono dall’elenco.
- **Addominali e gruppi:** le guaine che coprivano il retto dell’addome sono ritagliate al caricamento (`anatomy/surgery.ts`), `body.glb` è invariato. `muscleGroups.ts` raccoglie le strutture in 24 gruppi e 6 regioni, usati da corpo, catalogo, selettore e modulo degli esercizi.
- **Missioni:** il titolo proposto da THE BODY viaggia nell’indirizzo (`titolo`) e `WorldMissionsView` lo passa alla scheda condivisa, quindi resta dopo un ricaricamento.
- **THE CYPHER, correzione:** una sessione chiusa pochi millisecondi dopo l’avvio poteva ricevere un `409`, perché `started_at` usa l’orologio di PostgreSQL e `ended_at` quello di Node. Ora la fine non precede mai l’inizio.
- **Verifiche (PostgreSQL 18 isolato `audit`):** `lint`, `typecheck`, `build`, `check:infra` (`23/23` API + `7/7` Web), Web `162/162` su 25 file, API `263/263` su 49 file. In Chrome superati `academy-redesign.mjs` e `academy-world.mjs` sul codice unito e `body-world.mjs`, riscritto per le nuove pagine, con e senza WebGL. Su THE BODY controllate 20 viste a `390×844` senza scorrimento orizzontale.
- **Limiti:** telefono fisico, Safari e Firefox non provati. L’elenco esercizi dell’API non contiene i muscoli secondari: la pagina li ricava con 29 piccole richieste.

## THE ACADEMY · Redesign (integrato su `dev` il 17 dicembre 2026)

Il checkpoint del codice è `bc4a724`, basato su `dev` locale a `697e7cd`. La [mappa delle pagine](worlds/academy/sprint-07-academy-design.md) descrive Libro, Materie, Agenda e Missioni, le funzioni secondarie e i collegamenti precedenti. L’[architettura](worlds/academy/sprint-07-academy-architecture.md) documenta anche come ripetere il collaudo.

- **Missioni.** Analisi → Integrali → «Ripassare l’integrazione per parti» ha conservato area Università, priorità normale, argomento e ID fra scheda, Mission Control e fonte restituita da JARVIS. Le liste mostravano 3 attive dopo il piano e 5 dopo le creazioni rapida e con dettagli. Riapertura del piano senza duplicati. Lettura e condivisione negate separatamente. Una proposta del simulatore ha atteso conferma e la conferma ripetuta ha prodotto una sola missione.
- **File condivisi.** `registry.ts` e `WorldShell.tsx` gestiscono gli alias e la sezione attiva. `WorldMissionSheet.tsx` gestisce titolo iniziale, argomento facoltativo e focus. `apps/api/src/ai/providers/mock.ts` riconosce la domanda sulle missioni aperte in Università e usa la ricerca autorizzata. Mission Control, schema, migrazioni e dipendenze invariati.
- **Verifiche su Windows.** Node 24.22.3, pnpm 11.25.0. Superati lint, typecheck, check:infra (23 API + 7 Web), test (149 Web + 263 API, nessun salto) e build. Vite segnala chunk oltre 500 kB e import sia statici sia dinamici in THE CYPHER per `Comments.tsx` e `DeskTools.tsx`. Applicate le 31 migrazioni esistenti sui database di collaudo. Nessuna modifica di schema che richieda `verify:migrations`.
- **Chrome.** Web 5341, API 3241 e PostgreSQL 55841 su loopback con dati sintetici. Verificati 1440×900 e 390×844, area di scrittura 390×480 simulata, titoli lunghi, sfoglio, movimento ridotto, editor, ritorni, pagina mancante, focus e scheda negli altri cinque mondi. JARVIS verificato tramite API con simulatore. Nessun dispositivo mobile fisico o provider reale.
- **Ripetibilità.** Le prime prove della suite hanno evidenziato un database vuoto e il requisito del nome esatto `audit` per alcune suite. Due prove browser contemporanee hanno creato due record omonimi in `audit_review`. Le verifiche finali usano `audit` migrato per la suite e due esecuzioni consecutive su `audit_preview` per le missioni. Gli ID della missione e del piano sono rimasti invariati.

## Sprint 07.13 · Redesign Completo di THE MIND ("Calm Lunar Sanctuary", Observatory, Quiet Room & Missioni) (chiuso localmente su `dev`)

- **Navigazione unica a 4 pilastri & taglio radicale:** `apps/web/src/worlds/mind/manifest.ts` ridotto a **4 destinazioni** (`Sanctuary`, `Observatory`, `Quiet Room`, `Missioni`) in una sola barra `WorldShell` (`ownsBar` attivo, nessun link duplicato). Eliminate con `git rm` le 6 stanze frontend dismesse (`ThoughtUniverseRoom`, `MirrorRoom`, `JournalRoom`, `ConnectionRoom`, `PhilosophyRoom`, `MemoryPalaceRoom`) con fallback dolce su `Sanctuary` per vecchi percorsi e **zero modifiche** a `apps/api/drizzle/**`, tabelle o route API `/world/mind/**`. Sostituita la doppia barra `.mind-topbar` con *Whisper Controls* traslucidi flottanti (`◐ Discreto`, `Vault`, `JARVIS`) ripuliti da riferimenti alle stanze rimosse.
- **Home · `Sanctuary` (`#/mondo/mind`):** importata e ottimizzata l'opera approvata (`apps/web/src/worlds/mind/portal/assets/sanctuary.jpg`, `91.8 kB`, `1152×864`), fusa nello `StarField` tramite maschera radiale morbida; 3 punti focali interattivi e accessibili da tastiera/puntatore sulla scultura (*Sfera lunare* → `Quiet Room`, *Anelli dell'astrolabio* → `Observatory`, *Specchio d'acqua* → `Missioni`) affiancati dalla Sanctuary Card poetica con 3 accessi diretti visibili above-the-fold su desktop e mobile.
- **`The Observatory` (`#/mondo/mind/observatory`):** rimosso il `select` morto verso il Diario; nuovo check-in calmo *"Momento di ascolto"* con 3 percezioni primarie a selettori lunari morbidi, cassetto chiuso *"Altre sfumature"* (4 percezioni secondarie + consenso JARVIS), grafico SVG **Onde Lunari** a curve Bézier lisce con aree sfumate traslucide, barre orizzontali sottili su scala 5, cronologia ariosa con conferma eliminazione inline e copertura completa della *Modalità discreta*, più pulsante `+ Crea una Missione per il tuo equilibrio` verso `#/mondo/mind/missioni?task=new`.
- **`The Quiet Room` (`#/mondo/mind/quiet`):** spazio immersivo senza cornici esterne, 3 sole modalità (`Quiete`, `Respiro`, `Presenza`), globo multi-alone sincronizzato con continuità `rAF` alle fasi respiratorie (`computeBreathingPhase`), 3 preset a un tocco (`4·2·6`, `4·4·4`, `5·0·7`) + toggle discreto `Personalizza ritmo` (zero `<input type="number">` grezzi), dock flottante minimale e suono ambientale Web Audio API con fade-in/fade-out `1.2s` senza click e chiusura pulita dell'`AudioContext`.
- **`Missioni` & `WorldMissionSheet`:** tema dedicato *Lunar Stillness* in `world-missions.css` e `world-mission-sheet.css` (`[data-world-missions="mind"]`, `[data-wms-world="mind"]`), creazione rapida nell'area `lavoro-mentale`, modifica in overlay sopra la lista sfocata e sincronizzazione immediata con Mission Control nel Reattore aperto.
- **Verifiche (PostgreSQL 18 isolato `audit` / `audit_qa`, zero accesso a `5432`/`5433`/`5434`):** `pnpm lint`, `pnpm typecheck`, `pnpm check:infra` (`23/23` API + `7/7` Web), `pnpm verify:migrations` (`31` migrazioni `0000`–`0030`), `pnpm --filter @the-plan/api test` (`263/263` su 49 file), `pnpm --filter @the-plan/web test` (`138/138` su 23 file, inclusi 5 test aggiornati in `mind.test.ts`), `pnpm build` (`MindWorld` chunk `9.00 kB` / `3.56 kB` gzip) e Visual QA reale nel browser su Desktop `1440×900` e Mobile `390×844` (`0` errori console/pagina, `0` HTTP `4xx/5xx`, `0` overflow orizzontali, `0` link troncati su mobile).

## Sprint 07.12.1 · Rifinitura di THE CYPHER: archivio, scrittura, commenti, microfono

- **Verificata — Taccuino:** una pagina si archivia dal menu della scheda o dal menu `Pagina ⋯` dell'editor, con conferma che riporta il titolo; esce dall'elenco e da «Riprendi scrittura» e si ripristina da `Archivio` o con `Annulla`. Con modifiche in sospeso il testo viene prima salvato; con un conflitto `409` aperto l'archiviazione è bloccata.
- **Verificata — Ritocchi successivi:** un testo si può anche eliminare per sempre (`DELETE /texts/:id`, dalla scheda, dall'archivio o dall'editor, sempre con conferma): spariscono commenti, versioni e flow del testo, restano Barre Sparse, registrazioni e sessioni. Nello Studio c'è un solo menu: accanto al palco su desktop, la barra in alto su telefono. Sotto ogni pagina resta spazio per scendere.
- **Verificata — Editor:** una barra (stato, `Commenti`, `Pagina ⋯`), titolo e versi sullo stesso foglio; struttura, dettagli, Barre Sparse e Retorica si aprono a richiesta. Rimossi Analisi, Performance, Revisioni e il motore linguistico `lang/` (lo usava solo l'Analisi); i vecchi indirizzi riportano alla pagina. Snapshot, `overrides` e route API restano.
- **Verificata — Commenti:** note personali (`cypher_annotations`, tipo `nota`) sulla pagina o su un verso. La migrazione additiva `0030_cypher_comments` rende `line_id` facoltativo e aggiunge `anchor` (`line`/`page`/`lost`) e `last_line`. A ogni salvataggio del testo l'API segue i versi (`anchors.ts`); se il verso non è determinabile il commento resta con la citazione originale. Le annotazioni dell'analisi e di JARVIS restano separate, in sola lettura.
- **Verificata — Retorica e Studio:** solo rifinitura visiva per l'atlante; il microfono SVG originale è un unico comando (`Riprendi scrittura` / `Nuova pagina`), senza accesso al microfono del dispositivo.
- **Verifiche (PostgreSQL 18 isolato `audit`):** `lint`, `typecheck`, `build`, `check:infra` (`23/23` + `7/7`), `verify:migrations` (`31` migrazioni, percorsi `A`–`O`), API `263/263` su 49 file, Web `138/138` su 23 file (in meno i test del motore linguistico rimosso). Chrome a `1440×900` e `390×844` con `cypher-world.mjs`: 13 percorsi, nessun errore di pagina, console o risorsa.
- **Implementata ma non verificata:** tastiera su telefono fisico (provata solo riducendo l'altezza della finestra), Safari e Firefox. La `0030` non è stata applicata al database personale.

## Sprint 07.11.1 · Nuova Scheda Missione in Overlay Armonioso & Pulizia Missioni (chiuso localmente su `dev`)

- **Pulizia `WorldMissionsView`:** rimosso definitivamente il link esterno `Progetti e area ↗`; `+ Nuova con dettagli` e il clic su qualunque missione/«Dettagli» mantengono l'utente dentro il mondo corrente aprendo la scheda in overlay (`#/mondo/<worldId>/missioni?task=<id>` / `?task=new`), preservando montata e visibile la lista del mondo in sottofondo (`WorldHost` non rimonta la vista al cambio di `?task`). Palette *Warm Analog Listening Room* armonizzata in `[data-world-missions="break"]` senza blu/ciano freddi; intatte le integrazioni CYPHER (`initialTitle`, `initialProjectId`, `projectTitles`).
- **Nuova `WorldMissionSheet` (`apps/web/src/worlds/shell/WorldMissionSheet.tsx`):** dossier editoriale unico senza 7 tab burocratiche — spunta circolare tattile + titolo editabile inline, striscia rapida a 4 proprietà (`Stato`, `Priorità`, `Scadenza`, `Pianificata il`), Descrizione e Appunti operativi, Sotto-missioni/Passi con spunta e creazione inline live, Link & Risorse cliccabili `↗`, Etichette, accordion chiuso `Opzioni avanzate` (durata stimata, altre aree, link discreto *Apri nel Reattore ◈*), footer con `Sposta nel Cestino` a conferma inline e `Salva modifiche` / `Crea missione` con gestione versione `409` senza perdita bozza. `TaskDetail.tsx` invariato per Task Matrix e proiezioni del Reattore.
- **Verifiche:** `pnpm lint`, `pnpm typecheck`, `pnpm check:infra` (`23/23` API + `7/7` Web), `pnpm --filter @the-plan/web test` (`189/189` su 24 file, inclusi 4 nuovi test in `world-missions.test.tsx`), `pnpm build` e Visual QA browser su ambiente sintetico isolato `audit_qa` Desktop `1440×900` e Mobile `390×844` (`0` errori console, `0` HTTP 4xx/5xx, `0` overflow mobile, aggiornamento live in background e chiusura `Esc`/`✕`).

## Sprint 07.12 · Redesign di THE CYPHER: Studio, Taccuino, Retorica, Missioni (chiuso localmente su `dev`)

- **Struttura:** una sola barra con quattro destinazioni. Rimossi dal frontend `freestyle/`, `mic/`, `flow/`, `lexicon/`, `journal/`, `archives/`, `artist/`, `Dashboard`, `RecordForm`, Idea Bank, Workshop e il generatore di rime. Gli indirizzi dismessi reindirizzano. Tabelle, dati, migrazioni e route API preesistenti non sono stati toccati.
- **Retorica:** atlante con ricerca istantanea, categorie, `★ Nel mio arsenale` e `Da approfondire`, scheda con esempi rap e di scrittura, differenze cliccabili, figure personali, barre e appunti propri, creazione di una Missione o di uno spunto. Tutto in `cypher_records` (`technique-note`), senza migrazioni.
- **Taccuino:** `Testi · Barre Sparse · Progetti`. Editor con salvataggio automatico serializzato, gestione dei conflitti `409`, Revisioni, Concentrazione, Analisi, Performance, pagina `Carta / Notte` e cassetto con Barre Sparse, Retorica, Dettagli & Struttura. Il vecchio diario resta consultabile.
- **Missioni:** vista canonica condivisa con area `rap`, precompilata da figure, testi e progetti, sincronizzata con Mission Control.
- **Verifiche (PostgreSQL 18 isolato):** `lint`, `typecheck`, `check:infra` (`23/23` + `7/7`), API `260/260` su 49 file, Web `185/185` su 23 file, `build` (JavaScript di THE CYPHER da circa 201 a circa 114 kB). Collaudo in Chrome headless a `1440×900` e `390×844` con `apps/web/test/browser/cypher-world.mjs`: 8 percorsi, 0 errori di pagina, di console o di risorsa, nessuno scorrimento orizzontale. Non provati: telefono fisico, Safari e Firefox.

## Sprint 07.11 · Redesign Elegante di THE BREAK & Missioni nei 6 Mondi e nel Reattore (chiuso localmente su `dev`)

- **Home di THE BREAK (*Warm Analog Listening Room*):** giradischi (`turntable.webp`, `record.webp`, fisica di rotazione, snap, puntatore e tastiera/ARIA) preservato integralmente. Rimossi hero gigante, «Vista compatta» e Tracklist inferiore; 4 solchi a 90° (`01 Libri`, `02 Ascolti`, `03 Glossario`, `04 Missioni`) collegati alla nuova Sleeve Card editoriale laterale; barra superiore unica in `WorldShell` (`Giradischi · Biblioteca · Missioni` + icona secondaria `Archivio & Import`). Eliminati dal frontend i moduli dismessi (`labs/`, `Dashboard`, `School`, `Workshop`, `Records`, `forms`, `learning`), preservando integralmente DB, `break_audio_files` e route `/world/break/audio/**` per `THE CYPHER`.
- **Nuova Biblioteca (`#/mondo/break/biblioteca`):** tre viste istantanee con contatori (`Libri`, `Ascolti`, `Glossario`). In **Libri**: scaffale `2:3`, raccolte iniziali `Rap` e `Piano` + gestione completa raccolte personalizzate (crea, rinomina, riordina, elimina senza cancellare i libri), appartenenza multi-raccolta con scheda e stato lettura unici (`Da leggere` ↔ `Letto ✓`), copertine via URL o upload locale (nuova tabella `the_plan.break_cover_files` in migrazione additiva `0029_break_library`, file salvati in `.local/attachments/break/covers`), copertine rilegate tipografiche di fallback e drawer laterale con distinzione fra *Rimuovi dalla raccolta* ed *Elimina dalla Biblioteca*. In **Ascolti**: sleeve `1:1` per `Album` e `Brani` con stato rapido `Da ascoltare` ↔ `Ascoltato ✓`, integrazione senza duplicati del catalogo `release`/`listening` e placeholder sleeve/vinile. In **Glossario**: dizionario editoriale con barra rapida `A–Z`, categorie, ricerca istantanea e distinzione `Catalogo` / `Personale`.
- **Missioni nei 6 Mondi e nel Reattore Aperto:** vista canonica `#/mondo/<id>/missioni` condivisa in `WorldHost`/`WorldShell` per tutti e 6 i Personal Worlds (`BODY`, `ACADEMY`, `BRIEFCASE`, `CYPHER`, `MIND`, `BREAK`) con creazione titolo-only, toggle `Attive`/`Completate`/`Tutte`, completamento/riapertura rapida, link a `Mission Architect` (`TaskDetail`, con etichetta di ritorno aggiornata in `navigationContext.ts`) e proiezione `◈`. In **Mission Control** (Reattore aperto): conteggi veritieri deduplicati multi-area, filtri `Tutte` + 6 Mondi + `Senza area` + `Completate`, ricerca e paginazione progressiva su tutte le missioni (inclusa priorità normale), apertura come proiezione olografica e supporto server per `active=true`, `completed=true`, `areaId=none` e `totalUnassigned`.
- **Verifiche (PostgreSQL 18 isolato `audit` / `audit_qa`, zero accesso a 5432 o `.env`):** `pnpm lint`, `pnpm typecheck`, `pnpm check:infra` (`23/23` API + `7/7` Web), `pnpm verify:migrations` (`30` migrazioni `0000`–`0029`, `14` percorsi `A`–`N` identici), `pnpm test` (`258/258` API su 49 file + `175/175` Web su 22 file), `pnpm build` (chunk `BreakWorld` ridotto a `53.61 kB`) e Visual QA reale nel browser su Desktop `1440×900` e Mobile `390×844` (11 schermate, `0` errori console, `0` HTTP 4xx/5xx, verifica persistenza multi-raccolta dopo reload, audio BREAK–CYPHER, flusso Missioni end-to-end BREAK → Reattore → Proiezione → BREAK e tutti i 6 mondi).

## Sprint 07.10 · Riordino completo del repository (chiuso)

Lo Sprint 07.10 è chiuso con tre step senza modifiche funzionali o visive: 07.10.1 (documentazione e `.local`), 07.10.2 (contratti e backend), 07.10.3 (frontend). Nello Step 3 gli import di `apps/web` usano `@the-plan/contracts/...` e gli shim temporanei sono stati eliminati; `packages/contracts/` contiene solo `index.d.ts` e le directory `core/`, `jarvis/`, `strategy/`, `worlds/`. `missions/worlds/` è diventata `missions/world-profiles/`. In `apps/web/src/worlds/` mind, body, break e briefcase hanno `portal/`, `rooms/` (e `panels/` per mind), mentre `manifest.ts`, il router del mondo e il CSS principale restano nella radice di ciascun mondo; il client di BREAK è `api.ts`. I test web sono in `apps/web/test/{infra,worlds,unit,browser}`. Chiuso anche l'ultimo calcolo fragile dei percorsi `.local` in `break/audio.ts` e `cypher/takes.ts`. Verifiche: lint, typecheck, build, `check:infra`, Web `175/175`, API `258/258` su PostgreSQL isolato e smoke in Chrome su 58 rotte (home, strategia, task, calendario, stato, settore e tutti i sei mondi con le loro stanze) con 0 errori console e 0 risposte HTTP 4xx/5xx su chunk, CSS e immagini.

## Sprint 07.10.2 · Riordino contratti e backend

Nessuna modifica funzionale, HTTP o DB; `apps/api/drizzle/**` e `apps/web/**` intatti. `packages/contracts/` è organizzato in `core/`, `jarvis/`, `strategy/`, `worlds/` (più `index.d.ts`), con `exports` per i subpath di dominio e per tutti i subpath piatti storici; (gli shim transitori per `apps/web` sono stati rimossi nello Step 3). `apps/api/src/db/` ha `core/` e `worlds/` per gli schemi; `apps/api/test/` ha `infra/`, `worlds/`, `unit/`, `integration/`; il catalogo BREAK è in `worlds/break/data/`. I percorsi `.local/attachments` dei moduli allegati usano `repoRoot`. Verificati lint, typecheck, build, `check:infra`, `verify:migrations` (29 migrazioni), API `258/258` su PostgreSQL isolato e Web `175/175`.

## Sprint 07.10.1 · Riordino documentale e pulizia `.local`

Riordino strutturale senza modifiche a logica, UI, schema o migrazioni. In `docs/` restano `STATUS.md` e `INFRASTRUCTURE.md`; il resto è in `docs/core/` (documenti di fondazione), `docs/worlds/` (contratto parallelo dello Sprint 07 e una cartella per mondo) e `docs/sprints/` (documenti degli Sprint 01–06 e rapporto 07.9). Aggiornati i riferimenti in README, AGENTS, AI_CONTEXT e nei commenti del codice. Rimossi da `.local/` i cluster PostgreSQL e gli artefatti di collaudo degli Sprint 01–04; i vecchi backup sono in `.local/backups/archive/`.

## Sprint 07.9 · Audit repository e ambiente Windows

Audit del 16 dicembre 2026 sul checkpoint `ad963f7`. Il checkout principale `dev` è l’unica worktree. Rimosse cinque worktree integrate e sei branch locali conclusi. La build è stata rigenerata e lo smoke con Chrome ha verificato il Command Center, la navigazione e tutti e sei i Personal Worlds su Demo Universe sintetica.

Resta aperto il bootstrap da un database demo vuoto. Il launcher funziona dopo la preparazione canonica, verificata su un cluster dedicato. Il rapporto raccoglie i risultati completi, le verifiche browser storiche e le risorse preservate. Sprint 08 in attesa di incarico. [Rapporto Sprint 07.9](sprints/sprint-07.9-repository-cleanup-report.md)

## Sprint 07 · Chiusura completa su `dev` (PR #7)

Lo Sprint 07 è **chiuso e integrato su `dev`** con la PR #7 (`fc3fe52`), che unisce THE BREAK (`0028_world_break`) agli altri cinque Personal Worlds già presenti (THE BODY, THE ACADEMY, THE BRIEFCASE, THE CYPHER, THE MIND) e a HOTFIX INFRA-01. Tutti e sei i mondi sono attivi sul registro API/Web, coperti da `CORE_TABLES`, dal Migration Guard (`29` migrazioni `0000`–`0028`) e dalla pipeline CI estesa ai database specialistici (`175/175` Web, `258/258` API su Windows, `257 passed | 1 skipped` DPAPI su Ubuntu). Il collegamento BREAK–CYPHER impiega riferimenti `break:<versionId>` e riproduce solo file audio effettivamente disponibili. [Consegna e verifiche](worlds/break/sprint-07-break-summary.md).

Il backlog post-Sprint 07 comprende collaudi hardware MIDI e microfono reale, Safari/Firefox, time stretching indipendente, ampliamento del rimario italiano, provider JARVIS reale, cifratura applicativa di MIND, collegamento facoltativo BREAK–MIND, protezione backup, branch protection e controlli obbligatori, CI multipiattaforma compreso DPAPI Windows, revisione estetica e delle prestazioni e importazione personale. Le prove hardware e con dati personali riguardano l’utilizzo personale; le altre voci sono miglioramenti successivi.

## Sprint 07.F · THE MIND

Mondo dell'area `lavoro-mentale` (*Inner Operating System — Clarity. Balance. Awareness.*), sviluppato sul branch isolato `feature/world-mind` e integrato su `dev` con la PR #6. Migrazione `0027_world_mind` verificata su PostgreSQL 18 isolato da zero e in aggiornamento dai checkpoint precedenti (`0003`–`0026 → 0027`, schema identico). Otto stanze (The Observatory, The Mirror, The Journal, Thought Universe, The Philosophy Room, The Memory Palace, The Quiet Room, The Connection Room) su un unico Inner Journal Engine, Mental Observatory deterministico, Inner Vault & Privacy (modalità discreta, isolamento contesto globale AI, revoca massiva, blocco UI locale facoltativo distinto dalla cifratura a riposo rinviata allo Sprint 09, export JSON/Markdown) e JARVIS Reflective Companion (`Listen`, `Reflect`, `Organize`, `Explore`, `mind.*`, `proposals.mind`). Zero dipendenze npm aggiuntive; impatto sul bundle principale +0.67 kB (+0.25 kB gzip). Verificati `pnpm lint`, `typecheck`, `check:infra`, `verify:migrations`, `build`, suite completa API/Web e Visual QA in Chrome headless (15 schermate desktop e mobile, 0 overflow). [Ricerca](worlds/mind/sprint-07-mind-research.md), [architettura](worlds/mind/sprint-07-mind-architecture.md), [sintesi](worlds/mind/sprint-07-mind-summary.md).

## HOTFIX INFRA-01 · Affidabilità infrastrutturale e resilienza database

Consolidamento trasversale su `fix/infrastructure-reliability`: validazione preventiva configurazioni e isolamento ambienti (`auditSetup.ts`, worktree-safe), Smart Startup unificato (`pnpm dev`, `pnpm demo:start`, `pnpm live:start`) e diagnostica `pnpm doctor`, resilienza pool PostgreSQL (`keepAlive`, `pool.on("error")`, `dbTransaction`, retry limitato solo su letture idempotenti, classificazione errori `28P01`/`3D000`/`42P01`/`57*`), Migration Guard (`meta/_journal.json` + `/ready`), proxy Vite `503 api_unreachable`, pagina `Stato dei servizi` con auto-ripristino e pipeline CI (`.github/workflows/ci.yml`). [Guida e contratto infrastrutturale](INFRASTRUCTURE.md).

## Sprint 07 · THE CYPHER

Mondo dell'area `rap` (World 05), integrato su `dev` con la PR #4 dal ramo `claude/project-thread-6bvs5r`. Migrazione `0026_world_cypher` verificata da zero e dalla `0025`. Superati `pnpm lint`, `typecheck`, `test` (API 228 + 1 saltato, web 161) e `build`; percorso browser con microfono finto, tastiera e telefono emulato, senza errori in console. Motore linguistico e corpus solo in chunk lazy. THE BREAK resta da integrare. [Sintesi, verifiche e limiti](worlds/cypher/sprint-07-cypher-summary.md).

## Sprint 07 · Integrazione dei primi tre Personal Worlds

THE BODY, THE ACADEMY e THE BRIEFCASE sono su `dev`. Migrazioni definitive: `0022_world_body`, `0023_world_academy`, `0024_world_briefcase` e `0025_briefcase_tooling_links`. Verificati lint, typecheck, build e registro web. Il controllo congiunto su PostgreSQL 17 isolato ha confermato API, strumenti e permessi JARVIS dei tre mondi. L’upgrade da `0023` ha preservato i dati sintetici di Academy e Body e ha prodotto lo stesso schema dell’installazione da zero.

## Sprint 07 · THE BRIEFCASE

Mondo dell’area `lavoro`, dal checkpoint `9b3f0f4`. Portale interattivo, Career Center, Project Workshop, archivi professionali e due dashboard economiche sul registro canonico. Le proposte JARVIS richiedono conferma. [Sintesi, avvio e limiti](worlds/briefcase/sprint-07-briefcase-summary.md).

## Sprint 07 · THE ACADEMY

Il Libro della Conoscenza, mondo dell'area `universita`, integrato su `dev` con la PR #3 dal ramo `claude/project-thread-4wevh7`. Migrazione `0023` verificata da zero e dalla `0022`, schema identico. Percorsi A–Z coperti da 16 test d'integrazione API e dal percorso browser; superati `pnpm lint`, `typecheck`, `test` (API 217 + 1 saltato, web 108) e `build`. KaTeX e highlight.js solo in chunk lazy. [Sintesi, verifiche e limiti](worlds/academy/sprint-07-academy-summary.md).

## Sprint 07 · THE BODY

Versione originale, poi riprogettata nello Sprint 07.15. Mondo dell'area `allenamento-fisico` e fondamenta comuni dei mondi (07.0), su `dev` tramite la PR #2. Migrazioni `0021`–`0022`. [Sintesi](worlds/body/sprint-07-body-summary.md).

## Sprint 06 · sintesi

Sprint 06 concluso su `dev`. I passi 06.0–06.5 sono integrati e collaudati. Migrazioni fino alla `0020`. [Integrazione, verifiche e passaggio di consegne](sprints/sprint-06-summary.md).

## Sprint 06.5 · JARVIS Strategic Intelligence

Modalità Observer, Advisor, Architect e Strategic Guardian dello stesso JARVIS, sette prospettive in una sola risposta, strumenti strategici nel Tool Registry, protezione dei dati derivati, proposte con applicazione parziale e controllo di versione, Strategic Advisor locale e Guided Analysis. Migrazione `0020` verificata da zero e da `0018`/`0019`. Su Windows sono passati tutti i 185 test API, incluso DPAPI, e i 93 web. [Uso, contratti, verifiche e limiti](sprints/sprint-06.5.md).

## Sprint 06.4 · Strategic Life Management

Recuperato dal checkpoint intermedio `8a835a3` e completato: periodo indicativo degli obiettivi, legame visione → obiettivi, workspace di revisione con elenco obiettivi, rinvio dei segnali in pagina. Migrazione `0019`. Test API pertinenti e percorso browser obiettivo → revisione congelata → Command Center superati su PostgreSQL isolato. [Recovery, contratti e limiti](sprints/sprint-06.4.md).

## Sprint 06.3 · Strategic Decision Lab

Su `dev`: dossier e fonti versionati, conseguenze strategiche simulate, matrice decisionale, rischi e metodi locali. Migrazione `0018` verificata da zero e dalla `0017` su PostgreSQL isolato. Superati 32 test pertinenti e il percorso browser fino alla riapertura del dossier. [Uso, contratti, collaudo e passaggio al 06.4](sprints/sprint-06.3.md).

## Sprint 06.2 · Economic Intelligence

Su `dev`: Economic Center, registro manuale riconciliato, simulazioni persistenti e confronto con le dimensioni Tempo e Strategia. Migrazione `0017` verificata su PostgreSQL isolato da zero e dalla `0016`. [Uso, contratti, test e limiti](sprints/sprint-06.2.md).

## Sprint 06.1 · Temporal Intelligence

Su `dev`: fotografia temporale versionata, analisi Macro, Micro e Dinamica, alternative persistenti e confronto. I dati sono importati dai servizi canonici. [Uso, contratti, prove e limiti](sprints/sprint-06.1.md).

## Sprint 06.0 · Strategic Alignment & Integration

Strategic Life Planner integrato su `dev` il 6 dicembre 2026, commit locali, nessun push. [Allineamento, limiti e prossimi incarichi](sprints/sprint-06-alignment.md); [prima implementazione](sprints/sprint-06.md).

**Verificata**
- `#/strategy`: visione, tre viste, indicatori, scenari, stagioni, revisioni, diario. Migrazioni 0014–0016 da zero e dalla 0013.
- Giornata libera, missioni annullate e fonte delle proposte corrette. 143 test API e 83 web, lint, typecheck, build.

**Parziale/difettosa**
- Scenario Lab su totali dichiarati; stagioni con priorità testuali; relazioni non modificabili; `index` oltre 500 kB.

**Mancante**
- Metodologie avanzate, revisioni adattive, storico degli obiettivi, JARVIS Strategic Advisor.

**Bloccata**
- Collaudo reale ChatGPT e OpenAI API (consenso di Raffaele); database personale non letto né migrato.

## Sprint 05.8 · JARVIS Finalization & Operational Readiness

Lavoro del 6 dicembre 2026 su `dev`, commit locali, nessun push, Sprint 06 non iniziato.
[Rapporto, collaudo live e procedura per il database personale](sprints/sprint-05-finalization.md).

**Verificata** (simulatore, nessuna AI reale)
- Ambienti canonici, import da testo → proposta, memorie suggerite, briefing e suggerimenti, motivi dei permessi, riepilogo consumi.
- `pnpm lint`, `pnpm typecheck`, `pnpm build`; **127 test API e 83 web** superati. Console JARVIS 37,27 kB.

**Implementata ma non verificata**
- Interfaccia di import da file e archivio ChatGPT; `pnpm live:start` con Docker; navigazione completa da tastiera.

**Parziale/difettosa**
- `index` oltre 500 kB.

**Mancante**
- Documenti per JARVIS, rilevamento di contraddizioni fra ricordi, MCP, stima dei token.

**Bloccata**
- Collaudo reale ChatGPT e OpenAI API (consenso di Raffaele); database personale non letto né migrato.

## Sprint 05.7 · Integrazione JARVIS (Agency + Mind) su `dev`

Lavoro del 6 dicembre 2026 direttamente su `dev`, commit locali, nessun push, `main` intatto, Sprint 06 non iniziato.
[Rapporto completo: SHA, conflitti, migrazioni, sicurezza, scenari, prestazioni, collaudo reale](sprints/sprint-05-integration.md).

**Verificata** (cluster PostgreSQL isolato, simulatore, nessuna AI reale)
- Merge di `feature/jarvis-agency` (296651a) e `feature/jarvis-mind-experience` (402a06d); migrazioni 0010–0012 consolidate.
- Percorsi di migrazione: installazione completa, da 0003, da 0008, da 0009, permessi preesistenti, riesecuzione, riavvio reale.
- Context Engine come unico punto di composizione dell'Agent Runtime; nessuna chiamata duplicata (contatore del simulatore).
- Permessi a tre livelli (consultazione, condivisione, proposte), disattivati nel personale; rivalidazione prima di ogni invio e di ogni nuovo tentativo.
- Protezione centralizzata di tutte le rotte locali (Host, Sec-Fetch-Site, Origin della propria interfaccia, corpo JSON).
- Annullamento missione con scelta sulle sessioni future, ripristino con controllo dei conflitti; UI Autorizzazioni collegata al backend.
- `pnpm lint`, `pnpm typecheck`, `pnpm build` superati; **81 test web e 118 API** superati; browser a 1440×900, 1280×800, 375×812.
- Demo aggiornata a 13 migrazioni con esempi JARVIS «[DEMO]» additivi e rieseguibili.

**Implementata ma non verificata**
- Richieste reali con Sign in with ChatGPT e con l'OpenAI API (collaudo riservato a Raffaele, procedura nel rapporto).

**Parziale/difettosa**
- Livello «consultazione senza condivisione» poco visibile; `/memory/proposals` non usato dall'interfaccia; `/environment` dice «personal» nel runtime di test; 4 azioni per passaggio fisse; bundle oltre 500 kB.

**Mancante**
- Rilevamento di contraddizioni fra ricordi, categoria documenti, MCP, interfaccia dedicata per import e briefing.

**Bloccata**
- Migrazioni 0009–0012 sul database personale: non letto né migrato; serve il proprietario (backup, controllo in sola lettura, `pnpm db:migrate`).

## Sprint 05.1 FASE B · JARVIS Intelligence Foundation

Lavoro del 6 dicembre 2026 sul branch `dev`, sopra lo Sprint 04 non committato; nessun commit o push, Sprint 05.2 non iniziato.
[Architettura, dati trasmessi, configurazione, autenticazione e punto di ripresa](core/AI_GATEWAY.md).

**Verificata** (con simulatore e risposte OpenAI finte, database `audit` isolato su porta 55491)
- AI Gateway locale con provider `openai-chatgpt-plan`, `openai-api` (disattivato di default) e `mock` solo test/demo; nessun fallback automatico.
- Sign in with ChatGPT: PKCE S256, state/nonce, callback su 127.0.0.1, verifica ID token, scope `chatgpt.tokens.use.direct`, refresh serializzato, revoca, riautenticazione con `id_token_hint`, rifiuto account duplicato.
- Conversation Engine su PostgreSQL: streaming SSE, idempotenza, un solo stream per conversazione, annulla, parziali e fallimenti, ripresa dopo ricaricamento.
- Vault DPAPI fuori dal repository (prova reale di cifratura); nessun segreto in risposte, log o database.
- Consumi misurato/stimato/confermato, listino configurabile, soglie locali; UI nella proiezione Console Jarvis con comandi locali invariati.
- `pnpm lint`, `pnpm typecheck`, `pnpm build` superati; **77 test web e 68 API** superati con database (senza database: 39 API superati, 25 saltati).
- Migrazione `0009_ai_foundation` su `audit`: aggiornamento da 0008 e seconda esecuzione senza effetti.
- Scenari Chrome `mission-stability`, `context-navigation`, `mission-projections`, `temporal-command`, `holographic-workspace` superati.

**Implementata ma non verificata**
- Collegamento reale con ChatGPT o con l'OpenAI API: nessuna richiesta AI reale eseguita, collaudo riservato a Raffaele.
- Lettura reale dei costi con Admin key.

**Parziale/difettosa**
- Bundle web circa 576 kB (avviso Vite). `holographic-workspace` instabile al primo avvio (noto).
- Token di consumo non documentati in modalità ChatGPT: si contano solo le richieste.

**Mancante**
- Lettura di crediti, addebiti e limite di spesa del progetto OpenAI (nessuna API pubblica individuata): «Non disponibile» con link.
- Troncamento della cronologia per conversazioni molto lunghe.

**Bloccata**
- Migrazione 0009 sul database personale e sulla demo: richiede approvazione esplicita (procedura in [AI_GATEWAY](core/AI_GATEWAY.md)). Senza 0009 le rotte AI rispondono 503 e l'app funziona senza AI.

## Sprint 04 · Temporal Command

**Completato e verificato; in attesa di revisione finale.** Lavoro sul branch `dev`, nessun commit/push e nessun avvio dello Sprint 05.
[Rapporto completo, API, decisioni, prove e screenshot](sprints/sprint-04-temporal-command.md).
Le sezioni degli sprint precedenti sotto sono checkpoint storici, non la descrizione attuale dello schema.

- Un solo Task Engine: sessioni multiple dello stesso record, date senza orario, eventi indipendenti e intervalli versionati.
- Calendario giorno/settimana/mese/agenda, drag/resize con anteprima, form accessibili, sovrapposizioni e protezione delle bozze.
- Routine, disponibilità, riposo, eccezioni e frequenze; Smart Planning deterministico con conferma selettiva e transazionale.
- Architect multidata, sei aree filtrate, Time Navigation nel Window Manager, contenuti odierni del Reattore e comandi locali.
- Node **24.22.3**, pnpm **11.25.0**. Lint, typecheck e build passati; **72 test web e 34 API passati** su PostgreSQL audit.
- Migrazioni **0004–0008**: verifica da zero, upgrade da 0003, riavvio e rilettura senza duplicati. Personale non migrato né modificato.
- Demo aggiornata in modo additivo e rieseguibile (`added: 0` ai passaggi successivi), senza reset o sovrascrittura dei contenuti precedenti.
- Verifiche Chrome e screenshot a 1440×900, 1280×720, 390×844; quattro proiezioni, Focus, resize, minimizzazione e ripristino.
- Limiti: bundle circa 550 kB (avviso non bloccante); collaudo finale in Canvas fallback/Eco/reduced motion per timeout del WebGL software headless. GPU nativa e dispositivi fisici non verificati.
- Per usare il personale servono backup, riavvio delle API precedenti e migrazioni con approvazione esplicita. Per la revisione usare la demo.
- Anteprima di questa sessione: `http://127.0.0.1:5378/#/calendar`; il normale avvio demo usa la 5174, già occupata durante il collaudo.

## Sprint 03.7 · Consolidation & Stable Checkpoint

**Verificata. Checkpoint Git locale su `dev`, nessun push. Sprint 04 non iniziato.** Lavoro del 5 dicembre 2026 con Node 24.22.3 e pnpm 11.25.0. Gli sprint 03.6.1A, 03.6.1B e 03.6.2 risultano conclusi (sezioni sotto); lo Sprint 03.6.3 è stato un'analisi UX di sola lettura senza modifiche al codice, i cui difetti testuali sono stati ricontrollati qui. Il lavoro di Claude e Codex è stato preservato integralmente: nessun file rimosso, nessun test disattivato o modificato.

**1. Verifiche**
- `pnpm lint`, `pnpm typecheck`, `pnpm build`: superati. Vite segnala ancora il bundle JavaScript da circa 513 kB minificato.
- `pnpm test`: 65 test web e 15 test API. Con `THE_PLAN_TEST_DATABASE_URL` su PostgreSQL 18 temporaneo (cluster usa e getta, porta 55437, database `audit`) passano tutti i 23 test API, inclusi i quattro file di integrazione (conflitti, proprietà, integrità e ricorrenze, esperienza missione).
- Migrazioni: 0000–0003 applicate a un database vuoto; seconda esecuzione senza effetti (quattro voci nel registro). Nessuna migrazione applicata al database personale.
- Scenari Chrome sullo stesso database isolato (API 3398, Vite 5198, allegati in una cartella temporanea): `mission-stability`, `context-navigation`, `mission-properties`, `data-integrity`, `mission-projections`, `mission-priority`, `mission-experience`, `holographic-workspace` superati. Coprono Mission Architect in pagina e in proiezione, Mission Tree con 257 discendenti, Task Matrix, creazione, modifica, completamento, cestino e ripristino, gerarchie, dipendenze, ricorrenze e frequenze, bozze e conflitti di versione, navigazione e contesto, Window Manager e comandi Jarvis, geometria mobile.
- `holographic-workspace` è fallito una volta al primo avvio (focus del dock dopo la minimizzazione) e poi è passato tre volte su tre: test instabile, non regressione.
- Tre test storici confermati **obsoleti** con controlli mirati, non regressioni:
  - `holographic-command-center.mjs` si aspetta «Nessun dato» in Mission Control, scritto quando il database era vuoto; con missioni presenti il pannello mostra i conteggi reali.
  - `living-universe.mjs` registra il testo del principio solo quando cambia la fase; dal 03.2 il Reattore torna al principio successivo dopo l'anteprima delle missioni senza ripassare per una nuova fase, quindi il cambio di testo non viene contato. Osservato in 60 secondi: tre principi diversi in rotazione.
  - `expanding-energy-spheres.mjs` si aspetta una sfera espansa da 150 a 180 px; il diametro attuale a 1440 px è 224 (`--expanded-diameter`), a metà transizione 153 px.
- Demo Universe ancora isolato: database ThePlanDemo nel container `the-plan-demo-db-1` (porta 5434), allegati in `.local/demo/attachments/`. Consultato solo in lettura.

**2. Correzioni (testi, nessun cambiamento di comportamento)**
- Mission Control nel Command Center: lo stato diceva «Task Matrix non disponibile» con la Task Matrix funzionante e collegata; ora «Task Matrix collegata».
- Time Navigation diceva «Nessun evento disponibile» senza leggere il calendario; ora «Eventi del calendario non ancora collegati». La lettura degli eventi resta allo Sprint 04.
- Mission Tree non compatto: priorità e stato apparivano come valori API inglesi (`HIGH · IN_PROGRESS`); ora usano le etichette italiane.
- Concordanze: panoramica delle aree («1 progetto attivo», «1 obiettivo attivo», «1 missione aperta») e conferma di eliminazione («1 figlio diretto», «1 discendente»). Verificato sul Demo Universe (Università, Rap).

**3. Problemi residui**
- Bloccanti: nessuno.
- Non bloccanti: `holographic-workspace.mjs` instabile al primo avvio; i tre test storici obsoleti vanno aggiornati alle aspettative correnti in un incarico dedicato; bundle oltre 500 kB; «Nuova missione» direttamente in proiezione e cascata delle finestre ancora aperte dal 03.4.4; date di creazione e completamento del Demo Universe tutte uguali al giorno del popolamento; contatore Obiettivi dell'area Musica a 0 con obiettivo solo «Pianificato».
- Estetici: principio lungo che può uscire dalla sfera su mobile (segnalato dal 03.6.3; in questo ciclo quattro principi a 390 × 844 sono rimasti dentro); Mission Architect desktop ancora molto rettangolare; viste Focus delle sei aree con geometria simile; dialogo di eliminazione in basso.
- Ambiente: con `.env` l'API punta al PostgreSQL nativo personale (5432); i test devono sempre impostare `DATABASE_URL`/`THE_PLAN_TEST_DATABASE_URL`. Le cartelle `.local/pg-0361a`, `.local/pg-0361b`, `.local/pg-0362` sono cluster temporanei di Codex, oggi fermi: lasciati al loro posto.

**4. Funzionalità rimandate**
- Sprint 04: pianificazione di una missione su più giorni (oggi `tasks.scheduled_on` è un solo giorno e `schedule_blocks` richiede istanti con orario), viste calendario giorno/settimana/mese, eventi in Time Navigation, blocchi collegati alle occorrenze, disponibilità e preferenze, trascinamento e conflitti, Fasi B–G di [sprint-04.md](sprints/sprint-04.md).
- Completamento selettivo di più discendenti in una sola transazione; anteprima testo/Markdown e allegati oltre PDF/PNG/JPEG; paginazione del calendario; code splitting del bundle.
- Containerizzazione completa (API e web in container) e procedura di backup automatica.
- Integrazioni AI, servizi cloud, autenticazione remota.

**5. Consolidamento tecnico**
- Ambiente riproducibile: Node 24.22.3 (`.node-version`, `engines`), pnpm 11.25.0 (`packageManager`), lockfile unico; Node 24 attivabile per sessione con `.local/usa-node-24.22.3.ps1` (file locale).
- Separazione: personale = `.env` e `.local/attachments/`; demo = `infra/demo/demo.env`, container `the-plan-demo`, `.local/demo/attachments/`, guardie in `apps/api/scripts/demo/guard.ts`; test = database usa e getta chiamato `audit`, richiesto dagli script Chrome.
- Backup e ripristino di database e allegati documentati nel [README](../README.md#backup-e-ripristino) e provati su dati isolati: `pg_dump` in formato custom e archivio degli allegati, ripristino in un database nuovo e in una cartella nuova; stessi conteggi per tutte le tabelle dello schema `the_plan`, stesso registro migrazioni, file identici per hash, migrazioni rieseguite senza effetti, allegati scaricati dall'API ripristinata identici agli originali.
- `.gitignore`: esclusi anche archivi `*.tgz`/`*.zip` e file di sistema; `.env`, `.local/`, dump, `node_modules`, `dist` e log erano già esclusi. `infra/demo/demo.env` è versionato di proposito: contiene solo la password del database dimostrativo su 127.0.0.1.
- Processi trovati attivi e non toccati: `pnpm demo:start` (API 3101, Vite 5174) con il container `the-plan-demo-db-1`; servizio PostgreSQL personale sulla 5432; processi dell'app Codex.

**6. Prontezza per lo Sprint 04:** pronta. Le fondamenta (Task Engine, Mission Architect, ricorrenze, protezione dei dati, Demo Universe) sono verificate e salvate in un checkpoint locale. Prima di iniziare servono le decisioni di prodotto sulla pianificazione su più giorni e sulle viste calendario.

## Sprint 03.6.2 · Mission Experience Simplification

Identità mostra titolo, descrizione e area principale. Etichetta e tag si espandono quando servono. Struttura porta l'albero e la checklist in primo piano e raccoglie il completamento automatico in un controllo espandibile. Materiali separa note, link e risorse dai documenti, che si caricano con un'azione dedicata. Relazioni mostra progetto, obiettivo e prerequisiti; genitore, argomento e aree aggiuntive si espandono. Le azioni già indipendenti, come caricare un documento e aggiungere un prerequisito, mantengono le API e il salvataggio esistenti.

Mission Tree compatto nel Mission Architect e nella Task Matrix: titolo, stato, priorità e scadenza quando disponibile, con discendenti indentati e completati riconoscibili. Nell'editor il progresso conta tutti i discendenti rilevanti e il bottone per aggiungere un figlio è subito disponibile sulla missione principale. Le altre azioni sono nel menu della riga. I gruppi già espansi restano consultabili al ritorno. In Task Matrix restano ricerca, filtri e creazione rapida con il solo titolo. Il Mission Architect continua a essere condiviso tra pagina e proiezione. La creazione avanzata di una missione direttamente in una nuova proiezione resta fuori da questo incremento.

Verificato con Node 24.22.3: lint, typecheck, build, 22 test web mirati e scenari Chrome su PostgreSQL temporaneo con allegati separati. I test coprono creazione titolo-only, sottotask contestuale, bozza fra moduli, caricamento di un documento, checklist, conflitti, ricorrenze, navigazione con filtri e posizione, proiezioni ridimensionabili, ramo con 257 discendenti, selezione oltre la prima pagina e profondità 12 su mobile. Schermate prima/dopo sugli stessi record del Demo Universe in `.local/sprint-03-6-2/` a 1440 × 900 e 390 × 844. Il bundle JavaScript è di circa 513 kB minificato e Vite segnala ancora la soglia di dimensione.


## Sprint 03.6.1B · Time & Recurrence Simplification

Tempo usa una scadenza facoltativa, un giorno pianificato facoltativo e la durata stimata in minuti. Scadenze con orario e intervalli già presenti sono mostrati in sola lettura e si possono sostituire solo con un comando esplicito. La durata effettiva resta nel modello dati e non viene inviata dall'editor.

La ripetizione parte da Non ripetere, Periodica o Volte a settimana. La modalità periodica mostra frequenza, intervallo e giorni pertinenti. Inizio, termine, numero massimo e orario sono espandibili. «Salva modifiche» segue la configurazione e salva prima l'eventuale bozza della serie, poi le modifiche della missione. Le due scritture usano le API esistenti e hanno esiti distinti. Se la serie viene salvata ma la missione incontra un conflitto, la bozza della missione resta nell'editor. Le singole occorrenze sono in una sezione espandibile e hanno azioni di salvataggio proprie.

Disattivare una ricorrenza conserva le eccezioni registrate e chiude la regola al giorno precedente, così lo storico dei giorni generati resta consultabile. Riattivarla riparte da oggi. Restano attivi il controllo di versione, la scelta sulle eccezioni incompatibili e la gestione delle bozze.

La pianificazione su più date è rinviata allo Sprint 04: `tasks.scheduled_on` è scalare e `schedule_blocks` richiede istanti con orario. La configurazione della ricorrenza resta disponibile dopo la creazione della missione, quando esiste il suo ID.

Con Node 24.22.3 sono passati lint, typecheck, build, 15 test API mirati (inclusi i test di integrità su PostgreSQL temporaneo migrato) e 7 test web. In Chrome sono passati `mission-properties.mjs`, `data-integrity.mjs` e `mission-projections.mjs`. Verificati orari preesistenti con secondi e millisecondi, durata effettiva, sostituzione esplicita, conflitti, conservazione delle eccezioni, disattivazione e riattivazione. Catture prima/dopo dello stesso record demo in `.local/sprint-03-6-1b/`, a 1440 × 900 in pagina e proiezione e a 390 × 844 su mobile.


## Sprint 03.6.1A · Project Reconciliation & Priority Simplification

Il branch `dev` contiene il lavoro locale dagli sprint 03.3–03.5. Git si ferma a `9734994` (Foundation), quindi non consente di attribuire i singoli cambiamenti. Il Mission Architect di pagina e quello in proiezione condividono editor, protezione delle bozze e gestione dei conflitti. La migrazione additiva 0003 introduce versioni e segmenti storici per le ricorrenze. Demo Universe conserva database, volume e allegati separati dall'ambiente personale.

Il modulo Priorità mostra quattro livelli, modalità Manuale/Mista e stato. Mista conserva il valore API `ASSISTED` e non richiede altri campi. Importanza, classificazione e ordine restano disponibili nel modello dati e fuori dal salvataggio del modulo. L'ordine numerico è stato rimosso anche dalle azioni dell'albero. La motivazione compare solo in seguito al rifiuto del completamento per dipendenze aperte (`409 OPEN_DEPENDENCIES`), con la bozza ancora nell'editor. Il successivo salvataggio registra la motivazione nello storico.

Con Node 24.22.3 sono passati lint, typecheck, build, 8 test web mirati e il test API di conflitto su PostgreSQL temporaneo. Vite segnala un bundle JavaScript da 512 kB minificato. Chrome ha verificato su PostgreSQL temporaneo con tutte le migrazioni il salvataggio della modalità Mista, la conservazione dei tre valori avanzati, il completamento con e senza prerequisiti e la registrazione della motivazione. I confronti visivi prima/dopo a 1440 × 900 sono in `.local/sprint-03-6-1a/` e usano lo stesso record del Demo Universe in pagina e in proiezione. Per la verifica visiva sono state usate porte alternative perché la porta standard 5174 era occupata.

La nuova missione come proiezione e la rifinitura della cascata delle finestre restano aperte dal 03.4.4.


## Sprint 03.5 · Demo Universe

**Implementata, da esplorare da Raffaele. Nessun commit, nessun push. Sprint 04 non iniziato.** Lavoro del 5 dicembre 2026 con Node 24.22.3. Lavoro non committato precedente copiato in `.local/backup-pre-03.5/worktree.tgz`. Lo Sprint 03.4.4 risulta presente (proiezioni missione, `MissionProjection.tsx`, test `mission-projections`); le correzioni minori rimaste (cascata finestre, «Nuova missione» in proiezione) non sono state toccate.

**Comandi (PowerShell, radice del repository)**
- Attiva Node 24: `. .\.local\usa-node-24.22.3.ps1`
- Avvia la demo: `pnpm demo:start` → interfaccia http://127.0.0.1:5174 (API 3101). Avvia il container demo, popola solo se vuoto, Ctrl+C ferma API e interfaccia.
- Ripristina solo la demo: `pnpm demo:reset` (cancella e ripopola dati e allegati demo).
- Verifica senza scrivere: `pnpm demo:check` · Ferma il database demo: `pnpm demo:stop`.
- Tornare all'ambiente personale: Ctrl+C sulla demo, poi il solito `pnpm dev` (http://127.0.0.1:5173, `.env` invariato). Le due cose possono anche girare insieme: porte diverse.

**Isolamento e protezioni**
- Database `ThePlanDemo` in un container separato: stesso `infra/compose.yaml`, progetto Compose `the-plan-demo` (container `the-plan-demo-db-1`, volume `the-plan-demo_postgres-data`, porta 5434). Configurazione in `infra/demo/demo.env`; `.env` personale non viene letto per la connessione né modificato.
- Allegati demo in `.local/demo/attachments/` (`PLAN_ATTACHMENT_DIR`), separati da `.local/attachments/`.
- `apps/api/scripts/demo/guard.ts` blocca prima di connettersi se: manca `THE_PLAN_ENV=demo`, il database non si chiama ThePlanDemo, la porta è 5432/5433 o coincide con `.env`; dopo la connessione se il database raggiunto non è ThePlanDemo o contiene lo schema senza il marcatore `demo_meta.environment`. Verificato provando ciascun caso (porta 5432, nome ThePlan, ambiente mancante, database con schema ma senza marcatore).
- L'API avviata con `THE_PLAN_ENV=demo` rifiuta un database senza marcatore (verificato). Nuova rotta `GET /environment` (`demo`/`personal`, in base al marcatore); l'interfaccia mostra la pillola «Ambiente demo · dati fittizi», una striscia gialla in alto e il titolo «THE PLAN · DEMO» solo quando l'API serve la demo.
- Popolamento ripetibile: `prepare` non scrive se ci sono già missioni; `reset` rimuove solo gli schemi `the_plan`/`drizzle` di ThePlanDemo e la cartella allegati demo. Verificato: reset ripetuto e prepare → stessi conteggi, nessun duplicato.
- Tutti i dati passano dalle rotte HTTP esistenti (`app.inject` su `createApp`): validazioni del Task Engine, ricorrenze, aree e allegati non aggirate.

**1-2. Contenuti e quantità effettive** (`apps/api/scripts/demo/seed.ts`)
- 41 missioni attive + 1 nel cestino (6 serie ricorrenti incluse), 8 obiettivi, 8 progetti, 6 milestone, 20 argomenti (gerarchie, 1 archiviato), 6 risorse, 29 contenuti di area, 22 voci di checklist, 7 dipendenze, 3 allegati, 2 eventi di calendario, 3 blocchi pianificati.
- Università: esame ASD con sottotask a tre livelli e dispensa PDF, sessioni di studio (mar/gio 18:30), listening inglese 2 volte/settimana, iscrizione in attesa, esame, corso, sessioni, lingua.
- Lavoro: rilascio 0.9 con pipeline CI/CD e checklist di rilascio, job bloccato, Kubernetes (progetto pianificato, appunti), documento di architettura Markdown, missione scaduta e una annullata.
- Musica: beat boom bap «Cortile» (90 BPM, La minore, FL Studio) con piano roll PNG allegato, piano 3 volte/settimana, appunti accordi e intervalli, studio mixing (progetto in pausa).
- Rap: strofa originale «Linee di quartiere», raccolta rime/assonanze, scheda bibliografica di How to Rap (Paul Edwards, Chicago Review Press 2009, solo scheda), percorso storia hip-hop, freestyle mar/sab 21:30, figure retoriche.
- Allenamento fisico (tutto dichiaratamente fittizio, nessuna prescrizione): obiettivo pallavolo, appuntamento di fisioterapia con evento in calendario, diario sessioni, registro attività (CSV + PDF allegato), checklist borsa.
- Lavoro mentale: obiettivo comunicazione, diario «ESEMPIO FITTIZIO», ascolto attivo, revisione settimanale (domenica 18:00), riflessione collegata al principio Equilibrio esistente (nessun principio nuovo).

**3. Funzionalità valorizzate:** tutti gli stati (TODO 20, IN_PROGRESS 11, COMPLETED 5, CANCELLED 3, BLOCKED 1, WAITING 1) e le quattro priorità; importanza 1–5; scadenze con data e con orario, missione scaduta; pianificazione per giorno e per intervallo; gerarchie fino a tre livelli; completamento automatico su tre genitori; dipendenze valide anche fra aree (strofa → mix del beat); checklist parziali; ricorrenze settimanali a giorni fissi e obiettivi settimanali con occorrenze completate, saltate, spostate (passate e future); aree aggiuntive, obiettivi, progetti, argomenti, risorse, tag, etichette, link, note, durate stimate ed effettive; allegati; cestino; milestone; contenuti specialistici di ogni area; calendario.

**4. Comandi:** vedi sopra.

**5. Dove sono i dati:** database ThePlanDemo nel volume Docker `the-plan-demo_postgres-data`; allegati in `.local/demo/attachments/`; materiali originali in `apps/api/scripts/demo/materials/` (rigenerabili con `node apps/api/scripts/demo/build-materials.mjs`).

**Verificata:** popolamento completo via API; reset e ripopolamento ripetuti senza duplicati; protezioni (cinque casi di rifiuto); allegati scaricati dall'API identici byte per byte; Home con badge demo, Task Matrix, area Musica, area Rap (Scrittura e testi), missione con modulo Materiali e allegato visibile; lint e typecheck API/web superati.

**Implementata ma non verificata:** `pnpm demo:*` lanciato tramite pnpm (provato con `node infra/demo/demo.mjs`, che è ciò che gli script eseguono); test e build completi non rieseguiti; resto dell'interfaccia (proiezioni, calendario, occorrenze in vista) non esplorato per scelta, lo farà Raffaele.

**6. Problemi e limitazioni (segnalati, non corretti)**
- Allegati: solo PDF, PNG, JPEG. Markdown, testo, CSV e MIDI non sono allegabili (415): i file esistono in `materials/`, i testi sono nei contenuti di area; il MIDI è rappresentato dal piano roll PNG, il foglio di calcolo da una stampa PDF.
- Non esiste un formato foglio di calcolo né un'anteprima di testo/Markdown: i contenuti di area mostrano il Markdown come testo semplice.
- Date di creazione e completamento sono quelle del popolamento (le API impostano `now()`): lo storico appare tutto «di oggi», anche per occorrenze completate a novembre.
- Area Musica: il contatore «Obiettivi» mostra 0 perché l'obiettivo EP è «Pianificato» (conta solo gli attivi): da valutare.
- Le risorse URL sono solo pagine reali (editore di How to Rap, documentazione Kubernetes e GitHub Actions).


## Sprint 03.4.4 · Holographic Mission Architect

**In corso, non approvato come completo. Nessun commit, nessun push.** Intervento del 5 dicembre 2026: prima le due correzioni confermate da Raffaele sullo Sprint 03.4.3, poi l'apertura delle missioni come proiezioni del Command Center. Command Center non riprogettato; Home, Reattore e satelliti non toccati; Sprint 03.5 non iniziato. Prima di iniziare il lavoro non committato degli sprint precedenti è stato copiato in `.local/backup-pre-03.4.4/worktree.tgz`.

Correzioni confermate (Sprint 03.4.3):
- **Completamento automatico** (`autoCompletable` in `apps/api/src/mission/taskWrite.ts`): i sottotask annullati sono esclusi dal calcolo, ma serve almeno un sottotask completato e tutti quelli non annullati devono essere completati. Prima un annullato teneva aperto il genitore; ora annullare l'ultimo sottotask aperto completa il genitore se almeno un fratello è completato. Un ramo fatto solo di annullati non si completa mai, né da solo né con la richiesta di conferma. Testo dell'interruttore nel modulo Struttura aggiornato.
- **Modifica della serie da oggi**: il comportamento esistente era già quello confermato (la regola nuova vale da oggi, le occorrenze completate non vengono mai toccate, inclusa quella di oggi). Nessuna modifica al codice, aggiunto un test che lo fissa: occorrenza odierna completata, nuova regola che non genera più oggi → l'occorrenza resta, completata e con il suo orario.
- Limite dello storico per segmenti prima della migrazione 0003: accettato, nessun intervento.

Come funziona la proiezione della missione:
- **Stesso Mission Architect**: la proiezione mostra `TaskDetail` con `surface="projection"` (nuovo `apps/web/src/cosmic/command/MissionProjection.tsx`). Moduli, validazione, salvataggio, pannello di conflitto 409, richiesta di completamento automatico e protezione delle modifiche non salvate sono gli stessi della pagina missione; nessun secondo editor. In proiezione il titolo è quello della finestra (un solo `h1` nella pagina) e i link «Torna a…» lasciano il posto alla chiusura della finestra.
- **Window Manager** (`workspaceLayout.ts`): oltre ai quattro moduli fissi, una finestra per missione (`mission:<id>`) con le stesse azioni (attiva, sposta, ridimensiona, Focus, minimizza, chiudi). Aprire una missione già proiettata la riporta in primo piano (e la ripristina se minimizzata), senza duplicati. Le nuove finestre si dispongono a cascata. Ordine, geometria, missioni aperte e origine vengono ricordati con il layout (`localStorage`, formato compatibile con quello precedente: un layout salvato prima dello sprint si apre senza missioni). Reset Workspace chiude anche le missioni (detto nella conferma).
- **Da dove si apre**: dall'elenco di Mission Control (il clic apre la proiezione; Ctrl/clic centrale aprono ancora la pagina); dentro una proiezione, ogni link a un'altra missione (genitore, sottotask del Mission Tree, prerequisiti) apre un'altra proiezione invece di uscire dall'ambiente; dalle pagine normali, il pulsante ◈ accanto a ogni missione nel Mission Tree della Task Matrix e dell'area e nelle liste dell'area porta a `#/?proiezione=<id>`, che apre il Command Center con quella missione. Il link normale alla pagina missione resta accanto, invariato.
- **Ritorno all'origine** (`navigationContext.ts`): la finestra ricorda da dove è stata aperta. Chiudendola si torna lì: alla proiezione di provenienza (riaperta o ripristinata se serve) oppure alla pagina di provenienza con filtri e posizione di lettura (stesso meccanismo dello Sprint 03.4.1). Il piè della finestra dice «Aperta da …» e il pulsante di chiusura «Chiudi … e torna a …». La richiesta `#/?proiezione=` viene sostituita da `#/` appena aperta, così ricaricare o tornare indietro non riapre una finestra chiusa.
- **Bozze indipendenti**: ogni proiezione è un modulo distinto. Il Mission Architect ora guarda solo le bozze dentro il proprio editor (`useHasDraftsIn` in `draftGuard.ts`): una bozza nella missione A non blocca l'aggiornamento della missione B. Chiudere o minimizzare una proiezione chiede conferma solo per le sue modifiche; anche «Sposta nel cestino» chiede solo per le bozze di quella missione. Spostarsi fra Home e `#/?proiezione=` non chiede nulla, perché nessun editor viene smontato; lasciare la Home con bozze aperte nelle proiezioni continua a chiedere conferma.
- **Sincronizzazione**: invariata (ogni salvataggio avvisa tutte le viste). Una proiezione senza bozze si aggiorna subito; una con bozza resta sulla sua versione e al salvataggio mostra il pannello di conflitto 409. Titoli della finestra e del dock seguono le modifiche.
- **Dock**: le missioni proiettate compaiono in una colonna accanto all'arco del dock (aperta, minimizzata, attiva); su telefono in una riga scorrevole sopra il dock.
- **Finestre piccole e telefono**: l'editor si adatta alla larghezza della finestra (container query): moduli su tre e poi due colonne, campi in colonna, priorità su due colonne; sotto i 460 px il Mission Tree smette di indentare (3 px per livello, livello scritto come testo), come già sui telefoni. In finestra l'indentazione è limitata a quattro livelli. Su schermi fino a 850 px una proiezione per volta, a tutta larghezza fra reattore e dock. La superficie della missione è più densa delle altre proiezioni (sfocatura dietro), per leggere un editor sopra altre finestre; resta traslucida.
- Escape dentro un campo dell'editor in proiezione resta al campo e non chiude l'ambiente olografico.

Prove eseguite il 5 dicembre 2026 con **Node 24.22.3**, su un cluster PostgreSQL 18 **isolato e temporaneo** (`initdb` nella cartella temporanea della sessione, porta 55432, database `audit`, migrazioni del repository; API su 3399, Vite su 5199; database personale e Docker non toccati; cluster arrestato e cancellato a fine lavoro): lint, typecheck (web e API), test web (65, di cui 5 nuovi in `apps/web/test/unit/mission-projections.test.ts`), test API (23, con i casi nuovi in `data-integrity.integration.test.ts`), build di Vite e dell'API superati. In Chrome headless: nuovo `apps/web/test/browser/mission-projections.mjs` superato (tre esecuzioni); regressioni superate: `mission-properties.mjs`, `mission-stability.mjs`, `context-navigation.mjs`, `data-integrity.mjs`, `holographic-workspace.mjs` (02b). Schermate in `.local/sprint-03-4-4/`.

**Verificata**
- Completamento automatico: un completato + un annullato + uno aperto → genitore aperto; annullato anche l'ultimo → genitore completato; solo annullati → mai completato, nemmeno come richiesta di conferma; completandone uno poi il genitore si completa. Modifica della serie da oggi con l'occorrenza odierna completata: conservata.
- Apertura dalla Task Matrix filtrata con il pulsante ◈: si entra nel Command Center con la missione proiettata, «Aperta da Task Matrix», URL ripulito, link normale invariato.
- Stessi sette moduli del Mission Architect; sottotask aperto dal Mission Tree della proiezione come seconda proiezione sopra la prima, senza uscire dall'ambiente; chiuso, torna attiva la missione di provenienza.
- Più missioni insieme; riaprire una missione già aperta la porta in primo piano senza duplicato; dock con le missioni.
- Bozze indipendenti: bozza in Alfa, Beta pulita; salvataggio di Beta dalla proiezione senza toccare la bozza di Alfa.
- Sincronizzazione: sottotask rinominato e salvato nella sua proiezione → titolo aggiornato in finestra e dock, bozza di Alfa intatta.
- Conflitto 409 dentro una proiezione: missione cambiata altrove, salvataggio rifiutato senza scrivere, pannello solo in quella finestra, «Salva le mie modifiche sopra la nuova versione» conserva anche la modifica altrui.
- Minimizza e ripristina dal dock.
- Finestra ridotta al minimo (circa 250×270): nessuno scorrimento orizzontale, moduli su due colonne, modulo Tempo leggibile.
- Chiusura con modifiche non salvate: «Annulla» lascia finestra e bozza; «Scarta» chiude e torna alla Task Matrix con i filtri, nulla salvato.
- Tornando alla Home le altre proiezioni sono ancora lì; la pagina missione aperta dall'area funziona come prima (fuori dal Command Center) e l'area offre anche il pulsante ◈.
- Telefono 390×844: proiezione a tutta larghezza fra reattore e dock, altezza utile, nessuno scorrimento orizzontale, Mission Tree leggibile.
- Unità: apertura multipla, nessun duplicato, origine più recente, minimizza/ripristina/chiudi, geometria e Focus, salvataggio e lettura del layout con missioni, layout vecchio senza missioni, layout non valido scartato, reset.

**Implementata ma non verificata**
- Apertura dall'elenco di Mission Control e ritorno a Mission Control alla chiusura: stesso percorso della proiezione di provenienza (verificato con il sottotask), non provato con un clic sull'elenco, che mostra le cinque missioni più importanti del database.
- Ricarica della pagina con proiezioni aperte (ripristinate dal layout salvato) e richiesta `#/?proiezione=` aperta direttamente all'avvio.
- Pannello di richiesta del completamento automatico, cestino e ripristino dentro una proiezione: stesso codice della pagina, non provati in finestra.
- Trascinamento e tasti freccia sulle finestre missione: stesso codice delle altre proiezioni (test 02b superato), provato solo il ridimensionamento.
- Touch reale su telefono (provata solo l'emulazione).

**Parziale o difettosa**
- Più missioni aperte occupano il centro della scena: le finestre si dispongono a cascata (cinque posizioni), senza un'organizzazione automatica; con molte missioni conviene minimizzarle o usare Focus.
- I link «Nuova missione» (`#/mission/new`) e verso le aree dentro una proiezione portano ancora alla pagina normale, uscendo dall'ambiente olografico (con la consueta conferma se ci sono bozze).
- Minimizzare una missione con una bozza chiede di salvare o scartare, come per le altre proiezioni: una finestra minimizzata non tiene la bozza.
- Il primo istante dopo l'apertura su telefono può mostrare la frase del reattore in dissolvenza sopra la finestra (animazione esistente di 0,75 s).

**Mancante**
- Nessuno dei requisiti assegnati è mancante.

**Bloccata**
- Nessuna.

**Scelte architetturali da confermare con Raffaele**
- *Origine quando una missione è già aperta.* Riaprirla da un altro punto la porta in primo piano e aggiorna l'origine all'ultimo punto da cui è stata chiesta (chiudendo si torna lì). Alternativa: conservare la prima origine. Riga unica nel riduttore (`openMission`).
- *Ritorno a una pagina alla chiusura.* Se la missione era stata aperta dalla Task Matrix o da un'area, chiuderla riporta a quella pagina anche se nel frattempo si è lavorato a lungo nell'ambiente olografico; le altre proiezioni restano aperte e si ritrovano tornando alla Home. Minimizzare non fa uscire.
- *Indirizzo della richiesta.* `#/?proiezione=<id>` resta un percorso della Home (nessuna nuova rotta); viene consumato e sostituito con `#/`.
- *Escape.* Dentro un campo di un editor in proiezione non chiude più l'ambiente; altrove il comportamento dello Sprint 02b è invariato.

**Backlog · problemi più ampi individuati (non affrontati)**
- Tre test browser storici falliscono anche sul codice precedente a questo sprint (verificato su una copia dal backup, stessa API e database isolato): `holographic-command-center.mjs` si aspetta «Nessun dato» in Mission Control, scritto quando non c'erano missioni; `living-universe.mjs` (rotazione delle frasi del reattore) e `expanding-energy-spheres.mjs` (dimensione intermedia della sfera) per tempi e misure dell'animazione. Non toccati.
- I test browser creano missioni nel database isolato senza rimuoverle: le liste dell'area «Lavoro» crescono a ogni esecuzione (il nuovo test mostra altre missioni finché trova la sua).

## Sprint 03.4.3 · Recurrence & Data Integrity

**In corso, non approvato come completo. Nessun commit, nessun push.** Intervento del 5 dicembre 2026, limitato ai quattro punti assegnati: controllo di versione degli editor secondari, modifica dell'intera serie ricorrente, completamento automatico, dipendenze nella stessa gerarchia. Etichetta non toccata (già confermata). Window Manager, calendario e Sprint 03.4.4 non iniziati. Direzione grafica invariata: i nuovi pannelli riusano il pannello di conflitto dello Sprint 03.3 (`architect-conflict`), le scelte di forma (`architect-modes`) e il riquadro di conferma (`architect-delete`). Prima di iniziare il lavoro non committato degli sprint precedenti è stato copiato in `.local/backup-pre-03.4.3/worktree.tgz`.

Come funziona:
- **Schema**: nuova migrazione `apps/api/drizzle/0003_recurrence_integrity.sql`, solo additiva (nessuna colonna rimossa o riscritta): `version` su voci di checklist, regole ed eccezioni delle ricorrenze; `effective_from` sulle regole; `kept_at` sulle eccezioni; nuova tabella `recurrence_rule_segments` (regole precedenti di una serie). I dati esistenti partono da versione 1 e si comportano come prima.
- **Controllo di versione nel backend, atomico con il salvataggio**: ogni scrittura confronta la versione dentro la stessa transazione (lock esistente delle missioni, o lock della riga del task per le ricorrenze) e in caso di differenza risponde 409 con `code: "VERSION"` e lo stato attuale, senza scrivere nulla. Checklist (`version` nel corpo o `?version=`), regola della serie (`expectedVersion`, `?version=` per la rimozione), singola occorrenza (`expectedVersion`, 0 finché segue la regola), Mission Tree (le righe di `/tasks/:id/tree` portano `version`; priorità, ordine, spostamento, riapertura e completamento la rinviano; `POST /tasks/:id/complete` accetta `version`). Dipendenze: un token (`dependenciesToken` nel dettaglio, `?for=<missione>&token=`) che cambia quando si aggiunge o toglie un prerequisito in entrambe le direzioni; non incrementa la versione della missione, quindi la bozza aperta negli altri moduli resta salvabile come nello Sprint 03.4.2. I parametri sono facoltativi per chi non li invia (stessa scelta dello Sprint 03.3 per le aree); l'interfaccia li invia sempre.
- **Pannello di conflitto condiviso**: estratto da `TaskDetail.tsx` in `apps/web/src/missions/ConflictPanel.tsx` e usato da Mission Architect, checklist, Mission Tree, dipendenze, regola della serie (salvataggio e rimozione) e singola occorrenza. La modifica dell'utente resta in attesa finché sceglie: applicarla sopra la versione nuova, rinunciare e caricare la versione attuale, o continuare a modificare.
- **Modifica dell'intera serie** (`PUT /tasks/:id/recurrence`): la nuova regola vale da oggi (fuso Europe/Rome); la regola precedente viene chiusa a ieri in `recurrence_rule_segments` e continua a generare i giorni passati, con il loro orario. Le occorrenze completate non vengono mai toccate. Un giorno è generato una sola volta (a parità di chiave vale la regola più recente). Le occorrenze future modificate a mano (data, ora, note o saltata) che la nuova regola non genera più bloccano il salvataggio con `code: "OCCURRENCE_CHOICE"`: l'interfaccia le elenca e chiede per ciascuna «Conserva come occorrenza a sé» o «Ritira», senza scelta predefinita; finché non si conferma non viene scritto nulla. Ritirare cancella la modifica e ne lascia una copia completa nello storico (`occurrence.retired`); conservare la marca (`kept_at`) così non viene chiesta di nuovo. Un'eccezione rimasta senza contenuto (riaperta, senza note né spostamenti) viene ritirata da sola, sempre con copia nello storico. Le occorrenze compatibili conservano le modifiche locali e prendono il nuovo orario della regola se non ne avevano uno proprio. La modifica di una singola occorrenza resta un'operazione separata che non cambia mai la regola; i pulsanti ora dicono «Salva regola · tutta la serie» e «Salva solo questa occorrenza».
- **Completamento automatico** (facoltativo, spento di default): il genitore si completa solo se l'opzione è attiva, ha almeno un sottotask e tutti i sottotask sono COMPLETED. Un sottotask annullato non è completato e tiene aperto il genitore. Senza sottotask non scatta mai. Se l'opzione viene attivata quando i sottotask sono già tutti completati, il salvataggio non completa nulla: la risposta porta `autoCompletionReady` e il Mission Architect chiede «Completa ora la missione» / «Non ora». Le serie ricorrenti restano escluse (nessuna richiesta, nessun completamento). Completamento manuale e selettivo invariati.
- **Dipendenze e gerarchie**: rifiutata (400) la dipendenza fra antenato e discendente in entrambe le direzioni; restano rifiutati autoriferimento e cicli diretti e indiretti. Uno spostamento (cambio di genitore dal Mission Architect o dal Mission Tree, e il ripristino che riaggancia i figli staccati) è rifiutato se metterebbe nella stessa gerarchia una missione e un suo prerequisito, indicando quale dipendenza rimuovere. Le dipendenze già esistenti non valide non vengono eliminate: il dettaglio le marca (`hierarchy`) e il modulo Relazioni le mostra come «non più ammessa»; `GET /tasks/dependency-issues` le elenca in sola lettura.

Prove eseguite il 5 dicembre 2026 con **Node 24.22.3**, su un cluster PostgreSQL 18 **isolato e temporaneo** (creato con `initdb` nella cartella temporanea della sessione, porta 55432, database `audit`, migrazioni del repository compresa la 0003; API su 3399, Vite su 5199; database personale e Docker non toccati; cluster arrestato e cancellato a fine lavoro): `pnpm typecheck`, `pnpm lint`, `pnpm test` (web 60, API 22) e `pnpm build` superati. Nuovi test: `apps/api/test/data-integrity.integration.test.ts` (4 scenari: versioni e scritture concorrenti, modifica della serie, completamento automatico, dipendenze e spostamenti), un caso in `apps/web/test/unit/mission-properties.test.ts`, e in Chrome headless `apps/web/test/browser/data-integrity.mjs` (superato). Regressioni in Chrome headless superate: `mission-properties.mjs` (03.4.2), `mission-stability.mjs` (03.3, incluso il pannello di conflitto del Mission Architect ora condiviso), `context-navigation.mjs` (03.4.1). Test unitari delle ricorrenze esistenti (frequenze settimanali comprese) invariati e superati.

**Verificata**
- Checklist: voce modificata altrove → spunta rifiutata senza scrivere, pannello con il campo cambiato, «Applica comunque» conserva entrambe le modifiche. Anche rimozione e conversione in sottotask rifiutano una versione superata. Due salvataggi simultanei dalla stessa versione: uno riesce, l'altro riceve 409 (anche per la missione).
- Mission Tree: priorità cambiata inline su una riga modificata altrove → pannello; «Lascia stare» non scrive e ricarica; «Applica comunque» scrive sopra la versione nuova conservando l'altra modifica. Completamento inline con versione superata rifiutato.
- Dipendenze: prerequisito aggiunto altrove → la nuova aggiunta è rifiutata con pannello; «Applica comunque» ripete i controlli e salva; la versione della missione non cambia. Il token vale anche per «Scollega» dalla lista «Blocca».
- Regola della serie: regola cambiata altrove → pannello con i campi cambiati; «Salva la mia regola sopra la nuova versione» salva. Rimozione con versione superata rifiutata. Singola occorrenza cambiata altrove → pannello nella riga; «Applica comunque» salva stato e conserva le note altrui. Modificare un'occorrenza non cambia la versione della regola.
- Modifica dell'intera serie (da giornaliera a giorni alterni, con cambio d'orario): giorni passati invariati con il vecchio orario e i completamenti; nessuna chiave duplicata né doppione sulla data di un'occorrenza spostata; occorrenze future incompatibili modificate a mano elencate e salvataggio bloccato finché non si sceglie; conservata e ritirata come scelto, copia della ritirata nello storico; occorrenza compatibile con sole note prende il nuovo orario; seconda modifica nello stesso giorno non tocca il passato e non richiede di nuovo la scelta già fatta. Dall'interfaccia: pulsante «Applica» disattivato finché manca una scelta.
- Frequenze settimanali (regressione): espansione a giorni fissi invariata dopo le modifiche (test unitari esistenti e integrazione).
- Completamento automatico: sottotask annullato tiene aperto il genitore; dopo il completamento dell'ultimo il genitore si completa; missione senza sottotask mai completata; attivazione con sottotask già completati → nessun completamento, richiesta di conferma nel Mission Architect e completamento solo dopo «Completa ora la missione»; serie ricorrente esclusa; completamento manuale di un genitore con figli aperti invariato.
- Dipendenze e gerarchie: rifiutate figlio → genitore, nipote → radice, radice → nipote; autoriferimento e ciclo ancora rifiutati; spostamenti che unirebbero missione e prerequisito rifiutati in entrambe le direzioni, anche al ripristino del ramo; spostamenti compatibili ammessi; dipendenza non valida preesistente segnalata (elenco, dettaglio) e non eliminata, poi rimovibile dall'utente. Nel modulo Relazioni genitore e sottotask diretti sono indicati come «stessa gerarchia» prima del clic.

**Implementata ma non verificata**
- Pannello di conflitto nel Mission Tree per ordine manuale, «Sposta sotto», riapertura e completamento selettivo dal riquadro dei discendenti: stesso percorso della priorità (verificata), non provati uno per uno nel browser.
- Pannello di conflitto per la rimozione della regola ricorrente e per «Converti in sottotask»: coperti dall'API, non dal test browser.
- Modifica della serie con frequenza-obiettivo settimanale (sessioni senza giorni fissi) e con cambio di tipo fra giorni fissi e obiettivo settimanale: gestita dallo stesso codice (le sessioni della settimana in corso seguono la nuova regola), provata solo nei test unitari dell'espansione, non in integrazione.
- Interfaccia a 390×844 e touch: nuovi pannelli provati solo a 1280×720.

**Parziale o difettosa**
- Le serie modificate prima di questa migrazione non hanno segmenti: per loro i giorni passati continuano a seguire la regola attuale, come prima. Lo storico per segmenti vale dalle modifiche fatte da ora in poi.
- Il limite «Massimo occorrenze» di una regola nuova si conta dalla sua data di inizio, anche se i giorni prima di oggi sono mostrati con la regola precedente.
- «Salva la mia regola sopra la nuova versione» invia la regola intera del modulo: a differenza del Mission Architect, non fonde campo per campo (una regola è un'unità).
- Il token delle dipendenze cambia anche per modifiche dalla parte opposta (un'altra missione che aggiunge questa come prerequisito): in quel caso il pannello può comparire anche se i prerequisiti di questa missione non sono cambiati.

**Mancante**
- Nessuno dei punti assegnati è mancante.

**Bloccata**
- Nessuna.

**Scelte interpretative da confermare con Raffaele**
- *Figlio annullato.* **Superata nello Sprint 03.4.4** (Raffaele: annullati esclusi, ma almeno un completato). Letto alla lettera: «non conta come completato» significa che un sottotask annullato impedisce il completamento automatico del genitore finché resta annullato (prima veniva ignorato). Se invece gli annullati devono essere esclusi dal conteggio (come nel contatore «figli» del Mission Tree), basta una riga nella condizione `autoCompletable` di `taskWrite.ts`.
- *Da quando vale una modifica della serie.* **Confermata nello Sprint 03.4.4.** Ho scelto «da oggi» (Europe/Rome): l'occorrenza di oggi segue la nuova regola. Se deve valere da domani, o da una data scelta dall'utente, è una modifica circoscritta (`effectiveFrom`).
- *Occorrenze passate non completate.* Restano quelle generate dalla regola che le governava; quelle già scadute e mai registrate non vengono chieste né ritirate.

**Backlog · problemi più ampi individuati (non affrontati)**
- Le dipendenze non valide già presenti nel database personale non sono state controllate (il database personale non va toccato): per elencarle, con l'API avviata sul proprio database, aprire `GET /api/tasks/dependency-issues`. Nessuna viene eliminata.
- Le eccezioni delle ricorrenze vengono riscritte (e la loro versione sale) anche quando una modifica non cambia nulla, perché il confronto esistente dipende dall'ordine dei campi: comportamento precedente, innocuo per i dati.
- Rimuovere e ricreare una regola riparte senza storico per segmenti, come prima di questo sprint (i segmenti della serie rimossa restano nel database, disattivati).

## Sprint 03.4.2 · Mission Properties Completion

**In corso, non approvato come completo. Nessun commit, nessun push.** Intervento del 5 dicembre 2026, limitato a quattro proprietà della missione nel Mission Architect: etichetta, tempi (scadenza, pianificazione, durata), completamento automatico del genitore, dipendenze. Backend, schema e migrazioni **non modificati**: tutte e quattro le proprietà esistevano già nel modello dati e nell'API (`label`, `due_on`/`due_at`, `scheduled_on`/`starts_at`/`ends_at`, `estimated_minutes`, `auto_complete_children`, `task_dependencies` con `PUT`/`DELETE /tasks/:id/dependencies/:item` e controllo di autoriferimento e cicli); mancava solo l'interfaccia. Window Manager, calendario e ricorrenze non toccati.

Come funziona: il Mission Architect è lo stesso per missioni e sottotask, quindi ogni proprietà vale identica per entrambi. Nuovi file `apps/web/src/missions/missionProperties.ts` (conversione degli orari, scelta della forma di scadenza e pianificazione, opzioni dei prerequisiti) e `apps/web/src/missions/TaskDependencies.tsx`; modifiche in `TaskDetail.tsx` e `architect.css`.
- **Identità**: campo «Etichetta · denominazione breve» (facoltativo, 64 caratteri), mostrata come targhetta sotto il titolo.
- **Tempo**: tre superfici separate. *Scadenza · entro quando*: nessuna, entro un giorno, entro data e ora. *Pianificazione · quando lavorarci*: non pianificata, in un giorno, in un intervallo orario (inizio obbligatorio, fine facoltativa e successiva all'inizio). *Durata · quanto impegno*: stimata ed effettiva, indipendenti dall'intervallo. Si sceglie una forma per volta e l'altra viene svuotata al salvataggio. Gli orari si inseriscono nel fuso del dispositivo (il vecchio campo testo ISO della scadenza è sostituito da un selettore data e ora).
- **Struttura**: interruttore «Completa automaticamente questa missione quando tutti i suoi sottotask sono chiusi», spento per impostazione predefinita, per singola missione (non si eredita).
- **Relazioni**: sezione Dipendenze con «Dipende da» (rimuovi), «Blocca» (scollega) e ricerca per titolo per aggiungere un prerequisito. Le scelte impossibili ovvie (sé stessa, già prerequisito, missione che dipende già da questa) sono indicate prima del clic; i cicli indiretti sono rifiutati dall'API con il suo messaggio. Ogni modifica alle dipendenze è salvata subito e non cambia la versione della missione: una bozza aperta negli altri moduli resta salvabile senza conflitto 409.
- Panoramica: aggiunte pianificazione, durata stimata, stato dei prerequisiti e indicazione del completamento automatico.
- Conflitti 409: etichetta, intervallo orario e completamento automatico entrano nell'elenco dei campi cambiati altrove; nel salvataggio «sopra la nuova versione» una forma di scadenza o di pianificazione viene inviata intera se l'utente ne ha cambiato una parte, per non comporre coppie che l'API rifiuta.

Prove eseguite il 5 dicembre 2026 con **Node 24.22.3**, su un cluster PostgreSQL 18 **isolato e temporaneo** (creato con `initdb` nella cartella temporanea della sessione, porta 55432, database `audit`, migrazioni del repository; database personale e Docker non toccati; cluster arrestato e cancellato a fine lavoro): `pnpm typecheck`, `pnpm lint`, build di Vite, test web (59, di cui 6 nuovi in `apps/web/test/unit/mission-properties.test.ts`), test API (18, incluso il nuovo `apps/api/test/mission-properties.integration.test.ts`) superati; in Chrome headless superati il nuovo `apps/web/test/browser/mission-properties.mjs` (quattro esecuzioni) e, come regressione, `mission-stability.mjs` (Sprint 03.3) e `context-navigation.mjs` (Sprint 03.4.1).

**Verificata**
- Etichetta su un sottotask: modifica, salvataggio, targhetta nell'intestazione, valore conservato dopo ricarica; oltre 64 caratteri rifiutata dall'API.
- Scadenza con ora, intervallo pianificato e durata stimata su un sottotask: salvati come istanti corretti, ripresentati uguali dopo ricarica (forma scelta, valori, durata dell'intervallo «2 h 30 min»); intervallo con fine prima dell'inizio bloccato nel modulo senza scrivere nulla; passaggio a giorno pianificato e scadenza senza ora svuota l'altra forma e lascia invariata la durata. L'API rifiuta le coppie in conflitto (data e ora di scadenza insieme, giorno e intervallo insieme, fine prima dell'inizio).
- Completamento automatico: spento per impostazione predefinita; con figli tutti completati e interruttore spento il genitore resta aperto; attivato sul sottotask (salvato e conservato dopo ricarica) il sottotask si completa al completamento dell'ultimo figlio, mentre la radice, che non lo ha attivato, resta aperta.
- Dipendenze dal Mission Architect di un sottotask: aggiunta tramite ricerca, indicazioni «è questa missione», «già prerequisito», «creerebbe un ciclo»; rimozione; persistenza dopo ricarica. Dall'API: autoriferimento, ciclo diretto e ciclo indiretto (tre missioni) rifiutati; dopo la rimozione di un anello il collegamento prima vietato è accettato; anche i sottotask possono avere prerequisiti.
- Bozza aperta (etichetta modificata) conservata mentre si aggiunge una dipendenza; il salvataggio successivo riesce senza pannello di conflitto.
- Regressione: protezione delle uscite, conflitti 409 e contesto di navigazione degli sprint 03.3 e 03.4.1 (test browser rieseguiti e superati).

**Implementata ma non verificata**
- Interfaccia a 390×844 e su dispositivi touch (le tre scelte di forma passano su una colonna sotto 650 px): provata solo a 1280×720.
- «Scollega» dalla lista «Blocca» e disattivazione dell'interruttore di completamento automatico: implementati, non coperti dal test browser.
- Conflitto 409 con modifiche concorrenti proprio su etichetta, tempi o completamento automatico (pannello e salvataggio «sopra la nuova versione» con le forme di tempo intere): coperto da prova unitaria della logica, non da un test browser.
- Proprietà impostate durante la creazione di una nuova missione (etichetta, tempi, completamento automatico dal Mission Architect «Nuova missione»): stesso codice del salvataggio, non provato separatamente.

**Parziale o difettosa**
- L'etichetta compare solo nel Mission Architect: Task Matrix, Mission Tree e anteprime non la mostrano (il percorso `/tasks/:id/tree` non la restituisce).
- Gli orari sono letti e mostrati nel fuso del dispositivo, mentre «oggi» e «in ritardo» dell'API usano Europe/Rome: coincidono solo se il dispositivo è nel fuso italiano.
- La ricerca dei prerequisiti cerca nel titolo, nella descrizione e nelle note e mostra al massimo 20 risultati.

**Mancante**
- Nessuna delle quattro proprietà è mancante.

**Bloccata**
- Nessuna.

**Da decidere con Raffaele · ambiguità segnalate, non risolte** (Aggiornamento Sprint 03.4.3: etichetta confermata così com'è; completamento automatico, dipendenze nella stessa gerarchia e controllo di versione delle dipendenze risolti nello Sprint 03.4.3, sopra.)
- *Significato dell'etichetta.* Il modello prevede un testo libero di 64 caratteri chiamato internamente «denominazione», distinto da titolo e tag; nessun documento ne fissa l'uso. L'ho trattata come denominazione breve libera (codice o nome breve). Se deve essere un valore scelto da un elenco, o comparire nelle liste, serve una decisione.
- *Completamento automatico: quando scatta.* La regola esistente scatta solo quando l'ultimo sottotask aperto viene completato; non scatta se l'ultimo viene annullato, né quando si attiva l'interruttore con figli già tutti chiusi. Non scatta con prerequisiti aperti né su una missione con ricorrenza attiva. La richiesta parla di «task/serie»: per le serie ricorrenti la regola attuale lo esclude del tutto. Lasciato com'è.
- *Dipendenze dentro la stessa gerarchia.* L'API accetta che un sottotask dipenda dal proprio genitore (o viceversa). Un figlio che dipende dal genitore con completamento automatico attivo non si sblocca mai senza motivazione esplicita. Nessun divieto aggiunto.
- *Dipendenze e controllo di versione.* Aggiungere o togliere un prerequisito non incrementa la versione della missione (scelta che evita conflitti 409 con la bozza aperta); due schede che modificano le dipendenze insieme non si avvisano a vicenda (le scritture restano serializzate e i cicli restano impossibili).

**Backlog · problemi più ampi individuati (non affrontati)**
- Mostrare l'etichetta in Task Matrix e Mission Tree (richiede di estendere il percorso del ramo nell'API).
- Fuso orario unico fra interfaccia e API.
- Ripetere i test browser a 390×844.

## Sprint 03.4.1 · Context & Navigation

**In corso, non approvato come completo. Nessun commit, nessun push.** Intervento del 5 dicembre 2026, limitato al contesto di navigazione: ritorno dal Mission Architect alla vista di provenienza e sezione attiva delle aree dopo una ricarica. Nessuna nuova dipendenza, nessuna modifica all'API o al database, interfaccia invariata salvo il collegamento di ritorno descritto sotto.

Come funziona: la sezione di ciascuna area è ora nell'indirizzo (`#/settori/<area>?panel=…&kind=…`), quindi sopravvive alla ricarica e passa dalla stessa protezione delle bozze dello Sprint 03.3. `apps/web/src/missions/navigationContext.ts` ricorda per la scheda (sessionStorage) la vista da cui è stata aperta una missione, con filtri e ricerca, e la posizione di scorrimento di ogni vista; la ripristina con Indietro/Avanti, con la ricarica e con i collegamenti di ritorno. Il Mission Architect mostra «← Torna a …» verso la vista di provenienza (accanto a «← Missione genitore» per i sottotask) e ricorda il modulo aperto di ogni missione.

Prove eseguite il 5 dicembre 2026 con **Node 24.22.3**, su un cluster PostgreSQL 18 **isolato e temporaneo** (creato con `initdb` nella cartella temporanea della sessione, database `audit` su 127.0.0.1, migrazioni del repository; Docker non toccato, database personale non toccato): typecheck e lint di `apps/web`, test web (53), build di Vite superati; in Chrome headless superati il nuovo `apps/web/test/browser/context-navigation.mjs` (due esecuzioni) e, come regressione della protezione bozze, `apps/web/test/browser/mission-stability.mjs` dello Sprint 03.3. Test API non rieseguiti: l'API non è cambiata.

**Verificata**
- Task Matrix → missione → «Torna a Task Matrix» e Indietro del browser: area, vista e ricerca nei filtri, rami chiusi del Mission Tree e posizione di scorrimento ripristinati.
- Mission Architect di creazione aperto dalla Task Matrix filtrata: il ritorno conserva i filtri.
- Genitore (modulo Struttura, ramo chiuso) → sottotask → «Missione genitore»: il genitore riapre il modulo Struttura con lo stesso ramo chiuso; il sottotask apre il proprio modulo e mantiene il collegamento alla vista di origine filtrata.
- Ricarica di una missione: modulo aperto e collegamento di ritorno conservati.
- Area: sezione «Missioni e task» e tipo selezionato in «Percorsi e contenuti» conservati dopo la ricarica; missione aperta dall'area → «Torna a <area>» riporta alla stessa sezione e posizione, anche dopo una seconda ricarica.
- Cambio di sezione dell'area con bozza nel modulo rapido: Annulla lascia indirizzo, sezione e bozza invariati; Scarta prosegue.
- Area aperta dal Command Center con indirizzo semplice: Panoramica, dall'inizio della pagina.

**Implementata ma non verificata**
- Ripristino dello scorrimento con Avanti del browser (provato solo Indietro).
- Navigazione a 390×844 e su dispositivi touch: provata solo a 1280×720.
- Ritorno verso «Stato dei servizi» o verso il Command Center come origine (etichetta e indirizzo previsti, non provati).

**Parziale o difettosa**
- Ritorno al Command Center: si torna alla Home, ma non alla proiezione olografica o all'anteprima del Reactor da cui si era aperta la missione (stato interno non nell'indirizzo).
- Il testo digitato nella ricerca della Task Matrix ma non inviato con «Cerca» non viene conservato; filtri e ricerca inviata sì.
- Lo stato aperto/chiuso dei rami è per area (o globale senza filtro di area), non per combinazione di filtri, ed è condiviso fra Task Matrix filtrata per area e sezione Missioni dell'area. Come prima, vale per la scheda: una nuova scheda riparte con i rami aperti.
- Vista di origine, modulo e scorrimento sono memorizzati per la scheda: una missione aperta in una nuova scheda mostra il ritorno predefinito (area o Task Matrix).

**Mancante**
- Ordinamento: la Task Matrix non offre un ordinamento scelto dall'utente (ordine fisso per importanza; nel Mission Tree l'ordine manuale salvato). Non c'è quindi uno stato di ordinamento da conservare; se ne verrà aggiunto uno, va messo nell'indirizzo come i filtri.

**Bloccata**
- Nessuna.

**Cambi di comportamento da notare**
- Il cambio di sezione dentro un'area crea una voce di cronologia: Indietro ripercorre le sezioni prima di uscire dall'area.
- Il cambio di sezione o di filtro nella stessa vista mantiene la posizione di scorrimento; aprire una vista nuova parte dall'inizio, come prima.

**Backlog · problemi più ampi individuati (non affrontati)**
- Command Center: proiezione aperta e area selezionata non sono nell'indirizzo, quindi non sopravvivono a ricarica o ritorno.
- Il cluster PostgreSQL usato per le prove è stato arrestato e cancellato a fine lavoro; per ripetere le prove serve un database `audit` isolato su 127.0.0.1 (`THE_PLAN_TEST_DATABASE_URL`, `THE_PLAN_TEST_URL`).

## Sprint 03.3 · Critical Stability Fixes

**In corso, non approvato come completo. Nessun commit, nessun push.** Lo stato sotto riguarda l'intervento del 5 dicembre 2026 su modifiche non salvate e salvataggi rifiutati; il resto dello sprint è stato svolto in precedenza e qui è riportato solo dove il test di regressione dell'editor lo ripercorre.

Prove eseguite il 5 dicembre 2026 su PostgreSQL **isolato** (container usa e getta, database `audit`, migrazioni del repository), con Node 24.22.1 perché il 24.22.3 richiesto non è installato su questo computer: `pnpm typecheck`, `pnpm lint`, `pnpm build`, test web (53) e API (17, inclusi i due di integrazione) superati; `apps/web/test/browser/mission-stability.mjs` superato in Chrome headless.

**Verificata**
- Uscita dal Mission Architect con modifiche non salvate (ritorno al genitore, logo/Home, Indietro del browser, cambio modulo con frequenza aperta): finestra Salva / Scarta / Annulla; Annulla mantiene bozza e indirizzo, Salva con titolo vuoto blocca l'uscita e mostra l'errore, Scarta esce senza scrivere.
- Chiusura dell'editor delle aree (pulsante Chiudi) con le stesse tre scelte; Salva chiude solo a salvataggio riuscito.
- Ricarica o chiusura della scheda con bozza: l'evento `beforeunload` viene bloccato (verificato con un evento sintetico; il dialogo nativo del browser non è automatizzabile).
- Salvataggio rifiutato per versione obsoleta (409) nel Mission Architect: la bozza resta nel modulo e l'editor non si chiude; un pannello spiega il conflitto ed elenca i campi cambiati altrove; «Salva le mie modifiche sopra la nuova versione» invia solo i campi modificati dall'utente (le note cambiate altrove restano); «Scarta le mie modifiche e carica la nuova versione» ricarica senza lasciare bozze; «Continua a modificare» chiude il pannello.
- Salvataggio rifiutato per versione obsoleta (409) nell'editor delle aree: l'API accetta ora `expectedUpdatedAt` facoltativo e rifiuta con 409 senza scrivere nulla (`apps/api/test/save-conflict.integration.test.ts`); il dialogo resta aperto con la bozza e offre le stesse tre scelte, e il salvataggio sopra la nuova versione conserva i campi cambiati altrove.
- Ripercorsi dal test di regressione dell'editor: area con oltre 300 task aperti, ramo da 257 discendenti, completamento selettivo oltre la posizione 250, progresso aggiornato, genitore oltre la prima pagina, gerarchia di 12 livelli a 390×844.

**Implementata ma non verificata**
- Chiusura, riduzione e reset delle proiezioni del Command Center passano dalla stessa protezione, ma oggi nessuna proiezione contiene un editor: non c'è un caso reale da provare.
- Cambio di area o di task tramite link interni usa lo stesso percorso di Home e Indietro, verificati; non è stato provato separatamente.

**Parziale o difettosa**
- Editor secondari (regola ricorrente, voce di checklist, modifiche inline nel Mission Tree) sono protetti all'uscita ma non hanno controllo di versione: in caso di modifiche concorrenti vince l'ultimo salvataggio.
- I pulsanti Archivia e Ripristina delle aree non inviano `expectedUpdatedAt`: restano senza controllo di versione, come prima.

**Mancante**
- Mission Architect come proiezione del Window Manager (già segnalato nello Sprint 03.2).

**Bloccata**
- Nessuna. Node 24.22.3 è ora installato (archivio ufficiale nodejs.org, SHA-256 verificato) in `%LOCALAPPDATA%\Programs\node-v24.22.3`; si attiva per la sessione con `. .\.local\usa-node-24.22.3.ps1`. pnpm 11.25.0 lo usa senza avvisi sui requisiti. Le prove sopra, svolte con 24.22.1, non sono state ripetute con 24.22.3.

**Backlog · problemi residui individuati (non affrontati)**
- Controllo di versione per regola ricorrente, voci di checklist e modifiche inline del Mission Tree (oggi vince l'ultimo salvataggio). (Aggiornamento Sprint 03.4.3: implementato e verificato, vedi sopra.)
- `expectedUpdatedAt` anche per Archivia e Ripristina nelle aree.
- Salvataggio «sopra la nuova versione» quando nessun campo differisce più: la richiesta contiene solo la versione; comportamento dell'API non verificato.
- Mission Architect come proiezione del Window Manager; senza di essa la protezione di chiusura delle proiezioni non ha un caso reale da provare.
- Ripetere `mission-stability.mjs` e i test API con Node 24.22.3. (Aggiornamento Sprint 03.4.1: `mission-stability.mjs` superato con 24.22.3; test API non ripetuti.)
- Tutto il lavoro dagli Sprint 01 a 03.3 è ancora senza commit su `dev`; il backup locale è in `.local/claude-03.3-editor/`.
- Il database di prova `audit` di Codex (container `theplan-s033-check`) è stato rimosso da Docker all'arresto, insieme ai suoi dati di test sintetici; il database personale non è stato toccato.
- Resta attivo un processo API di prova di Codex (porta 3303, runtime Codex): non arrestato perché non incluso nell'autorizzazione.

## Sprint 03.2 · Mission Experience Overhaul

**In corso, non approvato come completo.** La revisione usa il Task Engine PostgreSQL esistente; non introduce tabelle o migrazioni nuove. Il branch di lavoro è `dev`. I dettagli e la matrice delle fasi sono in [sprint-03.2.md](sprints/sprint-03.2.md).

Sono operativi il Mission Architect modulare per creazione e modifica, Mission Tree condiviso in Task Matrix, nelle sei aree e nel dettaglio, creazione inline dei figli, spostamento gerarchico esplicito, cestino con scelta fra solo genitore e ramo, ripristino, Reactor con principi e anteprime di missioni reali, e panoramiche orbitali distinte per le sei aree. Il backend espone l'albero e le anteprime usando gli ID dei task esistenti. La documentazione di prodotto, design e componenti è stata aggiunta.

La prova su PostgreSQL **isolato** ha eseguito le migrazioni esistenti e verificato gerarchia, modifica, statistiche, anteprime, scelta del cestino e ripristino. In Chrome sono stati verificati creazione rapida, creazione avanzata, salvataggio di priorità e note, upload/download/rimozione/ripristino di un allegato, aggiunta inline di un figlio, Reactor, sei panoramiche, modulo specialistico Musica e layout 1440×900, 1366×768 e 390×844. Nessun database personale è stato modificato.

**Correzione 4 dicembre 2026 · genitore perso al salvataggio.** Nel Mission Architect, genitore, progetto, obiettivo e argomento mostrano sempre il valore salvato, anche quando non è fra le opzioni caricate per l'area, e vengono inviati solo se l'utente li cambia; le risorse collegate non visibili nell'area vengono conservate. La logica è in `apps/web/src/missions/taskRelations.ts`, coperta da `apps/web/test/unit/task-relations.test.ts`. Typecheck, lint e test web superati; non ancora verificata nel browser.

Restano sostanziali: completamento selettivo dei discendenti in una singola operazione, verifica completa delle frequenze tramite interfaccia, gestione più forte delle modifiche non salvate su tutti i percorsi (ripresa nello Sprint 03.3, sopra), ritorno al contesto precedente da ogni vista, integrazione di Mission Architect come proiezione del Window Manager e collaudo UX completo degli scenari A–I. Le sei aree condividono ancora gran parte della geometria di Focus; le specifiche specialistiche sono preservate ma non tutte collaudate. Questi limiti impediscono di dichiarare concluso lo Sprint 03.2.

## Sprint precedenti e Sprint 04

La Foundation, l'universo cosmico e il Command Center sono presenti nel codice. Lo Sprint 03.1 ha introdotto Task Matrix, dettaglio, statistiche e dati reali, ma mantiene i limiti elencati in [sprint-03.1.md](sprints/sprint-03.1.md). La Fase A dello Sprint 04 era già presente all'inizio di questo incarico; **non è stata estesa** durante lo Sprint 03.2. Le Fasi B–G del calendario rimangono incomplete; vedere [sprint-04.md](sprints/sprint-04.md).

[Prodotto](core/PRODUCT.md) · [Design](core/DESIGN.md) · [Componenti condivisi](core/COMPONENTS.md) · [Foundation](core/foundation.md)
