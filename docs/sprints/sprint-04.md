# Sprint 04 · Temporal Command

Implementazione e collaudo: [rapporto completo](sprint-04-temporal-command.md).
Stato del progetto: [STATUS](../STATUS.md). Confini e fonte dei dati: [ARCHITECTURE](../core/ARCHITECTURE.md).

Il modello iniziale 0002 è stato esteso dalle migrazioni 0004–0008:
date senza orario, eventi a giornata intera, versioni, annullamento logico, storico e preferenze temporali.

Il task universale rimane unico. Le sessioni referenziano lo stesso task; le occorrenze riutilizzano il motore 03.4.3.
I campi di pianificazione storici della missione vengono trasferiti in una sessione di compatibilità.

Le cinque fasi sono Temporal Foundation, Calendar Experience, Routine & Time Management,
Smart Planning e Temporal Integration. Le verifiche effettive e i limiti sono riportati nel documento collegato.
Il database personale non è stato migrato durante questo lavoro. Nessun commit, push o Sprint 05.
