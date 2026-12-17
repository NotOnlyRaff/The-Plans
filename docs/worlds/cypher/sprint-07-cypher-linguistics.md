# Sprint 07.E · THE CYPHER — motore linguistico

Il motore vive in `apps/web/src/worlds/cypher/lang/` e gira solo nel browser, in chunk separati caricati dai moduli che lo usano. È deterministico: stesso input, stesso risultato, nessuna rete e nessun modello. I testi non lasciano il computer per essere analizzati.

## Livelli e fonti di verità

| Livello | Dove | Come si corregge |
|---|---|---|
| Fonemi semplificati | `phonetics.ts · toPhones` | non serve: l'ortografia italiana è quasi trasparente |
| Sillabe linguistiche (parola isolata) | `phonetics.ts · syllabify` | forma accentata nel Lessico o correzione dell'accento nel testo |
| Accento tonico | accento scritto → Lessico (forme accentate del corpus e del Lessico personale) → regola | Analysis Mode, `overrides.stress[parola]` salvato col testo |
| Sillabe metriche | `analyze.ts` (sinalefe + regola della terminazione) | campo «int.» (sillabe interpretate) per riga |
| Sillabe interpretate | scelta dell'artista | `overrides.lineSyllables[riga]` |

## Regole implementate

- **Grafemi → fonemi.** Digrammi e trigrammi (`ch`, `gh`, `gn`, `gli`, `sc(i)`, `ci/gi` + vocale) diventano un solo fonema; `ɲ`, `ʎ` e `ʃ` sono trattati come unità (niente «fig-lio»). `q(u)` è /kw/. La `h` è muta.
- **Sillabazione per attacco massimo.** Una consonante fra vocali va con la seguente; nei nessi consonantici l'attacco è il più lungo ammesso in italiano (occlusiva/f/v + l/r). Le geminate si dividono (`tet-to`). **`s` + consonante resta con la sillaba seguente** (`pa-sta`): è la convenzione fonologica scelta e documentata, che diverge dalla divisione ortografica in fin di riga (`pas-ta`). Per i nessi con `i/u` non nucleari il controllo dell'attacco usa le semivocali `j/w` («in-chio-stro»).
- **Iato e dittongo.** `i/u` atone accanto a vocale formano dittongo; con l'accento scritto (`poesìa`, `paùra`) si ha iato. Le sequenze ambigue senza accento producono un dubbio (≈) invece di una certezza falsa.
- **Accento.** Accento grafico se presente; altrimenti lessico; altrimenti regola della penultima con alcuni suffissi sdruccioli noti (`-abile`, `-ibile`, `-issimo`…). Ogni parola porta `stressSource` (`written`, `lexicon`, `rule`, `override`) e l'interfaccia mostra ≈ per le stime.
- **Elisione e clitici.** `l'anima` viene analizzata su `anima`; articoli, preposizioni e pronomi atoni (`clitics`) non portano accento proprio nella metrica.
- **Sillabe metriche.** Sinalefe fra vocale finale e vocale iniziale della parola successiva (anche attraverso `h` muta); conteggio fino all'ultima tonica + 1 (tronca +1, sdrucciola −1). Dove la sinalefe è facoltativa il risultato è un **intervallo** (`13–14`), non un numero inventato. Con un valore compreso fra 5 e 14 e terminazione coerente, la riga riceve il nome del verso (endecasillabo, settenario…).

## Limiti dichiarati

- L'apertura di `e/o` e la sonorità di `s/z` intervocaliche non sono scritte: il motore non le indovina. Le rime le considerano solo se entrambe le parole hanno l'accento grafico (`è/é`, `ò/ó`).
- Gli omografi (`àncora/ancòra`, `prìncipi/princìpi`) dipendono dal contesto: il motore sceglie la forma del lessico e segnala il dubbio; l'artista corregge.
- Forestierismi, sigle, slang e neologismi seguono le regole italiane: risultato spesso sbagliato, sempre correggibile. Lo slang si aggiunge al Lessico con la forma accentata.
- Il motore non giudica: nessun punteggio di qualità, nessuna «bravura».

## Casi di riferimento

`lang.test.ts` (eseguito con `pnpm test`) copre sillabazione (`pa-sta`, `fi-glio`, `in-chio-stro`, `gno-mo`, `ac-qua`, `po-e-si-a`, `a-iu-to`, `mi-cro-fo-no`…), accenti scritti, lessicali e stimati, elisione, sinalefe, terminazioni, chiavi di rima (`città/libertà` ricca, `lago/drago` perfetta, `mare/pane` assonanza, `sangue/rabbia` nessuna), schema di rima e famiglie, rime multisillabiche, ipotesi retoriche e il generatore con seme.

## Prestazioni misurate (container cloud, Node 22, vitest)

| Operazione | Tempo |
|---|---|
| Costruzione dell'indice (corpus di base, 919 parole distinte) | 15 ms, una volta per pagina |
| 100 ricerche di rime | 39 ms |
| Analisi completa di 120 righe | 4,2 ms (2,4 ms con la cache delle parole) |
| 500 parole dal generatore | 0,4 ms |

L'Analysis Mode usa un valore differito (`useDeferredValue`) e la cache: scrivere non ricalcola il testo a ogni tasto.
