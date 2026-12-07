# Sprint 06 · Strategic Life Planner — sintesi

Integrazione locale del 7 dicembre 2026. Dettagli, contratti e limiti nei documenti di ciascun passo.

| Passo | Contenuto | Migrazioni | Documento |
| --- | --- | --- | --- |
| Fondazione (Codex) | Visione, Horizon a tre viste, obiettivi multi-area, indicatori, stagioni, Scenario Lab manuale, diario | 0014–0015 | [sprint-06.md](sprint-06.md) |
| 06.0 Alignment | Integrazione su `dev`, correzioni di calendario e proposte | 0016 | [sprint-06-alignment.md](sprint-06-alignment.md) |
| 06.1 Temporal Intelligence | `TimeSnapshot`, `evaluateTime`, Macro/Micro/Dinamico | — | [sprint-06.1.md](sprint-06.1.md) |
| 06.2 Economic Intelligence | Economic Center, `EconomicSnapshot`, `evaluateEconomy` | 0017 | [sprint-06.2.md](sprint-06.2.md) |
| 06.3 Strategic Decision Lab | Dossier versionati, impatto strategico, matrice, rischi, metodi | 0018 | [sprint-06.3.md](sprint-06.3.md) |
| 06.4 Strategic Life Management | Storico e tempi degli obiettivi, relazioni, indicatori misti, stagioni, revisioni adattive, diario, proiezioni | 0019 | [sprint-06.4.md](sprint-06.4.md) |
| 06.5 JARVIS Strategic Intelligence | Modalità e prospettive, strumenti strategici, permessi strategia/economia, proposte strategiche parziali, Guided Analysis, Advisor locale | 0020 | [sprint-06.5.md](sprint-06.5.md) |

## Invarianti verificate a fine sprint

- Nessuna simulazione, scenario, dossier, stagione o revisione modifica il piano reale; solo una proposta confermata dal proprietario scrive, con i servizi canonici, in modo atomico e idempotente.
- Un'ipotesi non diventa mai un movimento economico effettivo; nessun pagamento.
- Le condizioni sono soddisfatte, non soddisfatte o indeterminate; un dato mancante non vale zero; nessuna percentuale o punteggio universale.
- I dati economici restano economici anche quando derivati, e non escono senza `share.economy`.
- Una revoca vale dal passaggio successivo; una proposta derivata da una versione superata viene rifiutata.
- Un solo JARVIS, una sola console, una sola cronologia delle conversazioni, un solo Proposal Engine e un solo Tool Registry.

## Integrazione e collaudo Windows

- Base comune `8a835a3`. Il merge locale su `dev` preserva il checkpoint `1b63272` e i quattro commit della PR #1 da `claude/project-thread-rgmb21` fino a `100585f`. Risolti sei conflitti in AGENTS, AI_CONTEXT, STATUS, documentazione 06.4, script migrazioni e browser 06.4. Salvato il riferimento `backup/pre-sprint-06-final`.
- Corretto il passaggio al provider di punteggi ed esiti derivati da dati economici. Le fotografie miste vengono omesse quando la categoria è negata. Guardian salta le letture economiche non autorizzate. La cronologia di una conversazione con strumenti strategici riusciti richiede la condivisione di entrambe le categorie. La conferma di un flusso economico proposto dall’agente ricontrolla il permesso economia. L’anteprima dettagliata resta nell’interfaccia locale.
- Node 24.22.3 e pnpm 11.25.0. Lint, typecheck e build superati. API 185/185, incluso DPAPI con vault temporaneo e credenziale sintetica. Web 93/93. PostgreSQL 17 isolato, 21 migrazioni da zero, riesecuzione stabile e firme di schema identiche dagli upgrade verificati. Dalla 0018 e dalla 0019 sono stati conservati obiettivo, scenario, permessi e impronta della proposta.
- Chrome con API e dati audit. `strategic-life.mjs` ha coperto il flusso fino alla revisione congelata e alle proiezioni. `jarvis-strategic.mjs` ha coperto Guided Analysis, applicazione parziale dopo conferma, persistenza dopo reload, confronto Tempo/Economia e dossier riaperto. Dal browser sono stati verificati il rifiuto dell’Advisor dopo la revoca di lettura e il 409 alla conferma da uno scenario superato. I test API hanno verificato anche la condivisione negata al simulatore e la revoca delle proposte.
- Rimangono il collaudo con provider reale, la verifica approfondita mobile/accessibilità e l’avviso Vite sul bundle iniziale. Il riconoscimento delle categorie si basa su campi tipizzati e provenienza degli strumenti. Il testo libero può contenere dati non classificabili automaticamente. Le applicazioni da scenario rispettano le operazioni supportate elencate nella guida 06.5.

## Pubblicazione e prossimo passo

**BLOCKED per la pubblicazione.** Un dettaglio personale è presente nella cronologia già pubblicata della PR #1. È stato rimosso dalla versione corrente di `AI_CONTEXT.md`, aggiornata alla 1.2.0. La rimozione dal file corrente lascia intatta la cronologia. Prima della pubblicazione occorre concordare come gestire il dato già remoto e riesaminare i commit in uscita. Il merge locale è collaudato. La PR remota resta aperta.

Sprint 07 · Personal Worlds richiede un incarico esplicito. Ripartire dai componenti e dai contratti di missioni, aree, Orizzonte e indicatori esistenti. Per provare lo Sprint 06 dalla radice usare `pnpm demo:start` quando la porta della propria demo è disponibile, poi [aprire Strategia](http://127.0.0.1:5174/#/strategy). Per il percorso Guidato e le autorizzazioni seguire [la guida 06.5](sprint-06.5.md).
