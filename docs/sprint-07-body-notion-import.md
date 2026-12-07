# Sprint 07 · THE BODY — import dall'esportazione Notion

L'importazione legge un'**esportazione locale** di Notion (Markdown e CSV), non l'API di Notion. Nessun token, nessuna chiamata di rete e nessun dato personale nel repository. L'importazione effettiva nel database personale non è stata eseguita: richiede un'autorizzazione separata del proprietario.

## 1. Come si usa

1. In Notion apri il database degli esercizi, poi **Esporta → Markdown e CSV**, con le sottopagine e i file.
2. Estrai l'archivio sul tuo computer.
3. In THE BODY apri **Schede → Importa da Notion** (`#/mondo/body/schede/importa`) e seleziona la cartella. I file vengono letti dal browser e inviati solo all'API locale.
4. Controlla l'anteprima e poi premi **Importa**, oppure **Annulla**. Prima della conferma non viene salvato nulla.

## 2. Mappatura

| Esportazione | THE BODY |
|---|---|
| CSV con colonna `Workout Name` (o `Exercise` / `Esercizio`) | Un candidato per riga |
| `Muscle Group` / `Muscles` / `Muscoli` (relazione o testo) | Strutture della tassonomia tramite `muscleGroupMap` (etichette generiche come *Chest High*, *Trapezoid Middle*, *Femorals*); il CSV dei gruppi (`Name`, `Group`) se presente |
| `Difficulty` (*Beginner*, *Intermediate*, *Advanced*) | Livello `base`, `intermedio`, `avanzato` |
| `Functionality` (*Power*, *Bulk*, *Control*, *Definition*, *Balance*, *Health*, *Strength*, *Mobility*) | Finalità (*Definition* diventa *Condizionamento*) |
| Pagina Markdown della riga | Note personali private (mai istruzioni) |
| Immagini nella cartella (`URL`, `Files` o immagini incorporate) | File locali con provenienza `notion-export` |
| URL firmati di Notion (`amazonaws.com`, `file.notion.so`, `X-Amz-…`) | Contati e **ignorati**: scadono dopo pochi minuti |

## 3. Regole

- **Dedup con il catalogo**: se il nome o un alias corrisponde a un esercizio del catalogo, non si crea un duplicato. Le note diventano note personali sull'esercizio canonico (azione «Già nel catalogo»).
- **Idempotenza**: `body_external_refs (source, external_id)` più hash del contenuto. Reimportare la stessa cartella dà «invariato», mentre un contenuto cambiato dà «aggiornato».
- **Esclusioni**: un esercizio nuovo senza muscoli riconosciuti resta in anteprima e non viene importato. Le etichette non riconosciute sono elencate.
- **Schema di movimento**: Notion non ce l'ha, quindi gli esercizi nuovi risultano «non classificato» finché il proprietario non lo indica.
- **Sicurezza dei contenuti**: il testo delle pagine è trattato come dato. Le righe che sembrano istruzioni («ignora le regole…») vengono salvate come testo e mai eseguite. La fixture sintetica ne contiene una per il test.
- **Limiti**: al massimo 2000 file e 12 MB per file; immagini verificate dai magic byte; copia dei file dopo il commit della transazione.

## 4. Verifiche

- Test API (percorso S) con `apps/api/test/fixtures/notion-export-synthetic`: anteprima, link temporaneo ignorato, gruppo sconosciuto escluso, applicazione, riapplicazione idempotente, immagine locale copiata.
- Browser: selezione della cartella sintetica, anteprima con nomi italiani dei muscoli, importazione completata («1 creati, 1 aggiornati, 0 invariati, 1 esclusi»).

## 5. Struttura reale consultata

Il database personale del proprietario è stato **solo letto** tramite il connettore Notion, e solo per riconoscere i nomi delle colonne e le etichette dei gruppi muscolari. Nessuna pagina è stata creata, modificata o cancellata, e nessun contenuto, URL o allegato è stato copiato nel repository.
