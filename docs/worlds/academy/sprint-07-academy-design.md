# Sprint 07 · THE ACADEMY — design

Blueprint del mondo: architettura dell'informazione, mappa delle pagine, flussi, anatomia del libro, token e stati. Le scelte motivate sono nella [ricerca](sprint-07-academy-research.md); le schermate reali (dati sintetici) sono nel rapporto dello sprint.

## 1. Idea

Un grande libro classico rilegato in pelle, aperto sopra il Living Universe. Il libro cresce con le conoscenze: ogni materia è un capitolo con il suo segnalibro, lo spessore del blocco pagine aumenta con i capitoli e le pagine reali. **Semplicità in superficie**: si apre, si sfoglia, si scrive. **Potenza in profondità**: programmi versionati, esercizi con tentativi, ripasso distribuito, simulazioni, sessioni con il tempo vero.

## 2. Mappa delle pagine

La barra del mondo offre **Libro · Materie · Agenda · Missioni**. Tutti gli indirizzi nella tabella partono da `#/mondo/academy/`. Lo sfoglio comprende sette aperture fisse, poi i capitoli e i relativi moduli visibili.

| Prima | Dove si trova ora | Contenuti e collegamenti conservati |
|---|---|---|
| Copertina e frontespizio | Libro · folio i | Apertura, ripresa, appunti recenti, prossimo appello, conteggi, profilo e motto. La prima materia si crea direttamente qui. |
| Indice e Segnalibri | Materie · iii · `materie` | `indice` e `segnalibri` restano alias. Il titolo apre la materia. Gestisci (`?capitolo=<id>`) apre dati, moduli e segnalibro. Restano ricerca, periodi, creazione, riordino e visibilità. |
| Study Planner | Agenda → Settimana · v · `agenda` | `planner` resta valido. La settimana conserva `?settimana=AAAA-MM-GG` fra le viste. Il giorno segue Europe/Rome. Durate pianificate e registrate restano separate. |
| Orario | Agenda → Orario · vii · `orario` | Serie, cambi, eccezioni e presenze delle lezioni. |
| Exam Planner | Agenda → Appelli · ix · `esami` | Appelli, prenotazioni, tentativi e piano. `?appello=<id>` apre il dettaglio. Le date provvisorie e stimate mantengono l’indicazione di incertezza. |
| Carriera | Libro → Carriera · xi · `carriera` | CFU, medie, esami superati e idoneità. |
| Archivio e import | Libro o Materie → Archivio e import · xiii · `archivio` | Recupero dei contenuti e anteprima di importazione. |
| Capitolo e strumenti | Materie → titolo · `capitolo/<id>[/<modulo>]` | Argomenti e Appunti, programma ufficiale, PDF in Biblioteca, esercizi e tentativi, flashcard, esami e simulazioni, sessioni e progressi. |
| Pagina, argomento e ricerca | `pagina/<id>`, `argomento/<id>`, `cerca?q=…` | L’appunto e l’argomento occupano la posizione del capitolo. La ricerca nel libro resta disponibile nella barra degli strumenti. |
| Studio espanso e sessione | `studio/<strumento>/<id>` e `sessione` | Scrivania, ripasso, esercizi, simulazioni e timer. |
| Lista e scheda missione | Missioni · `missioni` | Creazione rapida o con dettagli in Università. Filtri Attive, Completate e Tutte. La scheda è disponibile anche sopra la pagina di origine. |

## 3. Flussi principali

1. **Riprendere**. Il frontespizio mostra materia, titolo e ultima modifica. Si conserva nella scheda del browser solo l’ID dell’ultima pagina letta. Se non è più disponibile, si propone l’appunto recente di una materia attiva. Con un libro senza appunti si offre un punto di partenza.
2. **Studiare**. Aprire il titolo in Materie o usare il segnalibro. La prossima azione compare solo per un ripasso dovuto o una pagina recente. Dal quaderno si crea o apre un appunto con salvataggio confermato dal server, bozza e controllo di versione. La scrivania consente la lettura estesa. Nella sessione il tempo è misurato dal server.
3. **Creare una missione**. Dalla materia o dall’argomento, verificare il titolo nella scheda prima di salvare. Da un argomento la missione conserva `topicId`. Apertura, ricarica e chiusura della scheda mantengono il contesto. In Mission Control → Università si ritrova la stessa missione.
4. **Preparare un appello**. Aprire il dettaglio dalla settimana o da Appelli. Scegliere gli argomenti e creare il piano una sola volta. La missione principale e i passi hanno scadenza il giorno prima per data confermata o provvisoria. Con data stimata o ignota restano senza scadenza. La riapertura e il conflitto per piano già esistente conducono alla stessa scheda.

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

Le pagine e i titoli usano i caratteri serif di sistema. Liste, etichette e comandi privilegiano Segoe UI o un carattere senza grazie. La carta mantiene `color-scheme: light` per i controlli nativi.

## 6. Modalità e stati

- **Movimento completo**: apertura animata, foglia 3D di 760 ms.
- **Movimento ridotto** (`prefers-reduced-motion`): nessuna foglia né apertura animata, cambio di pagina immediato.
- **Versione leggera** (casella nella barra del libro, salvata in locale): niente texture, ombre e animazioni, stessi contenuti.
- **Pagina singola** sotto i 900 px: una sola colonna con le due metà una dopo l'altra, frecce e folio a piè di pagina, segnalibri in Materie. La barra mantiene le quattro destinazioni. L’editor o la gestione selezionata vengono prima dei metadati o della lista. Con altezza ridotta gli strumenti di scrittura scorrono insieme al testo.
- **Contrasto forzato** (`forced-colors`) e **stampa**: libro appiattito, solo testo.
- **Stati**: caricamento (la pagina resta finché la nuova non è pronta, la foglia parte solo dopo), vuoto (frase che dice cosa fare), errore (messaggio dell'API in italiano), conflitto di versione (bozza conservata), dati assenti (mai inventati: «non registrato», non zero).

## 7. Accessibilità

- Ogni pagina ha un titolo `h1/h2` che riceve il fuoco al cambio di posizione; regione `aria-label` per pagina con il folio.
- Tutte le azioni sono raggiungibili da tastiera; lo sfoglio da tastiera non scatta mentre si scrive.
- Segnalibri con nome completo per il lettore di schermo e voce equivalente in Materie. Nella scheda missione Tab resta nel dialogo ed Esc ritorna all’azione di origine nel Libro.
- Il timer della sessione usa `role="timer"`; gli stati non sono affidati solo al colore.
