# Sprint 07.F · THE MIND — Architettura e contratto tecnico

**Mondo:** `THE MIND` (`id: "mind"`, area `lavoro-mentale`, route `#/mondo/mind/*`, prefisso API `/world/mind/*`)  
**Sottotitolo:** *Inner Operating System — Clarity. Balance. Awareness.*  
**Contratto parallelo:** estensione v1.4.0 di `docs/worlds/sprint-07-parallel-contract.md`  
**Migrazione:** `0027_world_mind.sql` (verificata dopo `0026_world_cypher.sql` su `origin/dev @ 72e9f7d`)

---

## 1. Principi architetturali

1. **Un solo motore, otto prospettive:** le otto stanze del Mind Palace non sono otto applicazioni separate ma prospettive coerenti sopra l'**Inner Journal Engine** condiviso (`mind_entries`, `mind_links`, `mind_groups`, `mind_group_items`, `mind_files`), affiancato da **Mental Observatory Engine** (`mind_checkins`), **Inner Vault & Privacy** (`mind_settings`, modalità discreta, esportazione) e **JARVIS Reflective Companion**.
2. **Riuso canonico obbligatorio:**
   - Missioni esplicite (solo su richiesta utente o proposta confermata): Universal Mission Engine (`tasks`, `createTaskRecord`, area `lavoro-mentale`).
   - Collegamenti a decisioni/obiettivi strategici: `strategic_records` (`kind = 'decision'`) e `goals` (solo riferimento UUID, nessuna duplicazione).
   - Allegati: directory canonica `PLAN_ATTACHMENT_DIR/mind`, validazione MIME da contenuto reale (`attachmentType`) e nome (`attachmentName`).
   - Ricerca: PostgreSQL FTS (`to_tsvector('simple', ...)`) su `mind_entries`.
   - Infrastruttura INFRA-01: `worldRoute`, `worldTransaction` (`dbTransaction`), `httpDatabaseFailure`, nessun connection pool secondario, nessun retry automatico sulle scritture.
   - JARVIS unico: `registerTool` (`mind.*`) + `registerWorldProposalHandler({ worldId: "mind", permission: "propose.mind" })` + `ai_agent_permissions` (`read.mind`, `share.mind`, `propose.mind`).
3. **Zero dipendenze npm aggiuntive:** tutto il frontend (Mind Palace 2.5D, grafo Thought Universe, grafici Observatory, guida respiratoria e audio ambientale opzionale in Quiet Room) è costruito con React, SVG, CSS e Web Audio API nativa, caricato in modo pigro (`lazy`) per lasciare quasi invariato il bundle principale.

---

## 2. Modello dati PostgreSQL (`apps/api/src/db/mind-schema.ts`)

| Tabella (`the_plan.*`) | Responsabilità | Note chiave |
|---|---|---|
| `mind_entries` | Motore unificato delle annotazioni per Journal, Mirror, Thought Universe, Philosophy, Memory Palace, Connection Room e note contemplative opzionali di Quiet Room. | `room`, `kind`, `title` (facoltativo), `body`, `tags[]`, `occurred_at`, `date_precision` (`exact`/`approximate`/`unknown`), `date_label`, `source_kind`/`source_attribution`, `person_label`, `favorite`, `in_universe`, `universe_x`/`y`, `private_only` (default `true`), `share_with_jarvis` (default `false`), `details` (jsonb), `version`, `archived_at`, `deleted_at`. Indice GIN FTS. |
| `mind_links` | Relazioni manuali tra voci di THE MIND oppure collegamenti espliciti verso record canonici (`task`, `decision`, `goal`). | Vincolo CHECK anti-auto-collegamento e unicità per coppia/relazione. Nessuna duplicazione dei record esterni. |
| `mind_groups` | Contenitori semantici del Thought Universe: `constellation`, `nebula`, `orbit`. | `name`, `description`, `color`, `center_x`/`y`, `version`, `archived_at`. |
| `mind_group_items` | Appartenenza non gerarchica molti-a-molti tra `mind_entries` e `mind_groups`. | PK `(group_id, entry_id)`, cascata pulita. |
| `mind_checkins` | Annotazioni volontarie dell'Osservatorio: `emotions[]`, `energy`, `stress`, `sleep_quality`, `focus`, `rest`, `mental_load`, `motivation` (tutti nullable 1..5), `context_note`, `entry_id` opzionale, `share_with_jarvis` (default `false`). | Nessun punteggio complessivo salvato o calcolato; modificabile ed eliminabile. |
| `mind_files` | Metadati degli allegati del Diario e del Palazzo della Memoria. | File salvati in `PLAN_ATTACHMENT_DIR/mind`, PDF/PNG/JPEG verificati da magic bytes. |
| `mind_settings` | Preferenze locali dell'Inner Vault (`id = 'default'`): `discreet_mode_default`, `hide_previews`, `allow_cross_world_signals`, `ui_lock_enabled`, `ui_lock_hash`, `quiet_defaults`. | Distinzione esplicita tra blocco UI locale e cifratura a riposo. |

Aggiornamento vincolo condiviso:
- `the_plan.ai_agent_permissions` (`ai_agent_permission_key`): aggiunte le chiavi `'read.mind'`, `'share.mind'`, `'propose.mind'`.
- `CORE_TABLES` in `apps/api/src/db/migrations.ts`: aggiunta `"mind_entries"`.

---

## 3. Superficie API (`/world/mind/*`)

- **Panoramica & Palace:** `GET /world/mind/overview` (conteggi per stanza, recenti filtrati se modalità discreta/anteprime nascoste, stato privacy, ultimo check-in).
- **Inner Journal Engine:**
  - `GET /world/mind/entries` (filtri: `room`, `kind`, `q`, `tag`, `favorite`, `inUniverse`, `archived`, `from`, `to`, `limit`, `offset`)
  - `POST /world/mind/entries`
  - `GET /world/mind/entries/:id` (include collegamenti, gruppi e allegati)
  - `PATCH /world/mind/entries/:id` (concorrenza ottimistica `expectedVersion` → 409 `{ message, current }`)
  - `DELETE /world/mind/entries/:id` (eliminazione controllata: archiviazione/cestino e rimozione definitiva solo per voci già archiviate con conferma esplicita)
- **Collegamenti & Thought Universe:**
  - `GET /world/mind/universe` (nodi `in_universe = true`, link tra nodi, costellazioni/nebulose/orbite, riferimenti esterni risolti)
  - `POST /world/mind/links`, `DELETE /world/mind/links/:id`
  - `POST /world/mind/groups`, `PATCH /world/mind/groups/:id`, `DELETE /world/mind/groups/:id`
  - `POST /world/mind/groups/:id/items`, `DELETE /world/mind/groups/:id/items/:entryId`
  - `GET /world/mind/external-targets` (elenchi leggeri in sola lettura di missioni dell'area `lavoro-mentale`, decisioni e obiettivi strategici per collegamenti volontari)
- **Mental Observatory Engine:**
  - `GET /world/mind/observatory?days=30` (aggregazioni deterministiche per periodo: medie solo sui campi realmente compilati, distribuzioni emozioni, ricorrenze descrittive, serie temporale, riflessioni collegate, + segnali autorizzati cross-world opzionali se `allow_cross_world_signals = true`)
  - `POST /world/mind/checkins`, `PATCH /world/mind/checkins/:id`, `DELETE /world/mind/checkins/:id`
- **Allegati:**
  - `POST /world/mind/entries/:id/files` (rotta binaria `application/octet-stream`, registrata in `binaryRoutes`)
  - `GET /world/mind/entries/:id/files/:fileId`
  - `DELETE /world/mind/entries/:id/files/:fileId`
- **Inner Vault & Privacy:**
  - `GET /world/mind/vault`, `PATCH /world/mind/vault` (modalità discreta, anteprime, segnali cross-world, blocco UI opzionale con PIN locale)
  - `POST /world/mind/vault/unlock` (verifica PIN locale)
  - `POST /world/mind/vault/revoke-all` (imposta `share_with_jarvis = false` su tutte le annotazioni/check-in e può revocare i permessi JARVIS `mind`)
  - `GET /world/mind/export?format=json|markdown` (esportazione controllata dei propri contenuti, con scelta esplicita di includere/escludere l'archivio)
- **JARVIS Reflective Companion:**
  - `POST /world/mind/companion` (modalità `listen` | `reflect` | `organize` | `explore`, esclusivamente su richiesta esplicita, rispetta permessi `read.mind`, consenso per voce e regola di sicurezza in caso di grave pericolo).

---

## 4. Integrazione JARVIS e modello di privacy

- **Strumenti READ ONLY registrati nel Tool Registry canonico:**
  - `mind.entries`: cerca o legge **esclusivamente** annotazioni con `share_with_jarvis = true` e `archived_at is null` (richiede `read.mind`).
  - `mind.observatory`: legge riepilogo aggregato deterministico **esclusivamente** dai check-in con `share_with_jarvis = true` (richiede `read.mind`).
  - `proposals.mind`: prepara proposte (`createThought`, `createLink`, `createMission`) soggette alla conferma esplicita del Proposal Engine canonico (richiede `propose.mind` + `read.mind`).
- **Esclusione dal contesto globale:** il Context Engine globale (`apps/api/src/ai/agency/context.ts` e `ai_memories`) non legge alcuna tabella `mind_*`.
- **Nessuna sorveglianza né diagnostica:** JARVIS interviene solo su comando dell'utente, non analizza mai il diario in background, non formula diagnosi, non si presenta come terapeuta, e applica un filtro deterministico di salvaguardia in caso di segnali espliciti di grave pericolo o autolesionismo, invitando a rivolgersi a persone fidate, professionisti o servizi di emergenza (es. 112 / Telefono Amico 02 2327 2327).
- **Trasparenza sulla cifratura:** l'Inner Vault dichiara esplicitamente nello UI e nella documentazione che modalità discreta e blocco PIN sono protezioni di interfaccia, mentre il database PostgreSQL locale non applica ancora cifratura applicativa delle colonne o dei backup (rinviata allo Sprint 09).

---

## 5. Architettura Frontend (`apps/web/src/worlds/mind/`)

- `manifest.ts`: minuscolo manifest eager (area `lavoro-mentale`, accento `#9bb8ff`, lazy `load: () => import("./MindWorld")`).
- `MindWorld.tsx`: router interno delle 8 stanze + barra discreta/Vault/JARVIS + fallback accessibile e gestione blocco UI opzionale.
- `MindPalace.tsx`: esperienza centrale 2.5D sospesa nello StarField con gli 8 portali architettonici, simboli dedicati, azioni rapide (*Scrivi*, *Pensiero*, *Quiet Room*), tastiera completa e vista a elenco accessibile.
- Componenti lazy per le 8 stanze + pannelli:
  1. `ObservatoryRoom.tsx` — check-in rapidi volontari, curve/distribuzioni SVG deterministiche, periodo selezionabile, segnali cross-world opzionali.
  2. `MirrorRoom.tsx` — sezioni flessibili di auto-conoscenza, domande opzionali, collegamenti a voci/ricordi.
  3. `JournalRoom.tsx` — scrittura rapida, modalità immersiva senza distrazioni, bozze locali esplicite, data/ora modificabili, formattazione leggera, tag, ricerca, preferiti, archivio, allegati, eliminazione controllata.
  4. `ThoughtUniverseRoom.tsx` — grafo interattivo 2D/2.5D (Stelle, Costellazioni, Nebulose, Orbita, Collegamenti manuali), pan/zoom, filtri, inspector, **toggle vista elenco**, collegamento opzionale a missione/decisione/ricordo.
  5. `PhilosophyRoom.tsx` — biblioteca interiore (valori, principi, citazioni con fonte vs riflessioni originali, domande, contraddizioni, link a decisioni dello Strategic Life Planner).
  6. `MemoryPalaceRoom.tsx` — ricordi e archivio sogni con precisione temporale (`esatta`/`approssimativa`/`sconosciuta`), linea temporale personale, allegati, ricerca.
  7. `QuietRoom.tsx` — silenzio di default, timer opzionale, respirazione guidata dolce e regolabile, meditazione libera, concentrazione, scrittura contemplativa opzionale, suono ambientale Web Audio disattivato di default e interrompibile all'istante, zero persistenza obbligatoria.
  8. `ConnectionRoom.tsx` — riflessioni volontarie sulle relazioni (nomi o pseudonimi), confini, aspettative, conversazioni da ricordare, link a diario/ricordi.
  9. `VaultDrawer.tsx` & `CompanionDrawer.tsx` — Inner Vault (modalità discreta, anteprime, blocco UI, revoca, export JSON/MD) e JARVIS Reflective Companion (`Listen`, `Reflect`, `Organize`, `Explore`).
