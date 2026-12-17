# Sprint 01.2 · Living Universe

La scena è disponibile su `http://127.0.0.1:5173/#/` dal branch `dev`. Per avviare il solo frontend usa `pnpm.cmd --filter @the-plan/web dev`.

## Architettura della scena

`StarField` gestisce un canvas ambientale WebGL 1. Il renderer in `apps/web/src/cosmic/environment` disegna un triangolo a schermo intero con shader GLSL. La sfera, gli anelli SVG, testi e controlli restano nel DOM. Il loop grafico aggiorna lo shader e il parallasse della superficie del Core senza aggiornare lo stato React a ogni fotogramma.

- **Galassie.** Una spirale a due bracci logaritmici con nodi granulari e nucleo caldo si trova in alto a sinistra. Più lontano, in basso a destra, un disco inclinato contiene una fascia di polvere scura e un nucleo più tenue. La spirale cambia orientamento lentamente, mentre la densità della galassia secondaria evolve più piano.
- **Nebulose.** Tre campi di densità a risoluzione adattiva formano un nastro petrolio centrale, pieghe viola laterali e un velo atmosferico per raccordare i piani. Il rumore fBM multi-ottava e il domain warping modificano filamenti, creste e cavità a velocità diverse. La profondità è una simulazione 2.5D a campioni di densità.
- **Stelle e polvere.** Tre popolazioni a seme stabile usano densità, dimensioni, velocità e pulsazioni differenti. La polvere segue in parte le zone dense delle nubi e riceve una luce ciano che decade attorno al Reattore. La vignettatura ovale attenua i bordi.
- **Parallasse.** La posizione del puntatore viene smorzata prima di alimentare lo shader. Le galassie si muovono appena, le nebulose e le stelle intermedie moderatamente, le stelle vicine di più. La sola superficie energetica del Core riceve uno scarto inferiore a 1,5 px per asse. Testi e controlli hanno coordinate stabili.

Non sono state aggiunte librerie. Il Core riutilizza la texture locale dello Sprint 01 con un livello energetico mascherato al bordo e gli anelli SVG in movimento indipendente. I sei satelliti sono sfere luminose da circa 17–24 px, con bersagli da 44 px. I nomi si rivelano su hover e focus. Su touch, il primo tocco mostra il settore e **Apri settore** conferma. La scena sostituisce le connessioni permanenti e le icone del riferimento 01.1 con il solo campo cosmico.

## Sequenza dei principi

La Home mostra la frase dentro la sfera. Il titolo apre il testo integrale e il piccolo comando di pausa accanto al titolo congela l'estratto anche tra ricariche. Con la frase o il titolo in focus si può usare **←** o **→**. La sequenza automatica passa per una pausa di 800 ms, un'apparizione progressiva, 9–20 secondi di testo pienamente visibile e una dissolvenza di 850 ms. Le durate sono in `principleClock.ts`.

La shuffle bag esaurisce le frasi prima di ricominciare e alterna i temi quando i dati lo consentono. Il codice usa i cinque estratti letterali di **III. Equilibrio** già presenti. La raccolta multitematica non era disponibile. Il timer si sospende quando il documento è nascosto, quando la frase è in uso, durante la lettura integrale, con il Core espanso e in movimento ridotto.

## Qualità e risorse

La preferenza è modificabile in alto a destra e salvata nel browser. **Balanced** è il valore iniziale. Il renderer può scendere temporaneamente entro il livello scelto dopo un periodo di frame lenti e risalire quando il carico cala.

| Profilo | Massimo pixel ambientali | Ottave primarie | Cadenza obiettivo |
| --- | ---: | ---: | ---: |
| High | 1.550.000 | 5 | 60 disegni/s |
| Balanced | 800.000 | 4 | 48 disegni/s |
| Eco | 380.000 | 3 | 30 disegni/s |

Il renderer limita DPR e risoluzione, riusa il buffer e le uniform, sospende il loop con il documento nascosto e libera risorse e listener quando viene smontato. Canvas 2D riproduce una versione statica con galassie, nebulose, stelle e vignettatura se WebGL è indisponibile o perde il contesto. In movimento ridotto si disegna una scena ferma e la rotazione automatica delle frasi resta sospesa.

## Verifica riproducibile

Con Vite attivo esegui `node apps/web/test/browser/living-universe.mjs` dalla radice. Il collaudo usa Chrome in un profilo temporaneo. Puoi impostare `THE_PLAN_CHROME` se l'eseguibile è installato in un percorso diverso. Gli screenshot e le osservazioni a 0, 5, 15 e 30 secondi vengono salvati in `.local/sprint-01.2/` o stampati nel terminale.

Il confronto visivo usa lo screenshot 1440 × 900 dello Sprint 01.1 già presente in `.local/sprint-01.1/`. Il nuovo brief era allegato come testo. Non erano disponibili nuovi screenshot né `docs/core/DESIGN.md`, `docs/core/PRODUCT.md` o `docs/PRINCIPLES.md`.

### Risultati su Windows

- Chrome ha verificato l’intera scena a 1440 × 900, 1366 × 768, 1000 × 876, 832 × 574 e 390 × 844. Il test copre assenza di scorrimento, sei aree di interazione da 44 px, apertura dei settori, tocco in due passaggi, lettura integrale, pausa, movimento ridotto e apertura e chiusura del Core.
- Il test forza sia la perdita e il ripristino di un contesto WebGL attivo sia il rifiuto di WebGL al primo avvio. Il Core resta apribile nella scena Canvas 2D.
- Il confronto delle catture temporali mostra la rotazione della galassia, filamenti che cambiano forma a velocità diverse e gli anelli in movimento. Il monitoraggio del DOM conferma le quattro fasi e il ricambio delle frasi. Il tempo pieno di lettura può mantenere lo stesso estratto visibile a 5 e 15 secondi.
- Con Chrome headless, Radeon 610M e ANGLE D3D11 su Windows, a 1440 × 900 e DPR 1 sono stati misurati rispettivamente 60,2, 48,0 e 30,0 disegni/s in High, Balanced ed Eco. Nella verifica integrata Balanced ha registrato circa 48 disegni/s, intervallo mediano di 18,3 ms e p95 di 24,4 ms. Si tratta di chiamate WebGL osservate dal browser. Le prestazioni su GPU differenti e su dispositivi mobili fisici restano da misurare.
- `pnpm lint`, `pnpm typecheck`, `pnpm test` e `pnpm build` passati. La suite contiene 19 test, con copertura di durata, ciclo, cancellazione e ripresa del timer e adattamento della qualità.
