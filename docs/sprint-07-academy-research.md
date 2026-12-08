# Sprint 07 · THE ACADEMY — ricerca (07.A.0)

Consultazione: 7 dicembre 2026. Strumenti realmente disponibili in questo ambiente: ricerca web e lettura di pagine pubbliche, GitHub (`gh api`), Playwright con Chromium headless (SwiftShader), PostgreSQL 16 isolato. Notion **non** è stato interrogato: nessuna pagina dedicata a THE ACADEMY è stata indicata e il prompt chiede di non esplorare il workspace personale; l'importatore è stato sviluppato su fixture sintetiche. Nessun servizio a pagamento, nessuna chiamata AI reale.

Questa nota conserva solo ciò che ha cambiato una decisione. Le applicazioni citate sono state studiate come riferimento di flusso, non copiate (né interfacce, né testi, né asset). I documenti di ateneo consultati sono pubblici, ma qui non sono nominati: il repository è pubblico e non deve ricondurre al percorso di studi del proprietario.

## 1. Organizzazione universitaria (Research Job A)

| Fonte | Cosa conta per THE ACADEMY |
|---|---|
| [MyStudyLife, tour](https://mystudylife.com/tour/) | Corsi con data di inizio e fine, aula/docente/link online, orari a rotazione, periodi e vacanze, esami con conto alla rovescia e attività di ripasso collegate all'esame, avviso di conflitto lezione/esame, un solo calendario per lezioni, compiti ed esami. |
| Guida pubblica di un corso triennale di Informatica (a.a. 2026/27) | Esempio reale di manifesto: 3 anni, 2 semestri, 180 CFU; insegnamenti da 6/9/12 CFU; idoneità senza voto (lingua inglese); tirocinio e prova finale in CFU; cinque sessioni ordinarie e due di recupero; propedeuticità («un esame non può essere registrato senza le propedeuticità superate»). |
| Regolamento didattico pubblico di un corso della classe L-31 (consultato come indice) | Il regolamento è la fonte ufficiale; l'app non deve dedurne le regole ma documentarle. |

Decisioni:

- **Materia ≠ esame ≠ appello ≠ tentativo**: quattro entità distinte. Un appello ha una data con certezza esplicita (`confirmed`, `provisional`, `estimated`, `unknown`), una prenotazione separata e uno stato proprio (anche annullato).
- **Idoneità**: un esame può essere `pass_fail` (nessun voto, nessun effetto sulla media).
- **Propedeuticità**: si registrano come relazioni documentate con la loro nota di fonte; l'app le mostra, non le impone.
- **Lezioni**: serie settimanali con periodo di validità; le modifiche future chiudono la serie e ne aprono un'altra (lo storico resta), le eccezioni riguardano singole occorrenze. Ogni occorrenza è un evento del calendario canonico, così conflitti, disponibilità e riposo protetto restano quelli di Temporal Command. La frequenza non si presume: `attendance` resta vuota finché l'utente non la indica.
- **Nessun piano di studi precompilato**: i manifesti consultati servono solo a verificare che il modello copra casi reali (CFU 6/9/12, idoneità, propedeuticità, sessioni).

## 2. Organizzazione della conoscenza (Research Job B)

Riferimenti studiati per flusso: Notion (database e pagine annidate), Obsidian (Markdown locale, link `[[ ]]`, vista sorgente/lettura), Logseq (outliner a blocchi con riferimenti), RemNote (appunti che generano flashcard), OneNote (blocchi appunti con quaderni/sezioni/pagine), Anytype (oggetti tipizzati).

Sottoinsieme utile a uno studente, adottato:

1. Gerarchia **Materia → Argomento → Sottoargomento** a profondità libera (max 12, come i `topics` canonici) e **pagine** di appunti collegate a uno o più argomenti.
2. **Blocchi** tipizzati con modalità lettura/modifica separate (pattern Obsidian/Logseq): si scrive in una sintassi leggera e si legge impaginato.
3. **Link interni** e **collegamenti canonici** (argomento ↔ pagina, risorsa, esercizio, flashcard, domanda, sessione, obiettivo, missione) senza duplicare i contenuti.
4. **Ricerca** full-text PostgreSQL (`simple`) su titoli e testo semplice estratto dai blocchi.

Non adottati: database configurabili stile Notion, grafo visuale, plugin, sincronizzazione esterna, collaborazione in tempo reale.

## 3. Editor, matematica e documenti (Research Job C)

| Opzione | Licenza | Considerazioni | Esito |
|---|---|---|---|
| Tiptap / ProseMirror | MIT (alcune estensioni Pro chiuse) | Modulare e maturo, ma tabella, immagini, link, evidenziazione, task list, formule e codice richiedono molte estensioni e dipendenze; formato documento ProseMirror da migrare in futuro. | Scartato per peso e superficie di dipendenze. |
| Lexical | MIT | Nessuna 1.0 al momento della consultazione ([Liveblocks, 2025](https://liveblocks.io/blog/which-rich-text-editor-framework-should-you-choose-in-2025)); API in evoluzione. | Scartato. |
| BlockNote | MPL-2.0 (export docx/PDF a pagamento per uso chiuso) | Blocchi pronti, ma solo React e più pesante dei framework base (stessa fonte). | Scartato. |
| **Editor a blocchi proprio** | — | Formato JSON versionato (`academy-blocks/1`), un `textarea` per blocco in modifica, rendering React senza `innerHTML` (tranne l'output KaTeX con `trust: false`), undo/redo a livello di documento, zero dipendenze. Copre paragrafi, titoli, liste, checklist, citazioni, tabelle, immagini, formule, codice, link, allegati, callout didattici. | **Scelto.** |

- **Formule**: [KaTeX](https://npmjs.com/package/katex) (MIT) invece di MathJax: rendering sincrono, nessun DOM interno da osservare, output HTML statico. Caricato in un chunk separato solo quando una pagina contiene formule; i font si scaricano solo se usati.
- **Codice**: highlight.js core (BSD-3) con poche grammatiche registrate a mano (C, C++, Java, Python, JavaScript, TypeScript, SQL, Bash, JSON, Haskell), caricato in un chunk separato solo con blocchi di codice; ogni grammatica è un chunk a sé e si scarica solo per il linguaggio usato. Shiki usa grammatiche TextMate e un motore più costoso ([TanStack Highlight, confronto](https://tanstack.com/highlight/latest/docs/comparison)); Prism richiede plugin per lo stesso risultato. Nessuna esecuzione di codice.
- **PDF**: visualizzatore nativo del browser (`<iframe>` sul file servito `inline` con `#page=N`), nessuna dipendenza. PDF.js aggiungerebbe un worker di grandi dimensioni per un bisogno (leggere, saltare a pagina) che i browser desktop coprono già. Su browser senza visualizzatore integrato resta il link «Apri / Scarica»: non si simula un supporto inesistente.
- **Formati Office** (docx, pptx): non caricati come file (la verifica dei magic byte canonica ammette PDF, PNG, JPEG); si archiviano come riferimento/URL. Le slide vanno esportate in PDF.

## 4. Scienza dell'apprendimento (Research Job D)

| Fonte | Risultato usato |
|---|---|
| Dunlosky, Rawson, Marsh, Nathan, Willingham (2013), *Psychological Science in the Public Interest* 14(1) — [comunicato APS](https://www.psychologicalscience.org/news/releases/which-study-strategies-make-the-grade.html) | Pratica di verifica (*practice testing*) e pratica distribuita hanno la massima utilità complessiva; riassunto, evidenziazione/sottolineatura e rilettura bassa utilità; interrogazione elaborativa, auto-spiegazione e pratica intercalata utilità moderata. |
| Roediger & Karpicke (2006), *Psychological Science* 17(3):249–255 — [PubMed 16507066](https://pubmed.ncbi.nlm.nih.gov/16507066/) | Il richiamo migliora la ritenzione a 2 giorni e a 1 settimana rispetto alla rilettura, anche senza feedback; la rilettura aumenta la fiducia più della memoria. |
| Cepeda et al. (2008), *Psychological Science* 19(11):1095–1102 — [PubMed 19076480](https://pubmed.ncbi.nlm.nih.gov/19076480/) | L'intervallo ottimale cresce con il tempo che separa dall'esame; come frazione di quel tempo diminuisce (circa 20–40% per 1 settimana, 5–10% per 1 anno). |
| [Anki, algoritmi di ripetizione](https://docs.ankiweb.net/faqs/what-spaced-repetition-algorithm) | SM-2 con fattore di facilità e quattro risposte; FSRS ottimizza parametri sullo storico personale (adatto a grandi volumi di schede). |
| [Sistema Leitner](https://en.wikipedia.org/wiki/Leitner_system) | Scatole con intervalli crescenti; errore → prima scatola. Regola comprensibile a mano. |

Decisioni:

- Il libro non promuove tecniche come universalmente superiori: offre **richiamo attivo** (flashcard, domande, simulazioni con soluzione nascosta), **ripasso distribuito**, **esercizi con tentativi** e un **diario degli errori**, ma nessuna fase è obbligatoria.
- **Ripasso**: scatole Leitner con intervalli raddoppiati (1, 2, 4, 8, 16, 32, 64, 128 giorni) e quattro risposte (Di nuovo / Difficile / Bene / Facile). Funzione pura, date civili, ogni ripasso registra scatola e scadenza prima e dopo: riproducibile e verificabile. FSRS scartato per questo volume (richiede ottimizzazione dei parametri e rende le date meno spiegabili); SM-2 scartato perché il fattore di facilità rende meno leggibile la regola a parità di beneficio pratico.
- Nessuna percentuale di memorizzazione, probabilità di superamento o punteggio cognitivo.

## 5. Preparazione degli esami (Research Job E)

- **Banca domande** con provenienza obbligatoria: `real_exam` (raccolta da un esame reale), `teacher`, `user`, `generated` (anche da JARVIS: sempre etichettata come generata, mai promossa a reale).
- **Prove precedenti**: risorse della biblioteca di tipo `past_exam` collegate all'esame, con data e grado di certezza; nessun download automatico da portali.
- **Simulazioni**: selezione di domande ed esercizi esistenti, durata facoltativa, risposte salvate per tentativo; correzione deterministica solo per scelta multipla e risposte esatte/numeriche dichiarate; per il resto autovalutazione o correzione manuale, con la fonte della valutazione registrata.
- **Pianificazione a ritroso**: la data dell'appello (se confermata o provvisoria) diventa la scadenza di una missione canonica di preparazione con sottomissioni per gli argomenti scelti; la pianificazione delle sessioni passa dallo Smart Planning esistente, che propone e non applica da solo.

## 6. Studio concentrato (Research Job F)

Riferimenti: Forest (albero che cresce, penalità all'uscita: **non** adottata), Focus To-Do e Pomodoro (timer a cicli), Toggl Track (avvio immediato, tempo effettivo vs pianificato).

Adottato: avvio in un clic dal planner, da una materia, da un argomento, da un appunto o libero; obiettivo facoltativo; timer facoltativo con pausa e ripresa calcolato lato server (sopravvive a reload e cambio pagina); tempo totale, attivo e in pausa distinti; risultato, dubbi e passi successivi. Nessuna serie (streak), premio, vita o penalità. Una sessione pianificata non diventa «svolta» perché il suo orario è passato.

## 7. Libro, segnalibri e rendering (Research Job G)

Riferimenti visivi consultati solo come ispirazione: legature in pelle con impressioni in oro dei fondi digitalizzati (Internet Archive, Gallica, Europeana, Wikimedia Commons), libri con nastri segnalibro in seta, interfacce *book UI* su CodePen/GitHub.

- **Nessun asset di terze parti**: pelle, carta, tela e oro sono ottenuti con gradienti CSS e rumore SVG (`feTurbulence`) generato nel browser; gli ornamenti sono SVG originali. Nessuna licenza da gestire, pochi kB.
- **Rendering**: trasformazioni CSS 3D con prospettiva e una sola «foglia» animata durante lo sfogliamento (`rotateY` attorno al dorso, ombre a gradiente sulle due facce). Three.js/React Three Fiber scartati: un libro è un oggetto quasi planare e il 3D completo non aggiunge realismo proporzionato al costo; THE BODY usa già `three` per l'anatomia, ma solo nel suo chunk.
- **StPageFlip** ([README](https://cdn.jsdelivr.net/npm/page-flip@2.0.7/README.md)) scartato: gestisce le pagine come DOM o canvas propri fuori da React, il che renderebbe difficili editor, focus e stato delle bozze dentro le pagine.
- **Spessore**: il blocco delle pagine cresce con il numero di capitoli e pagine reali (il libro «cresce con le conoscenze»).
- **Segnalibri**: tre materiali, ognuno nel punto in cui un segnalibro reale di quel tipo sporge da un libro: il **cartoncino** avorio con fascia colorata esce dal taglio di testa, il **nastro** di gros-grain con coda a coda di rondine pende dal taglio di piede, la **linguetta in pelle** impunturata sporge dal taglio esterno (davanti). Quelli dei capitoli già superati stanno dal lato sinistro, gli altri a destra, come in un libro reale; il segnalibro del capitolo aperto non sporge: è il nastro adagiato nella piega centrale, tra le due pagine. Etichetta breve (max 4 caratteri) e simbolo; nome completo in tooltip, nell'indice e per il lettore di schermo.

## 8. Disposizione (Research Job H)

Il blueprint (architettura dell'informazione, mappa delle pagine, flussi, wireframe, token e stati) è in [sprint-07-academy-design.md](sprint-07-academy-design.md).

## 9. Cosa non costruire

Clone di Notion, Obsidian o Anki; collaborazione in tempo reale; OCR e scrittura a mano; lavagna; IDE o esecuzione di codice; CAS; correzione automatica universale; Language Lab (vocabolari, pronuncia, traduzione, percorsi tipo Duolingo: rinviati, le lingue sono normali capitoli); grafo 3D; social; gamification; professore AI autonomo; secondo calendario, task manager o planner strategico.
