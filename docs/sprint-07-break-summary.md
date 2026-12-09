# Sprint 07.D · THE BREAK — consegna locale

**Esito:** READY WITH NON-BLOCKING LIMITATIONS. Il checkpoint dichiarato e la base verificata coincidono in `105616b506f750d16ea5b07f860403315f79e994` (`dev` e `origin/dev`, `AI_CONTEXT.md` v1.4.0). Il branch di consegna è `feature/world-break`, nel worktree `the-plan-break`. L’implementazione è in `9d63819`. Il commit `510cc64` corregge separatamente una fixture di test di Academy su Windows.

## Integrazione finale dello Sprint 07

Il checkpoint sopra descrive il ramo specialistico prima dell’allineamento. Il 9 dicembre 2026 il ramo è stato sincronizzato con `origin/dev` a `12663f9`, contenente anche THE CYPHER, THE MIND e INFRA-01. La migrazione finale proposta è `0028_world_break`. Il registro include sei mondi. THE CYPHER può scegliere una versione musicale di BREAK e usa il suo file audio solo quando esiste davvero. Il metronomo locale resta disponibile. La PR è destinata a `dev` e richiede un merge distinto da parte del proprietario.

La verifica della nuova migrazione su PostgreSQL 18.3 isolato (UTF-8) ha coperto installazione completa (`A`: 29 migrazioni), riesecuzione idempotente (`F`) e upgrade da `0003`, `0008`, `0009`, `0013`, `0018`, `0019`, `0022`, `0025`, `0026` e `0027` fino a `0028` (`verify:migrations`, 13 percorsi `A`–`M`), con schema finale equivalente e dati sintetici conservati. Il quality gate `pnpm check:infra` passa integralmente (`23/23` API + `7/7` web, incluso il test di resilienza 503 su tutti e sei i mondi). La fixture di integrazione Briefcase elimina ora i record economici e le entità collegate usando gli identificativi della prova: sullo stesso database audit UTF-8 i tre test economici passano `3/3` sia nell’ordine sfavorevole (`briefcase → briefcase-finance → economic`) sia nell’ordine inverso. La regressione completa passa integralmente: `pnpm install --frozen-lockfile --offline`, `pnpm lint`, `pnpm typecheck`, `pnpm build`, suite web `175/175` (22 file) e suite API `258/258` (49 file, 0 saltati su Windows incluso DPAPI). Il workflow CI (`.github/workflows/ci.yml`) è stato aggiornato con `THE_PLAN_BREAK_TEST_DATABASE_URL`, `THE_PLAN_CYPHER_TEST_DATABASE_URL` e `THE_PLAN_MIND_TEST_DATABASE_URL` per garantire l’esecuzione automatica di tutte le suite dei sei mondi su GitHub Actions. Il bundle iniziale misurato cresce da 570.520 a 571.170 byte (`571.17 kB`, `179.66 kB` gzip) rispetto alla build di `origin/dev` a `12663f9`, cioè `+650 byte`. Il chunk BREAK misura `63.40 kB`, il laboratorio `75.10 kB` e il selettore beat `1.38 kB`, caricati su richiesta.

Il collaudo browser conclusivo su database audit isolato (Chrome headless CDP, 11 schermate sintetiche desktop `1440×900` e mobile `390×844`) ha verificato: giradischi, curriculum, Workshop e persistenza reale di pattern, progressioni, attività e WAV sintetico in THE BREAK; selezione del beat BREAK dentro THE CYPHER (`Flow`) con riproduzione reale del file WAV (`duration > 0`), salvataggio persistente del riferimento `break:<versionId>`, arresto/cleanup dell’audio e fallback onesto quando la versione non ha file audio; apertura consecutiva di tutti e sei i mondi nella stessa sessione (`BODY → ACADEMY → BRIEFCASE → BREAK → CYPHER → MIND`) senza errori in console, senza audio residui e con `0` overflow; isolamento privacy di THE MIND (modalità discreta e oscuramento delle voci private). Il collegamento facoltativo BREAK–MIND resta nel backlog per evitare dipendenze non essenziali.

Il file reale `THE_BREAK_v1.2.html` ha fornito l’intero catalogo originale. Il percorso mantiene 9 moduli, 24 settimane e 123 attività, oltre a 22 risorse, 15 album, 5 ascolti guidati, 8 periodi e 90 termini. Backup JSON e HTML con stato incorporato accettano anteprima, conferma e deduplicazione. Per le differenze viene conservato il record già salvato. [Inventario e importazione](sprint-07-break-legacy.md)

| Job | Risultato |
|---|---|
| 07.D.0, 0B, R01–R15 | Originale inventariato senza eseguire JavaScript, separazione fra catalogo e dati, importatore con overlay e fonti documentate. [Ricerca](sprint-07-break-research.md) |
| 07.D.1–D.5 | Giradischi con gesto, tastiera, ripresa e tracklist. Dashboard, percorso personalizzabile, timeline, collezione, analisi, ascolti e libreria. [Design](sprint-07-break-design.md) |
| 07.D.6–D.8I | Teoria, piano, enciclopedia e nove laboratori. Più note contemporanee, scale e accordi, ritmo e pattern, ear training, sampler, sintetizzatore, A/B ed FFT. Fallback senza MIDI. [Audio e MIDI](sprint-07-break-audio-engine.md) |
| 07.D.9–D.12 | Progetti canonici con versioni, audio e diario. Glossario originale e personale. JARVIS su permessi e conferma canonica. [Architettura](sprint-07-break-architecture.md) |
| 07.D.13 | Migrazioni, verifica musicale deterministica, API isolate, build, browser e screenshot. [Prestazioni](sprint-07-break-performance.md) |

Il layout e gli strumenti sono operativi. Gli esempi di produzione sono introduttivi e la notazione riguarda esercizi brevi. Il repitch del campionatore non separa tempo e altezza. L’analizzatore riporta picco, RMS e FFT del bus interno, senza stime LUFS o true peak. Le funzioni MIDI sono state collaudate attraverso il parser e il fallback, con prova su Akai MPK Mini Plus fisico ancora da svolgere. I percorsi Academy e Briefcase sono collegamenti ai moduli canonici, e le pubblicazioni o licenze dei campioni restano esterne.

I test browser usano segnali sintetici e scrivono soltanto dopo aver verificato ambiente e nome del database. Dispongono di schermate desktop e mobile emulato in `.local/sprint-07-break/`. Il collaudo di THE BREAK non ha usato il database personale né account AI reali. Il ramo `feature/world-break` è destinato alla PR verso `dev` e resta non integrato su `dev` fino all’autorizzazione esplicita del proprietario.

## Strumenti e decisioni

- La ricerca R01–R15 usa fonti primarie per storia e cultura hip-hop, acustica e teoria, DSP, MIDI, hardware, FL Studio e accessibilità. Le schede di teoria, plugin e hardware riportano esercizi e rimandi ai laboratori. [Fonti e decisioni](sprint-07-break-research.md)
- Notion MCP è servito alla lettura della guida e del contesto condiviso. ImageGen, con la relativa skill, ha prodotto gli asset del giradischi. Gli agenti hanno contribuito al recupero legacy, alla ricerca e ai componenti audio e visuali. Il collaudo ha usato Chromium, Web Audio e PostgreSQL isolato. Il lab MIDI è stato verificato con i test del parser e il fallback da tastiera. La prova fisica con Akai MPK Mini Plus resta aperta.
- Il disco ruota via CSS su una base raster originale. La soluzione a vista fissa conserva i dettagli del giradischi e il gesto dell’originale, come documentato nel confronto con una resa 3D. Vite carica il mondo e il laboratorio con due ingressi separati. Il motore usa Web Audio nativo. Il progetto riusa PostgreSQL, Drizzle, i progetti canonici e la conferma JARVIS esistente. [Design](sprint-07-break-design.md) · [Audio](sprint-07-break-audio-engine.md) · [Architettura](sprint-07-break-architecture.md)
- I commit contengono i due WebP originali, catalogo, sorgenti e test con dati sintetici. Le risorse musicali di terzi sono citate come riferimenti. Il controllo dei file e delle aggiunte Git non ha rilevato credenziali, percorsi del profilo o file audio personali. [Materiale originale](sprint-07-break-legacy.md) · [Asset](sprint-07-break-design.md)

## Avvio in un ambiente isolato

Da questo worktree in PowerShell, con Node 24, pnpm 11.25 e Docker Desktop. Scegli una password per il solo container di collaudo (riusa la stessa se il volume esiste già).

```powershell
$env:POSTGRES_DB = "audit_break"
$env:POSTGRES_PORT = "55675"
$env:POSTGRES_PASSWORD = "<password-di-collaudo>"
$env:DATABASE_URL = "postgresql://theplan:$([Uri]::EscapeDataString($env:POSTGRES_PASSWORD))@127.0.0.1:55675/audit_break"
$env:API_PORT = "3032"
$env:WEB_PORT = "5202"
$env:PLAN_ATTACHMENT_DIR = Join-Path (Get-Location) ".local/attachments-break"
pnpm install --frozen-lockfile
docker compose -p the-plan-break-audit -f infra/compose.yaml up --detach --wait db
pnpm db:migrate
pnpm dev
```

Apri `http://127.0.0.1:5202/#/mondo/break`. Per ripetere il browser test nello stesso ambiente, valorizza `THE_PLAN_TEST_URL=http://127.0.0.1:5202/` e `THE_PLAN_TEST_DATABASE_URL` con l’URL del database audit ed esegui `node apps/web/test/browser/break-world.mjs`.

## Integrazione e aggiornamento di AI_CONTEXT.md

Alla revisione della PR controllare journal e snapshot Drizzle e applicare `0028_world_break.sql` soltanto dopo le migrazioni canoniche `0026_world_cypher` e `0027_world_mind`. Dopo il merge, aggiornare i riferimenti allo SHA canonico in `AI_CONTEXT.md` e `docs/STATUS.md` e verificare la readiness dell’ambiente di destinazione prima di qualsiasi migrazione dei dati personali.

Testo predisposto per `AI_CONTEXT.md` e `docs/STATUS.md`:

> THE BREAK è il quarto Personal World. Il catalogo originale preserva 24 settimane e 123 attività. L’import legacy passa da anteprima, conferma e deduplicazione. Il giradischi e i laboratori Web Audio sono caricati su richiesta. Workshop usa i progetti canonici dell’area musica. JARVIS usa `break.curriculum`, `break.practice` e `proposals.break` e ricontrolla i permessi prima di applicare una proposta. La migrazione aggiunge `break_items`, `break_revisions` e `break_audio_files`. I collaudi usano dati sintetici e PostgreSQL isolato. Il supporto MIDI ha un fallback da tastiera. Il collaudo su dispositivo fisico è in sospeso.

## Verifiche osservate

- Typecheck dei tre package, ESLint e build web/API superati. 113 test web superati, inclusi frequenze, grafia, note-off MIDI, swing, transienti e generazione ripetibile degli esercizi.
- Regressione API sul database audit isolato: 230 verifiche superate e un errore iniziale nel percorso della fixture di Academy su Windows. Dopo la correzione del solo test, ripetizione mirata di Academy e Break: 17 su 17. Nelle prove mirate di THE BREAK sono passati tutti i 7 test per legacy, concorrenza, audio e JARVIS.
- PostgreSQL 17: aggiornamento dalla `0025` e installazione pulita con 27 migrazioni totali. Schemi applicativi identici al confronto.
- Chrome: dal Living Universe al giradischi, rotazione, tastiera, mobile touch emulato e movimento ridotto. Progressi della settimana e progetto canonico persistenti, diario ricercabile, più note al piano e rilascio, metronomo e stop generale, pattern e progressione dopo reload, tono WAV sintetico nel campionatore, effetti A/B, analizzatore e tastiera del fallback MIDI.
- Esclusi dalle prove automatiche complete: controller fisico, sessioni lunghe e latenza hardware, compatibilità estesa fra browser e codec, roundtrip browser di tutte le combinazioni di import, esercizio, preset e versioni audio. I controlli delle conferme e dei permessi JARVIS usano il simulatore.
