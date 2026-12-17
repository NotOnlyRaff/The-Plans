# Sprint 07 · THE BODY — prestazioni

Misure nel container cloud: Node 22, `vite build`, Chromium headless con SwiftShader (rendering software). Non sono misure su GPU reale né su dispositivi mobili fisici.

## 1. Bundle

| Chunk | Dimensione | gzip | Quando si carica |
|---|---|---|---|
| `index` (applicazione) | 562,29 kB | 176,39 kB | Sempre (prima dello Sprint 07: 560,56 / 175,71 kB; +1,7 kB per registro e host dei mondi del 07.0) |
| `BodyWorld` | 104,73 kB | 27,97 kB | All'apertura di THE BODY |
| `BodyWorld` CSS | 21,13 kB | 4,90 kB | All'apertura di THE BODY |
| `Body3D` (three.js, GLTFLoader, meshopt, OrbitControls) | 669,44 kB | 168,07 kB | Solo all'apertura dell'Anatomy Explorer in 3D |

three.js non entra nel bundle iniziale né nel chunk del mondo: il portale, le schede e la Live Workout non lo scaricano mai. L'avviso Vite «chunk > 500 kB» riguarda `index` (preesistente) e `Body3D` (lazy).

## 2. Asset anatomici

| File | Dimensione | Contenuto |
|---|---|---|
| `body.glb` | 1 456 784 B | 324 mesh (lato destro e linea mediana), 192 772 triangoli, quantizzazione + `EXT_meshopt_compression` |
| `atlas-2d.json` | 145 727 B | 275 regioni anteriori, 208 posteriori |

Le mesh specchiate a runtime portano il totale a 587 strutture visualizzate. L'atlante 2D viene scaricato una volta e tenuto in cache in memoria.

## 3. Tempi misurati (SwiftShader, 1366×900)

- Caricamento e preparazione del modello dopo il download: **246–288 ms** su tre aperture consecutive (587 strutture).
- Uscita dall'Anatomy Explorer: canvas rimosso, geometrie e materiali eliminati, `forceContextLoss()`. Dopo tre cicli apertura/uscita non resta nessun canvas WebGL.

## 4. Scelte

- **Rendering su richiesta**: nessun ciclo `requestAnimationFrame` a riposo. Si ridisegna solo su interazione, cambio di stato o ridimensionamento.
- **Un solo visualizzatore 3D** nell'applicazione, montato solo nell'Anatomy Explorer. Il portale usa l’atlante 2D; la Live Workout non usa grafica 3D.
- **Materiali condivisi per stato** (base, selezionato, sinergico, infortunio, attenuato, osso fantasma, hover), quindi meno cambi di stato GPU.
- **Pixel ratio** limitato a 1,75, antialias disattivato sugli schermi ad alta densità, `powerPreference: "low-power"`.
- **Eco**: preferenza salvata in locale che apre sempre il 2D. **Movimento ridotto**: niente interpolazioni della camera né smorzamento.
- **Senza WebGL**: passaggio automatico al 2D, verificato dal percorso browser con WebGL disattivato.
- **Live Workout**: un solo timer al secondo, attivo solo durante la sessione o il recupero. Il tempo attivo è calcolato dal server, quindi una ricarica non lo perde.

## 5. Da verificare sul computer del proprietario

- Tempo di caricamento e fluidità di rotazione su GPU integrata e dedicata (Windows, Chrome).
- Telefono reale: rotazione con il tocco, pinch zoom, memoria dopo diverse aperture.
