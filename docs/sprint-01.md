# Sprint 01 · Cosmic Command Center

La Home è disponibile su `http://127.0.0.1:5173/`. Se Vite è fermo, dalla radice esegui `pnpm --filter @the-plan/web dev`. La vista **Stato dei servizi** è su `/#/stato` e usa gli endpoint della Foundation.

## Uso della Home

- **Reattore chiuso.** Il tema e la frase sono dentro la sfera. Le frecce cambiano frase e ripercorrono la cronologia. **Blocca** sospende il cambio e ricorda la frase nel browser. **Leggi principio** apre il testo integrale.
- **Reattore espanso.** **Apri reattore** dissolve la frase, attiva gli anelli e apre il Centro operativo. Attività e Console Jarvis sono spazi riservati. **Esc** o il pulsante di chiusura ripristinano la sfera e il focus.
- **Costellazioni.** Seleziona un nodo per aprire l'anteprima e usa **Apri settore** per raggiungere la vista dell'area. Puoi usare **Tab**, **Invio** ed **Esc** da tastiera.

## Contenuto e scelte tecniche

`apps/web/src/cosmic/principles.ts` contiene il testo integrale di III. Equilibrio fornito nello Sprint e cinque estratti letterali. La raccolta ufficiale di almeno 36 frasi in `docs/PRINCIPLES.md` non era disponibile. Per aggiungere altri principi, inserisci un record con identificatore, numero, titolo, testo integrale ed estratti.

Ogni ciclo estrae le frasi da una sequenza mescolata senza ripetizioni. Il ciclo successivo inizia con una frase diversa dall'ultima. La rotazione automatica procede ogni 40 secondi quando la Home è visibile, il Reattore è chiuso e nessuna frase è bloccata. Si sospende durante la lettura del principio, la consultazione della cronologia e con la preferenza di movimento ridotto.

Le sei aree sono definite in `apps/web/src/cosmic/sectors.ts`. I collegamenti interni usano frammenti URL, così le pagine possono essere aperte direttamente anche nell'anteprima statica di Vite.

Le stelle hanno posizioni deterministiche e solo alcune variano luminosità. Gli anelli sono CSS, con durate da 165 a 230 secondi. `prefers-reduced-motion` ferma le animazioni ambientali. La sfera usa un JPEG locale da 124 kB generato con ImageGen integrato e ottimizzato per la Home.

### Prompt ImageGen

> Use case: stylized-concept. Website UI bitmap asset, a single self-contained square texture for the circular core of a futuristic personal command center. Premium cinematic 3D render with optical depth. One perfect centered dark glass energy sphere occupying 90 percent of the square, absolute near-black background at the four corners, no other objects. The edge of the sphere is the main event: finely resolved cyan and icy blue plasma grazing the right and lower rim, tiny spectral points and delicate filaments with a few violet sparks. Inside the sphere the top and bottom have faint web-like filaments, tiny luminance and subtle geometric materials as if seen through smoked sapphire glass. Keep the central 65 percent very dark nearly black and low-detail so that separate ivory UI text will read clearly inside. Controlled teal and indigo palette, atmospheric photographic contrast, crisp curved silhouette, no lettering whatsoever, no HUD rings or interface, no planet surface, no stars outside the sphere, no watermark. Front-on view with no perspective distortion.

Asset nel repository `apps/web/src/assets/reactor-core.jpg`.

## Verifica su Windows

- `pnpm lint`, `pnpm typecheck`, `pnpm test` e `pnpm build` passati. I 10 test includono due cicli senza ripetizioni, la cronologia e il controllo che ogni estratto compaia nel testo integrale.
- In Chrome sono stati verificati apertura e chiusura del Reattore da tastiera, ripristino del focus, testo integrale, blocco dopo ricarica, rotazione automatica e pausa quando la frase è bloccata. Per il timer è stato anticipato il callback registrato dal browser.
- Le sei anteprime e le relative viste sono state attraversate da tastiera. La vista della Foundation è raggiungibile dalla Home. Su Chrome è stata verificata anche la disattivazione delle animazioni ambientali con movimento ridotto.
- Gli screenshot locali sono in `.local/sprint-01/` alle risoluzioni 1440 × 900 e 390 × 844. A 390 px i sei nodi rientrano nella schermata. A 320 px il testo dei principi resta sopra il comando del Reattore e il Core espanso rientra nell'area disponibile.

Nel repository non c'era `docs/references/`. Un futuro confronto con i riferimenti potrà affinare la densità delle stelle, l'intensità dei bagliori e le proporzioni degli anelli.
