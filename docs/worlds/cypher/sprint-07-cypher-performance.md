# Sprint 07.E · THE CYPHER — prestazioni

Build Vite di produzione nel container cloud (Node 22).

| Asset | Prima (dev `105616b`) | Dopo |
|---|---|---|
| `index-*.js` (bundle principale) | 563,60 kB (177,01 kB gzip) | 564,30 kB (177,25 kB gzip) |
| `index-*.css` | 107,38 kB | 107,50 kB |
| Altri mondi (Briefcase, Body, Academy) | 44,70 / 104,72 / 163,77 kB | invariati |

Il bundle principale cresce di 0,7 kB (manifesto del mondo). Tutto il resto è caricato su richiesta:

| Chunk | kB (gzip) |
|---|---|
| `CypherWorld` (portale, microfono SVG) | 15,96 (4,97) + CSS 9,49 |
| `Pen` / `Analysis` | 16,78 (5,62) / 15,13 (5,20) |
| `corpus` (solo quando serve) | 10,29 (4,43) |
| `explorer` / `RhymeExplorer` | 3,55 / 6,79 |
| `Mic` / `Freestyle` / `Flow` | 14,04 / 12,85 / 8,56 |
| `Archives` / `Artist` / `Rhetoric` / `Journal` / `Dashboard` | 9,68 / 8,62 / 8,04 / 3,56 / 5,57 |

Motore: indice delle rime 15 ms, 100 ricerche 39 ms, analisi di 120 righe 4,2 ms (2,4 ms in cache). L'audio non passa per JSON: upload binario e streaming del file. Il catalogo delle tecniche è servito dall'API, non incluso nel bundle.
