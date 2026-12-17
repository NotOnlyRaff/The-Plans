# Sprint 06.4 · Strategic Life Management

Base storica `c76d651` (06.3). Il lavoro è stato avviato da Claude Code in locale e pubblicato dal proprietario come checkpoint intermedio `8a835a3` («Checkpoint in-progress Sprint 06.4»), poi recuperato e completato da Claude Code Web sul branch di sessione `claude/project-thread-rgmb21` (base `origin/dev` = `8a835a3`). Nessun dato personale, nessuna chiamata AI reale.

## Recovery: stato trovato e interventi

| Requisito | Stato in `8a835a3` | Intervento |
| --- | --- | --- |
| Storico obiettivi, sospensione/archivio/riattivazione, cambio di direzione | COMPLETE | Esteso al periodo indicativo |
| Obiettivi con data precisa, periodo indicativo, senza scadenza | PARTIAL (solo data o nulla) | Riuso di `goals.horizon` (SHORT/MEDIUM/LONG) in API, Horizon e storico; nessuna migrazione |
| Legame Visione → obiettivi | MISSING (segnalato già in 06.0) | `VisionData.goalIds` validati, `GET /strategic/goals/:id/vision`, selezione in Visione e «Orientato da» nel pannello obiettivo |
| Relazioni (dipendenza, sinergia, conflitto, risorsa condivisa, conseguenza) con modifica, rimozione, cicli, riferimenti obsoleti, storico | COMPLETE | — |
| Indicatori misti, evidenza, natura attività/risultato, soglie, frequenze, rilevazione scaduta | COMPLETE | — |
| Stagioni con regole strutturate, condizioni, desiderato/pianificato/osservato | COMPLETE | Rimosso codice morto in `seasons.ts` |
| Revisioni manuali, periodiche, adattive, segnali persistenti, rinvio | COMPLETE con BUG UI | Rinvio con `window.prompt` sostituito da selettore di data in pagina |
| Review Workspace congelato e confronto con la precedente | PARTIAL | Il workspace mostrava solo il conteggio degli obiettivi: ora elenca gli obiettivi; indicazione «Fotografia congelata» visibile nell'elenco |
| Diario decisionale collegato a versioni del dossier, esito archiviato vs attuale | COMPLETE | — |
| Command Center: sette proiezioni strategiche, dock, comandi locali, layout persistenti | COMPLETE | — |
| Test browser `strategic-life.mjs` | BUG (non era mai arrivato in fondo) | Selettori resi univoci per esecuzione, apertura del Command Center dal Reattore |
| Documentazione | MISSING | Questo file, `STATUS.md`, `AI_CONTEXT.md` |

## Modello e contratti

- Migrazione `0019_strategic_life` (dal checkpoint locale, invariata): `strategic_events` (storico append-only di obiettivi e relazioni), `strategic_links` (riferimenti a revisioni esatte), `strategic_signals` (segnali di revisione con chiave univoca e stato), relazioni con nota e date, nuovi kind `review-plan`.
- `packages/contracts/strategy/strategic-life.d.ts`: indicatori, stagioni, revisioni, segnali, workspace, diario, `StrategicLifeContext`.
- Le condizioni di stagioni e diario riusano `DecisionCondition` e gli operatori/osservazioni di `evaluateDossier` (`life/conditions.ts`): nessun secondo motore. Esito `met` / `unmet` / `unknown`; `unknown` resta esplicito.
- Situazione temporale ed economica: `evaluateTime` ed `evaluateEconomy` senza ipotesi (`life/situation.ts`).
- Segnali (`life/signals.ts`): valutati all'accesso (`POST /strategic/signals/evaluate`, cache 15 s invalidata da ogni scrittura), una chiave per condizione persistente, rinvio con data, «non ora», riapertura se l'evidenza cambia, chiusura automatica quando la condizione cessa, marcatura `reviewed` alla revisione che li considera. Nessuna AI, nessuna modifica del piano.
- Una revisione conclusa congela `ReviewSnapshot` e il confronto con la precedente; una revisione conclusa non è più modificabile (409).

## Verifiche

- `pnpm lint`, `pnpm typecheck` superati. Test API `life.test.ts`, `life.integration.test.ts` (due scenari), `strategic.integration.test.ts` superati su PostgreSQL 16 isolato `audit`.
- Browser (Chromium headless, API e Vite locali su `audit`, simulatore): obiettivo → sospensione/riattivazione con storico → indicatore quantitativo → stagione con condizione → piano di revisione adattivo → segnale persistente dopo reload → revisione congelata → modifica successiva dell'obiettivo senza riscrittura della fotografia → segnale gestito → sette proiezioni del Command Center. Esito `strategic-life: OK`.

## Limiti

- Il periodo indicativo usa le tre fasce esistenti (breve/medio/lungo termine); un intervallo di date indicativo per gli obiettivi richiederebbe una migrazione e non è stato introdotto.
- La valutazione delle stagioni considera al massimo i primi 366 giorni. Panoramiche limitate (100 obiettivi nel workspace, 50 record per sezione del contesto).
- Collaudo mobile/accessibilità approfondito e rifiniture grafiche rinviati.
