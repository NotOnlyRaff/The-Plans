# Sprint 07.D · THE BREAK — consegna locale

**Base:** `105616b506f750d16ea5b07f860403315f79e994`. **Branch:** `feature/world-break`. Primo checkpoint implementato e collaudato con limitazioni dichiarate.

Il file reale `THE_BREAK_v1.2.html` ha fornito l’intero catalogo originale. Il percorso mantiene 9 moduli, 24 settimane e 123 attività, oltre a 22 risorse, 15 album, 5 ascolti guidati, 8 periodi e 90 termini. Backup JSON e HTML con stato incorporato accettano anteprima, conferma e deduplicazione. Per le differenze viene conservato il record già salvato. [Inventario e importazione](sprint-07-break-legacy.md)

| Job | Risultato |
|---|---|
| 07.D.0, 0B, R01–R15 | Originale inventariato senza eseguire JavaScript, separazione fra catalogo e dati, importatore con overlay e fonti documentate. [Ricerca](sprint-07-break-research.md) |
| 07.D.1–D.5 | Giradischi con gesto, tastiera, ripresa e tracklist. Dashboard, percorso personalizzabile, timeline, collezione, analisi, ascolti e libreria. [Design](sprint-07-break-design.md) |
| 07.D.6–D.8I | Teoria, piano, enciclopedia e nove laboratori. Più note contemporanee, scale e accordi, ritmo e pattern, ear training, sampler, sintetizzatore, A/B ed FFT. Fallback senza MIDI. [Audio e MIDI](sprint-07-break-audio-engine.md) |
| 07.D.9–D.12 | Progetti canonici con versioni, audio e diario. Glossario originale e personale. JARVIS su permessi e conferma canonica. [Architettura](sprint-07-break-architecture.md) |
| 07.D.13 | Migrazioni, verifica musicale deterministica, API isolate, build, browser e screenshot. [Prestazioni](sprint-07-break-performance.md) |

Il layout e gli strumenti sono operativi. Gli esempi di produzione sono introduttivi e la notazione riguarda esercizi brevi. Il repitch del campionatore non separa tempo e altezza. L’analizzatore riporta picco, RMS e FFT del bus interno, senza stime LUFS o true peak. Le funzioni MIDI sono state collaudate attraverso il parser e il fallback, con prova su Akai MPK Mini Plus fisico ancora da svolgere. I percorsi Academy e Briefcase sono collegamenti ai moduli canonici, e le pubblicazioni o licenze dei campioni restano esterne.

I test browser usano segnali sintetici e scrivono soltanto dopo aver verificato ambiente e nome del database. Dispongono di schermate desktop e mobile emulato in `.local/sprint-07-break/`. Il collaudo di THE BREAK non ha usato il database personale né account AI reali. Il ramo non è pubblicato o integrato su `dev`.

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

## Passaggio di consegne per il contesto canonico

Dopo l’integrazione, registrare in `AI_CONTEXT.md` e `docs/STATUS.md` il quarto mondo, l’importazione esplicita, il caricamento differito dei laboratori, la prova con sintetici e le chiavi JARVIS. Aggiornare il numero di migrazione solo quando il journal comune è verificato.

## Verifiche osservate

- Typecheck dei tre package, ESLint e build web/API superati. 113 test web superati, inclusi frequenze, grafia, note-off MIDI, swing, transienti e generazione ripetibile degli esercizi.
- Regressione API sul database audit isolato: 230 verifiche superate e un errore iniziale nel percorso della fixture di Academy su Windows. Dopo la correzione del solo test, ripetizione mirata di Academy e Break: 17 su 17. Nelle prove mirate di THE BREAK sono passati tutti i 7 test per legacy, concorrenza, audio e JARVIS.
- PostgreSQL 17: aggiornamento dalla `0025` e installazione pulita con 27 migrazioni totali. Schemi applicativi identici al confronto.
- Chrome: dal Living Universe al giradischi, rotazione, tastiera, mobile touch emulato e movimento ridotto. Progressi della settimana e progetto canonico persistenti, diario ricercabile, più note al piano e rilascio, metronomo e stop generale, pattern e progressione dopo reload, tono WAV sintetico nel campionatore, effetti A/B, analizzatore e tastiera del fallback MIDI.
- Esclusi dalle prove automatiche complete: controller fisico, sessioni lunghe e latenza hardware, compatibilità estesa fra browser e codec, roundtrip browser di tutte le combinazioni di import, esercizio, preset e versioni audio. I controlli delle conferme e dei permessi JARVIS usano il simulatore.
