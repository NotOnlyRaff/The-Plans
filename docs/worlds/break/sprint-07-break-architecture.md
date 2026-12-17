# Sprint 07.D · THE BREAK — architettura e continuità

Il quarto Personal World si apre dalla sfera Musica e usa World Shell, sfondo, route hash e gestione delle bozze esistenti. Il manifest è leggero. `BreakWorld` monta un modulo alla volta e il laboratorio audio arriva in un chunk separato. The School, Roots, Crates, Theory, Studio, Workshop, Glossario e Impostazioni hanno route dirette. [Mappa e composizione](sprint-07-break-design.md)

L’API locale usa il prefisso `/world/break`. La migrazione additiva `0026_world_break` aggiunge `break_items`, `break_revisions` e `break_audio_files` e le chiavi dedicate di JARVIS. Le schede hanno tipo, stato, versione, date, campi validati e riferimenti PostgreSQL a progetti, obiettivi, risorse e missioni dell’area. Gli aggiornamenti con versione attesa conservano una revisione e le schede archiviate sono recuperabili. Le personalizzazioni del percorso sono record separati dalla copia originale in sola lettura.

## Confini condivisi

- Universal Mission Engine possiede le missioni. Link interni aprono Mission Architect e calendario. Il mentore prepara missioni che possono riportare una data e una durata pianificata. Il registro pratica tiene separati stima ed effettivo.
- THE ACADEMY resta il luogo degli strumenti generici per editor, sessioni e ripassi. Le viste musicali collegano il mondo esistente e i propri laboratori specialistici.
- Il Workshop riusa il progetto canonico dell’area Musica. Il dossier aggiunge note e metadati, le versioni rimangono distinte e possono riferire l’audio locale. ToolKit e registro economico restano le destinazioni canoniche.
- JARVIS ha tre livelli di permessi. `break.curriculum` consulta il catalogo e `break.practice` legge soltanto dati testuali o aggregati consentiti. `proposals.break` usa il registro di proposte canonico, con nuova verifica dei permessi prima di scrivere. I file e le ubicazioni di storage non vengono passati al modello.
- Il Sample Lab elabora il buffer nel browser. Upload esplicito, limite per richiesta, firma del contenitore e controllo della provenienza. Il server conserva il file in `PLAN_ATTACHMENT_DIR/break` sotto un ID opaco, con playback same-origin e richieste a intervallo.

La base di lavoro è `105616b`, che contiene THE BODY, THE ACADEMY e THE BRIEFCASE. Se un altro mondo occupa il numero `0026` prima dell’integrazione, rigenerare journal e snapshot sulla punta di `dev` e ripetere installazione da zero e aggiornamento. Il branch di THE BREAK resta separato. [Importazione e inventario](sprint-07-break-legacy.md) · [Motore audio e MIDI](sprint-07-break-audio-engine.md)
