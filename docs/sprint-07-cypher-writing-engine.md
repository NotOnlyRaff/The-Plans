# Sprint 07.E · THE CYPHER — The Pen

## Principi

Per scrivere basta aprire una pagina: «Apri una pagina» crea il testo e apre la scrittura libera. Titolo, forma, tema, BPM, progetto sono tutti facoltativi.

## Modalità (stessa bozza, stessa posizione)

| Modalità | Cosa mostra |
|---|---|
| Free Writing | solo la pagina: la barra di navigazione del mondo sparisce e quella dell’editor si attenua finché non serve (l’intestazione globale di THE PLAN resta) |
| Workshop | pagina + pannelli richiudibili: dettagli, struttura (sposta una riga fra sezioni), Idea Bank, annotazioni |
| Analysis | pagina modificabile + analisi deterministica: famiglie di rima, schema, sillabe linguistiche/metriche/interpretate, parola selezionata con correzioni, ipotesi retoriche |
| Performance | testo grande, scorrimento regolabile (dimezzato con movimento ridotto), annotazioni accettate, collegamento al Mic |

## Salvataggio e versioni

- Salvataggio automatico 1,5 s dopo l'ultima modifica, all'uscita e con «Salva»; avviso del browser se resta qualcosa di non salvato.
- Checkpoint automatico al massimo ogni 10 minuti; «Salva versione» crea una versione nominata.
- «Versioni»: elenco, confronto riga per riga (LCS) con la bozza attuale, ripristino con conferma. Lo stato corrente resta sempre nella cronologia.
- Conflitto 409: la bozza non si perde mai.

## Sezioni

Strofa, ritornello, intro, outro, bridge, barre, versi liberi, monologo, altro; rinomina, riordina, duplica, elimina (resta nelle versioni).

## Idea Bank

Frasi, versi, rime, punchline, metafore, immagini, concetti, titoli, temi, frammenti. Inserimento in una sezione scelta; l'idea resta una scheda sola con l'elenco dei testi in cui compare. Salvataggio al volo dal Workshop.

## Importazione

`#/mondo/cypher/pen/import`: file o testo incollato (txt, Markdown, CSV, JSON), anteprima, scelta degli elementi, importazione idempotente. Nessuna importazione dal database personale o da Notion è stata eseguita in questo sprint: richiede un'autorizzazione separata.
