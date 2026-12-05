# Sprint 01.1 · Home orbitale

La Home è una scena a pieno viewport. A 1440 × 900 il centro del Reattore è a 720 × 432 px. La sfera misura 401 px e l'anello HUD esterno 513 px. I sei satelliti mantengono una posizione stabile. Su schermi stretti usano coordinate più adatte alle proporzioni verticali e conservano le etichette leggibili.

## Scena e interazioni

- Le orbite SVG e i link dei satelliti condividono le coordinate definite in `apps/web/src/cosmic/sectors.ts`. Un'anteprima sintetica compare al passaggio del mouse o al focus. Clic, tocco e **Invio** aprono direttamente le viste già presenti. L'ultimo satellite aperto rimane evidenziato al ritorno.
- Lo spazio ha un fondo blu profondo, stelle lontane in Canvas 2D, nebulose, stelle vicine in un secondo canvas e una vignettatura ovale. I canvas vengono ridisegnati al cambio di viewport, mentre la deriva lenta e il parallasse delle stelle vicine usano trasformazioni CSS. Le animazioni ambientali rispettano `prefers-reduced-motion`.
- Il Reattore riusa la texture dello Sprint 01. Gli anelli e i marcatori sono SVG. I quattro comandi dei principi sono disposti su un piccolo arco sotto il Core. La Home resta montata durante la navigazione interna, così conserva frase, cronologia, blocco ed espansione. La rotazione automatica si sospende quando la Home è nascosta.

## Confronto con lo Sprint 01

Nel riferimento precedente le aree erano presentate da riquadri rettangolari e i comandi dei principi da una barra. Nella scena orbitale i sei nodi luminosi seguono la stessa orbita attorno al Core. La texture della sfera è la stessa. Il fondo ha ora livelli separati e le particelle più vicine reagiscono lentamente al puntatore.

Il confronto usa gli screenshot locali dello Sprint 01 in `.local/sprint-01/`. Per lo Sprint 01.1 il materiale disponibile comprendeva le coordinate e la direzione artistica del brief. Ulteriori screenshot di riferimento erano assenti.

## Collaudo

- Chrome su Windows a 1440 × 900, 1000 × 876 e 390 × 844. Sfera, comandi e sei satelliti visibili senza scorrimento. Screenshot in `.local/sprint-01.1/`.
- Verificati puntatore, tocco emulato, anteprime al focus, apertura dei sei settori da tastiera, passaggio di vista con Reattore espanso, cinque estratti all'interno della sfera su mobile, blocco, testo integrale e movimento ridotto.
- `pnpm lint`, `pnpm typecheck`, `pnpm test` e `pnpm build` passati. La suite contiene 10 test, inclusa la rotazione senza ripetizioni.

Per vedere la scena apri `http://127.0.0.1:5173/#/`. Se Vite è fermo, dalla radice esegui `pnpm.cmd --filter @the-plan/web dev`.
