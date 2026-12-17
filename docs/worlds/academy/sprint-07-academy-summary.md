# Sprint 07 · THE ACADEMY — sintesi

WORLD 02 dell'area `universita`, il Libro della Conoscenza. Sviluppato da Claude come unico sviluppatore (lo sviluppo parallelo con Codex è stato sospeso dal proprietario) sul ramo `claude/project-thread-4wevh7`. Documenti: [ricerca](sprint-07-academy-research.md), [architettura](sprint-07-academy-architecture.md), [design](sprint-07-academy-design.md), [motore di apprendimento](sprint-07-academy-learning-engine.md), [fonti e licenze](sprint-07-academy-content-sources.md), [import](sprint-07-academy-import.md), [prestazioni](sprint-07-academy-performance.md).

## 1. Base e passi

- **Base**: punta della PR #2 di THE BODY (`726fb84`), per riusare le fondamenta comuni 07.0 (registro dei mondi, shell, permessi `academy`, proposte di mondo) senza duplicarle. La PR #2 è stata poi unita in `dev` con il merge `3a9b99e`, che ha lo stesso albero di `726fb84`: il ramo si applica a `dev` senza conflitti né riscritture. Migrazione `0023` in sequenza dopo la `0022` di THE BODY.
- Il vecchio nome indicativo `feature/world-academy` non è stato creato: l'ambiente remoto impone il ramo di sessione.

| Passo | Contenuto | Commit |
|---|---|---|
| 07.A.0 | Ricerca e blueprint | documenti |
| 07.A.1–07.A.8B | Modello dati `0023_world_academy` (32 tabelle), servizi, 104 rotte, JARVIS Tutor modalità B, import, test API | `bf0d927` |
| 07.A.1–07.A.8 (web) | Il libro (copertina, sfoglio, segnalibri), pagine fisse, capitoli e moduli, editor a blocchi, Study Mode, Live Study, pratica, percorso browser | `0f8baa2`, `9ea7a48` |
| 07.A.9 | Prestazioni (una grammatica di codice per chunk), correzione della descrizione dello strumento JARVIS, documentazione | `9fc02a2`, `4db8d6e` e il commit documentale |

### File fuori dal mondo

- `apps/api/src/worlds/csv.ts` (nuovo): il parser CSV RFC 4180 di THE BODY spostato qui e condiviso; `body/notion.ts` lo importa e lo riesporta, quindi il comportamento di THE BODY non cambia (i suoi test e il suo percorso browser sono verdi).
- `apps/web/package.json` e `pnpm-lock.yaml`: `katex` e `highlight.js` ([fonti e licenze](sprint-07-academy-content-sources.md)).
- `apps/api/src/worlds/academy/index.ts`: il segnaposto del 07.0 ora registra rotte e strumenti di THE ACADEMY.
- Nessuna modifica a registro dei mondi, shell, motori canonici, migrazioni precedenti o configurazione.

## 2. Percorsi di accettazione

| Percorso | Cosa | Test API (`academy.integration.test.ts`) | Browser (`academy-world.mjs`) |
|---|---|---|---|
| A–B | Mondo registrato, frontespizio e profilo | ✔ | Copertina → apertura → frontespizio |
| C–E | Capitoli di ogni tipo con il solo nome, segnalibro realistico, moduli configurabili | ✔ | Indice → capitolo, nastro nella piega, etichette accessibili |
| F–G | Gerarchia sugli argomenti canonici, cicli impediti, stati dichiarati | ✔ | — |
| H | Programma ufficiale separato dal personale, versioni, mappatura, copertura | ✔ | — |
| I–K | Pagine con tutti i blocchi, salvataggi vecchi rifiutati, link non sicuri rifiutati, revisioni, ricerca | ✔ | Pagina con formule e figura; editor: salvataggio confermato dal server, Ctrl+Z / Ctrl+Shift+Z, bozza recuperata; codice evidenziato; ricerca |
| L | PDF locali, una risorsa per più argomenti senza duplicati, servizio inline sicuro | ✔ | — |
| M | Orario come eventi canonici, eccezioni, cambio futuro che conserva lo storico | ✔ | — |
| N–P | Appelli con date incerte, propedeuticità, missione di preparazione, carriera con criteri espliciti | ✔ | — |
| Q | Live Study con timer del server che sopravvive alla ricarica, pianificato e svolto | ✔ | Sessione avviata, ricarica, pausa, conclusione |
| R–S | Tentativi immutabili, correzione solo oggettiva, Error Journal | ✔ | Esercizio: risposta «3» → «Corretto» |
| T | Flashcard con la regola Leitner documentata, ogni ripasso registrato | ✔ | Ripasso: spazio, poi 3 |
| U | Exam Lab: provenienza, soluzioni nascoste durante la prova, correzione deterministica solo se oggettiva | ✔ | — |
| V–W | Planner e panoramiche senza punteggi | ✔ | — |
| X | Import Notion sintetico: anteprima, nessun duplicato, cosa non si importa | ✔ | — |
| Y | Archivio, ripristino, cancellazione solo con conferma esplicita | ✔ | — |
| Z | JARVIS: lettura solo con permesso, soluzioni nascoste, scrittura solo da proposta confermata | ✔ | — (Proposal Engine e test API) |
| Modalità | Study Mode espanso e ritorno, telefono (pagina singola), movimento ridotto (nessuna foglia), versione leggera persistente | — | ✔ |

Più 7 test unitari API (`academy.test.ts`) e 11 test unitari web (`academy.test.ts`: sintassi inline e sicurezza, storia dell'editor, geometria del libro, date).

## 3. Verifiche

- `pnpm lint`, `pnpm typecheck`: superati.
- `pnpm test`: API **217 superati + 1 saltato** (DPAPI, solo Windows), cioè i 194 di partenza più i 23 di THE ACADEMY; web **108 superati** (97 + 11).
- `pnpm build`: superato. Bundle e misure in [prestazioni](sprint-07-academy-performance.md).
- Migrazioni su PostgreSQL 16 isolato: installazione da zero (24 migrazioni); upgrade da un database alla `0022` con un argomento preesistente dell'area Università, conservato; seconda esecuzione senza effetti; schema identico tra installazione da zero e upgrade (`pg_dump -s`, a parte i token casuali di `\restrict`).
- Browser (Chromium headless, SwiftShader): `academy-world.mjs` superato; `body-world.mjs` di THE BODY ripetuto sullo stesso build e superato (3D).

Comando del percorso browser (PowerShell, API e web avviati su un database `audit*`):

```powershell
$env:THE_PLAN_TEST_DATABASE_URL = "postgresql://theplan:<password>@127.0.0.1:5433/audit_academy"
node apps/web/test/browser/academy-world.mjs
```

## 4. Privacy e sicurezza

- Repository pubblico: nessun dato accademico reale, matricola, documento personale, contenuto Notion, URL firmato, credenziale o token. Il libro delle prove («Studente di prova», «Università sintetica») e la fixture Notion sono sintetici e dichiarati.
- I documenti di ateneo consultati in ricerca non sono nominati, per non ricondurre il repository al percorso di studi del proprietario.
- Database personale mai usato. Notion non interrogato. Nessuna chiamata AI reale (simulatore di JARVIS), nessun servizio a pagamento, nessun asset acquistato.
- Le diff del ramo sono state controllate (nomi, email, matricole, token, URL firmati, domini esterni) prima del rapporto.

## 5. Correzioni emerse dalle prove nel browser

1. Lo sfoglio da tastiera non mostrava la foglia: l'app ridisegnava la pagina sull'evento `hashchange` prima della fotografia. Ora la fotografia avviene su `popstate`, che arriva prima.
2. Il testo della copertina toccava gli ornamenti: titolo in un riquadro fisso, ornamento inferiore spostato.
3. Il reset CSS dell'app toglieva numeri e punti agli elenchi delle pagine: ripristinati.
4. I controlli nativi erano scuri sulla carta: `color-scheme: light` nel libro.
5. Il segnalibro del capitolo aperto compariva due volte: ora è solo il nastro nella piega.
6. Nel telefono il nastro della piega cadeva in mezzo alla pagina: nascosto in pagina singola.
7. Le formule `$…$` restavano testo grezzo nell'elenco delle domande e nelle flashcard: ora passano dal rendering inline.
8. `<details>` e `<form>` dentro un `<p>` negli appelli (avviso di React): sostituiti con un `div`.
9. Editor troppo largo con blocchi di codice lunghi: griglia `minmax(0, 1fr)`.
10. Il primo blocco di codice scaricava tutte le grammatiche di highlight.js: ora solo quella del linguaggio usato.
11. La descrizione dello strumento `proposals.academy` indicava a JARVIS una chiave di risposta `{kind, values}` che il servizio non accetta: allineata a `{type, value, tolerance}`, con un test che applica una proposta scritta esattamente così.

## 6. Limiti non bloccanti

- Misure su SwiftShader: fluidità di apertura e sfoglio da verificare su GPU reale e su un telefono.
- Argomenti e risorse dell'area Università creati prima di THE ACADEMY restano nella pagina dell'area: il libro non li adotta da solo in un capitolo.
- L'editor è a blocchi con sintassi inline, non un editor WYSIWYG ricco: niente collaborazione in tempo reale, niente disegno a mano, niente OCR.
- I PDF si leggono con il visualizzatore del browser; non c'è annotazione dentro il PDF.
- Notifiche di ripasso e promemoria delle sessioni non sono state aggiunte: restano quelle del calendario canonico.
- Import reale nel database personale non eseguito: richiede l'autorizzazione separata del proprietario.

## 7. Prossimi passi

1. Revisione delle schermate con il proprietario e scelte di gusto (materiali, palette, tipografia installata su Windows).
2. Push del ramo e PR verso `dev`, su autorizzazione.
3. Percorso browser e misure su Windows con Chrome e GPU reale.
