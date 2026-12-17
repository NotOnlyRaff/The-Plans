# Sprint 07 · THE BODY — ricerca

Ricerca svolta il 7 dicembre 2026 su fonti pubbliche, senza trasmettere dati personali, sanitari o biografici a servizi esterni. Le decisioni che ne derivano sono in [architettura](sprint-07-body-architecture.md) e [fonti dei contenuti](sprint-07-body-content-sources.md).

## 1. Modello anatomico 3D

| Opzione | Licenza | Copertura | Esito |
|---|---|---|---|
| **BodyParts3D 3.0** (DBCLS) | CC BY-SA 2.1 JP | Muscoli, tendoni principali, scheletro; mesh separate per struttura con identificativo FMA | **Scelto** |
| Z-Anatomy | CC BY-SA 4.0 | Molto ampia, ma derivata da BodyParts3D e distribuita come scena Blender; conversione pesante | Scartato per peso e conversione |
| Open3DModel / modelli commerciali (TurboSquid, Sketchfab Store) | Proprietaria o a pagamento | Buona | Esclusi: nessun acquisto di asset |
| Figure stilizzate (stick figure) | — | Nessuna anatomia | Esclusa per specifica |

Limiti noti di BodyParts3D, dichiarati nell'interfaccia:

- legamenti crociati, collaterali e menischi del ginocchio, legamenti della caviglia e pavimento pelvico **non hanno mesh**: THE BODY li mostra in uno **schema illustrativo originale** (ginocchio) o come testo, con la dicitura «non presente nel modello 3D»;
- il dataset ha mesh solo per alcune porzioni di capo muscolare: i capi senza mesh restano nella tassonomia e vengono evidenziati attraverso il gruppo.

Il lato sinistro non viene salvato: le mesh del lato destro sono specchiate in esecuzione (gruppo con `scale.x = -1`). Il file pesa così 1,46 MB invece di circa 2,6 MB.

## 2. Atlante 2D di ripiego

Requisito: funzionare senza WebGL, in modalità Eco e su dispositivi deboli, con la stessa tassonomia del 3D. Scelta: proiezione ortografica anteriore e posteriore dello stesso modello, con ID pass (ogni struttura un colore) e contorni vettorializzati con marching squares e Ramer–Douglas–Peucker (`tools/anatomy`). Risultato: un file JSON di 146 kB con 275 regioni anteriori e 208 posteriori. Non si disegnano sagome inventate e la corrispondenza con il 3D è esatta, perché le geometrie sono le stesse.

## 3. Tassonomia e nomenclatura

- Terminologia Anatomica 2 (FIPAT) per i nomi latini e inglesi; nomi italiani d'uso corrente.
- OpenStax *Anatomy and Physiology 2e* (CC BY 4.0) come riferimento per origini, inserzioni, azioni e innervazioni. I testi sono **riscritti in italiano**, senza copiare frasi.
- Profondità maggiore sull'arto inferiore (88 voci tra anca, coscia, ginocchio, gamba, caviglia e piede), come richiesto: LCA, LCP, LCM, LCL, menisco mediale e laterale, rotula, tendine rotuleo e quadricipitale, cartilagine articolare.

## 4. Riabilitazione: solo contesto educativo

Fonti consultate per i testi «Approfondisci» delle strutture del ginocchio:

- Aspetar clinical practice guideline on rehabilitation after ACL reconstruction (BJSM 2023);
- EU-US Meniscus Rehabilitation 2024 Consensus (KSSTA 2025).

Le fonti servono a scrivere frasi prudenti («dipende da chi ti segue», «i criteri li stabilisce il professionista»). Nessuna fase, criterio o protocollo viene applicato automaticamente: THE BODY non fa diagnosi, non prescrive, non fa avanzare le fasi e non decide il ritorno allo sport.

## 5. Esportazione Notion

L'esportazione «Markdown e CSV» di Notion produce una cartella con un CSV per database, una pagina Markdown per riga e una sottocartella di allegati. Gli allegati ospitati da Notion compaiono come URL firmati S3 che **scadono dopo pochi minuti**. Per questo l'importatore conta questi link ma non li salva mai, e importa le immagini solo se il file è presente nella cartella. La struttura reale del database del proprietario è stata consultata **solo in lettura** tramite il connettore Notion, e solo per mappare i nomi delle colonne. Nessun contenuto è stato copiato nel repository: le fixture di test sono sintetiche (`apps/api/test/fixtures/notion-export-synthetic`).

## 6. Rendering e prestazioni

- three.js 0.187 (MIT), con caricamento on demand: il motore sta in un chunk lazy che si carica solo quando si apre l'Anatomy Explorer in modalità 3D.
- GLB con `EXT_meshopt_compression` e quantizzazione (decoder meshopt incluso in three, nessun WASM esterno).
- Rendering solo su richiesta (nessun ciclo idle), `powerPreference: "low-power"`, pixel ratio limitato a 1,75, rilascio completo della GPU (`dispose` e `forceContextLoss`) quando si esce.
