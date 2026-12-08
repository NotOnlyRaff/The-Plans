# Sprint 07 · Economia di The Briefcase

Career Finance e Project Finance leggono i flussi di Economic Intelligence. Il dato monetario resta in `the_plan.economic_entries`, espresso in centesimi di EUR. Il modulo applica il materializzatore canonico alle righe attribuite del periodo, comprese le eccezioni che sostituiscono le ricorrenze. L’importo dei movimenti, la riconciliazione e le revisioni seguono le stesse regole del registro economico.

## Attribuzione

- Una riga di entrata o spesa può essere attribuita a un’esperienza o a un progetto. Un progetto singolo usa la relazione canonica `economic_entries.project_id`. Le ripartizioni esplicite richiedono 2–20 progetti dell’area Lavoro e la somma delle quote deve corrispondere al costo in centesimi. I totali consolidati sommano le quote una sola volta.
- Il lordo, l’eventuale benefit non monetario e i minuti di lavoro sono metadati professionali del movimento canonico. Lo stipendio effettivo è registrato al netto. Il lordo è facoltativo e separato, con valore almeno pari al netto.
- Creazione e modifica dell’attribuzione e della revisione usano la stessa transazione e la stessa protezione concorrenziale del registro. Un trigger differito impedisce che una modifica dal registro lasci quote incoerenti. Lo storico dell’attribuzione salvato dalla valigetta è allegato alla revisione canonica.
- Una riconciliazione rimpiazza una sola occorrenza. Un effettivo senza attribuzione esplicita eredita l’ambito della previsione a progetto singolo o a esperienza. Un costo ripartito eredita le quote solo se l’importo coincide. Con importo differente la dashboard segnala che l’effettivo richiede quote esplicite. Gli importi lordi o le ore stimate non sono trasferiti automaticamente all’effettivo.
- Trasferimenti, osservazioni di saldo e aggregati globali privi di dettaglio non contribuiscono alle viste specialistiche. I rimborsi sono un sottoinsieme informativo delle entrate e concorrono al saldo una sola volta. I crediti promessi o le stime sono distinti dai pagamenti effettivi.

## Indicatori del periodo

| Indicatore | Calcolo e limiti |
|---|---|
| Entrate / spese effettive | Somma delle quote di incassi e pagamenti registrati nel periodo selezionato. |
| Saldo personale o saldo di cassa attribuito | Entrate effettive meno spese effettive. Non misura patrimonio, liquidità complessiva o utile contabile. |
| Saldo futuro | Entrate previste e stimate meno spese previste e stimate, dopo le riconciliazioni. |
| Stipendi netti / lordo | Netto dalle entrate `stipendio`. Lordo dai soli metadati quando disponibili per tutti gli stipendi effettivi del filtro. |
| Entrate per ora | Entrate effettive dotate di minuti registrati × 60, divise per i minuti associati. Descrive soltanto i movimenti abbinati alle ore. |
| Margine di cassa | Saldo di cassa / incassi effettivi. Escluso quando gli incassi sono nulli. |
| Rendimento di cassa sugli investimenti | Saldo di cassa / pagamenti di categoria `investimento iniziale`, con denominatore positivo. Indicatore di periodo, senza stime contabili o fiscalità. |
| Pareggio di cassa | Primo giorno del periodo in cui il saldo cumulato degli effettivi torna almeno a zero dopo essere stato negativo. Il cumulo parte dall’inizio del filtro. |
| Costi ricorrenti pagati | Spese effettive di categoria `abbonamenti` o riconciliate con una previsione ricorrente. |

Le percentuali sono rapporti in punti base calcolati con aritmetica intera e troncati alla seconda cifra percentuale. Si distinguono ricavi incassati, promessi e stimati. L’assenza di movimenti in un intervallo non consente di inferire se un’attività abbia avuto costi o ricavi fuori dal sistema.

Project Finance offre l’accesso allo Scenario Lab canonico. Le ipotesi sono simulate nella vista strategica, con le fonti scelte dall’utente nello Scenario Lab. La valigetta non produce copie delle voci e non modifica il piano per simulare una variazione.

## Verifica

Il 7 dicembre 2026 sono passati quattro test di calcolo e un test Fastify con PostgreSQL su `audit_briefcase`, dopo l’applicazione della migrazione `0023`. I test coprono ripartizione consolidata, compensi e rimborsi, esclusione dei trasferimenti, lordo separato dal netto, riconciliazione di singole occorrenze e rifiuto delle modifiche che rendono la ripartizione incoerente. Il test di integrazione si attiva con `THE_PLAN_BRIEFCASE_TEST_DATABASE_URL` verso un database temporaneo denominato `audit` o `audit_briefcase`.
