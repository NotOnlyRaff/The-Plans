# Prodotto · missioni e mondi personali

## Un solo record

Missione, task e sottotask sono record di `the_plan.tasks`. `parent_id` definisce la gerarchia; `area_id` e i collegamenti ad aree, progetti, obiettivi e argomenti danno contesto senza duplicare il task. Home, Task Matrix, Mission Tree, Mission Control e mondi personali leggono la stessa API HTTP. Il browser non si connette a PostgreSQL.

## Flussi disponibili

- **Creazione rapida:** titolo e Invio nella Task Matrix o nell'area; l'area o il contenitore di partenza vengono precompilati. Il record creato usa i default del Task Engine.
- **Creazione avanzata e modifica:** `#/mission/new` e `#/task/:id` usano lo stesso `TaskEditor`. I moduli Identità, Priorità, Tempo, Struttura, Materiali e Relazioni nascondono i campi non pertinenti. Si può passare fra moduli mantenendo le modifiche non salvate e salvare senza completarli tutti. La panoramica iniziale mostra solo i dati essenziali.
- **Gerarchia:** Mission Tree mostra i figli sotto il genitore, con espansione, completamento individuale, creazione inline, priorità, ordine e spostamento sotto un altro nodo. Il backend impedisce i cicli. La posizione dei rami chiusi è ricordata nella sessione del browser.
- **Cestino:** un task senza figli chiede conferma; con discendenti si sceglie fra staccare i figli o spostare il ramo. `#/tasks?view=trash` mostra il cestino con ripristino. Non avviene una cancellazione permanente automatica.
- **Materiali:** note, link e risorse usano le associazioni esistenti; allegati PDF/PNG/JPEG si caricano, scaricano, rimuovono e ripristinano tramite le route esistenti. I file restano in storage locale non versionato.
- **Reattore:** principio, missioni attive e missioni completate si alternano dentro la sfera. Le anteprime e i conteggi arrivano dall'API. In assenza di dati si mostra uno stato vuoto; con errore API non si mostra zero. La rotazione si ferma durante interazione, lettura, lock, tab nascosta o movimento ridotto.
- **Mondi:** Università, Lavoro, Musica, Rap, Fisico ed Equilibrio hanno panoramiche orbitali con colore, motivo e accessi specialistici propri. La vista Focus conserva gli editor e i contenuti precedenti. Le missioni usano Mission Tree condiviso.

## Regole di integrità

Il salvataggio del dettaglio usa `version` per rilevare modifiche concorrenti. Il completamento individuale di un genitore non modifica silenziosamente i figli. Eliminazione e ripristino di un ramo sono transazionali. I collegamenti e la pianificazione non creano copie del task. I dati personali e i dump non sono versionati.

## Limiti di prodotto attuali

Aggiornati al checkpoint dello Sprint 03.7. Il Mission Architect è condiviso tra pagina e proiezione del Window Manager (03.4.4); il ritorno al contesto conserva filtri, ricerca, rami e posizione (03.4.1). Restano: completamento selettivo di più discendenti in una transazione unica; creazione avanzata direttamente in una nuova proiezione; allegati solo PDF/PNG/JPEG senza anteprima di testo o Markdown; pianificazione di una missione su più giorni e calendario operativo, rimandati allo Sprint 04.
