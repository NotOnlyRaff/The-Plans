# Sprint 07.D · THE BREAK — recupero, catalogo e archivio legacy

Fonte primaria ricevuta: `THE_BREAK_v1.2.html`, 87.458 byte, SHA-256 `7012f83839105cc1b7abe68c267da9ab11b8e826332e408ddc7c9adb2091319f`. Il footer interno riporta «V1.1 · VINYL EDITION», mentre il nome del file indica v1.2. Il blocco `embedded-state` contiene esattamente un oggetto vuoto. L’analisi è avvenuta in sola lettura, senza aprire il file nel browser, eseguire JavaScript o leggere il localStorage dell’utente.

## Inventario verificato

| Contenuto | Numero | Struttura e identificativi |
| --- | ---: | --- |
| Discipline | 5 | `A`–`E`, titolo e descrizione |
| Moduli | 9 | `m0`–`m8`, titolo e sequenza |
| Settimane | 24 | `w{modulo}-{settimana}`, titolo, obiettivo e attività ordinate |
| Attività | 123 | `w{modulo}-{settimana}-t{indice}`, consegne e verifiche testuali |
| Risorse | 22 | `r0`–`r21`, categoria, titolo, autore, descrizione e collegamenti |
| Album | 15 | `a0`–`a14`, titolo, artista, anno e indicazione di ascolto |
| Ascolti assegnati | 5 | `track0`–`track4`, `Side A` originale |
| Periodi storici | 8 | Titolo, periodo, scheda culturale |
| Termini del glossario | 90 | Categoria, termine e definizione |
| Tracce di navigazione | 10 | ID hash, nome e descrizione |
| Passaggi di produzione | 9 | Attività e strumenti FL Studio |

Durate originali in ordine: **2, 3, 3, 4, 3, 3, 2, 3, 1 settimane**. I moduli iniziano dalle origini e arrivano alla release finale, passando per ritmo, sampling, armonia, boom bap, soul rap/jazz rap/R&B, composizione e sound design. Il catalogo conserva testi e ordinamento originali. I riferimenti originali alla durata sono una proposta didattica.

L’HTML ha dieci viste con hash, indice e controlli precedente/successivo. Il vinile calcola l’angolo col puntatore a partire dal centro, riduce la differenza tra eventi all’intervallo `[-180°, 180°)` per attraversare la giunzione e aggancia il risultato alla larghezza angolare di una traccia. Il movimento oltre 8° o 8 px è un trascinamento. Un click sulla corona sceglie una traccia. Tastiera, eventi pointer e preferenza movimento ridotto sono espliciti. Il CSS usa soglie a 1150, 950, 800, 620 e 540 px. I link e le copertine esterne sono riferimenti, senza file audio incorporati.

## Mappa di conservazione

| Sezione originale | Destinazione | Contenuto recuperato |
| --- | --- | --- |
| Dashboard | The Dashboard | Traccia, avanzamento didattico, ripresa del percorso |
| Metodo | The School | Cinque discipline e percorso da contesto a verifica |
| Percorso | The School | Moduli, settimane, attività, checklist, appunti e personalizzazioni |
| Storia | The Roots | Otto periodi e schede culturali |
| Biblioteca | The Crates | Risorse classificate con fonti, link e stato di studio legacy |
| Discografia | The Crates | Album, ascolti Side A, stato di ascolto e note |
| Studio Lab | The Studio / The Lab | Flusso in nove passaggi conservato come contenuto didattico |
| Glossario | Glossario | Novanta definizioni originali, per categoria |
| Diario | The Workshop | Voci legacy con testo, categoria, data originale e ordine |
| Impostazioni | Impostazioni | Importazione esplicita con anteprima e conflitti, archivio in PostgreSQL |

La riga indica il contenuto o lo stato disponibile per la rispettiva superficie, non una garanzia di copertura frontend. Il catalogo contiene solo le dichiarazioni statiche selezionate. Il nuovo applicativo usa interazioni React e API locali, mentre la pagina HTML rimane una fonte consultata fuori dal repository. La funzione originaria di azzeramento globale non è replicata perché il nuovo import preserva sempre il lavoro già archiviato. I backup indipendenti e le copie HTML con progressi sono supportati in ingresso. Il nuovo archivio mantiene separati i dati legacy dalle entità native.

## Estrazione riproducibile

`tools/break/extract-legacy-catalog.mjs` accetta il percorso di un originale con stato incorporato vuoto e il percorso di destinazione TypeScript. Analizza una grammatica limitata a stringhe, numeri, array, oggetti e due helper di URL con argomenti letterali. Una dichiarazione sconosciuta, uno stato non vuoto, una URL con credenziali o un valore non previsto interrompono l’estrazione. Il catalogo generato espone `legacyCatalog` e la rotta `GET /world/break/catalog`. Le immagini e i contenuti citati restano URL dell’editore o del fornitore originale. Il repository non distribuisce copertine, brani, campioni o clip di terzi. Il catalogo distingue i testi della fonte dagli approfondimenti successivi.

## Backup e migrazione

L’originale usa `the-break-study-v1` per localStorage e `the-break-v1` come formato di esportazione con oggetto `state`. La copia HTML serializza lo stesso stato nell’unico script inerte `embedded-state` di tipo `application/json`. Entrambe le sorgenti sono gestite da endpoint JSON locali con limite di **768 KiB** di testo e **3000 voci**:

1. `POST /world/break/legacy/preview` con `{ content }` valida e conta inserimenti, duplicati e conflitti. Risponde con un digest e con identificativi senza includere i testi privati.
2. `POST /world/break/legacy/apply` con `{ content, digest, confirm: true }` ricalcola il digest, verifica la conferma e applica una transazione. Assegna agli identificativi legacy un UUID v8 deterministico e uno spazio dei nomi riservato. Nessun identificativo legacy viene utilizzato come ID di entità canonica.
3. Una copia identica non duplica i dati. Un valore diverso per lo stesso identificativo viene segnalato e lascia inalterata la voce già salvata. Gli inserimenti nuovi dello stesso backup vengono salvati. Un lock transazionale impedisce corse fra import concorrenti. Gli identificativi orfani rimangono archiviati con avviso.
4. Si conservano `checks` (incluso `false`), `notes`, `extraTasks`, `edits` con rimozioni logiche, `weeks`, `resources`, `journal` e gli ordini originali. I testi vengono trattati come testo piano senza interpretazione HTML. I collegamenti sono convalidati senza scaricare o riprodurre materiale. La migrazione non visita altri profili browser e non scrive nel database personale durante il collaudo.

L’estrazione è stata ripetuta e ha prodotto lo stesso contenuto byte per byte. Cinque test automatici hanno verificato conteggi, identificativi, validazione, parsing inerte e normalizzazione. Un test dell’API è passato su `audit_break` isolato: l’anteprima non scrive, la conferma verifica il digest, due richieste concorrenti equivalgono a un solo inserimento, e una voce divergente non sovrascrive quella salvata. Una verifica dell’overlay ha controllato ordine delle attività, modifiche del testo e conservazione di appunti e progressi per le attività rimosse dalla vista. Le verifiche usano dati sintetici. Nessun backup privato è stato copiato nel repository.
