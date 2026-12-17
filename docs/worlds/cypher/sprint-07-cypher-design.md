# Sprint 07.E · THE CYPHER — design

## Direzione

Studio notturno: nero, antracite, bordeaux e magenta spento, argento del microfono, carta avorio del taccuino. La palette vive solo dentro `[data-world="cypher"]` (accento `#b0507a`); il resto di THE PLAN non cambia. Titoli in serif del sistema mondi, dati e misure in monospaziato.

## Oggetti centrali

- **Microfono**: SVG originale disegnato per il progetto (`portal/Microphone.tsx`), un condensatore a diaframma largo con griglia a rete, sospensione elastica, asta e cavo. Nessun marchio, nessuna copia di modelli commerciali. È un collegamento a The Mic; la didascalia ricorda che non accende il microfono del dispositivo.
- **Taccuino**: SVG originale aperto con penna, collegamento a The Pen.
- I nove moduli sono un elenco testuale numerato (sempre leggibile da tastiera e screen reader); la «versione leggera» toglie la scena.

## Pagina

Il foglio è carta avorio con righe tipografiche (1,9 rem) e testo serif: la scrittura sembra scrittura, non un modulo. In Analysis i toni delle famiglie (8) sono sempre accompagnati dal numero e da un'etichetta per gli screen reader; mai solo colore.

## Accessibilità verificata

- Navigazione da tastiera dal portale: ricerca, azioni, microfono, taccuino e i nove moduli in ordine.
- Focus visibile magenta su tutti i controlli; `aria-current` su schede e modalità; `aria-live` per lo stato di salvataggio, la registrazione e le parole del Freestyle.
- `prefers-reduced-motion`: niente animazioni del portale, scorrimento della Performance dimezzato.
- Telefono emulato (iPhone 13): portale, Analysis e Freestyle senza scorrimento orizzontale.

## Schermate

30 schermate a densità 2 con dati sintetici: portale, panoramica, archivio dei testi, Workshop, Analysis con ispettore, Free Writing, Performance, confronto delle versioni, Idea Bank, Lessico, Rhyme Explorer, esplorazione semantica, Rhetoric e percorso, Flow, Freestyle (impostazioni e sessione), Archives, progetto, Diario, Mic (spento, in registrazione, revisione, take), telefono, importazione.
