# Sprint 07 · THE ACADEMY — motore di apprendimento

Regole di stati, esercizi, errori, ripasso, simulazioni, sessioni e panoramiche. Le motivazioni (fonti, alternative scartate) sono nella [ricerca](sprint-07-academy-research.md) §4–§6. Regola comune: **nessuna percentuale inventata**. Niente punteggio di preparazione, probabilità di superamento, voto previsto, serie, premi o penalità.

## 1. Stati di apprendimento

Ogni argomento può avere uno stato facoltativo, scelto dal proprietario: `to_study` (Da studiare), `studying` (In studio), `read` (Letto), `understood` (Compreso), `applied` (Applicato), `to_review` (Da ripassare), `verified` (Verificato). Sono autovalutazioni attuali, non giudizi ufficiali. Nessuno stato cambia da solo: un esercizio corretto o una sessione conclusa non promuovono un argomento. Le panoramiche contano gli argomenti per stato e dicono quanti non ne hanno.

## 2. Exercise Bank

- Un solo modello per ogni disciplina: traccia, suggerimenti, soluzione e spiegazione sono documenti a blocchi (testo, formule, codice, immagini).
- Tipo (`math`, `theory`, `programming`, `text`, `other`), difficoltà indicativa 1–5, fonte (`official`, `teacher`, `past_exam`, `book`, `personal`, `generated`). Ciò che crea JARVIS è sempre `generated`.
- **Correzione deterministica** solo con una chiave esplicita:
  - `exact`: confronto del testo dopo normalizzazione Unicode NFC, spazi compressi e minuscole italiane;
  - `numeric`: numero con virgola o punto, entro la tolleranza indicata.
  Nessun confronto per parole chiave, nessuna «somiglianza».
- **Tentativi immutabili**: risposta, durata, se la soluzione è stata vista, versione dell'esercizio e snapshot della soluzione al momento del tentativo. Modificare l'esercizio non cambia i tentativi passati. Esiti: `unassessed`, `correct`, `partial`, `wrong`.
- **Valutazione**: ogni esito registra la sua fonte (`deterministic`, `self`, `manual`, `none`). Un esito deterministico si può correggere solo come manuale, e resta tracciato. Lo schema prevede anche `jarvis`, ma in questo sprint nessun percorso lo usa: JARVIS non valuta i tentativi.

## 3. Error Journal

Un errore nasce da un tentativo o a mano. Ha causa (`concept`, `method`, `calculation`, `reading`, `memory`, `distraction`, `other`, `unknown`), descrizione, correzione e stato (`open`, `reviewing`, `resolved`). Resta collegato a esercizio, argomento e capitolo. Nessuna causa è dedotta automaticamente.

## 4. Flashcard e ripasso distribuito

Scheduler: **scatole di Leitner con intervalli raddoppiati**. Funzione pura (`review.ts → schedule`), date civili in Europe/Rome, riproducibile dallo storico.

| Scatola | 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 |
|---|---|---|---|---|---|---|---|---|---|
| Intervallo (giorni) | nuova | 1 | 2 | 4 | 8 | 16 | 32 | 64 | 128 |

| Risposta | Effetto |
|---|---|
| Di nuovo | scatola 1, scade domani |
| Difficile | stessa scatola (almeno 1), metà del suo intervallo (almeno 1 giorno) |
| Bene | scatola + 1 (max 8), intervallo della nuova scatola |
| Facile | scatola + 2 (max 8), intervallo della nuova scatola |

- Le carte nuove scadono oggi (primo ripasso).
- La coda del ripasso contiene le carte scadute oggi o prima, nel ripasso distribuito e non sospese.
- Ogni ripasso aggiunge una riga in `academy_reviews` con scatola e scadenza prima e dopo. Anche le regolazioni manuali (riprogramma, sospendi, riprendi, azzera) sono registrate, mai silenziose.
- Una carta può restare fuori dal ripasso distribuito (`spaced = false`): si ripassa liberamente e non viene mai programmata.
- FSRS e SM-2 sono stati scartati per questo volume ([ricerca](sprint-07-academy-research.md) §4): la regola deve restare spiegabile in una riga.

Interfaccia: carta su cartoncino, spazio per girarla, tasti 1–4 per la risposta; nessun conteggio di «memorizzazione».

## 5. Exam Lab

- **Banca domande** con provenienza obbligatoria: `real_exam`, `teacher`, `user`, `generated`. JARVIS può creare solo domande `generated`: un tentativo di proporre `real_exam` viene rifiutato.
- **Simulazioni**: elementi scelti esplicitamente o selezionati dagli argomenti (prima i più recenti, nessuna casualità nascosta). Durata facoltativa.
- **Esecuzione**: all'avvio gli elementi sono congelati, quindi una modifica successiva non cambia la prova. Risposte salvate durante la prova, soluzioni e chiavi nascoste fino alla consegna. Il timer usa l'ora del server con correzione dello scarto dell'orologio del dispositivo.
- **Correzione**: deterministica solo per scelta multipla ed esercizi con chiave; il resto è autovalutazione o correzione manuale, con la fonte registrata. Nessun voto generato.

## 6. Esami e carriera

Materia, esame, appello e tentativo sono quattro entità distinte. Un appello ha una data con certezza (`confirmed`, `provisional`, `estimated`, `unknown`): solo le prime due entrano nel calendario, e quelle provvisorie lo dicono nel titolo. Le propedeuticità sono documentate con la loro fonte e mostrate, non imposte. Le idoneità (`pass_fail`) non hanno voto e non entrano nella media. La carriera mostra CFU, esiti e medie con il criterio dichiarato: media aritmetica e ponderata sui CFU dei soli esami con voto in trentesimi, lode = 30, idoneità e voti mancanti esclusi, con l'avvertenza che il regolamento dell'ateneo può usare criteri diversi. Un esito è `official` solo se il proprietario lo indica come verbalizzato, altrimenti `reported`; i CFU ufficiali sono contati a parte.

## 7. Sessioni di studio e Live Study

- Piano e svolgimento sono campi separati: giorno o orario e minuti previsti da una parte; avvio, secondi attivi e in pausa, fine ed esito dall'altra.
- Transizioni `start`, `pause`, `resume`, `complete`, `abandon` calcolate da PostgreSQL con `now()` e controllo di versione. Il timer sopravvive a ricarica e cambio di dispositivo. Il client mostra il tempo con lo scarto server/dispositivo corretto.
- Una sola sessione in corso alla volta.
- Una sessione pianificata non diventa «svolta» perché il suo orario è passato: solo il proprietario la conclude.
- Durante e dopo: appunti rapidi, dubbi, esito, passi successivi, materiali usati.
- Avvio da planner, capitolo, argomento, pagina o in modo libero; timer facoltativo (una sessione senza timer conta come sessione, non come tempo).

## 8. Panoramiche

`analytics.ts` produce solo conteggi di dati registrati, ognuno con la nota di cosa conta:

- tempo registrato (secondi di timer attivo delle sessioni concluse o interrotte) e minuti pianificati, sempre separati;
- argomenti studiati nel periodo e argomenti per stato;
- tentativi di esercizi per esito e per fonte della valutazione;
- errori aperti, in revisione e risolti;
- ripassi per risposta;
- tentativi d'esame, superati, CFU acquisiti.

Nessuna classifica delle ore come qualità dello studio, nessun indice sintetico.

## 9. Fuori perimetro

Correzione automatica universale, esecuzione di codice, OCR e scrittura a mano, CAS, previsioni del voto, professore AI autonomo (modalità C), gamification.
