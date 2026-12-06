# Sprint 04 — Temporal Command

## Esito e stato delle fasi

Implementato sul branch `dev`, partendo dal checkpoint `f5e0829`. Verifiche del 6 dicembre 2026 con Node 24.22.3 e pnpm 11.25.0.
Nessun commit o push. Nessuna scrittura o migrazione sul database personale. Sprint 05 non iniziato.

| Fase | Risultato verificato |
| --- | --- |
| 04.1 Temporal Foundation | Sessioni multiple, date civili, intervalli, eventi indipendenti, versioni e storico; migrazioni da zero e aggiornamento da 0003 |
| 04.2 Calendar Experience | Giorno, settimana, mese, agenda; creazione, modifica, drag, resize, anteprima, conflitti, dettagli e mobile |
| 04.3 Routine & Time Management | Fasce settimanali, eccezioni su data, riposo, indisponibilità e impegni fissi; progresso delle frequenze senza duplicazioni |
| 04.4 Smart Planning | Proposte deterministiche, durata residua, pausa, distribuzione del carico, limite giornaliero, suddivisione facoltativa, alternative e conferma transazionale |
| 04.5 Temporal Integration | Architect, Task Matrix/Tree, Time Navigation, sei aree, contenuti odierni del Reattore, comandi locali e demo additiva |

Non risultano problemi funzionali bloccanti nei percorsi collaudati. Restano i limiti di verifica e le ottimizzazioni descritti sotto.

## Modello dati e compatibilità

- `tasks` resta l'identità universale: stato, priorità, importanza, scadenza, gerarchia e collegamenti non vengono duplicati.
- `schedule_blocks`: più sessioni dello stesso task; eventuale chiave dell'occorrenza, data oppure intervallo, flessibilità, stato, origine e versione.
- `calendar_events`: appuntamenti indipendenti, con collegamenti facoltativi a task, progetto e area, nota e giornata intera.
- `time_preferences`: disponibilità, indisponibilità, riposo e vincoli fissi settimanali o su singola data.
- `temporal_history`: versioni e spostamenti di eventi e sessioni; le operazioni collegate alle missioni restano anche nel loro storico.
- Regole, segmenti storici ed eccezioni ricorrenti rimangono quelli dello Sprint 03.4.3.

Migrazioni SQL e snapshot Drizzle: **0004–0008**. 0004 estende il modello e trasferisce le pianificazioni precedenti;
0005 introduce le fasce; 0006 aggiunge storico e integrità; 0007 impedisce doppie sessioni attive per la stessa occorrenza
e doppie sessioni di compatibilità; 0008 rende obbligatoria la fine degli eventi con orario anche a livello PostgreSQL.

I vecchi `tasks.scheduled_on/starts_at/ends_at` sono trasferiti in un blocco `origin=legacy`.
L'API missioni continua a proiettarli da quel blocco per compatibilità; un client precedente modifica soltanto quello,
lasciando intatte le altre sessioni. L'Architect corrente usa l'elenco compatto e paginato delle sessioni.
Occorre riavviare API precedenti quando si aggiorna lo schema: non usare una vecchia API contro il database migrato.

Una sessione ordinaria completata non completa il task. Se rappresenta un'occorrenza, aggiorna soltanto quell'istanza.
La missione completata o annullata conserva le sessioni; la pianificazione di una missione annullata è segnalata.
Eliminare una missione nasconde le sue sessioni, ripristinarla le rende nuovamente consultabili.
Rimuovere una sessione la annulla logicamente; non elimina la missione o le altre sessioni.

## Date, ricorrenze e frequenze

Europe/Rome, settimane lunedì–domenica, formati italiani a 24 ore.
Una data senza orario resta una data PostgreSQL; gli intervalli sono istanti con offset esplicito.
Un giorno assegnato a un task non occupa 24 ore; un evento a giornata intera occupa il relativo giorno locale.
Intervalli semiaperti, fine esclusa. L'ultimo giorno degli eventi senza orario (`end_date`) è incluso.

Le griglie hanno 46, 48 o 50 slot da mezz'ora: 23, 24 o 25 ore reali.
Le ore ripetute autunnali sono distinte tramite offset. Gli input locali inesistenti o ambigui vengono rifiutati;
gli istanti già salvati e quelli selezionati esplicitamente dalla griglia conservano il loro significato.
Le routine riutilizzano la conversione locale del motore di ricorrenza esistente.

Le occorrenze sono calcolate soltanto per il range richiesto, con chiavi stabili, eccezioni e segmenti storici.
Una sessione collegata e la relativa eccezione vengono aggiornate nella stessa transazione.
Una sola sessione attiva per chiave evita di contare più volte una stessa istanza.
Il riepilogo distingue richieste, completate, pianificate e ancora da distribuire.
Le modifiche della serie passano dal modulo Ripetizione dell'Architect, mantenendo le scelte di conservazione/ritiro già esistenti.

## API e servizi

| Operazione | Endpoint |
| --- | --- |
| Calendario per intervallo e filtri | `GET /calendar?from=...&to=...[&areaId=...&taskId=...]` |
| Sessioni della missione, paginate | `GET /tasks/:id/schedules?limit=...&offset=...` |
| Creazione/modifica/annullamento | `POST/PATCH/DELETE /schedule-blocks[/id]`, `/calendar-events[/id]` |
| Missione e prima sessione atomiche | `POST /calendar/quick-task` |
| Fasce e routine | `GET/POST/PATCH/DELETE /time-preferences[/id]` |
| Proposta in sola lettura | `POST /planning/propose` |
| Rivalidazione e conferma atomica | `POST /planning/apply` |
| Ricorrenze e occorrenze | Endpoint missioni esistenti |

Range calendario: coppia di date civili oppure istanti ISO con offset, fine esclusiva, massimo 366 giorni.
Nessun tetto silenzioso di 2000 record. L'elenco dell'Architect usa pagine esplicite.
La risposta comprende sessioni, eventi, scadenze, occorrenze, conflitti, frequenze e tempo occupato calcolato come unione degli intervalli.
I filtri delle aree comprendono appartenenze dirette e relazioni di progetto, obiettivo e argomento.

PATCH e annullamenti richiedono la versione attesa. I 409 conservano la bozza e riutilizzano il pannello dei conflitti.
La creazione rapida restituisce la versione aggiornata della missione dopo l'inserimento della sessione.
Le proposte possono avere `taskId`, `pause`, `split`, `maxDailyMinutes` e `rescheduleId`.
Un'alternativa confermata aggiorna lo stesso ID di sessione; un impegno fisso rimane affidato alla modifica manuale.

## Smart Planning e controllo dell'utente

1. Recupera i task attivi a pagine, secondo l'ordinamento di importanza/priorità/scadenza esistente.
2. Esclude missioni in attesa, bloccate, con prerequisiti aperti o durata insufficiente per un calcolo attendibile.
3. Sottrae impegni e riposo dalle disponibilità dichiarate. Non presume ore libere in assenza di configurazione.
4. Considera sessioni già assegnate, durata residua e istanze residue della frequenza.
5. Cerca slot compatibili con scadenza, periodo, carico giornaliero e pausa; distribuisce il carico fra giorni.
6. Suddivide una missione lunga soltanto se richiesto. Le istanze della frequenza restano sessioni distinte dello stesso task.
7. Mostra una proposta spiegabile, modificabile e selezionabile. Rifiutarla non scrive dati.
8. Prima della conferma rivalida snapshot e vincoli; una modifica concorrente produce 409. L'accettazione multipla è atomica.

Durata mancante o sessioni senza durata impediscono stime automatiche presentate come attendibili.
Anche le occorrenze senza orario restano prive di occupazione oraria; gli intervalli con inizio ma durata ignota sono trattati prudentemente dalle proposte.
Il tempo pianificato non viene copiato nella durata effettiva. Priorità, scadenze e impegni fissi non sono modificati automaticamente.
Le sovrapposizioni manuali possono essere intenzionali: l'interfaccia le segnala e consente di confermarle o cambiare orario.

## Interfacce e integrazione

Calendario completo in pagina e in Time Navigation. Overview parte da una rappresentazione compatta;
Focus rende la superficie frontale. Su mobile il calendario si apre in Focus e lascia spazio operativo al modulo,
con ritorno a Overview per la console e il resto del workspace. Mini-Reattore, dock e composizione desktop restano conservati.

Gli editor usano le protezioni delle bozze esistenti, compreso il reload nei limiti del browser.
Drag e resize aprono un'anteprima da confermare; i form offrono la stessa modifica a tastiera e su mobile.
I gruppi di sovrapposizione sono indipendenti: un conflitto serale non restringe il blocco del mattino.
Titoli completi e dettagli restano accessibili anche quando un blocco breve comprime la propria etichetta.

L'Architect mostra le sessioni dello stesso record, comprese quelle fuori dal periodo correntemente aperto nel calendario.
Task Matrix/Tree mostrano la prossima data quando disponibile e un collegamento al calendario, senza duplicare le missioni.
Le sei aree aprono viste filtrate del medesimo servizio; una sessione condivisa compare una sola volta nella vista globale.
Il Reattore alterna anche una panoramica degli impegni odierni reali, distinta dalle missioni semplicemente attive.
Ricerca, filtri, periodo, paginazione e scorrimento sono conservati in sessionStorage (contesti separati per pagina e workspace); layout e qualità grafica conservano gli adapter esistenti.

Comandi locali aggiunti: `mostra oggi`, `mostra settimana`, `mostra mese`,
`mostra attività non pianificate`, `mostra conflitti`, `pianifica task`.
Restano disponibili `apri calendario`, `focus calendario`, `overview`, `torna home`, `help` e i comandi precedenti.
Alias: `oggi/settimana/mese`, forma senza accento di `attività`, `conflitti`, `pianifica missione`.
Parsing senza distinzione di maiuscole e con spazi normalizzati.
Questi comandi aprono viste o editor: non salvano dati senza l'azione di conferma. Nessuna risposta AI simulata.

## Demo Universe

Backup codice: `.local/backup-pre-sprint04/checkpoint.tar`.
Backup demo prima delle migrazioni: `.local/backup-pre-sprint04/demo-before-temporal.dump`.

Estensione additiva con marcatori separati in `demo_meta.environment`, senza ripristinare il dataset precedente
o sovrascrivere modifiche del proprietario. Primo popolamento: 41 operazioni/esempi registrati;
successive preparazioni: `added: 0`. Demo risultante: 52 task attivi, 2 nel cestino, 8 serie attive.
Gli esempi comprendono più sessioni dello stesso task, giornate senza orario, giornata intera, eventi indipendenti,
frequenza parzialmente completata, conflitto intenzionale, missioni da pianificare, blocchi e riposo.
Le occorrenze spostate e gli altri contenuti dello Sprint 03.5 rimangono presenti.

## Verifiche effettive

- `pnpm lint`: superato.
- `pnpm typecheck`: superato.
- `pnpm test`: **72 test web e 34 test API superati**, PostgreSQL audit esplicito.
- `pnpm build`: superato; bundle principale circa 550 kB, 171 kB gzip, avviso Vite oltre 500 kB.
- Migrazioni 0000–0008 applicate a un audit vuoto sulla porta 55467.
- Aggiornamento da 0003 verificato su audit separato (55466): proprietà, identità, eventi, regole, segmenti ed eccezioni preservati.
- Riavvio reale del PostgreSQL di aggiornamento, stessi record e riesecuzione delle migrazioni senza duplicazioni.
- Scenario pianoforte 3/settimana: tre sessioni dello stesso ID, una sola completata, spostamento indipendente,
  coerenza delle sei aree, modifica della frequenza senza perdita dello storico e rilettura da una nuova istanza API.
- 2101 sessioni nello stesso range, tutte restituite; stesso insieme recuperato tramite pagine dell'Architect.
- Alternative con lo stesso ID, durata residua, impegni fissi, limite giornaliero e suddivisione facoltativa.
- Snapshot obsoleto e accettazione multipla fallita: nessun salvataggio parziale.
- Vincolo SQL che rifiuta eventi con orario iniziale ma senza fine.
- Chrome audit: evento, modifica durata, drop con anteprima, resize tramite puntatore, annullamento/scarto della bozza,
  quattro viste, reload, mobile, canvas persistente, Architect multidata e 409 con bozza conservata.
- Chrome audit: salvataggio esplicito della seconda 02:30 autunnale, con istante e durata corretti.
- Chrome demo: 1440×900, 1280×720, 390×844, quattro proiezioni, comandi locali, Focus,
  ridimensionamento da tastiera, minimizzazione, ripristino, Architect in pagina e in proiezione.

Le suite di integrazione condividono un audit e vengono eseguite in sequenza: il calendario legge vincoli globali.
Timeout di 30 secondi per quei test, per includere avvio a freddo e scenario di oltre 2000 record su Windows.
Sono stati corretti durante il collaudo ordinamento della fixture multi-area e attese browser che precedevano
il completamento effettivo di reload/salvataggio. Le verifiche finali elencate sopra sono quelle riuscite.

## Screenshot reali

Cartella locale, esclusa da Git: `.local/sprint04-final-visual/`.

| Contenuto | Immagini |
| --- | --- |
| Quattro viste desktop | [Giorno](../.local/sprint04-final-visual/day-desktop.png), [settimana](../.local/sprint04-final-visual/week-desktop.png), [mese](../.local/sprint04-final-visual/month-desktop.png), [agenda](../.local/sprint04-final-visual/agenda-desktop.png) |
| Multidata e proiezione | [Architect](../.local/sprint04-final-visual/architect-multidate-desktop.png), [Architect olografico](../.local/sprint04-final-visual/architect-projection.png) |
| Routine e proposta | [Routine](../.local/sprint04-final-visual/routine-desktop.png), [Smart Planning](../.local/sprint04-final-visual/planning-desktop.png) |
| Workspace | [Overview](../.local/sprint04-final-visual/command-overview.png), [Focus](../.local/sprint04-final-visual/command-calendar-focus.png), [ridimensionata](../.local/sprint04-final-visual/command-calendar-resized.png) |
| Responsive | [Laptop](../.local/sprint04-final-visual/week-laptop.png), [agenda mobile](../.local/sprint04-final-visual/agenda-mobile.png), [workspace mobile](../.local/sprint04-final-visual/command-mobile.png) |

Gli screenshot e il collaudo finale Chrome usano il renderer Canvas di fallback realmente supportato dall'app,
qualità Eco e reduced motion. WebGL software headless ha prodotto timeout ripetuti; non è stato aggirato modificando il renderer del prodotto.
Le prime schermate WebGL restano in `.local/sprint04-visual`, ma non sostituiscono le immagini finali.
GPU nativa e dispositivi fisici non sono stati verificati in questa sessione.
Gli audit temporanei sono stati fermati al termine; directory, dati di prova e backup locali sono conservati. La demo resta disponibile per la revisione.

## Uso e riproduzione

Dalla radice, con Node 24.22.3, pnpm 11.25.0 e Docker Desktop avviato:

```powershell
pnpm demo:start
```

URL ordinario demo: `http://127.0.0.1:5174/#/calendar`. Calendario diretto o `apri calendario` dalla console locale.
In questa sessione la 5174 era già occupata: il launcher ha preparato correttamente la demo,
ma il nuovo Vite non ha potuto occupare la stessa porta. L'anteprima separata verificata è
`http://127.0.0.1:5378/#/calendar`, API demo sulla 3318.
Non sono state terminate le istanze del proprietario. Prima di un nuovo `demo:start`, chiudere le precedenti istanze demo dai relativi terminali.

Per aggiungere più date: missione → Tempo → Sessioni pianificate → Aggiungi giorno.
Dal calendario, `+ Crea` permette evento, nuova missione o sessione di una missione esistente.
Aprire un elemento per modificarlo; il trascinamento e il ridimensionamento propongono valori da confermare.
Configurare disponibilità/riposo e poi generare una proposta. Selezionare, modificare o rifiutare i suggerimenti prima della conferma.
Da una sessione flessibile, `Suggerisci un altro orario` cerca un'alternativa allo stesso blocco.

Test browser su audit, con API e web già collegati a quel database:

```powershell
$env:THE_PLAN_TEST_DATABASE_URL = 'postgresql://postgres@127.0.0.1:55464/audit'
$env:THE_PLAN_TEST_URL = 'http://127.0.0.1:5377/'
node apps/web/test/browser/temporal-command.mjs
```

Screenshot demo senza scritture sulle missioni:

```powershell
$env:THE_PLAN_TEST_URL = 'http://127.0.0.1:5378/'
node apps/web/test/browser/temporal-visual.mjs
```

Lo script `apps/api/scripts/test-temporal-upgrade.ts` richiede un audit NUOVO, non elimina schemi esistenti.
La modalità `THE_PLAN_MIGRATION_TEST_MODE=verify` controlla la rilettura dopo riavvio.

Per tornare all'ambiente personale si usa il suo terminale/configurazione, seguendo il README.
Prima di usare Temporal Command sul personale servono backup, riavvio delle API precedenti e migrazioni 0004–0008
con approvazione esplicita. Questa sessione non le ha applicate al personale.

## File interessati e preparazione Sprint 05

- API: schema e migrazioni temporali, `temporalValues/temporalStore/temporalRoutes`,
  `planning/planningRoutes`, integrazione con `taskRead/taskWrite/recurrenceRoutes`.
- Web: componenti in `src/temporal`, collegamenti App/Architect/Tree/aree,
  proiezione Time Navigation, comandi locali, rotazione odierna del Reattore.
- Contratti: `temporal.d.ts`, `planning.d.ts` e informazioni di prossima sessione in `missions.d.ts`.
- Demo, script di migrazione isolata, test unitari/API/browser e documentazione architetturale.

Servizi riutilizzabili: consultazione per range, disponibilità, ricerca paginata delle missioni,
normalizzazione/validazione temporale, generazione di una proposta, rivalidazione e applicazione esplicita.
Non esistono endpoint per eseguire SQL arbitrario. Non è stato implementato un agente AI.

## Backlog e limiti

Nessun blocco funzionale conosciuto nei percorsi verificati.
Ottimizzazioni successive: code splitting del bundle, ulteriore virtualizzazione per periodi eccezionalmente densi,
ulteriori prove di performance su GPU/dispositivi fisici e possibili riepiloghi di durata più avanzati.
Nei blocchi molto brevi o affollati la settimana usa etichette compatte: giorno e dettagli danno la lettura completa.
Le API ricorrenti mantengono le politiche dello Sprint 03.4.3; non sono stati introdotti nuovi generi di ricorrenza.
Integrazioni Google/Outlook, notifiche, sincronizzazione cloud e AI restano fuori da questo sprint.

**SPRINT 04 COMPLETATO E VERIFICATO — PRONTO PER REVISIONE FINALE E SPRINT 05.**
L'avvio dello Sprint 05 resta subordinato all'approvazione del proprietario.
