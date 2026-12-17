# Sprint 07 · THE BODY — sintesi

WORLD 01 dell'area `allenamento-fisico`, sviluppato sul ramo `claude/project-thread-vux9vd` (locale: `feature/world-body`) a partire dal checkpoint comune `31f3113`. Documenti: [ricerca](sprint-07-body-research.md), [architettura](sprint-07-body-architecture.md), [design](sprint-07-body-design.md), [fonti e licenze](sprint-07-body-content-sources.md), [import Notion](sprint-07-body-notion-import.md), [prestazioni](sprint-07-body-performance.md), [contratto parallelo](../sprint-07-parallel-contract.md).

## 1. Passi

| Passo | Contenuto | Commit |
|---|---|---|
| 07.0 | Contratto parallelo, registro dei mondi web/API, shell, proposte di mondo, permessi `body`/`health`/`academy`, migrazione `0021` | `31f3113`, `86e31bc` |
| 07.B.0–07.B.2 | Ricerca, catalogo (191 strutture, 51 movimenti, 102 esercizi), asset 3D/2D, schema `0022_world_body` (24 tabelle), API, JARVIS modalità B, import Notion | `035d699` |
| 07.B.3–07.B.4 | Interfaccia completa, correzioni emerse dalle prove nel browser, contratti in `world-body.d.ts`, percorso browser | `3c1b812`, `5b54714`, commit documentale |

## 2. Percorsi di accettazione

| Percorso | Cosa | Test API (`body.integration.test.ts`) | Browser (`body-world.mjs`) |
|---|---|---|---|
| A–C | Catalogo idempotente, anatomia, scheda struttura con due livelli, copertura | ✔ | Ricerca → scheda → «Approfondisci»; schema del ginocchio; copertura |
| D–F | Filtri dell'atlante, catalogo in sola lettura, esercizi personali modificabili, note private, varianti per nome | ✔ | Filtro → scheda con varianti e «Nessuna immagine» |
| G–I | Versioni immutabili, confronto, pianificazione da snapshot, evento nel calendario | ✔ | Nuova scheda → salva → avvia |
| J–M | Live Workout: una sola sessione in corso, pausa e ripresa, serie reali, sostituzione dal catalogo, storico non toccato dalle modifiche della scheda | ✔ | Mobile 390×844: serie, recupero, ricarica, conclusione, storico «24 kg» |
| N–Q | Infortuni con data parziale, eventi mai sovrascritti, percorsi manuali, restrizioni mostrate e non applicate, misure reali, diario | ✔ | Episodio a precisione mensile («maggio 2021») e misura |
| R | File locali con magic byte, categoria `health` per gli allegati clinici | ✔ | — |
| S | Import Notion sintetico: anteprima, link temporanei ignorati, idempotenza | ✔ | Anteprima e importazione con la fixture sintetica |
| T | JARVIS: lettura solo con permesso, salute separata, scrittura solo da proposta confermata con permesso ricontrollato | ✔ | — (coperto dal Proposal Engine e dai test API) |

## 3. Verifiche

- `pnpm lint`, `pnpm typecheck`: superati.
- `pnpm test`: API **194 superati + 1 saltato** (DPAPI, solo Windows), cioè i 184 di partenza più i 10 di THE BODY; web **97 superati**.
- `pnpm build`: superato. three.js resta solo nel chunk lazy `Body3D` ([prestazioni](sprint-07-body-performance.md)).
- Migrazioni su PostgreSQL 16 isolato: installazione da zero (23 migrazioni). Upgrade dal checkpoint `86e31bc` (0021, con un obiettivo esistente conservato), con riesecuzione stabile. Schema identico tra installazione da zero e upgrade (`pg_dump -s`).
- Browser (Chromium headless, SwiftShader): `body-world.mjs` superato due volte di seguito con WebGL e una volta con WebGL disattivato (atlante 2D). Le correzioni emerse dalle prove sono descritte in §5.
- Test delle date con `TZ=Europe/Rome`: le date di calendario restano `YYYY-MM-DD`.

Comando del percorso browser (PowerShell, API e web avviati su un database `audit*`):

```powershell
$env:THE_PLAN_TEST_DATABASE_URL = "postgresql://theplan:<password>@127.0.0.1:5433/audit_body"
node apps/web/test/browser/body-world.mjs
$env:THE_PLAN_BODY_NO_WEBGL = "1"; node apps/web/test/browser/body-world.mjs
```

## 4. Privacy e sicurezza

- Repository pubblico: nessun dato sanitario reale, referto, foto, URL firmato Notion, credenziale o contenuto personale. Le fixture e i dati delle prove sono sintetici e marcati come tali.
- La cronologia del ramo è stata controllata prima della pubblicazione (segreti, URL firmati, email, contenuti Notion).
- Database personale mai usato. Notion consultato solo in lettura e solo per la struttura. Nessuna chiamata AI reale (simulatore JARVIS), nessun servizio a pagamento, nessun asset acquistato.

## 5. Correzioni emerse dalle prove nel browser

1. Le date di calendario uscivano come timestamp e in un fuso non UTC potevano spostarsi di un giorno: ora sono testo `YYYY-MM-DD`, con un test dedicato.
2. Una selezione dall'elenco, dalla ricerca o da un link ora inquadra la struttura e gira la camera sul retro per i muscoli posteriori.
3. I gruppi senza mesh propria (es. quadricipite) evidenziano i figli e non risultano più «non presenti nel modello 3D».
4. Nelle modalità Allenamento, Recupero e Performance la selezione resta visibile.
5. Le varianti di un esercizio mostrano il nome italiano invece dell'identificativo.
6. Lo storico ha assi, unità, date e tooltip. Le settimane senza allenamenti sono mostrate come zero reale (nessuna sessione), non come dato mancante.
7. Il pulsante principale del portale («Riprendi») era illeggibile; le etichette dello schema del ginocchio si sovrapponevano.
8. L'anteprima dell'import mostra i nomi italiani dei muscoli e dichiara gli esercizi esclusi.

## 6. Eccezioni al contratto parallelo (dichiarate)

| File | Modifica | Motivo |
|---|---|---|
| `packages/contracts/worlds/world-registry.d.ts` | `WorldErrorBody.error` → `message` | Allinea il tipo a ciò che `worldRoute` invia davvero (`{ message, ...details }`). ACADEMY deve usare `message`. |
| `apps/api/src/mission/attachmentRoutes.ts` | `attachmentName` esportata | Riuso della validazione dei nomi file, nessun cambio di comportamento |
| `eslint.config.js` | Blocco per `tools/**/*.mjs` | Lint degli script offline della pipeline anatomica |
| `apps/web/package.json`, `pnpm-lock.yaml` | `three@0.187.0`, `@types/three@0.187.0` | Dipendenza prevista dal contratto |

## 7. Limiti noti

- Prove grafiche solo su SwiftShader, con mobile emulato: servono una prova su GPU reale e una su telefono fisico.
- Nel modello 3D mancano legamenti e menischi del ginocchio, legamenti della caviglia, pavimento pelvico e alcuni capi muscolari (schema o testo al loro posto).
- Nessuna immagine degli esercizi nel catalogo, per scelta.
- Collegamento a un'attività (`task_id`) disponibile solo via API; dall'interfaccia si collega un obiettivo dell'area.
- L'importazione reale dal Notion del proprietario richiede la sua autorizzazione separata.
- L'avviso Vite sul bundle iniziale `index` è preesistente.

## 8. Testo preparato per `AI_CONTEXT.md` e `docs/STATUS.md`

Da consolidare una sola volta dal responsabile dell'integrazione (§5 del contratto), dopo il merge su `dev`.

**`docs/STATUS.md`**, nuova sezione in cima:

> ## Sprint 07 · THE BODY (WORLD 01)
>
> Mondo dell'area Allenamento Fisico: anatomia 3D e 2D (BodyParts3D, CC BY-SA 2.1 JP) con 191 strutture e ginocchio approfondito; atlante di 102 esercizi originali con copertura; Workout Architect con versioni immutabili e pianificazione nel Temporal Command; Live Workout mobile persistente; infortuni e recupero senza diagnosi né automatismi; storico reale, stimato e mancante; JARVIS modalità B con proposte confermate; import da esportazione Notion. Migrazione `0022_world_body`. API 194 + 1 saltato, web 97, percorso browser con e senza WebGL. [Sintesi e limiti](sprint-07-body-summary.md).

**`AI_CONTEXT.md`**:

- in testa, «Lavoro successivo»: *Sprint 07 · THE BODY consegnato (WORLD 01, migrazione `0022`); THE ACADEMY parte dal checkpoint comune `31f3113` secondo il contratto parallelo.*
- sezione 6, al posto della frase sullo Sprint 07: *I mondi specialistici si registrano con manifest (web) e moduli `/world/<id>` (API) senza toccare `App.tsx` ([contratto](../sprint-07-parallel-contract.md)). THE BODY (`#/mondo/body`) è il primo: catalogo anatomico ed esercizi nel codice, sincronizzati in PostgreSQL; schede versionate; sessioni con snapshot; dati di salute con categoria `health` e permessi propri; nessuna diagnosi, prescrizione o avanzamento automatico.*
