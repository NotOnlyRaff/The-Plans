# Sprint 07.F · THE MIND — Consegna e sintesi

**Branch:** `feature/world-mind` (worktree isolato `..\The-Plans-mind`, da `origin/dev @ 72e9f7d`)  
**Mondo:** `THE MIND` — *Inner Operating System (Clarity. Balance. Awareness.)* · Area `lavoro-mentale` (`#/mondo/mind`, API `/world/mind`)  
**Migrazione:** `0027_world_mind.sql` (28 migrazioni totali; schema verificato identico da zero e da upgrade `0003`→`0027`, `0022`→`0027`, `0026`→`0027`)  
**Documentazione correlata:** [Ricerca prodotto & privacy](sprint-07-mind-research.md), [Architettura tecnica](sprint-07-mind-architecture.md)

---

## Cosa è stato consegnato

- **Identità visiva & Mind Palace (`MindPalace.tsx`, `mind.css`):** architettura eterea 2.5D blu notte / viola profondo / argento / bianco lunare sospesa sullo `StarField` originale del Living Universe, con 8 portali simbolici navigabili da tastiera, azioni rapide (*Scrivi ora*, *Thought Universe*, *Quiet Room*), vista elenco accessibile (predefinita su mobile), `prefers-reduced-motion` e modalità Eco rispettati.
- **Otto stanze su un unico motore condiviso (`Inner Journal Engine`):**
  1. **The Observatory:** annotazioni volontarie rapide (emozioni + 7 percezioni 1–5 + contesto + link a pagina), curve SVG e distribuzioni deterministiche per periodo (`7/14/30/90` giorni), ricorrenze descrittive non causali, segnali cross-world opzionali solo su autorizzazione. Nessun voto alla salute mentale, nessuna streak.
  2. **The Mirror:** sezioni flessibili di auto-conoscenza (identità, desideri, paure, aspirazioni, convinzioni, dubbi, conflitti, punti di vista, cambiamenti), spunti opzionali ignorabili e collegamenti. Zero profilazione/test psicometrici.
  3. **The Journal:** creazione rapida, titolo facoltativo, formattazione leggera, **scrittura immersiva senza distrazioni**, data/ora modificabili, stato esplicito (*bozza locale / salvataggio / salvato su PostgreSQL / errore con bozza preservata*), ricerca FTS, filtri temporali/tag/preferiti/archivio, eliminazione controllata in due passaggi, allegati canonici (`PLAN_ATTACHMENT_DIR/mind`).
  4. **The Thought Space — Thought Universe:** grafo interattivo 2D/2.5D SVG con **Stella** (pensiero), **Costellazione** (gruppo correlato), **Nebulosa** (tema in esplorazione), **Orbita** (tema ricorrente definito dall'utente), **Collegamento** (relazione manuale), pan/zoom, trascinamento persistente, vista elenco equivalente, riuso delle voci del Diario senza duplicazioni e collegamento facoltativo a missioni, decisioni o obiettivi canonici.
  5. **The Philosophy Room:** biblioteca interiore con distinzione tra citazioni/fonti e riflessioni originali e collegamento facoltativo alle decisioni dello Strategic Life Planner.
  6. **The Memory Palace:** linea temporale personale e archivio sogni con precisione temporale esplicita (`esatta`, `approssimativa`, `sconosciuta`), allegati e ricerca. Nessuna interpretazione automatica dei sogni.
  7. **The Quiet Room:** spazio di silenzio predefinito senza obiettivi, statistiche o salvataggio obbligatorio; timer opzionale, guida respiratoria dolce regolabile, meditazione libera, concentrazione, scrittura contemplativa effimera (salvabile solo su richiesta), suono ambientale soffuso Web Audio spento di default e interrompibile all'istante.
  8. **The Connection Room:** riflessioni volontarie sulle relazioni con nomi o pseudonimi, confini, aspettative e conversazioni; nessun accesso ai contatti e nessun punteggio sulle persone.
- **Inner Vault & Privacy:** contenuti privati per default (`private_only = true`, `share_with_jarvis = false`), esclusione totale dal contesto globale di JARVIS, modalità discreta istantanea, oscuramento anteprime, revoca massiva di condivisioni e permessi AI, blocco locale facoltativo dell'interfaccia (PIN con hash `scrypt`) dichiarato onestamente distinto dalla cifratura del database, esportazione controllata JSON/Markdown.
- **JARVIS Reflective Companion:** integrato nell'unico JARVIS tramite `mind.entries`, `mind.observatory`, `proposals.mind` (`propose.mind`) e le 4 modalità (`Listen`, `Reflect`, `Organize`, `Explore`). Interviene solo su richiesta esplicita, applica una risposta sicura deterministica in caso di segnali espliciti di grave pericolo, non usa provider a pagamento nei test.

## Limitazioni residue e rinvii

- **Cifratura applicativa a riposo del database e dei backup:** non implementata in questa versione (dichiarata trasparentemente nell'Inner Vault); rinviata allo **Sprint 09** insieme alla gestione chiavi e backup cifrati.
- **Integrazione con THE BREAK:** non attivata perché `THE BREAK` è su ramo parallelo separato (nessuna interferenza o dipendenza bloccante introdotta).
- **Provider AI reali:** collaudati esclusivamente il Reflective Companion deterministico locale e gli strumenti/proposte sul simulatore (`test`), senza chiamate esterne a pagamento.
