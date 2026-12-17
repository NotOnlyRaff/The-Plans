# Design · Mission Experience

## Diagnosi

La precedente pagina task rendeva visibili troppe proprietà in un'unica form e le aree presentavano liste piatte. Il genitore e i figli avevano peso visivo simile. La Home mostrava solo principi nel Core; il passaggio a Mission Control richiedeva di lasciare l'ambiente cosmico. Questi punti hanno guidato la revisione.

## Decisioni visive

- **Mission Architect:** nucleo identificativo e sei accessi modulari, con una sola superficie di editing visibile alla volta. La priorità usa quattro scelte HUD leggibili. La pagina mantiene un layout Focus con scroll interno del documento; dallo Sprint 03.4.4 lo stesso editor si apre anche come proiezione del Window Manager.
- **Mission Tree:** livelli indentati di circa 22 px, linea di continuità, riga principale più forte e righe figlie compatte. Le azioni frequenti sono visibili; ordine, spostamento e priorità sono nel menu secondario accessibile anche senza hover.
- **Reattore:** tutte le informazioni rimangono nella sfera. Fra modalità c'è un fade e circa 200 ms di sola energia. La texture e l'universo cosmico preesistenti restano invariati. In `prefers-reduced-motion` la rotazione automatica si arresta.
- **Sei mondi:** un campo orbitale con sei portali nella panoramica desktop, nucleo centrale e tre metriche reali. Su mobile i portali diventano una griglia touch leggibile. I Focus compattano l'hero e mostrano la superficie operativa sopra la piega. Motivi della sfera: rete per Università, anelli tecnici per Lavoro, spettro per Musica, diagonali per Rap, marcatori per Fisico, luce diffusa per Equilibrio.

## Verifica visiva reale

Screenshot locali non versionati in `.local/sprint-03-2/`: Home Principle/Active/Completed, Mission Architect overview/priorità/tempo, Mission Tree aperto e chiuso, scelta eliminazione, panoramiche delle sei aree, Focus Musica, mobile. Acquisiti con Chrome headless contro Vite su porta 5373 e API su porta 3301 collegata al PostgreSQL di test. A 1440×900 le sei panoramiche rientrano senza scroll. La panoramica Musica a 1366×768 rientra nel viewport dopo la compattazione dell'hero. A 390×844 il percorso resta raggiungibile con scroll verticale.

## Da perfezionare

Il Mission Architect desktop è ancora una grande superficie rettangolare, anche se i contenuti sono modulari. I sei mondi differiscono per motivo e percorsi, ma le viste Focus condividono ancora una geometria simile. Alcuni metadati del Mission Tree e la navigazione specialistica possono essere resi più leggibili. Il dialogo di eliminazione è inline in basso: va portato vicino all'azione o in una proiezione dedicata. Manca una revisione visiva con contenuti specialistici reali in tutte le aree. Al checkpoint 03.7 restano estetici: principio lungo che può uscire dalla sfera su mobile, cascata delle finestre in proiezione, geometria simile delle viste Focus.
