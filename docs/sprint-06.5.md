# Sprint 06.5 · JARVIS Strategic Intelligence

Base `73453fa` (06.4 completato) sul branch di sessione `claude/project-thread-rgmb21`, partito da `origin/dev` = `8a835a3`. Solo simulatore e dati sintetici su PostgreSQL isolato `audit`. Nessuna chiamata AI reale, nessun accesso al database personale, nessun movimento economico effettivo.

## Principio

Un solo JARVIS. Le quattro **modalità** sono comportamenti dello stesso agente. Le sette **prospettive** sono sezioni di una sola risposta, non sette chiamate. Ogni numero viene dai motori deterministici esistenti (Temporal, Economic, Decision Lab, Strategic Life). Il modello interpreta, non calcola punteggi o percentuali e non scrive mai: ogni modifica è una proposta che il proprietario conferma, anche in parte.

## Come provarlo

1. `pnpm demo:start` (o API e web su un database `audit`), poi Command Center → **Jarvis**.
2. **Strategia** (scheda della console): Strategic Advisor locale. Scegli modalità, dimensioni (tempo, economia, strategia: sette combinazioni) e periodo, poi **Analizza**. Nessuna chiamata AI: ogni elemento è marcato *Fatto*, *Stima / previsione*, *Ipotesi* o *Dato mancante*. **Chiedi a JARVIS in modalità …** apre la chat con la stessa modalità.
3. **Chat**: il selettore **Strategia** imposta Observer, Advisor, Architect o Strategic Guardian; **Prospettive** sceglie le lenti (vuoto = automatiche). Con il simulatore: `#mock:strategy` (quadro e Guardian), `#mock:economy`, `#mock:dossier <id>`, `#mock:strategic-propose <titolo>` (solo Architect produce la proposta; nelle altre modalità la richiesta viene negata).
4. **Attività e proposte**: una proposta strategica mostra ogni operazione con i valori precedenti, le dipendenze (#n) e ciò che non è applicabile. Le caselle permettono l'applicazione parziale: togliere un'operazione toglie quelle che ne dipendono, selezionarne una seleziona ciò da cui dipende. **Applica la selezione** chiede conferma.
5. **Strategia → Scenario Lab → Analisi guidata**: domanda, dimensioni, modalità e prospettive, obiettivi, informazioni con la loro natura, alternative collegate a versioni di scenari salvati, dossier, percorso in dodici passi (fatto/da fare/saltato con note), rischi, conclusione. **Salva**, **Metti in pausa**, **Riprendi**, **Concludi**. **Proponi l'applicazione** prepara la proposta strategica dalla versione dello scenario. **Chiedi a JARVIS** crea (una volta) la conversazione dell'analisi e apre la console su di essa con modalità, prospettive e una bozza.
6. **Autorizzazioni**: nuove righe *Strategia* ed *Economia* (consultazione locale e condivisione) e *Proposte · Strategia*.

## Modello, contratti e API

- **Migrazione `0020_jarvis_strategic`**: `ai_agent_permissions` accetta `read/share.strategy`, `read/share.economy`, `propose.strategy`; `ai_proposals.kind` accetta `strategy` con la nuova colonna `strategy jsonb`; `strategic_records.kind` accetta `analysis`. Solo vincoli e una colonna nullable: le righe esistenti restano valide.
- **Permessi a quattro livelli** (`ai/agency/permissions.ts`): consultazione locale (`read.*`), condivisione con il provider (`share.*`, efficace solo con `read.*`), preparazione di proposte (`propose.*`), approvazione concreta (solo il proprietario dall'interfaccia, mai concedibile). Nel personale tutto è negato per impostazione; demo e test concedono. **I dati derivati conservano la categoria**: le parti economiche di scenari, dossier, stagioni e segnali sono rimosse (`redactEconomy`) se manca `share.economy`, e quando ci sono il risultato dello strumento dichiara la categoria `economy` (`ToolOutput.categories`, unita da `invokeTool`), così il controllo prima di ogni invio e la revoca durante l'esecuzione valgono anche per loro.
- **Modalità e prospettive** (`ai/agency/strategic.ts`, contratto `StrategicRunOptions` in `agent.d.ts`, campo `strategic` di `AiSendRequest`): validate prima di salvare il messaggio. `toolsForMode` toglie gli strumenti di proposta fuori da Architect; una richiesta del modello a quegli strumenti viene registrata come `mode_denied`. `strategicInstructions` aggiunge modalità e lenti alle istruzioni della stessa generazione. Limiti, budget e autorizzazioni non vengono mai aumentati.
- **Strumenti del Tool Registry canonico**: `strategy.overview`, `strategy.goal`, `strategy.guardian` (segnali calcolati in sola lettura con `collectCandidates`, niente persistenza), `strategy.time` (`captureTimeSnapshot` + `evaluateTime`, max 92 giorni), `strategy.economy` (`captureEconomicSnapshot` + `evaluateEconomy`, richiede `read/share.economy`), `strategy.dossier` (`evaluateDossier`), `strategy.record` (visione, stagione, revisioni, diario, indicatore, scenario ridotto a ipotesi e avvisi, analisi guidata), `strategy.conditions` (`DecisionCondition` con gli operatori del Decision Lab: soddisfatta / non soddisfatta / indeterminata), `proposals.strategy`.
- **Proposte strategiche** (`ai/agency/strategicProposals.ts` + `proposals.ts`): operazioni chiuse `goal.create`, `goal.update`, `relation.create`, `indicator.create`, `season.create`, `review-plan.create`, `project.create`, `milestone.create`, `mission.create`, `economic.planned-flow`. Ognuna usa il servizio canonico dell'interfaccia (`writeGoal`, `createRelation`, `writeRecordWith`, `mutateWorldItemWith`, `createTaskRecord`, `writeEconomicWith`) dentro la transazione di conferma. Nessuna eliminazione, nessun pagamento; un flusso proposto può essere solo `planned` o `estimated`, mai `actual` né una rilevazione di saldo. Validazione e anteprima (`prepareStrategy`) con valori precedenti e dipendenze; esecuzione di prova completa in rollback prima di salvare la proposta. Payload `StrategyProposalPayload` (operazioni, grafo delle dipendenze, scenario di origine, analisi, parti non supportate). L'impronta include `strategy` solo per le proposte strategiche: le impronte esistenti non cambiano.
- **Conferma** (`POST /ai/proposals/:id/confirm` con `selected?`): revisione, impronta e chiave di idempotenza come prima; selezione chiusa sulle dipendenze (`invalid_selection`, la proposta resta confermabile); permesso `propose.strategy` ricontrollato per le proposte dell'agente (revoca → 403); versione dello scenario di origine ricontrollata (`proposal_stale` → proposta non applicata, da rivalutare); revisione di ogni obiettivo ricontrollata (`conflict`). Tutto o niente: un errore annulla l'intera transazione. Il risultato registra operazioni applicate ed escluse.
- **Dallo scenario** (`scenarioOperations`, `POST /ai/strategic/proposals` per il proprietario, `fromScenario` per l'Architect): introduzione di obiettivi, sospensioni e nuove date di obiettivi, relazioni fra obiettivi diventano operazioni; tutto il resto è elencato come non supportato (ipotesi temporali → Smart Planning, variazioni di flussi esistenti e rimborsi → Economic Center, rimozione di relazioni, elementi non obiettivo). Un nuovo flusso economico diventa previsto/stimato solo su un conto scelto dal proprietario.
- **Strategic Advisor locale**: `GET /ai/strategic/advisor?mode&dimensions&from&to`. Deterministico, nessun provider, rispetta i `read.*` locali (una categoria revocata viene dichiarata, non letta).
- **Guided Analysis** (`strategic/guided.ts`, `GuidedAnalysisData` in `strategic.d.ts`): record strategico `analysis` versionato con le API `/strategic/records`. Collega la conversazione JARVIS esistente (nessuna seconda cronologia), versioni esatte di scenari e dossier (`strategic_links`), obiettivi e proposte. Almeno una dimensione; fasi `open` / `paused` / `concluded`.
- **Web**: `jarvis/StrategicAdvisor.tsx`, `jarvis/StrategyProposal.tsx` (usato da console e analisi guidata), `jarvis/jarvisBridge.ts` (apre la stessa proiezione JARVIS da un'altra superficie), `strategic/GuidedAnalysis.tsx`, terzo modo dello Scenario Lab in `Scenarios.tsx`.

## Verifiche

| Verifica | Esito |
| --- | --- |
| `pnpm lint`, `pnpm typecheck`, `pnpm build` | Superati (avviso preesistente sulla dimensione di un chunk Vite) |
| Test API (PostgreSQL 16 isolato `audit`) | 184 superati, 1 saltato: DPAPI, eseguibile solo su Windows |
| Test web | 93 superati |
| `jarvis-strategic.integration.test.ts` (8) | Modalità, Observer negato, Architect, selezione parziale e dipendenze, revoca, dati economici derivati, scenario → proposta, scenario superato, conflitto di revisione, Advisor, Guided Analysis |
| `jarvis-strategic.test.ts` (5) | Regole pure: modalità, istruzioni, oscuramento economico, grafo e selezione, impronte invariate |
| Browser `jarvis-strategic.mjs` | `jarvis-strategic: OK` (analisi guidata → pausa/reload/ripresa → proposta dallo scenario → JARVIS sulla conversazione dell'analisi → Architect con selezione dipendente → Advisor → autorizzazioni) |
| Browser `strategic-life.mjs` (regressione 06.4) | `strategic-life: OK` |
| Migrazioni (`verify-migration-paths.ts`) | Installazione completa (21), riesecuzione, upgrade da 0003, 0008, 0009, 0013, **0018**, **0019**: schema identico; obiettivo, scenario, proposta esistente con la stessa impronta e permessi conservati; nuovi tipi accettati. Nessuna deriva Drizzle |

`holographic-command-center.mjs` fallisce anche senza le modifiche di questo sprint: si aspetta un database senza missioni («Nessun dato») e l'`audit` condiviso ne contiene. Non è una regressione, ma va eseguito su un `audit` vuoto.

## Limiti

- Nessun collaudo con un provider reale: modalità e prospettive sono verificate con il simulatore, la qualità del ragionamento generativo no.
- Lo Strategic Advisor locale riassume i motori, non sostituisce un'analisi narrativa: le interpretazioni passano dalla chat.
- Dallo scenario si applicano solo cambiamenti su obiettivi e relazioni fra obiettivi; il resto è dichiarato non supportato e rimanda allo strumento canonico. Le proposte non eliminano nulla.
- Il riconoscimento dei dati economici dentro i record usa i nomi dei campi e le metriche `economic-*` dei contratti: un testo libero che citi importi (per esempio una nota) non viene riconosciuto come economico.
- La Guided Analysis non genera automaticamente le simulazioni: le alternative si collegano a scenari creati con l'analisi rapida o avanzata. I «risultati» generativi non vengono copiati nel record: restano nella conversazione.
- Collaudo mobile/accessibilità approfondito, rifiniture grafiche e console JARVIS a piena altezza rinviati.

## Integrazione locale

Il collaudo Windows ha eseguito anche DPAPI. L’integrazione ha rafforzato la protezione dei risultati misti, la revoca delle autorizzazioni e il riuso della cronologia. [Dettagli e stato della pubblicazione](sprint-06-summary.md).
