# Sprint 07 · THE ACADEMY — prestazioni

Misure nel container cloud: Node 22, `vite build` di produzione servito con `vite preview`, Chromium headless con SwiftShader (rendering software), viewport 1440×900, API locale su PostgreSQL 16 isolato con il libro sintetico delle prove. Non sono misure su GPU reale né su telefoni fisici.

## 1. Bundle

| Chunk | Dimensione | gzip | Quando si carica |
|---|---|---|---|
| `index` (applicazione) | 562,86 kB | 176,62 kB | Sempre. Prima di THE ACADEMY (`726fb84`, stessa build): 562,29 / 176,39 kB. +0,57 kB per il manifest del mondo |
| `index` CSS | 107,38 kB | 24,09 kB | Sempre (prima: 107,18 kB) |
| `AcademyWorld` | 163,77 kB | 43,69 kB | All'apertura di THE ACADEMY |
| `AcademyWorld` CSS | 48,86 kB | 11,61 kB | All'apertura di THE ACADEMY |
| `katex` + CSS | 258,76 kB + 28,83 kB | 77,46 kB + 7,92 kB | Solo alla prima pagina con una formula |
| highlight.js `core` | 20,39 kB | 8,04 kB | Solo alla prima pagina con un blocco di codice |
| Una grammatica (es. `c`) | 2–8 kB | 1–3 kB | Solo per il linguaggio usato |

L'avviso Vite «chunk > 500 kB» riguarda `index` (preesistente) e `Body3D` di THE BODY (lazy). Nessun chunk di THE ACADEMY lo supera.

## 2. Cosa scarica davvero il browser (misurato dalle risposte di rete)

| Passo | File JS/CSS scaricati |
|---|---|
| Home | `index.js`, `index.css` |
| Apertura di THE ACADEMY | `WorldHost` (2,2 kB + 1,8 kB CSS), `AcademyWorld.js`, `AcademyWorld.css` |
| Indice, capitoli, planner, pagine senza formule né codice | nessuno |
| Prima pagina con formule (17 formule) | `katex.js`, `katex.css` |
| Prima pagina con codice C | `core.js`, `c.js` (24,9 kB in tutto) |

Prima della correzione di questo sprint, il primo blocco di codice scaricava il core e tutte e dieci le grammatiche (11 file, 61,6 kB). Ora ogni grammatica è un chunk a sé: per una pagina in C sono 24,9 kB.

## 3. Tempi misurati

| Misura | Valore |
|---|---|
| Copertina visibile dopo la navigazione a `#/mondo/academy/` (chunk inclusi) | 1,43 s |
| Pagina con 17 formule, fino alla prima formula composta (KaTeX scaricato in quel momento) | 0,73 s |
| Pagina con codice C, fino alla prima parola evidenziata (core e grammatica scaricati in quel momento) | 0,48 s |
| Sfoglio con la foglia 3D (6 sfogli, avanti e indietro) | 0,91–1,04 s dalla pressione del tasto alla rimozione della foglia (animazione da 760 ms) |
| Elementi della foglia rimasti nel DOM dopo ogni sfoglio | 0 |
| Nodi DOM con una pagina di codice aperta | 270 |
| Heap JS dopo frontespizio, indice, pagina di formule e pagina di codice | 10,7 MB |

### Fotogrammi

In questo ambiente il fondale del Living Universe (WebGL in SwiftShader) limita già ogni pagina, home compresa, a circa 20 fotogrammi al secondo: a riposo la mediana è 50 ms per fotogramma, sia nella home sia nel libro. Durante lo sfoglio la mediana resta 50–67 ms e il 95° percentile è 83–100 ms. Lo sfoglio quindi non peggiora in modo misurabile il ritmo già imposto dal fondale. Con il movimento ridotto l'universo si ferma e il libro sta a 16,7 ms per fotogramma (60 fps); non c'è nessuna foglia (verificato: 0 elementi `.leaf` dopo uno sfoglio da tastiera).

La fluidità reale va verificata su GPU (§5). Il fondale è una fondazione condivisa: non è stato modificato in questo sprint.

## 4. Scelte

- **Niente WebGL per il libro**: solo trasformazioni CSS 3D e una foglia alla volta, creata allo sfoglio e rimossa a fine animazione.
- **Foglia fatta di copie**: fronte e retro sono copie statiche delle pagine vere. `iframe`, video e canvas vengono sostituiti da un segnaposto, così uno sfoglio non ricarica un PDF.
- **Texture generate**: grana di pelle e carta con rumore SVG in data URI. Nessuna immagine da scaricare.
- **Caricamenti lazy**: il mondo intero è un chunk; KaTeX e highlight.js si scaricano solo quando una pagina li usa davvero, e ogni linguaggio di codice è separato.
- **Un solo timer** al secondo, solo nella sessione live e nella simulazione in corso. Il tempo viene dal server, quindi una ricarica non lo perde.
- **Versione leggera** (casella nella barra del libro) e **movimento ridotto**: niente foglia, niente apertura animata. La versione leggera toglie anche texture e ombre.
- **Mobile**: sotto i 900 px una sola pagina, senza le pile di segnalibri.

## 5. Da verificare sul computer del proprietario

- Fluidità dello sfoglio e dell'apertura su GPU integrata e dedicata (Windows, Chrome), con l'universo animato dietro.
- Telefono reale: sfoglio con le frecce, editor, sessione live dopo un blocco dello schermo.
- PDF grandi nella biblioteca (il visualizzatore è quello del browser).
