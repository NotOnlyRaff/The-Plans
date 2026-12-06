# Sprint 06.0 · Strategic Alignment & Integration

6 dicembre 2026, commit locali su `dev`. `feature/strategic-life-planner` (`3544f66`) è integrato con merge commit. Stato precedente: tag locale `backup/pre-06.0-dev` (`9ea331b`). Branch e worktree originali intatti, `main` invariato, nessun push, nessuna richiesta AI reale, database personale non letto né migrato.

**Valutazione: READY WITH NON-BLOCKING LIMITATIONS.**

## Migrazioni

| Canonica | Origine |
| --- | --- |
| `0013_jarvis_live_environment` | Sprint 05.8, invariata |
| `0014_strategic_foundation` | ex `0020`, SQL invariato |
| `0015_strategic_indicators` | ex `0021`, SQL invariato |
| `0016_event_occupancy` | nuova: `calendar_events.occupancy` |

Le ex 0020/0021 erano applicate solo in database `audit` usa e getta; `ThePlanDemo` era fermo alla 0013 (controllato in sola lettura). I database `audit` creati dal worktree strategico non vanno aggiornati con questa catena (salterebbero la 0013): ricrearli.
`verify-migration-paths.ts`: installazione nuova (17 migrazioni), riesecuzione, aggiornamento dalla 0013 con dati sintetici; schema identico e dati conservati.

## Allineamento alle decisioni

| Requisito | Stato | Note |
| --- | --- | --- |
| Life Vision | ALIGNED | Sette categorie, tutti gli orizzonti, stati e storico. Manca il legame esplicito visione → obiettivi |
| Life Horizon | ALIGNED | Tre viste, una sola risposta HTTP, nessuna data inventata. Grafica essenziale, primi 1.000 elementi |
| Obiettivi multi-area | ALIGNED | Un solo record `goals` + `goal_areas`, sei aree esistenti |
| Relazioni | PARTIAL | Dipendenza (senza cicli), sinergia, conflitto. MISSING: risorse condivise, motivazione, modifica e rimozione |
| Indicatori misti | ALIGNED | Quattro tipi, revisioni, nessun punteggio globale |
| Storico degli obiettivi | MISSING | Solo controllo di concorrenza |
| Strategic Balance | PARTIAL | Sei modalità, confronto con calendario e frequenze. Priorità e soglie sono testo; manca il tempo effettivo |
| Scenario Lab: dimensioni | PARTIAL | Sette combinazioni, intervalli, dati mancanti distinti. Solo totali dichiarati: niente calendario reale, flussi per data, rate, proiezioni |
| Scenario Lab: gestione | PARTIAL | Persistenza, versioni, duplicazione, confronto a due. Manca l'archiviazione dall'interfaccia. L'avviso di piano cambiato non copre relazioni, ricorrenze e disponibilità |
| Isolamento delle simulazioni | ALIGNED | Nessuna scrittura su missioni e sessioni, verificato |
| Risk Intelligence | PARTIAL | Causa, conseguenza, impatto, probabilità numerica o ignota, prevenzione, alternativa, arresto. MISSING: probabilità qualitativa, soglie, eventi, checkpoint |
| Quick / Advanced Analysis | PARTIAL | Stesso motore; Advanced aggiunge solo i rischi |
| Guided Analysis e metodologie avanzate | MISSING | Vedi sotto |
| Strategic Review | PARTIAL | Cadenze, prossimo checkpoint e diario completo. MISSING: periodica automatica e adattiva |
| JARVIS Strategic Advisor | DEFERRED | Solo tipi in `strategic.d.ts`. Compatibile: letture come nuovi strumenti del Tool Registry, scritture tramite Proposal Engine, che oggi accetta solo missioni e pianificazione |
| Protezioni e ambienti | ALIGNED | Le route `/strategic` ereditano la guardia locale (403 verificato). Record strategici nel database dell'ambiente, quindi separati |
| Command Center / Window Manager | PARTIAL | Pagina `#/strategy` caricata a richiesta, non ancora proiezione |

Metodologie riusabili subito: Critical Path e Backcasting (dipendenze fra obiettivi e date), sensibilità (`simulateScenario` è una funzione pura), costo opportunità (Smart Planning). Da estendere: contingency e reversibilità (rischi e decisioni), indicatori anticipatori (indicatori). Da costruire: Pre-mortem, SWOT, Red Team, Decision Tree.

## Bug corretti

- **Giornata libera.** Gli eventi dichiarano l'effetto sulla disponibilità: `BUSY` occupa tempo, `INFO` non occupa, `REST` è riposo protetto (non occupato, ma nessuna attività proposta). Nessuno dei tre crea disponibilità: contano solo le fasce dichiarate. Corretto in `calendarRows`, quindi in calendario, briefing, Smart Planning e Balance. Gli eventi esistenti restano `BUSY`, perché il titolo non basta a dedurne il significato: una giornata libera già salvata va modificata una volta. La demo si aggiorna da sola, se l'evento non è stato modificato.
- **Missioni annullate.** Scadenze, ricorrenze future e frequenze correnti non compaiono più come operative. La data resta nella missione e tutto torna al ripristino. Passato e sessioni ricorrenti già pianificate restano (decisione 05.7).
- **Provenienza delle proposte.** Il riferimento era già salvato: ora la proposta mostra il titolo della conversazione importata, senza copiarne il contenuto.

## Verifiche

- `pnpm lint`, `typecheck`, `build`; **143 test API e 83 web**, nessuno saltato. I 65 test saltati nel rapporto strategico erano integrazioni PostgreSQL senza URL configurato.
- Browser con simulatore: home, console JARVIS, visione, obiettivo multi-area nelle tre viste, due scenari salvati e confrontati, piano reale invariato, reload, evento di riposo, fonte nelle proposte.
- Ambiente live su database isolato, senza account: avvio riuscito, rifiutato senza dichiarazione esplicita.
- Rinviati: collaudo reale ChatGPT/API, `live:start` con Docker, carichi elevati, mobile, accessibilità completa.

Test strategici: `THE_PLAN_TEST_DATABASE_URL` e `THE_PLAN_STRATEGIC_TEST_DATABASE_URL` sullo stesso database `audit`.

## Uso

`pnpm demo:start`, poi `http://127.0.0.1:5174/#/strategy`. Chiudere prima la vecchia demo. Le migrazioni 0014–0016 vengono applicate alla demo all'avvio. Per il personale vale la procedura di `sprint-05-finalization.md` §5.

## Prossimi incarichi

1. **06.1 · Scenario Engine (P0).** Base temporale letta da calendario, disponibilità e ricorrenze; flussi economici per data (ricorrenti, straordinari, rate, periodi senza entrate) con saldo giornaliero, minimo e primo giorno sotto riserva; effetti sulle dipendenze; impronta completa del piano; archiviazione e confronto di più scenari. Punto di ripresa: `apps/api/src/strategic/scenario.ts`, portando `engineVersion` a 2 e mantenendo leggibili gli scenari 1.
2. **06.2 · Strategic Intelligence (P1).** Sensibilità, Backcasting, Critical Path, costo opportunità; Risk Intelligence completa; Pre-mortem, SWOT, Decision Tree, reversibilità; checkpoint adattivi all'accesso. Dipende da 06.1.
3. **06.3 · JARVIS Strategic Advisor (P1).** Strumenti di lettura, permesso e condivisione dedicati, proposte strategiche, Guided Analysis e quattro modalità. Le letture possono partire con 06.1; l'applicazione degli scenari dopo.
4. **06.4 · Esperienza (P2).** Window Manager, rifinitura delle viste, collaudo generale.

In parallelo a 06.1 senza toccare gli stessi file: Roadmap (`goals.ts`, `Horizon.tsx`: motivazione, rimozione, storico degli obiettivi) oppure letture JARVIS (`src/ai/agency`). Un solo ramo alla volta crea migrazioni.
