# Sprint 07.F · THE MIND — Ricerca di prodotto, UX, estetica e privacy

**Data:** 8 dicembre 2026  
**Ambito:** Fase I (Job 1 & Job 2) — sintesi operativa prima dell'implementazione di `THE MIND` (*Inner Operating System — Clarity. Balance. Awareness.*).  
**Principio guida:** *Understand yourself, without feeling the need to optimize yourself.*

---

## 1. Journaling e riflessione

**Soluzioni analizzate:** Day One, Journey, Stoic, Daylio, Reflectly.

| Aspetto | Cosa funziona bene nel mercato | Limiti / aspetti da evitare | Decisione per THE MIND |
|---|---|---|---|
| **Scrittura & attrito** | Day One riduce l'attrito con cattura rapida e metadati automatici (data/ora); progressive disclosure mantiene pulita la pagina. | Editor documentali sovraccarichi (barra strumenti permanente, blocchi complessi) o prompt obbligatori prima di poter scrivere. | **The Journal** apre subito una superficie essenziale con titolo facoltativo, formattazione leggera (titoli, grassetto/corsivo, citazioni, elenchi), data/ora modificabili e **modalità immersiva senza distrazioni**. |
| **Registrazione emotiva** | Daylio dimostra che il micro-check-in rapido (tap opzionali, testo facoltativo) abbatte la resistenza. | Ridurre la vita interiore a un singolo voto numerico o spingere streak quotidiane obbligatorie. | **The Observatory** offre annotazioni **totalmente facoltative** (emozioni + 7 dimensioni percepite + contesto testuale), modificabili, senza alcun punteggio complessivo della salute mentale. |
| **Scaffolding riflessivo** | Stoic aiuta a superare la pagina bianca con domande brevi opzionali. | Questionari psicologici obbligatori o tonalità prescrittive/CBT spacciate per terapia. | **The Mirror** propone domande di riflessione facoltative e ignorabili, mai questionari obbligatori o profilazione della personalità. |
| **Portabilità & affidabilità** | Esportazione trasparente (JSON/Markdown) e chiarezza tra bozza e salvataggio. | Falsi indicatori di salvataggio o dipendenza da `localStorage` come archivio primario. | Persistenza canonica PostgreSQL tramite `Inner Journal Engine`, distinzione visiva esplicita tra *bozza locale non salvata*, *salvataggio in corso*, *salvato su PostgreSQL* ed *errore con bozza preservata*, più esportazione controllata JSON/Markdown. |

---

## 2. Benessere mentale ed esperienze contemplative

**Soluzioni analizzate:** Calm, Headspace, Insight Timer, Medito.

| Aspetto | Cosa funziona bene | Limiti / dark pattern da rifiutare | Decisione per THE MIND |
|---|---|---|---|
| **Estetica contemplativa** | Medito mostra il valore di un'interfaccia monastica, quieta e priva di rumore promozionale; Calm usa superfici morbide a basso carico cognitivo. | Librerie enormi, banner, video pesanti, sfondi a basso contrasto con testo bianco poco leggibile. | **The Quiet Room** è la stanza più semplice del mondo: silenzio come stato predefinito, zero obiettivi, zero notifiche, zero statistiche. |
| **Respirazione e timer** | Guide visive delicate e regolabili (Calm/Medito) e timer facoltativo (Insight Timer). | Tecniche respiratorie estreme, promesse terapeutiche, streak o registrazioni obbligatorie delle sessioni. | Guida respiratoria dolce e regolabile (es. 4-2-6 o personalizzabile in intervalli sicuri), timer facoltativo, meditazione libera, modalità concentrazione e scrittura contemplativa opzionale; **interruzione istantanea** e **nessuna persistenza obbligatoria**. |
| **Audio** | Suoni ambientali morbidi possono accompagnare la concentrazione. | Audio automatico all'apertura o asset audio pesanti nel bundle. | Silenzio rigoroso di default; eventuale suono ambientale delicato generato localmente (Web Audio API) **solo su attivazione esplicita dell'utente** e interrompibile con un clic. |

---

## 3. Conoscenza personale e collegamento dei pensieri

**Soluzioni analizzate:** Obsidian, Logseq, Heptabase, TheBrain, Capacities.

| Aspetto | Cosa funziona bene | Limiti da evitare | Decisione per THE MIND |
|---|---|---|---|
| **Grafo vs utilizzo reale** | Heptabase e TheBrain dimostrano l'utilità di uno spazio visivo curato per cluster e associazioni; Capacities valorizza collegamenti tipizzati senza gerarchie rigide. | Il grafo globale non filtrato di Obsidian diventa spesso rumoroso ("vanity graph") e pesante con molti nodi DOM. | **The Thought Space — Thought Universe** adotta un grafo 2D/2.5D leggero in SVG con pan/zoom, ricerca, filtri per gruppo e **vista a elenco equivalente** sempre attivabile. |
| **Semantica visiva** | Oggetti distinti e intuitivi riducono la confusione tra nota singola e tema. | Dimensionare o illuminare automaticamente i nodi in base a "importanza psicologica" inferita. | Semantica esplicita e definita dall'utente: **Stella** (pensiero), **Costellazione** (gruppo correlato), **Nebulosa** (argomento in esplorazione), **Orbita** (tema ricorrente definito dall'utente), **Collegamento** (relazione manuale). |
| **Unicità dei dati** | Evitare di copiare note tra diario e mappa. | Duplicare i testi tra diario e grafo. | Thought Universe legge direttamente `mind_entries` (`in_universe = true`) e `mind_links`: nessuna duplicazione. Un pensiero può collegarsi opzionalmente a una missione, decisione o ricordo senza forzare alcuna conversione in task. |

---

## 4. Identità grafica e accessibilità contemplativa

**Riferimenti:** architettura contemplativa, ambienti cosmici a bassa luminanza controllata, glassmorphism moderato con rim-light, WCAG 2.1 AA, `prefers-reduced-motion`.

- **Palette dedicata (`[data-world="mind"]`):** blu notte profondo (`#070b18`), indaco/viola profondo (`#171330`, `#9d86ff`), argento (`#c5d1e8`), bianco lunare (`#edf3ff`), accento etereo blu-lunare (`#93c5fd` / `#b4a7ff`).
- **Coerenza con THE PLAN:** lo sfondo originale del Living Universe (`StarField`) resta visibile; il Mind Palace vi fluttua sopra come architettura eterea traslucida con scrim scuri (`rgba(10, 14, 30, 0.80)`) per garantire contrasto ≥ 4.5:1 su tutti i testi.
- **No glass-on-glass, no neon eccessivo, no 3D pesante:** grafica SVG/CSS leggera, animazioni gentili disattivate automaticamente con `prefers-reduced-motion: reduce`, in modalità Eco o quando il mondo non è montato.
- **Navigazione accessibile:** il Mind Palace spaziale offre sia portali interattivi da tastiera sia una vista a elenco/griglia accessibile e azioni rapide immediate (*Scrivi ora*, *Nuovo pensiero*, *Quiet Room*).

---

## 5. Privacy by design, dati locali e isolamento AI

**Fonti consultate:** GDPR Art. 25 (*Data Protection by Design and by Default*) e Art. 32, OWASP AI Security & Privacy Guide, OWASP Proactive Controls (C2 Cryptography, Least Privilege), OWASP AI Agent Security (trust boundaries e isolamento del contesto).

- **Minimizzazione e sovranità locale:** tutti i contenuti di THE MIND restano nel database PostgreSQL locale di THE PLAN. Nessun dato viene inviato a servizi esterni senza consenso esplicito.
- **Isolamento dal contesto globale di JARVIS:** `mind_entries` e `mind_checkins` sono **privati di default** (`private_only = true`, `share_with_jarvis = false`) e non vengono mai caricati dal Context Engine globale.
- **Doppio cancello per JARVIS Reflective Companion:**
  1. Permessi canonici nel Permission Engine (`read.mind`, `share.mind`, `propose.mind`), tutti `false` di default nell'ambiente personale e revocabili istantaneamente;
  2. Consenso granulare per singola annotazione (`share_with_jarvis = true`), così anche con `read.mind` attivo l'utente decide esattamente quali riflessioni condividere.
- **Distinzione onesta dei livelli di protezione (nessun falso claim crittografico):**
  - *Modalità discreta & oscuramento anteprime:* protezione visiva dell'interfaccia contro sguardi accidentali (*shoulder surfing*).
  - *Blocco locale facoltativo dell'interfaccia (PIN locale con hash `scrypt`):* tenda locale dell'interfaccia nella sessione del browser — **non** cifra le righe nel database.
  - *Controllo degli accessi:* permessi JARVIS + isolamento API locale di THE PLAN.
  - *Cifratura a riposo, backup e gestione chiavi:* **non implementate a livello applicativo in v1** (PostgreSQL salva in chiaro sul disco locale); documentate chiaramente nell'Inner Vault e rinviate allo Sprint 09 per una gestione chiavi/cifratura end-to-end robusta e verificabile senza crittografia artigianale.

---

## Fonti principali

- Day One, Stoic, Daylio, Journey — pattern UX di scrittura a basso attrito, micro-check-in, esportazione e privacy locale.
- Medito Foundation, Insight Timer, Calm, Headspace — interfacce contemplative, accessibilità, etica anti-streak e guide respiratorie.
- Obsidian, Logseq, Heptabase, Capacities, TheBrain — modelli di collegamento non gerarchico e compromessi di resa 2D SVG/Canvas.
- GDPR Art. 25 & Art. 32 (Data Protection by Design and by Default).
- OWASP AI Security & Privacy Guide, OWASP AI Agent Security (trust boundaries), OWASP Proactive Controls (C2 Cryptography & Least Privilege).
- WCAG 2.1 AA & `prefers-reduced-motion` per contrasto su superfici traslucide e comfort vestibolare.
