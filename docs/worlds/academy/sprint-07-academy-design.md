# Sprint 07 · THE ACADEMY — design

Blueprint del mondo: architettura dell'informazione, mappa delle pagine, flussi, anatomia del libro, token e stati. Le scelte motivate sono nella [ricerca](sprint-07-academy-research.md); le schermate reali (dati sintetici) sono nel rapporto dello sprint.

## 1. Idea

Un grande libro classico rilegato in pelle, aperto sopra il Living Universe. Il libro cresce con le conoscenze: ogni materia è un capitolo con il suo segnalibro, lo spessore del blocco pagine aumenta con i capitoli e le pagine reali. **Semplicità in superficie**: si apre, si sfoglia, si scrive. **Potenza in profondità**: programmi versionati, esercizi con tentativi, ripasso distribuito, simulazioni, sessioni con il tempo vero.

## 2. Mappa delle pagine

Percorso: `#/mondo/academy/<posizione>`. L'ordine decide la direzione dello sfoglio, il folio e il lato dei segnalibri.

| Ordine | Posizione | Contenuto |
|---|---|---|
| i | Frontespizio (`/`) | Ex libris con nome e motto; il libro oggi (capitoli, pagine scritte, fogli, flashcard da ripassare); sessione in corso, prossimo appello, «Riprendi da»; pagina del titolo con università, corso e anno |
| iii | Indice generale (`indice`) | Pagine permanenti, capitoli con segnalibro e prima pagina, ricerca, nuovo capitolo |
| v | Study Planner (`planner`) | Settimana: lezioni, sessioni pianificate e svolte, appelli; pianificato e registrato separati |
| vii | Orario lezioni (`orario`) | Serie settimanali, cambi da una data, eccezioni e presenza |
| ix | Exam Planner (`esami`) | Esami, appelli con certezza della data, prenotazione, tentativi, piano di preparazione |
| xi | Segnalibri e materie (`segnalibri`) | Materiale, colore, simbolo, etichetta, ordine e visibilità di ogni segnalibro |
| xiii | Carriera universitaria (`carriera`) | CFU, esami superati, medie con il criterio dichiarato, idoneità senza voto |
| xv | Archivio (`archivio`) | Capitoli e contenuti archiviati, import |
| 1… | Capitolo (`capitolo/<id>[/<modulo>]`) | Apertura del capitolo + un'apertura per ogni modulo visibile |
| — | Pagina (`pagina/<id>`), argomento (`argomento/<id>`), ricerca (`cerca?q=`) | Dentro il libro, alla posizione del capitolo |
| — | Study Mode espanso (`studio/<strumento>/<id>`), Live Study (`sessione`) | Fuori dal libro, sulla scrivania |

Moduli di un capitolo: Introduzione, Programma, Appunti, Biblioteca, Esercizi, Esami, Ripasso, Sessioni, Progressi. Ogni tipo di capitolo (materia, argomento, corso, percorso, lingua, raccolta) parte con un insieme predefinito di moduli visibili; gli altri sono nascosti, mai assenti.

## 3. Flussi principali

1. **Apertura**: copertina chiusa → «Apri il libro» → la copertina ruota sul dorso e il libro si centra (1,25 s) → frontespizio. La scelta resta per la sessione del browser.
2. **Sfoglio**: frecce `‹ ›` a piè di pagina, ← → o PagSu/PagGiù quando il fuoco non è in un campo, segnalibri, indice. La foglia mostra la pagina vera che si gira (fronte: la vecchia destra; retro: la nuova sinistra).
3. **Nuova materia in un minuto**: Indice → «Nuovo capitolo» (basta il nome) → segnalibro creato alla fine dell'ordine → apertura del capitolo.
4. **Appunti**: Capitolo → Appunti → pagina → editor a blocchi; salvataggio automatico dichiarato «salvato» solo dopo la conferma del server; bozza locale se si esce o cade la rete; conflitto di versione mostrato, mai sovrascritto.
5. **Studio concentrato**: «Studia questa pagina» → Study Mode espanso (scrivania, leggio) → ritorno alla stessa pagina del libro.
6. **Sessione**: «Sessione ora» da planner, capitolo o barra del libro → timer del server → pausa, ripresa, conclusione con esito, dubbi e passi successivi.
7. **Ripasso**: Capitolo → Ripasso → carte dovute → spazio per girare, 1–4 per valutare.
8. **Esame**: Exam Planner → appello con data e certezza → piano di preparazione (missione) → simulazione nell'Exam Lab.

## 4. Anatomia del libro

- **Piatti** in pelle oxblood con grana SVG generata nel browser, impressioni in oro antico, cuffie e unghiatura (`--square`). Copertina con titolo, nome e corso in un riquadro che non tocca gli ornamenti.
- **Blocco pagine**: due pile ai lati con taglio visibile; lo spessore va da 6 a 30 px secondo il numero di fogli, ripartito a sinistra e a destra secondo la posizione corrente.
- **Pagine**: carta avorio con grana, ombra della piega centrale, testatina, folio romano per le pagine fisse e arabo per i capitoli.
- **Segnalibri**, ognuno nel punto in cui un segnalibro reale di quel tipo sporge:
  - **cartoncino** avorio con fascia colorata dal taglio di testa;
  - **nastro** di gros-grain con coda a coda di rondine dal taglio di piede;
  - **linguetta in pelle** impunturata dal taglio esterno.
  I capitoli già superati stanno a sinistra, gli altri a destra. Il segnalibro del capitolo aperto è il nastro adagiato nella piega centrale. Etichetta breve (max 4 caratteri) e simbolo sul segnalibro, nome completo in tooltip (`data-tip`), nell'indice e per il lettore di schermo (`aria-label`).
- **Scrivania** (Study Mode e Live Study): piano in legno scuro, leggio, flashcard su cartoncino.

## 5. Token

| Token | Valore | Uso |
|---|---|---|
| Oxblood | `#4B1723` | Pelle della copertina |
| Bordeaux | `#702633` | Accenti, pulsanti primari, capilettera |
| Nero caldo | `#171316` | Ombre, scrivania |
| Avorio | `#F1E7D2` | Carta |
| Oro antico | `#B39A6A` | Impressioni, filetti, ornamenti |
| Inchiostro | `#40332E` | Testo |

Tipografia: una sola famiglia serif di sistema (`EB Garamond`, `Cormorant Garamond`, Garamond, Palatino, Georgia…), nessun font scaricato; maiuscoletto per le testatine. Il libro forza `color-scheme: light` perché i controlli nativi restino leggibili sulla carta.

## 6. Modalità e stati

- **Movimento completo**: apertura animata, foglia 3D di 760 ms.
- **Movimento ridotto** (`prefers-reduced-motion`): nessuna foglia né apertura animata, cambio di pagina immediato.
- **Versione leggera** (casella nella barra del libro, salvata in locale): niente texture, ombre e animazioni, stessi contenuti.
- **Pagina singola** sotto i 900 px: una sola colonna con le due metà una dopo l'altra, frecce e folio a piè di pagina, segnalibri solo nell'indice.
- **Contrasto forzato** (`forced-colors`) e **stampa**: libro appiattito, solo testo.
- **Stati**: caricamento (la pagina resta finché la nuova non è pronta, la foglia parte solo dopo), vuoto (frase che dice cosa fare), errore (messaggio dell'API in italiano), conflitto di versione (bozza conservata), dati assenti (mai inventati: «non registrato», non zero).

## 7. Accessibilità

- Ogni pagina ha un titolo `h1/h2` che riceve il fuoco al cambio di posizione; regione `aria-label` per pagina con il folio.
- Tutte le azioni sono raggiungibili da tastiera; lo sfoglio da tastiera non scatta mentre si scrive.
- Segnalibri con nome completo per il lettore di schermo e voce equivalente nell'indice.
- Il timer della sessione usa `role="timer"`; gli stati non sono affidati solo al colore.
