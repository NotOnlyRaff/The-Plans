# Sprint 01.3 · Expanding Energy Spheres

I sei satelliti mantengono le coordinate dello Sprint 01.2. Da chiusi hanno un bersaglio di almeno 44 px e una superficie luminosa di 18–24 px. In espansione la superficie, il bordo, il bagliore e il bersaglio crescono insieme in 440 ms. Titolo, statistiche e comando «Apri area» sfumano nella parte finale della crescita.

Su desktop l'hover o il focus aprono la sfera. Il clic e Invio aprono l'area. L'uscita del puntatore o Escape richiudono la sfera. Su touch, il primo tocco espande e il comando interno apre l'area. Un tocco esterno annulla l'espansione. La preferenza di movimento ridotto rende immediato il passaggio di stato.

## Spazio e dati

Il calcolo usa le coordinate del satellite, il raggio dell'HUD del Reattore e le posizioni degli altri nodi. Cerca il punto libero più vicino all'ancora a riposo e riduce il diametro quando serve. La verifica geometrica considera il percorso del centro e la crescita simultanea del raggio. Il diametro richiesto è 172 px su desktop, 154 px sui viewport medi e 124 px su mobile.

`SectorTaskStats` espone `pendingTasks`, `completedTasks` e `highPriorityTasks` opzionale. La navigazione può ricevere i conteggi per settore quando esisterà il Task Engine. Oggi la sfera mostra «Nessun dato».

Il Reattore centrale è ridotto del 10%. Due piccoli gruppi di tacche aggiungono dettaglio all'HUD. Galassie, nebulose, starfield e palette usano lo stesso renderer dello Sprint 01.2.

## Collaudo

Con Vite attivo esegui `node apps/web/test/browser/expanding-energy-spheres.mjs` dalla radice. Il collaudo produce catture a riposo, a metà crescita, a piena espansione e dopo il rientro, più le prove mobile a 390 e 320 px in `.local/sprint-01.3/`.

In Chrome su Windows sono passati il collaudo delle sfere e la regressione Living Universe, con navigazione nei sei settori, touch emulato, tastiera e movimento ridotto. Lint, typecheck, build e i 22 test Vitest sono passati.
