# Sprint 07.E · THE CYPHER — consegna e passaggio di consegne

**Esito:** completato con limiti dichiarati; integrato su `dev` con la PR #4 dopo autorizzazione esplicita.
**Data di verifica:** 8 dicembre 2026
**Base:** `105616b` (`origin/dev`, «Integrate The Briefcase with the first three Personal Worlds»), che contiene THE BODY (PR #2), THE ACADEMY (PR #3, `693fc2d`) e THE BRIEFCASE.
**Branch:** `claude/project-thread-6bvs5r` (vincolo della sessione cloud; `feature/world-cypher` creato localmente come equivalente). Nessun push, nessun merge, `main` e il ramo di THE BREAK non toccati.

## Job e prove

| Job | Risultato | Prova |
|---|---|---|
| 07.E.0 · Ricerca R01–R13 | lessici e licenze, fonetica computazionale, rimari, metrica, rap e flow, freestyle, audio nel browser, riferimenti visivi | [ricerca](sprint-07-cypher-research.md), [fonti](sprint-07-cypher-content-sources.md) |
| 07.E.1 · Portale | microfono e taccuino SVG originali, nove moduli, ricerca, ripresa, versione leggera | browser, tastiera, telefono emulato |
| 07.E.2 · Panoramica | testi, conteggi, progetti, sessioni, calendario, diario, accessi rapidi; pannelli personalizzabili; nessun punteggio | browser |
| 07.E.3 · The Pen | quattro modalità, sezioni, salvataggio automatico, conflitti, versioni con confronto e ripristino, Idea Bank, importazione | [scrittura](sprint-07-cypher-writing-engine.md), test API e browser |
| 07.E.3B · Analisi | sillabe linguistiche/metriche/interpretate, accenti, famiglie di rima, schema, multisillabiche, ipotesi retoriche, correzioni | [linguistica](sprint-07-cypher-linguistics.md), [rime](sprint-07-cypher-rhyme-engine.md), `lang.test.ts` |
| 07.E.4 · Lexicon | dizionario personale versionato, Rhyme Explorer, esplorazione per significato, raccolte, flashcard in THE ACADEMY | browser, test API |
| 07.E.5 · Rhetoric | 47 tecniche, esercizi aperti con tentativi e autovalutazione, appunti, percorso | browser |
| 07.E.6 · Flow | griglia, distribuzione delle sillabe, accenti e pause, variazioni, metronomo tramite `BeatSource` | [flow](sprint-07-cypher-flow.md) |
| 07.E.7 · Freestyle | dieci modalità, generatore con seme, timer, metronomo, note, pianificazione nel calendario | browser |
| 07.E.8 · Archives | atlante, opere, analisi con misure del motore, confronto, biblioteca dell'area Rap | browser |
| 07.E.9 · Mic | consenso esplicito, registrazione, misure verificabili, take, eliminazione in due tempi | [audio](sprint-07-cypher-audio.md), browser con microfono finto |
| 07.E.10 · Artist | identità versionata, progetti canonici con profilo, testi, take ed economia in sola lettura, portfolio privato | browser |
| 07.E.11 · Journal | diario cercabile, collegato ai testi | browser |
| 07.E.12 · Percorso | 12 tappe non vincolanti, stato scelto dall'utente | browser, API |
| 07.E.13 · JARVIS | mentore in lettura + proposte confermate (idea, ipotesi di figura, missione); simulatore | test API |
| 07.E.14 · Integrazioni | progetti, risorse, calendario, missioni, Academy, economia, allegati | [architettura](sprint-07-cypher-architecture.md) |
| 07.E.15 · Test | vedi sotto | — |

## Verifiche (container cloud, Node 22, PostgreSQL 16 isolato)

- `pnpm lint`: pulito. `pnpm typecheck`: pulito (contracts, api, web).
- Web: 161 test passati (19 file), incluso `lang.test.ts`.
- API: 228 test passati, 1 saltato (41 file), sul database usa e getta `audit`; `cypher.integration.test.ts` copre testi, versioni e conflitti, schede, idee, flow, sessioni, take binarie, import idempotente, JARVIS e permessi.
- Migrazioni: da zero fino a `0026` e risalita da `0025` con dati sintetici.
- Build: bundle principale +0,7 kB; [prestazioni](sprint-07-cypher-performance.md).
- Browser (`apps/web/test/browser/cypher-world.mjs`, Playwright, Chromium headless con microfono finto): tutti i moduli, registrazione e salvataggio di una take, importazione con riconoscimento dei duplicati, tastiera, telefono emulato senza scorrimento orizzontale, **zero errori in console**. Schermate con soli dati sintetici.

## Limiti

- Accenti e sillabe sono stime dichiarate (≈) dove l'ortografia non basta; apertura di e/o e omografi richiedono la correzione dell'artista.
- Corpus di base originale e limitato (circa 920 parole distinte): non è un rimario completo; il Lessico personale lo estende.
- Nessuna prova con microfono reale, Safari o Firefox, dispositivi mobili reali o GPU reale.
- Il test browser richiede Playwright nell'ambiente (non aggiunto alle dipendenze del repository); gli altri mondi usano `chrome-harness.mjs`.
- Collegamento ai beat di THE BREAK non disponibile: metronomo locale e riferimento testuale.
- Nessuna importazione da Notion o dal database personale: richiede autorizzazione separata.

## Avvio isolato

```powershell
$env:DATABASE_URL = "postgresql://theplan:<password-di-collaudo>@127.0.0.1:55673/audit_cypher"
$env:API_PORT = "3041"
$env:WEB_PORT = "5211"
$env:PLAN_ATTACHMENT_DIR = Join-Path (Get-Location) ".local/attachments-cypher"
pnpm db:migrate
pnpm dev
```

Aprire `http://127.0.0.1:5211/#/mondo/cypher`. Test browser: `$env:THE_PLAN_TEST_URL="http://127.0.0.1:5211"; node apps/web/test/browser/cypher-world.mjs`. Suite API: `THE_PLAN_TEST_DATABASE_URL` e varianti puntate su un database `audit`, `THE_PLAN_CYPHER_TEST_DATABASE_URL` su `audit_cypher`.

## Aggiornamenti preparati per il responsabile dell'integrazione

**`AI_CONTEXT.md` · stato corrente:** «THE CYPHER (Sprint 07.E, mondo 05) è pronto sul ramo `claude/project-thread-6bvs5r`: migrazione `0026_world_cypher`, permessi `read/share/propose.cypher`, motore linguistico deterministico nel browser, audio solo locale con consenso esplicito. Da integrare dopo o prima di THE BREAK secondo il contratto 1.3.0.»

**`docs/STATUS.md`:** aggiungere la riga «07.E THE CYPHER — completato su ramo, in attesa di integrazione; lint, typecheck, test (web 161, API 228), build e browser verificati; limiti in sprint-07-cypher-summary.md».
