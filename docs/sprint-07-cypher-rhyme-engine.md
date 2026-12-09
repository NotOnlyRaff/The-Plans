# Sprint 07.E · THE CYPHER — motore delle rime

## Definizioni (descrittive, non giudizi)

In italiano la rima è l'identità dei suoni **dalla vocale tonica alla fine** della parola. Le chiavi si calcolano sui fonemi, non sulle ultime lettere.

| Categoria | Criterio | Esempio |
|---|---|---|
| Identica | stessa parola | — |
| Ricca | rima perfetta + stessa consonante d'attacco della sillaba tonica | città / libertà |
| Perfetta | fonemi identici dalla vocale tonica | lago / drago, gioco / fuoco |
| Imperfetta | stesse vocali e consonanti simili per modo/luogo | — |
| Assonanza | solo le vocali dalla tonica coincidono | mare / pane |
| Consonanza | solo le consonanti dalla tonica coincidono | — |
| Approssimativa | vicinanza fonetica (sonora/sorda, scempia/doppia, nasali) | notte / note |

`rhyme.ts` espone `rhymeKeys` (perfect, strict, vowels, consonants, loose, onset) e `compareWords`. Parole con accento diverso non rimano (`principe/pipe`).

## Testo intero

`analyze.ts` raccoglie in **famiglie** le parole finali e interne che condividono una chiave forte o l'assonanza, assegna lettere di schema per sezione (AABA, ABAB…) e riconosce il pattern (alternata, baciata, incrociata, libera). Le **rime multisillabiche** confrontano la coda vocalica delle ultime parole di due righe (almeno 3 vocali). L'evidenziazione usa 8 toni sempre affiancati dal numero della famiglia (mai solo colore).

Correzioni dell'artista (salvate col testo in `overrides`):

- accento di una parola (`stress`), che cambia chiavi e sillabe;
- esclusione dall'evidenziazione (`families[parola] = null`);
- famiglia manuale per rime «a orecchio» (`families[parola] = "nome"`).

## Rhyme Explorer

`explorer.ts` indicizza corpus e Lessico personale per chiave (`byPerfect`, `byVowels`, `byLoose`, `byConsonants`): una ricerca guarda solo i candidati delle chiavi, poi classifica e ordina per vicinanza (ricca, perfetta, imperfetta, approssimativa, assonanza, consonanza) e numero di sillabe. Filtri: tipo, sillabe min/max, terminazione, categoria, campo semantico, fonte. Le parole scelte diventano una raccolta «famiglia di rima».

Il corpus è **originale e limitato** (1.055 voci, circa 920 parole distinte, 24 campi semantici): l'interfaccia lo dichiara sempre. Nessun rimario o dizionario protetto è stato copiato (vedi [fonti](sprint-07-cypher-content-sources.md)).

## Generatore di parole

`generateWords` usa mulberry32 con un **seme** salvato nella sessione: la sequenza del Freestyle si può rivedere identica. Fonti: corpus filtrato per campo, categoria e difficoltà indicativa (sillabe e terminazione), famiglia di una parola, oppure una raccolta personale.
