# Sprint 07 · THE BODY — design

> *Know your body. Train with purpose. Recover with patience.*

## 1. Principi

- **Il corpo è il protagonista.** Il portale mostra subito le due viste del corpo, con i muscoli allenati di recente evidenziati. L'Anatomy Explorer è la porta d'ingresso a esercizi, schede e recupero.
- **Living Universe come sfondo.** Nessuno sfondo nuovo né palette globale: accento dell'area (`#61dcbc`), serif dei mondi per i titoli, pannelli traslucidi con i token `--world-*`.
- **Fatti, non giudizi.** Nessun punteggio globale di salute o forma. Lo storico distingue dato reale, stima, pianificato e mancante, e mostra «—» per un valore non registrato, mai uno zero.
- **Progressive disclosure.** Le schede anatomiche hanno due livelli (Essenziale e Approfondisci); l'editor delle schede parte da un modello già strutturato.

## 2. Superfici

| Sezione | Cosa fa | Note di design |
|---|---|---|
| Portale | Avvio rapido, prossime sessioni, ultime settimane, recupero, atlante | Ripresa della sessione in corso come prima azione |
| Anatomia | 3D o 2D, quattro modalità (Anatomia, Allenamento, Recupero, Performance), viste, livelli, ricerca, percorso, figli, scheda | Verde = selezione, blu = sinergici o allenati, ambra = infortunio; legenda testuale sotto il visualizzatore |
| Schema del ginocchio | Legamenti, menischi, cartilagine, rotula, tendini | Disegno originale, navigabile da tastiera, dichiaratamente non in scala |
| Esercizi | Filtri multidimensionali, copertura, nuovo esercizio personale, scheda esercizio | «Senza immagine» detto esplicitamente; nessuna immagine inventata |
| Schede | Elenco, vista per fasi e settimane, editor completo, versioni e confronto, pianifica o avvia | La pianificazione sta in cima alla scheda |
| Allenamento | Live Workout | Mobile first, pulsanti grandi, barra azioni in basso, timer di recupero, nessun 3D |
| Recupero | Archivio, diario, misure, biblioteca clinica, dettaglio episodio | Avviso permanente: niente diagnosi, prescrizioni, avanzamenti o ritorno allo sport automatici |
| Storico | Statistiche, serie per settimana e per regione, esercizi, grafico per esercizio con tabella | Un solo asse; stima tratteggiata e legenda testuale |

## 3. Grafici

Un componente condiviso (`charts.tsx`) per storico e misure: scala temporale per data reale (le pause tra un allenamento e l'altro restano visibili), griglia recessiva, unità sull'asse, tooltip nativo su ogni punto. La stima (1RM di Epley, solo da serie da 1 a 10 ripetizioni) è tratteggiata con punti vuoti e dichiarata in legenda. Accanto al grafico c'è sempre una tabella con i valori esatti.

## 4. Accessibilità e movimento

- Ogni struttura è raggiungibile senza 3D: ricerca, elenco gerarchico, percorso e atlante 2D (SVG con regioni selezionabili).
- `prefers-reduced-motion` disattiva interpolazioni e smorzamento della camera. La modalità Eco (salvata in `localStorage`) avvia sempre il 2D.
- Senza WebGL il mondo passa da solo al 2D. Il percorso browser lo verifica con `THE_PLAN_BODY_NO_WEBGL=1`.
- Testi in italiano, nomi inglesi e latini come informazione secondaria.

## 5. Mobile

Verificato a 390×844 (emulazione Chromium): il visualizzatore occupa la larghezza disponibile, la Live Workout tiene la barra delle azioni in basso e il timer di recupero sopra, e i campi della serie sono abbastanza grandi per il pollice. La barra delle sezioni scorre in orizzontale. Non è stata fatta una prova su dispositivi fisici.
