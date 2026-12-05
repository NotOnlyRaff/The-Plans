# Componenti condivisi · Sprint 03.2

## Frontend

| Componente | Responsabilità | Dati |
|---|---|---|
| `TaskEditor` in `TaskDetail.tsx` | Mission Architect unico per nuovo record e modifica; moduli e salvataggio con `version` | `GET/PATCH/POST /tasks` |
| `MissionTree.tsx` | Albero ricorsivo, stato dei rami, creazione inline, completamento individuale, priorità, ordine e spostamento | `GET /tasks/:id/tree` oppure lista canonica ricevuta dalla vista |
| `TaskMatrix.tsx` | Ricerca, filtri, creazione rapida e cestino | `GET /tasks` |
| `Reactor.tsx` | Sequenza principio / attive / completate, pausa e anteprime interne | `GET /tasks/stats`, `GET /tasks/preview` |
| `WorldPage.tsx` | Overview orbitale e Focus specialistico dei sei mondi | `GET /worlds/:id`, `GET /tasks?areaId=...` |

`missionClient.ts` e `worldData.ts` usano l'evento browser `the-plan:data-change` per invalidare le query dopo una mutazione. Le route restano l'unica fonte dei record; sessionStorage conserva solo quali rami dell'albero sono chiusi. I dati dei task non vengono salvati in localStorage.

## API

`GET /tasks/:id/tree` legge ricorsivamente la gerarchia fino a 12 livelli e 1000 righe; `GET /tasks/preview?state=active|completed` riusa `listTasks` e restituisce fino a tre record. `DELETE /tasks/:id?scope=only|branch` e `POST /tasks/:id/restore?scope=only|branch` operano in transazione; senza scope una missione con discendenti risponde 409. Il log audit memorizza ambito e ID necessari al ripristino. Non sono state aggiunte migrazioni per lo Sprint 03.2.

## Vincoli e manutenzione

Il limite di 250 task per lista predefinita e quello di 1000 righe nell'albero richiedono paginazione o caricamento dei rami per utenti con molti task. Le route di allegati accettano solo PDF, PNG e JPEG validi e scrivono nella directory locale ignorata da Git. Gli stili dei mondi sono condivisi in `worlds.css`, con varianti `data-world`; i contenuti specialistici restano nell'editor esistente. Nuovi moduli devono usare `mutateMission` o `worldRequest` e propagare l'invalidazione comune.
