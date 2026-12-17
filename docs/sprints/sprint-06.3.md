
# Sprint 06.3 · Strategic Decision Lab

Implementazione su `dev` dalla base `8350eddbbc2fb9621888ceae341011a154e5518a`. Il Decision Lab usa le stesse revisioni di Scenario Lab e del diario. Le analisi sono deterministiche e locali. La selezione di un’alternativa registra una decisione nel dossier. Le azioni sul piano reale continuano a usare i flussi applicativi già esistenti.

## Come provarlo

1. Avvia Docker Desktop ed esegui `pnpm demo:start` dalla radice con Node 24.22.3 e pnpm 11.25.0. Apri [Strategia nella demo](http://127.0.0.1:5174/#/strategy).
2. In **Scenario Lab**, abilita le dimensioni necessarie. Per la parte strategica usa **Importa fotografia strategica**, scegli le modifiche, calcola l’anteprima e salva. I collegamenti dichiarati indicano quali ipotesi si riferiscono allo stesso cambiamento. Ogni motore calcola le proprie modifiche.
3. In **Decision Lab**, crea un dossier. **Analisi rapida** permette di scegliere uno strumento. **Dossier avanzato** riunisce contesto, alternative, criteri, rischi, analisi, conclusioni e diario.
4. Collega ogni alternativa alla versione di uno scenario. Per la matrice, scegli una misura dello scenario oppure indica scala, unità e valutazione manuale. Pesi e punteggio sono facoltativi. Una soglia inderogabile conta anche quando il peso è zero.
5. Usa **Calcola analisi** per l’anteprima e **Salva dossier** per registrarla. Da **Consulta dossier** si possono aprire le versioni collegate. **Storico del dossier**, **Duplica dossier** e **Archivia dossier** operano sui record persistenti.

## Modelli, servizi e API

- `packages/contracts/strategy/decision-lab.d.ts` definisce `DecisionDossierInput`, `DecisionDossier`, `DecisionRef`, criteri, risultati, rischi e condizioni. Il servizio `evaluateDossier(pool, input)` in `apps/api/src/decision/dossier.ts` è lo stesso per Quick Analysis, Advanced Analysis e salvataggio. Le osservazioni canoniche si leggono con una transazione repeatable read in sola lettura. I risultati si salvano insieme alle ipotesi.
- La migrazione `0018_decision_lab` estende `strategic_records.kind` con `dossier` e aggiunge `strategic_decision_sources`. Le due chiavi esterne puntano a revisioni esatte del dossier e delle fonti. La scrittura di record, revisione e riferimenti è atomica. Le modifiche richiedono la versione attesa e una versione obsoleta riceve 409. Archiviazione e riattivazione mantengono le fonti fissate. I riferimenti operativi ai dati del piano vengono risolti in lettura. Una fonte assente può produrre un risultato indeterminato.
- `POST /strategic/decision-lab/evaluate` restituisce un’anteprima. `GET /strategic/records?kind=dossier`, `POST /strategic/records`, `PATCH /strategic/records/:id` e `GET /strategic/records/:id/history` gestiscono la persistenza. `GET /strategic/records/:id?version=N` apre la versione selezionata. `search` filtra per titolo e `summary=1` restituisce i metadati per i selettori. Il diario continua a usare `kind=decision`.
- `packages/contracts/strategy/strategic-impact.d.ts` definisce `ImpactSnapshot`, `ImpactHypotheses` e `ImpactAnalysis`. `captureImpactSnapshot` importa obiettivi, progetti, traguardi, missioni, dipendenze, appartenenze e risorse condivise. `evaluateImpact` applica le ipotesi in memoria. Sospensione, date, milestone, priorità, risorse e modifiche alle relazioni rimangono nello scenario. Soltanto gli archi di dipendenza entrano nel calcolo a cascata. Sinergie, conflitti, appartenenze e risorse si consultano con la provenienza dell’arco. Il risultato segnala cicli e riferimenti fuori fotografia.
- `GET /strategic/impact/snapshot` restituisce la fotografia. `POST /strategic/simulate` e la scrittura degli scenari accettano `strategicStudy`, con `fingerprint` e `reuse: {id,version}` opzionali. `GET /strategic/impact/:id/freshness` confronta la fotografia salvata con le fonti correnti. Rimangono leggibili gli scenari precedenti e valgono i limiti canonici di 366 giorni con Tempo e 1.830 giorni per l’Economia senza Tempo.
- Dossier e simulazioni ereditano la protezione locale dell’API. Il 06.3 mantiene le letture economiche nei servizi strategici locali. L’Agent Runtime, le autorizzazioni e il Proposal Engine hanno i propri punti di ingresso già esistenti.

## Metodi disponibili

| Metodo | Risultato operativo |
| --- | --- |
| Matrice decisionale | Trasformazione lineare della scala dichiarata in 0–100, contributi ponderati, misure da scenario o manuali, ammissibilità separata e tabella anche senza punteggio. Il totale richiede i valori dei criteri ponderati e vincoli inderogabili verificati. |
| Backcasting e percorso critico | Durata teorica, tempi anticipati e posticipati, margini e avvio a ritroso dalla fine della data desiderata. Le durate mancanti e i cicli interrompono il calcolo. Una missione collegata può fornire la stima canonica. |
| Albero decisionale | Rami qualitativi e valori terminali. Il valore atteso degli eventi richiede unità compatibili e probabilità dei rami che sommano esattamente a 10.000 punti base. I nodi decisionali lasciano separate le alternative. |
| Sensibilità | Riferimento e due estremi per un peso, una valutazione o un’ipotesi di Tempo o Economia. Per le ipotesi riusa `evaluateTime` ed `evaluateEconomy` sulle fotografie collegate, mostrando variazione, matrice e violazioni disponibili. Il margine aggregato sottrae le ipotesi senza orario dalla disponibilità residua per orario. |
| Rischi e contingency | Probabilità dichiarata, stima qualitativa o sconosciuta. Matrice filtrabile per stato, valutazioni iniziali e residue, fonte, prevenzione, checkpoint e piano alternativo. Le condizioni sicure usano operatori espliciti e restituiscono soddisfatta, non soddisfatta o indeterminata. |
| SWOT, pre-mortem e Red Team | Osservazioni manuali strutturate con evidenze, risposte e riferimenti a rischi o alternative. |
| Costo opportunità e reversibilità | Confronto delle conseguenze temporali, economiche e strategiche con rinunce dichiarate, costi e tempi di ritorno, dipendenze ed effetti permanenti. |

## Verifiche

- Node 24.22.3 e pnpm 11.25.0. `pnpm lint`, `pnpm typecheck`, `pnpm build` superati. 32 test mirati in 8 file, inclusi Strategia, Tempo ed Economia, eseguiti su PostgreSQL `audit` dedicato.
- Installazione nuova e upgrade da `0017` su PostgreSQL 17 isolato. Entrambi con 19 migrazioni, stessa firma di colonne, vincoli e indici. Scenario e revisione sintetici preservati. La seconda esecuzione non duplica le migrazioni.
- Coperti normalizzazione, pesi nulli, valori mancanti, soglie inderogabili, percorso critico, cicli, valore atteso, sette combinazioni, sensibilità economica e temporale, versione del riferimento, duplicazione, concorrenza, storico, riapertura con una seconda istanza API e protezione delle route. Il task usato come prerequisito conserva il suo stato durante le simulazioni.
- Browser con API reale su audit. Creato dossier con due scenari economici sintetici. Verificati 800 EUR e punteggio 80 per la prima alternativa, 400 EUR e violazione della soglia di 600 EUR per la seconda, rischio con probabilità sconosciuta e conclusione. Dopo salvataggio e reload erano ancora visibili. Verificata anche l’anteprima di un obiettivo strategico ipotetico.

## Limiti e passaggio al 06.4

- Il Backcasting calcola una sequenza teorica continua. I prerequisiti del percorso si configurano nel dossier. Le date non incorporano disponibilità, calendario lavorativo o risorse. La sensibilità varia un asse per volta e usa gli estremi dichiarati. Alternative con più ipotesi si confrontano tramite scenari distinti.
- La fotografia strategica è una vista limitata a 1.000 obiettivi, progetti e traguardi complessivi, 1.500 missioni, 4.000 relazioni fra obiettivi, 5.000 dipendenze fra missioni e 5.000 collegamenti di risorse condivise su un massimo di 500 risorse. Un perimetro parziale rende sconosciuto il totale delle entità interessate. I tragitti lunghi mostrano gli ultimi 20 elementi con indicazione di troncamento.
- Le soglie dei dossier si rivalutano su richiesta. I risultati archiviati sono quelli della revisione. Per revisioni adattive, partire da `DecisionCondition` e `evaluateDossier`, separare un eventuale esito corrente da quello archiviato, usare i riferimenti esatti delle fonti e riutilizzare il diario esistente. Per la futura Guided Analysis usare i contratti tipizzati e i servizi già presenti. Condivisione e applicazione richiedono il flusso di autorizzazioni previsto per il 06.5.
- Restano il collaudo approfondito di tutti i metodi dal browser, quello mobile e di accessibilità, prove ad alto volume e rifiniture. La build segnala ancora il bundle iniziale sopra 500 kB.
