# Sprint 06 · Strategic Life Planner — sintesi

Stato al termine del 06.5 (6 dicembre 2026). Dettagli, contratti e limiti nei documenti di ciascun passo.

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

## Prossimo passo

Sprint 07 · Personal Worlds, **non avviato**: richiede un incarico esplicito del proprietario. Prima di iniziarlo: revisione e merge su `dev` della PR di questo lavoro, eventuale collaudo con provider reale (procedura separata con consenso).
