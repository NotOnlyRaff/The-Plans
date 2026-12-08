# Sprint 07 · THE ACADEMY — fonti, licenze e contenuti

## 1. Dipendenze nuove

| Pacchetto | Versione | Licenza | Uso | Caricamento |
|---|---|---|---|---|
| [katex](https://npmjs.com/package/katex) | 0.16.47 | MIT (file `LICENSE` del pacchetto, che copre anche i font distribuiti in `dist/fonts`) | Formule nei blocchi e nel testo (`$…$`, blocchi `math`) | Chunk lazy solo se la pagina contiene una formula; i font si scaricano solo per i glifi usati |
| highlight.js | 11.12.0 | BSD-3-Clause (file `LICENSE` del pacchetto) | Evidenziazione dei blocchi di codice | Core lazy più una grammatica per linguaggio, solo se la pagina contiene codice in quel linguaggio |
| commander (dipendenza di katex) | 8.3.0 | MIT | Solo la CLI di KaTeX | Mai nel bundle web |

Nessun altro pacchetto è stato aggiunto ad API, contratti o infrastruttura. Le alternative valutate (MathJax, Shiki, Prism, StPageFlip, three.js per il libro) e il motivo dello scarto sono nella [ricerca](sprint-07-academy-research.md).

## 2. Asset grafici

Nessun asset di terze parti, nessun asset acquistato.

- Pelle, carta, tela e marmo: gradienti CSS e rumore SVG (`feTurbulence`) generato nel browser, incorporato come data URI in `academy.css`.
- Ornamenti della copertina, filetti, fleuron, segnalibri: SVG e CSS originali (`book/Ornaments.tsx`, `book/Bookmarks.tsx`).
- Tipografia: famiglie serif di sistema (`EB Garamond`, `Cormorant Garamond`, Garamond, Palatino, Georgia…), usate solo se già installate. Nessun web font scaricato, a parte i font di KaTeX per le formule.
- Riferimenti visivi (legature storiche digitalizzate, libri con nastri, interfacce *book UI*) consultati solo come ispirazione, senza copiarne immagini o codice.

## 3. Contenuti

- THE ACADEMY parte vuoto: nessun piano di studi, programma, esame o regola di ateneo precompilati. I manifesti pubblici consultati in ricerca servono solo a verificare che il modello copra i casi reali (CFU 6/9/12, idoneità, propedeuticità, sessioni). Nel documento non sono nominati, per non legare il repository pubblico al percorso di studi del proprietario.
- Le regole universitarie non vengono dedotte: propedeuticità e criteri della media sono documentati dal proprietario e mostrati con la loro fonte.
- Le domande e gli esercizi generati da JARVIS restano marcati `generated` e non diventano mai materiale ufficiale o domande d'esame reali.

## 4. Dati di prova

Tutti sintetici e marcati come tali:

- `apps/web/test/browser/academy-fixtures.mjs`: «Studente di prova», «Università sintetica», «Corso di laurea sintetico in Informatica», sei capitoli inventati, un PDF scritto a mano dallo script e un PNG generato (parabola).
- `apps/api/test/fixtures/academy-notion-export-synthetic/`: esportazione Notion inventata; gli identificativi a 32 caratteri imitano solo il formato dei nomi di file.
- I test API usano un database `audit*` usa e getta e il simulatore di JARVIS.

Nessuna matricola, nessun documento personale, nessun contenuto Notion reale, nessun URL firmato, nessuna credenziale nel repository.
