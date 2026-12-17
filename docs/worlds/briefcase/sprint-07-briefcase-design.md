# Sprint 07.C · THE BRIEFCASE — design

**Direzione:** The Architect · **Data:** 7 dicembre 2026

La valigetta è il punto di ingresso alle attività professionali. Il dossier cartaceo porta al Career Center e il portatile al Project Workshop. Il taccuino apre lo Skill Tree. La diversa scala dei tre oggetti rende riconoscibile la gerarchia anche prima di leggere le etichette.

Lo sfondo, la barra delle sezioni e il ritorno all’universo appartengono a Living Universe e World Shell. Il portale aggiunge il render della valigetta, una sola ombra locale e una palette circoscritta alla schermata: avorio caldo `#f7ead8`, accento ambrato `#e6b983`, testo secondario `#c3b8aa` e superfici brune traslucide. I titoli usano il serif già previsto dal World Shell.

## Mappa delle schermate

| Accesso | Destinazione | Contenuto in primo piano |
|---|---|---|
| Dossier o link diretto | Career Center | Esperienze, ruoli e progressi. Obiettivi, documentazione, impostazioni ed economia restano accessi separati. |
| Portatile o link diretto | Project Workshop | Elenco progetti e apertura del dossier. Dal dossier si accede a roadmap, missioni, configurazione, risorse, decisioni ed economia del progetto. |
| Taccuino o elenco | Skill Tree | Competenze, relazioni, stati descrittivi ed evidenze. |
| Elenco e ricerca | Knowledge Base | Procedure, appunti e soluzioni da consultare. |
| Elenco e ricerca | Professional Toolkit | Strumenti, ambienti, configurazioni e modelli. |
| Elenco e ricerca | Opportunity Radar | Opportunità e prossime azioni. |
| Elenco e ricerca | Portfolio | Risultati e lavori da presentare. |
| Elenco e ricerca | Entrepreneurship | Idee, ipotesi e prove di validazione. |

Career Finance e Project Finance si raggiungono dai rispettivi ambienti. La navigazione di primo livello mantiene leggibile la distinzione tra lavoro e progetti anche quando uno stesso risultato, una risorsa o una competenza sono collegati a entrambi.

## Composizione

```text
Desktop o laptop
┌──────────────────── Barra del mondo e ritorno ────────────────────┐
│ The Architect                 │                                   │
│ The Briefcase                 │         Valigetta / oggetti       │
│ Vista compatta · Riprendi      │                                   │
│ Career Center · Project Workshop     Apri / Chiudi                │
├────────────────── Strumenti professionali · Cerca ────────────────┤
│ Competenze · Procedure · Strumenti · Opportunità · Portfolio · Idee│
└───────────────────────────────────────────────────────────────────┘

Telefono
┌────────────────────────┐
│ Barra del mondo         │
│ Titolo · Vista compatta │
│ Valigetta               │
│ Apri / Chiudi           │
│ Career Center           │
│ Project Workshop        │
│ Strumenti · Cerca       │
└────────────────────────┘
```

Il passaggio alla colonna singola avviene a 720 px. La vista compatta rimuove l’illustrazione e lascia subito disponibili i due accessi principali e la ricerca dei moduli. La ricerca locale confronta nomi e descrizioni, ignorando maiuscole e accenti, e mostra un messaggio se non trova risultati. I moduli con dati usano contenitori e stati espliciti per caricamento, assenza di risultati ed errori. I form partono dai campi principali e raccolgono quelli facoltativi sotto «Dettagli e collegamenti». Il controllo esistente per le bozze gestisce l’uscita dagli editor.

## Interazione e rendering

Il primo ingresso della sessione mostra la valigetta chiusa. Si può cliccare l’oggetto o attivare il pulsante «Apri la valigetta» con la tastiera. Un breve impulso sulle chiusure precede il cambio di render del coperchio. L’animazione termina entro 500 ms e si può invertire con il pulsante. A valigetta aperta, gli oggetti sono link HTML, con nomi accessibili e indicatori di focus. L’ordine dopo il pulsante è dossier, portatile, taccuino. Con `prefers-reduced-motion` il cambio di stato è immediato. I link testuali consentono il percorso diretto anche se l’immagine non è disponibile.

Per riprendere la navigazione, la sessione del browser conserva tre preferenze: stato aperto o chiuso, modalità compatta e identificativo del modulo selezionato. Al ritorno, la valigetta riprende lo stato precedente e «Riprendi» conduce all’ultimo modulo scelto tramite il portale.

Il rendering usa due immagini 2D con trasparenza, sovrapposte a controlli HTML. L’illustrazione chiusa è la prima risorsa visiva e il render aperto viene richiesto alla prima apertura. Uscendo dal portale si smontano le immagini e i controlli. La transizione usa trasformazioni e opacità CSS, senza un renderer 3D, un canvas o un ciclo di animazione permanente. Questa scelta mantiene la resa di pelle, cuciture, ferramenta e interno imbottito con una geometria fissa. Il prezzo è un passaggio tra due inquadrature, senza simulazione continua delle cerniere o rotazione libera dell’oggetto. [Ricerca sul design e alternative](sprint-07-briefcase-research.md#design-industriale-e-rendering)

## Provenienza e peso degli asset

L’illustrazione è originale e generata per il progetto con OpenAI ImageGen il 7 dicembre 2026. La sorgente è un atlante PNG trasparente con i due stati della stessa valigetta, senza marchi o testi. Per la consegna sono stati separati i due fotogrammi e ricodificati in WebP con il canale alfa. Il codice non incorpora immagini di catalogo o texture di terzi e il repository contiene solo gli asset ottimizzati utilizzati dall’app.

| File in `apps/web/src/worlds/briefcase/assets/` | Dimensioni | Peso su disco |
|---|---:|---:|
| `briefcase-closed.webp` | 960 × 536 | 60.046 B |
| `briefcase-open.webp` | 960 × 904 | 100.528 B |
| Totale | | 160.574 B |

## Verifica visiva del componente

In Chromium pilotato con Playwright sono state controllate apertura con clic sull’immagine, chiusura, passaggio al dossier con Tab e attivazione con Invio, ripresa dopo ricarica, ricerca e modalità compatta. La prova touch in viewport emulata a 390 × 844 con movimento ridotto ha verificato apertura, assenza di animazione di scena e assenza di overflow orizzontale. Una revisione degli screenshot ha portato a riallineare titolo e accessi principali con la valigetta sul desktop e a dare priorità al caricamento dell’immagine chiusa.

Gli screenshot del componente a 1366 × 900 e 390 × 844 si trovano localmente in `.local/briefcase-portal-check/` (esclusa da Git). Sono stati acquisiti con un montaggio di prova del componente. Per verificare sfondo Living Universe, percorso completo, dashboard e navigazione reale tra le schermate, il percorso d’accettazione è `apps/web/test/browser/briefcase-world.mjs`. La prova mobile del componente riguarda una viewport emulata.
