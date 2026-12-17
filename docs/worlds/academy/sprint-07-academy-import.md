# Sprint 07 · THE ACADEMY — import

Importazione di appunti, flashcard e domande da cartelle Markdown, tabelle CSV ed esportazioni Notion «Markdown & CSV». Codice: `apps/api/src/worlds/academy/importer.ts`; interfaccia: pagina fissa **Archivio → Importa**.

## 1. Regole

- **Anteprima prima di tutto**: `POST /world/academy/import/preview` analizza i file e salva solo un'esecuzione `previewed` con i conteggi. Non crea contenuti. Poi si sceglie fra `POST /import/:run/apply` e `POST /import/:run/cancel`.
- **Applicazione in una transazione**: o tutto o niente. Un'esecuzione già applicata o annullata non si riapplica (409: bisogna ripetere l'anteprima). Il formato deve essere lo stesso dell'anteprima.
- **Idempotenza**: ogni elemento ha un identificativo originale (l'id a 32 caratteri di Notion nel nome del file, altrimenti il percorso; per le righe CSV percorso + numero di riga) e un hash SHA-256 del contenuto, in `academy_external_refs`. Al secondo import:
  - contenuto identico: `unchanged`, saltato;
  - pagina cambiata: `update`, con una revisione della versione precedente;
  - altri elementi già importati: lasciati come sono (le modifiche fatte nel libro non vengono sovrascritte).
- **Capitolo**: quello scelto, oppure un nuovo capitolo di tipo «raccolta» col nome indicato. Un import ripetuto senza capitolo torna nel capitolo del primo import invece di crearne uno vuoto.
- **Il testo importato è dato, non istruzione**: nessun HTML interpretato, nessuna esecuzione di codice. I link relativi di un'esportazione puntano a file non importati: resta solo l'etichetta.
- **Ciò che non si importa viene dichiarato**: immagini incorporate (avviso), CSV con colonne non riconosciute, file diversi da Markdown e CSV. Niente viene inventato o completato.
- Limiti: 500 file, 4 MB per file, 30 MB per richiesta.

## 2. Conversione

| Origine | Diventa |
|---|---|
| File `.md` | Pagina di appunti (`provenance: import`). Titolo dal primo `#`, altrimenti dal nome del file senza l'id Notion |
| Cartelle (e, per Notion, la cartella omonima di una pagina con sottopagine) | Argomenti annidati del capitolo; le pagine vengono collegate al loro argomento |
| Markdown | Blocchi `academy-blocks/1`: titoli (il primo `#` diventa il titolo della pagina, gli altri scalano di un livello), paragrafi, elenchi puntati e numerati, checklist, citazioni, codice recintato con linguaggio (alias `js`, `ts`, `py`, `sh`, `c++`; altrimenti testo), formule `$$…$$`, tabelle (fino a 60 righe e 12 colonne), separatori |
| CSV con colonne Domanda/Risposta (o Front/Back, Fronte/Retro, Question/Answer) | Flashcard (nel ripasso da oggi) |
| CSV con in più Provenienza (o Tipo/Formato) | Domande dell'Exam Lab; la provenienza si mappa in `real_exam`, `teacher`, `generated`, altrimenti `user` |
| CSV `_all.csv` di Notion | Ignorato (duplica la vista della stessa tabella) |

## 3. Dal browser

Si sceglie il formato (Markdown, CSV, Notion), poi una cartella o singoli file `.md`/`.csv`. I file vengono letti come testo nel browser e inviati all'API locale. Nessun servizio esterno, nessuna API Notion: si usa l'esportazione che il proprietario scarica da sé.

## 4. Prove

- Fixture sintetica `apps/api/test/fixtures/academy-notion-export-synthetic/`: una pagina «Fisica Generale» con sottopagine Cinematica e Dinamica, un CSV di flashcard, un CSV di domande, un CSV di forma sconosciuta, un'immagine incorporata.
- Il test d'integrazione (percorso X) verifica: anteprima con 1 argomento, 3 pagine, 2 flashcard, 2 domande; 1 file non importabile; avviso per le immagini; 8 elementi creati; nuova applicazione della stessa esecuzione rifiutata (409); tipi di blocco convertiti; provenienze delle domande; secondo import con una sola pagina aggiornata e nessun duplicato; annullamento di un'anteprima.

## 5. Database personale

L'importazione reale nel database personale **non è stata eseguita** e richiede un'autorizzazione separata del proprietario. Notion non è stato interrogato: nessuna pagina reale letta, modificata o cancellata.
