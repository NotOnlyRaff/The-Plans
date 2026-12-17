# Sprint 07.E · THE CYPHER — architettura

## Confini

- **Web** `apps/web/src/worlds/cypher/`: manifesto scoperto dal registro (`manifest.ts`), portale leggero e un chunk per modulo (`pen`, `lexicon`, `rhetoric`, `flow`, `freestyle`, `archives`, `mic`, `artist`, `journal`). Il motore linguistico (`lang/`) e il corpus sono chunk separati, caricati solo da Analysis, Lexicon, Freestyle, Flow e Archives.
- **API** `apps/api/src/worlds/cypher/`, registrata in `worlds/registry.ts` con prefisso `/world/cypher` e la route binaria `/world/cypher/takes`. Letture sul pool, ogni scrittura in `worldTransaction`.
- **Contratti** `packages/contracts/worlds/world-cypher.d.ts`; `WorldId` e le chiavi permesso aggiungono `cypher`.

## Persistenza (migrazione `0026_world_cypher`)

| Tabella | Contenuto |
|---|---|
| `cypher_texts` | testi: sezioni (`jsonb`), metadati facoltativi, correzioni dell'analisi (`overrides`), versione, provenienza (`source`/`external_id` univoci) |
| `cypher_text_revisions` | checkpoint automatici (al massimo uno ogni 10 minuti), versioni nominate, stato prima di un ripristino, importazioni |
| `cypher_annotations` | note, figure, rime e flow per riga, stato `accepted/hypothesis/rejected`, origine `user/analysis/agent` |
| `cypher_records` + `cypher_record_revisions` | schede versionate: idea, lessico, raccolta, diario, artista, opera, analisi, identità, profilo di progetto, tentativo d'esercizio, tappa del percorso, appunti di tecnica. Campi `details` chiusi per tipo (chiave sconosciuta = 400) |
| `cypher_links` | idea inserita in un testo (una sola scheda, più collegamenti) |
| `cypher_flows` | interpretazioni ritmiche di un testo (celle battuta/posizione) |
| `cypher_sessions` | sessioni di freestyle, scrittura, voce, esercizio: configurazione, seme, parole mostrate, note, autovalutazione libera |
| `cypher_takes` | metadati delle registrazioni; il file sta in `PLAN_ATTACHMENT_DIR/cypher` |

Indici univoci: un profilo per progetto, una sola identità, una tappa del percorso per tecnica. La migrazione aggiorna il vincolo `ai_agent_permission_key` con `read/share/propose.cypher`.

Verificate su PostgreSQL 16 isolato: installazione da zero fino a 0026 (`audit_cypher`, `audit`, `audit_browser`) e risalita da 0025 con dati sintetici (`audit_cypher_base`).

## Riuso canonico (nessun duplicato)

| Bisogno | Servizio esistente |
|---|---|
| Progetti artistici | progetti dell'area `rap` (`project_areas`, `/worlds/rap/projects`); THE CYPHER aggiunge solo un profilo facoltativo |
| Biblioteca | risorse dell'area `rap` (`/worlds/rap/resources`) |
| Sessioni pianificate | calendario di Temporal Command (`writeTemporal`, origine `cypher`, area `rap`) |
| Missioni | `createTaskRecord` con area `rap` (proposta JARVIS confermata) |
| Ripasso del lessico | flashcard di THE ACADEMY (`createFlashcard`, materia scelta dall'utente) |
| Economia del progetto | `economic_entries` per `project_id`, in sola lettura |
| File audio | cartella privata degli allegati (`PLAN_ATTACHMENT_DIR`) |

## Concorrenza e integrità

- Ogni scrittura porta `expectedVersion`; un conflitto risponde 409 con lo stato corrente e l'editor conserva la bozza (scelta esplicita: mantenere la bozza come nuova versione, con `preserve: true` che archivia la versione sovrascritta, oppure adottare quella salvata).
- Inserimento di un'idea già usata nello stesso testo: 409 salvo `again: true`.
- Eliminazione di una take in due tempi: prima archiviata, poi titolo ridigitato; il file viene rimosso dopo il commit.
- Il formato audio si riconosce dai magic byte (WebM, Ogg, WAV, MP4), non dal tipo dichiarato; l'audio è servito con `nosniff`, `no-store` e CSP `sandbox`.
- Import: anteprima senza scritture, applicazione idempotente per impronta SHA-256, HTML e caratteri di controllo rimossi, contenuto trattato come dato.

## JARVIS (modalità B, mentore)

Strumenti in sola lettura, filtrati dai permessi `read/share.cypher`: `cypher.texts` (estratti, mai l'audio), `cypher.lexicon`, `cypher.techniques`, `cypher.progress` (attività documentate, nessun giudizio). Scritture solo tramite `proposals.cypher` con conferma: idea marcata come proposta, ipotesi di figura su una riga (stato `hypothesis`), missione dell'area Rap. Nessun testo viene riscritto. I test usano il simulatore (`THE_PLAN_AI_MOCK`), nessuna chiamata reale.

## Riconciliazione con THE BREAK

THE BREAK è sviluppato su un altro ramo e non è stato toccato. Punti di contatto noti:

1. **Numero di migrazione.** Se THE BREAK entra su `dev` prima, questo ramo rigenera la propria migrazione come da contratto §4 (rimuove `0026_*`, snapshot e voce di journal, `pnpm db:generate`, verifica da zero e da upgrade). Mai due `0026` su `dev`.
2. **Vincolo dei permessi.** Entrambi i rami riscrivono `ai_agent_permission_key`: la migrazione che arriva seconda deve includere le chiavi di tutti e due.
3. **Base ritmica.** THE CYPHER usa l'interfaccia `BeatSource` (`flow/beat.ts`) con un metronomo locale e un riferimento testuale alla strumentale (`beatRef`). L'integrazione fornirà un'altra `BeatSource` e un selettore di beat, senza cambiare i dati salvati.
