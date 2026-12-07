# Sprint 07 · THE BODY — fonti e licenze dei contenuti

## 1. Asset con licenza

| Asset | Fonte | Licenza | Dove | Modifiche |
|---|---|---|---|---|
| `apps/web/public/anatomy/body.glb` | BodyParts3D 3.0, © DBCLS (Japan) | CC BY-SA 2.1 JP | Attribuzione in `apps/web/public/anatomy/ATTRIBUTION.md` e sotto il visualizzatore | 324 mesh selezionate (lato destro e linea mediana), semplificazione, metri con Y in alto, quantizzazione, meshopt |
| `apps/web/public/anatomy/atlas-2d.json` | Derivato dallo stesso modello | CC BY-SA 2.1 JP | Come sopra | Proiezioni ortogonali anteriore e posteriore, contorni vettorializzati |
| three.js 0.187 | npm `three` | MIT | `apps/web/package.json` | Nessuna |

La licenza share-alike riguarda solo i due file derivati, distribuiti con la stessa licenza. Il resto del codice di THE PLAN non ne è influenzato.

## 2. Contenuti testuali originali

- **191 strutture anatomiche** (`content/anatomy-*.ts`): nomi italiani, inglesi e latini; descrizioni, origini, inserzioni, azioni, innervazioni, stabilità, note di cautela. Sono tutti testi scritti per THE PLAN, con riferimento a OpenStax A&P 2e (CC BY 4.0) e Terminologia Anatomica 2. Nessuna frase è copiata.
- **102 esercizi** (`content/exercises-*.ts`): posizione, esecuzione, indicazioni, errori comuni, varianti e note prudenziali per ginocchio e spalla, scritti in italiano per THE PLAN.
- **Schema del ginocchio** (`KneeSchematic.tsx`): disegno SVG originale, non in scala.

## 3. Riferimenti bibliografici (`content/sources.ts`)

| Id | Riferimento | Uso |
|---|---|---|
| `openstax-ap2e` | OpenStax, *Anatomy and Physiology 2e*, 2022, CC BY 4.0 | Origini, inserzioni, azioni, innervazioni (riscritte) |
| `ta2` | FIPAT, *Terminologia Anatomica* 2ª ed., 2019 | Nomenclatura |
| `bp3d` | DBCLS, BodyParts3D 3.0 | Geometria |
| `aspetar-acl-2023` | Aspetar CPG, riabilitazione dopo ricostruzione LCA, BJSM 2023;57(9):500-514 | Contesto educativo, nessun protocollo applicato |
| `eu-us-meniscus-2024` | EU-US Meniscus Rehabilitation 2024 Consensus, KSSTA 2025;33(8):3002-3013 | Contesto educativo, nessun protocollo applicato |

## 4. Immagini degli esercizi

Il catalogo **non contiene immagini**: nessuna è stata generata, scaricata o acquistata. Ogni scheda lo dice («Nessuna immagine»). Il proprietario può caricare le proprie immagini (PNG o JPEG, verificate dai magic byte), che restano sul suo computer. Le immagini importate da Notion entrano solo se presenti nella cartella esportata, con provenienza `notion-export`.

## 5. Lacune dichiarate

- Nel modello 3D mancano: LCA, LCP, collaterali e menischi del ginocchio, legamenti della caviglia, pavimento pelvico, alcuni capi muscolari e i tendini e legamenti del gomito.
- La matrice di copertura mostra le strutture senza esercizi (filtro «Solo lacune»).
- Gli schemi di movimento degli esercizi importati restano «non classificato» finché il proprietario non li indica.
