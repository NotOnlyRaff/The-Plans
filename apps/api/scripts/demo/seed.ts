/**
 * Sprint 03.5 · Demo Universe — contenuti dell'universo dimostrativo.
 *
 * Tutto passa dalle rotte HTTP esistenti dell'API (app.inject su createApp): stesse validazioni del Task Engine,
 * delle ricorrenze, delle aree e degli allegati usate dall'interfaccia. Nessuna scrittura SQL diretta sui dati.
 * Date pensate per il 5 dicembre 2026, fuso Europe/Rome (dicembre = +01:00).
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { FastifyInstance } from "fastify";
import { materialsDir } from "./guard.js";

type Method = "GET" | "POST" | "PATCH" | "PUT" | "DELETE";
type Json = Record<string, unknown> & { id: string };
type Occurrence = { key: string; kind: string; scheduledDate: string | null; windowStart: string | null; slot: number | null; version: number };

const material = (name: string) => readFileSync(join(materialsDir, name));
const text = (name: string) => material(name).toString("utf8");

export interface SeedSummary {
  goals: number; projects: number; topics: number; resources: number; records: number; milestones: number;
  tasks: number; recurring: number; attachments: number; checklistItems: number; dependencies: number; events: number; blocks: number;
}

export async function seedDemo(app: FastifyInstance): Promise<SeedSummary> {
  const count: SeedSummary = { goals: 0, projects: 0, topics: 0, resources: 0, records: 0, milestones: 0, tasks: 0, recurring: 0, attachments: 0, checklistItems: 0, dependencies: 0, events: 0, blocks: 0 };

  async function call<T = Json>(method: Method, url: string, payload?: unknown, headers?: Record<string, string>): Promise<T> {
    const response = await app.inject({ method, url, payload: payload as never, headers });
    if (response.statusCode >= 300) throw new Error(`${method} ${url} → ${response.statusCode}: ${response.body}`);
    return (response.statusCode === 204 || !response.body ? undefined : response.json()) as T;
  }

  const world = async (area: string, entity: string, body: Record<string, unknown>) => {
    const item = await call("POST", `/worlds/${area}/${entity}`, body);
    count[entity as "goals"]++;
    return item.id;
  };
  const task = async (body: Record<string, unknown>) => {
    const item = await call("POST", "/tasks", body);
    count.tasks++;
    return item.id;
  };
  const checklist = async (id: string, items: [string, boolean][]) => {
    for (const [entry, done] of items) {
      const item = await call("POST", `/tasks/${id}/checklist`, { text: entry });
      count.checklistItems++;
      if (done) await call("PATCH", `/tasks/${id}/checklist/${item.id}`, { completed: true });
    }
  };
  const depends = async (id: string, prerequisite: string) => {
    await call("PUT", `/tasks/${id}/dependencies/${prerequisite}`);
    count.dependencies++;
  };
  const attach = async (id: string, file: string) => {
    await call("POST", `/tasks/${id}/attachments`, material(file), { "content-type": "application/octet-stream", "x-file-name": encodeURIComponent(file) });
    count.attachments++;
  };
  const recur = async (id: string, rule: Record<string, unknown>) => {
    await call("PUT", `/tasks/${id}/recurrence`, rule);
    count.recurring++;
  };
  const occurrences = async (id: string, from: string, to: string) =>
    (await call<{ occurrences: Occurrence[] }>("GET", `/tasks/${id}/occurrences?from=${from}&to=${to}`)).occurrences;
  const occurrence = (id: string, key: string, patch: Record<string, unknown>) =>
    call("PATCH", `/tasks/${id}/occurrences/${encodeURIComponent(key)}`, patch);
  /** Weekly-target slots of the week starting `monday`, in slot order. */
  const slots = async (id: string, monday: string) =>
    (await occurrences(id, monday, monday)).filter((item) => item.kind === "weekly-target" && item.windowStart !== null)
      .sort((a, b) => (a.slot ?? 0) - (b.slot ?? 0));

  // ------------------------------------------------------------------ Obiettivi (8)
  const gEsame = await world("universita", "goals", {
    title: "Superare l'esame di Algoritmi e Strutture Dati", horizon: "SHORT", status: "ACTIVE", targetDate: "2027-01-20", progress: 45,
    description: "Appello del 20 gennaio 2027. Obiettivo: voto pieno, non solo passare.",
    notes: "Punti deboli: grafi pesati e dimostrazioni di complessità.",
  });
  const gInglese = await world("universita", "goals", {
    title: "Portare l'inglese tecnico al livello B2", horizon: "MEDIUM", status: "ACTIVE", targetDate: "2027-06-30", progress: 30,
    areaIds: ["universita", "lavoro"], description: "Leggere documentazione e seguire talk senza sottotitoli; scrivere email di lavoro senza traduttore.",
  });
  await world("universita", "goals", {
    title: "Superare Programmazione 2", horizon: "SHORT", status: "COMPLETED", targetDate: "2026-09-15", progress: 100,
    description: "Superato a settembre 2026 (contenuto dimostrativo).",
  });
  const gRelease = await world("lavoro", "goals", {
    title: "Usare THE PLAN ogni giorno dalla versione 1.0", horizon: "LONG", status: "ACTIVE", targetDate: "2027-03-31", progress: 40,
    description: "Il progetto è finito quando sostituisce agenda, note sparse e fogli di calcolo.",
  });
  const gEp = await world("musica", "goals", {
    title: "Chiudere il primo EP strumentale boom bap", horizon: "MEDIUM", status: "PLANNED", targetDate: "2027-04-30", progress: 20,
    areaIds: ["musica", "rap"], description: "Quattro beat finiti e mixati, almeno uno con una strofa registrata sopra.",
  });
  const gFreestyle = await world("rap", "goals", {
    title: "Tenere un freestyle fluido per tre minuti", horizon: "SHORT", status: "ACTIVE", targetDate: "2027-02-28", progress: 35,
    description: "Senza pause lunghe, su un beat a 90 BPM, con almeno una rima multisillabica ogni quattro barre.",
  });
  const gPallavolo = await world("allenamento-fisico", "goals", {
    title: "Ritorno graduale alla pallavolo (obiettivo dimostrativo)", horizon: "LONG", status: "ACTIVE", targetDate: "2027-05-31", progress: 25,
    description: "Contenuto fittizio dell'universo demo. Tempi e attività reali li decide solo il fisioterapista: qui non ci sono prescrizioni né programmi riabilitativi.",
  });
  const gComunicazione = await world("lavoro-mentale", "goals", {
    title: "Comunicare in modo più chiaro e ascoltare meglio", horizon: "MEDIUM", status: "ACTIVE", targetDate: "2027-03-31", progress: 30,
    areaIds: ["lavoro-mentale", "lavoro"], description: "Meno interruzioni, più domande aperte; feedback concreti nelle retrospettive.",
  });

  // ------------------------------------------------------------------ Progetti (8)
  const pThePlan = await world("lavoro", "projects", {
    title: "Sviluppo di THE PLAN", status: "ACTIVE", startDate: "2026-11-01", targetDate: "2027-03-31", progress: 55, goalIds: [gRelease],
    description: "Personal Command System: Task Engine unico, sei aree, Command Center olografico.",
  });
  const pCi = await world("lavoro", "projects", {
    title: "Pipeline CI/CD di THE PLAN", status: "ACTIVE", startDate: "2026-11-20", targetDate: "2026-12-20", progress: 30, goalIds: [gRelease],
    description: "Lint, typecheck, test con PostgreSQL di servizio, build e artefatti a ogni push.",
  });
  const pK8s = await world("lavoro", "projects", {
    title: "Laboratorio Kubernetes locale", status: "PLANNED", startDate: "2027-01-07", progress: 0, areaIds: ["lavoro", "universita"],
    description: "Portare l'API in un cluster locale per capire Deployment, Service e probe.",
  });
  const pEsame = await world("universita", "projects", {
    title: "Preparazione esame ASD · sessione invernale", status: "ACTIVE", startDate: "2026-11-10", targetDate: "2027-01-20", progress: 45, goalIds: [gEsame],
  });
  const pBeat = await world("musica", "projects", {
    title: "Beat «Cortile»", status: "ACTIVE", startDate: "2026-11-22", targetDate: "2026-12-20", progress: 40, goalIds: [gEp], areaIds: ["musica", "rap"],
    bpm: 90, musicalKey: "La minore", genre: "Boom bap", daw: "FL Studio",
    description: "Campione di piano, batteria con swing, basso suonato sull'MPK Mini Plus.",
  });
  const pMix = await world("musica", "projects", {
    title: "Studio di mixing ed equalizzazione", status: "PAUSED", startDate: "2026-10-01", progress: 15, daw: "FL Studio",
    description: "In pausa finché il beat «Cortile» non è arrangiato: si riprende con il mix di prova.",
  });
  const pStrofa = await world("rap", "projects", {
    title: "Strofa «Linee di quartiere»", status: "ACTIVE", startDate: "2026-11-28", progress: 30, goalIds: [gEp], areaIds: ["rap", "musica"],
    bpm: 90, genre: "Boom bap", description: "Sedici barre sul beat «Cortile».",
  });
  const pDiario = await world("allenamento-fisico", "projects", {
    title: "Diario di rientro in palestra (dimostrativo)", status: "ACTIVE", startDate: "2026-11-16", progress: 25, goalIds: [gPallavolo],
    description: "Registro fittizio di sessioni leggere; nessuna indicazione medica.",
  });

  // ------------------------------------------------------------------ Milestone
  await world("lavoro", "milestones", { title: "Mission Architect stabile", projectId: pThePlan, targetDate: "2026-12-05", completed: true });
  await world("lavoro", "milestones", { title: "Versione 1.0 in uso quotidiano", projectId: pThePlan, targetDate: "2027-03-31", completed: false });
  await world("musica", "milestones", { title: "Batteria definitiva", projectId: pBeat, targetDate: "2026-11-30", completed: true });
  await world("musica", "milestones", { title: "Mix di prova esportato", projectId: pBeat, targetDate: "2026-12-20", completed: false });
  await world("universita", "milestones", { title: "Simulazione d'esame superata", goalId: gEsame, targetDate: "2027-01-10", completed: false });
  await world("allenamento-fisico", "milestones", { title: "Primo allenamento di squadra leggero (fittizio)", goalId: gPallavolo, targetDate: "2027-03-01", completed: false });

  // ------------------------------------------------------------------ Argomenti (gerarchie)
  const tAsd = await world("universita", "topics", { title: "Algoritmi e strutture dati", projectId: pEsame });
  const tHeap = await world("universita", "topics", { title: "Heap e code di priorità", parentId: tAsd });
  const tGrafi = await world("universita", "topics", { title: "Grafi: visite e cammini minimi", parentId: tAsd });
  const tInglese = await world("universita", "topics", { title: "Inglese tecnico" });
  const tOld = await world("universita", "topics", { title: "Vecchi appunti di Programmazione 2", description: "Archiviato dopo l'esame." });
  await call("PATCH", `/worlds/universita/topics/${tOld}`, { archived: true });
  const tDevops = await world("lavoro", "topics", { title: "DevOps" });
  const tK8s = await world("lavoro", "topics", { title: "Kubernetes", parentId: tDevops, projectId: pK8s });
  const tCi = await world("lavoro", "topics", { title: "CI/CD", parentId: tDevops, projectId: pCi });
  const tArch = await world("lavoro", "topics", { title: "Architettura di THE PLAN", projectId: pThePlan });
  const tTeoria = await world("musica", "topics", { title: "Teoria musicale" });
  const tAccordi = await world("musica", "topics", { title: "Accordi e intervalli", parentId: tTeoria });
  const tMix = await world("musica", "topics", { title: "Mixing ed equalizzazione", projectId: pMix });
  const tStoria = await world("rap", "topics", { title: "Storia dell'hip-hop" });
  const tOrigini = await world("rap", "topics", { title: "Le origini: il Bronx negli anni '70", parentId: tStoria });
  const tGolden = await world("rap", "topics", { title: "La golden age", parentId: tStoria });
  const tTecnica = await world("rap", "topics", { title: "Tecnica di scrittura" });
  const tRime = await world("rap", "topics", { title: "Rime e assonanze", parentId: tTecnica });
  const tFigure = await world("rap", "topics", { title: "Figure retoriche", parentId: tTecnica });
  const tRientro = await world("allenamento-fisico", "topics", { title: "Rientro alla pallavolo" });
  const tAscolto = await world("lavoro-mentale", "topics", { title: "Ascolto attivo" });

  // ------------------------------------------------------------------ Libri e risorse (6)
  const rHowToRap = await world("rap", "resources", {
    title: "How to Rap — Paul Edwards (scheda bibliografica)", topicId: tTecnica, goalId: gFreestyle,
    url: "https://www.chicagoreviewpress.com/how-to-rap-products-9781556528163.php",
    description: "How to Rap: The Art and Science of the Hip-Hop MC, Chicago Review Press, 2009, prefazione di Kool G Rap. Solo scheda descrittiva: il testo del libro non è incluso.",
  });
  const rK8s = await world("lavoro", "resources", {
    title: "Documentazione ufficiale di Kubernetes", url: "https://kubernetes.io/docs/home/", topicId: tK8s, projectId: pK8s,
    description: "Sezione Concepts: Pod, Deployment, Service.",
  });
  const rActions = await world("lavoro", "resources", {
    title: "Documentazione di GitHub Actions", url: "https://docs.github.com/en/actions", topicId: tCi, projectId: pCi,
  });
  const rClrs = await world("universita", "resources", {
    title: "Introduction to Algorithms — Cormen, Leiserson, Rivest, Stein", topicId: tAsd, goalId: gEsame,
    description: "Testo di riferimento (MIT Press). Capitoli su heap, grafi e cammini minimi.",
  });
  const rDispensa = await world("universita", "resources", {
    title: "Dispensa ASD · heap e grafi (PDF demo)", topicId: tAsd, projectId: pEsame,
    description: "Dispensa originale di esempio: il PDF è allegato alla missione «Preparare l'esame di Algoritmi e Strutture Dati».",
  });
  const rTeoria = await world("musica", "resources", {
    title: "Appunti di teoria: accordi e intervalli", topicId: tAccordi,
    description: "Il contenuto completo è nella nota «Accordi e intervalli» dell'area Musica.",
  });

  // ------------------------------------------------------------------ Università · missioni
  const uEsame = await task({
    title: "Preparare l'esame di Algoritmi e Strutture Dati", areaId: "universita", projectId: pEsame, goalId: gEsame, topicId: tAsd,
    status: "IN_PROGRESS", priority: "HIGH", importance: 5, label: "Esame", dueOn: "2027-01-20", estimatedMinutes: 3600, actualMinutes: 1450,
    tags: ["esame", "asd", "sessione-invernale"], resourceIds: [rClrs, rDispensa],
    description: "Programma: complessità, ordinamenti, heap, alberi di ricerca, grafi, programmazione dinamica.",
    notes: "Strategia: un argomento a settimana, esercizi scritti a mano, simulazione a tempo dieci giorni prima.",
  });
  const uHeap = await task({
    title: "Heap binari e code di priorità", areaId: "universita", parentId: uEsame, topicId: tHeap, projectId: pEsame,
    status: "IN_PROGRESS", priority: "HIGH", importance: 4, scheduledOn: "2026-12-07", estimatedMinutes: 300, actualMinutes: 140,
  });
  await task({
    title: "Implementare un min-heap in TypeScript", areaId: "universita", parentId: uHeap, status: "TODO", priority: "MEDIUM",
    estimatedMinutes: 120, tags: ["codice"], otherAreaIds: ["lavoro"],
    description: "insert, extractMin e buildHeap con test sugli esempi della dispensa.",
  });
  const uGrafi = await task({
    title: "Grafi: BFS, DFS e Dijkstra", areaId: "universita", parentId: uEsame, topicId: tGrafi, projectId: pEsame,
    status: "TODO", priority: "HIGH", importance: 4, dueOn: "2026-12-18", estimatedMinutes: 420,
  });
  const uSimulazione = await task({
    title: "Simulazione d'esame a tempo", areaId: "universita", parentId: uEsame, projectId: pEsame, status: "TODO", priority: "CRITICAL",
    importance: 5, startsAt: "2027-01-10T09:00:00+01:00", endsAt: "2027-01-10T12:00:00+01:00", estimatedMinutes: 180,
    description: "Tre ore, testo di un appello passato, niente appunti.",
  });
  const uOGrande = await task({
    title: "Ripassare complessità e notazione O-grande", areaId: "universita", parentId: uEsame, status: "COMPLETED", priority: "MEDIUM",
    estimatedMinutes: 240, actualMinutes: 200,
  });
  await task({
    title: "Esercizi sugli alberi AVL", areaId: "universita", parentId: uEsame, status: "CANCELLED", priority: "LOW", essential: false,
    notes: "Annullata: gli AVL non sono nel programma di quest'anno.",
  });
  const uStudio = await task({
    title: "Sessione di studio ASD", areaId: "universita", projectId: pEsame, goalId: gEsame, topicId: tAsd, status: "TODO", priority: "MEDIUM",
    importance: 3, estimatedMinutes: 90, tags: ["studio"], description: "Martedì e giovedì sera in biblioteca, telefono in modalità aereo.",
  });
  const uListening = await task({
    title: "Listening: un talk tecnico in inglese", areaId: "universita", otherAreaIds: ["lavoro"], goalId: gInglese, topicId: tInglese,
    status: "TODO", priority: "LOW", importance: 2, estimatedMinutes: 30, tags: ["inglese"],
    description: "Due volte a settimana, quando capita: un talk su DevOps o architettura, prima senza sottotitoli.",
  });
  await task({
    title: "Iscriversi all'appello di gennaio", areaId: "universita", projectId: pEsame, status: "WAITING", priority: "HIGH", importance: 4,
    dueOn: "2026-12-15", notes: "In attesa: le iscrizioni sul portale aprono lunedì 7 dicembre.",
  });

  // ------------------------------------------------------------------ Lavoro · missioni
  const lRilascio = await task({
    title: "Rilascio 0.9 di THE PLAN", areaId: "lavoro", projectId: pThePlan, goalId: gRelease, topicId: tArch, status: "IN_PROGRESS",
    priority: "CRITICAL", importance: 5, label: "Rilascio", dueOn: "2026-12-19", estimatedMinutes: 900, actualMinutes: 380,
    tags: ["rilascio", "the-plan"], description: "Prima versione da usare ogni giorno: missioni, ricorrenze e aree.",
    notes: "La checklist qui sotto è quella di ogni rilascio: si spunta in ordine.",
  });
  const lCi = await task({
    title: "Configurare la pipeline CI", areaId: "lavoro", parentId: lRilascio, projectId: pCi, topicId: tCi, status: "IN_PROGRESS", priority: "HIGH",
    importance: 4, estimatedMinutes: 240, actualMinutes: 180, resourceIds: [rActions], tags: ["ci-cd", "devops"],
    description: "Lint, typecheck e test a ogni push sul ramo dev.",
  });
  await task({
    title: "Job di test con PostgreSQL di servizio", areaId: "lavoro", parentId: lCi, status: "BLOCKED", priority: "HIGH",
    notes: "Bloccato: va scelta la versione di PostgreSQL del servizio (17 come Compose o 18 come l'istanza locale).",
  });
  await task({
    title: "Job di lint e typecheck", areaId: "lavoro", parentId: lCi, status: "COMPLETED", priority: "MEDIUM", estimatedMinutes: 60, actualMinutes: 45,
  });
  const lCd = await task({
    title: "Pipeline CD: build e artefatti", areaId: "lavoro", parentId: lRilascio, projectId: pCi, topicId: tCi, status: "TODO", priority: "HIGH",
    estimatedMinutes: 180,
  });
  const lChecklist = await task({
    title: "Eseguire la checklist di rilascio", areaId: "lavoro", parentId: lRilascio, projectId: pThePlan, status: "TODO", priority: "HIGH",
    scheduledOn: "2026-12-18", estimatedMinutes: 90,
  });
  const lK8s = await task({
    title: "Approfondire Kubernetes: Pod, Deployment e Service", areaId: "lavoro", otherAreaIds: ["universita"], projectId: pK8s, topicId: tK8s,
    status: "TODO", priority: "MEDIUM", importance: 3, scheduledOn: "2027-01-08", estimatedMinutes: 360, resourceIds: [rK8s],
    tags: ["kubernetes", "devops"], links: ["https://kubernetes.io/docs/concepts/"],
  });
  await task({
    title: "Installare un cluster locale (kind o minikube)", areaId: "lavoro", parentId: lK8s, status: "TODO", priority: "LOW", estimatedMinutes: 60,
    notes: "Minikube è già installato da una prova di maggio: verificare la versione prima di scegliere.",
  });
  await task({
    title: "Migrare il frontend a un altro framework", areaId: "lavoro", projectId: pThePlan, status: "CANCELLED", priority: "LOW",
    notes: "Annullata: Vite e React restano la scelta; nessun beneficio concreto.",
  });
  await task({
    title: "Aggiornare le dipendenze di sviluppo", areaId: "lavoro", projectId: pThePlan, status: "TODO", priority: "MEDIUM", dueOn: "2026-12-03",
    estimatedMinutes: 45, notes: "Scaduta da due giorni: lasciata così per vedere come appare una missione in ritardo.",
  });

  // ------------------------------------------------------------------ Musica · missioni
  const mBeat = await task({
    title: "Produrre il beat boom bap «Cortile»", areaId: "musica", otherAreaIds: ["rap"], projectId: pBeat, goalId: gEp, status: "IN_PROGRESS",
    priority: "HIGH", importance: 4, estimatedMinutes: 600, actualMinutes: 240, tags: ["boom-bap", "fl-studio", "mpk-mini"],
    description: "90 BPM, La minore, progressione Am9 – Dm9 – Fmaj7 – E7(♭9). Il file MIDI è nei materiali demo; qui è allegato il piano roll.",
  });
  const mBasso = await task({
    title: "Registrare il basso con l'MPK Mini Plus", areaId: "musica", parentId: mBeat, status: "IN_PROGRESS", priority: "MEDIUM", estimatedMinutes: 90, actualMinutes: 30,
  });
  const mMix = await task({
    title: "Mix di prova e bounce", areaId: "musica", parentId: mBeat, projectId: pBeat, topicId: tMix, status: "TODO", priority: "MEDIUM",
    dueOn: "2026-12-20", estimatedMinutes: 120,
  });
  await task({
    title: "Programmare la batteria con swing al 56%", areaId: "musica", parentId: mBeat, status: "COMPLETED", priority: "MEDIUM", estimatedMinutes: 120, actualMinutes: 150,
  });
  await task({
    title: "Campionare e tagliare il loop di piano", areaId: "musica", parentId: mBeat, status: "COMPLETED", priority: "MEDIUM", estimatedMinutes: 60, actualMinutes: 90,
  });
  const mPiano = await task({
    title: "Esercitazione al piano", areaId: "musica", topicId: tAccordi, status: "TODO", priority: "MEDIUM", importance: 3, estimatedMinutes: 30,
    tags: ["piano"], resourceIds: [rTeoria], description: "Tre volte a settimana, giorni liberi: scale, rivolti della progressione, ear training.",
  });
  await task({
    title: "Studio mixing: EQ sottrattivo e filtro passa-alto", areaId: "musica", projectId: pMix, topicId: tMix, status: "TODO", priority: "LOW",
    importance: 2, estimatedMinutes: 120, description: "Togliere prima di aggiungere: fango sui 200–400 Hz della cassa e del campione.",
  });

  // ------------------------------------------------------------------ Rap · missioni
  const rStrofa = await task({
    title: "Scrivere la strofa «Linee di quartiere»", areaId: "rap", otherAreaIds: ["musica"], projectId: pStrofa, goalId: gEp, topicId: tRime,
    status: "IN_PROGRESS", priority: "HIGH", importance: 4, estimatedMinutes: 300, actualMinutes: 120, tags: ["scrittura", "boom-bap"],
    description: "Sedici barre sul beat «Cortile». La bozza è nella sezione Scrittura e testi dell'area Rap.",
  });
  const rDemo = await task({
    title: "Registrare una demo vocale sul beat", areaId: "rap", parentId: rStrofa, status: "TODO", priority: "MEDIUM", estimatedMinutes: 60,
    description: "Dipende dal mix di prova del beat (area Musica).",
  });
  const rFreestyle = await task({
    title: "Allenamento freestyle", areaId: "rap", goalId: gFreestyle, topicId: tTecnica, status: "TODO", priority: "MEDIUM", importance: 3,
    estimatedMinutes: 20, tags: ["freestyle"], description: "Martedì e sabato sera: tre round da un minuto su beat diversi, parole chiave estratte a caso.",
  });
  const rStoria = await task({
    title: "Percorso di studio sulla storia dell'hip-hop", areaId: "rap", topicId: tStoria, status: "IN_PROGRESS", priority: "LOW", importance: 2,
    description: "Un capitolo alla volta, con ascolti mirati e appunti nella sezione Riferimenti hip-hop.",
  });
  await task({
    title: "La golden age: campionamento e nuove scuole", areaId: "rap", parentId: rStoria, topicId: tGolden, status: "IN_PROGRESS", priority: "LOW", estimatedMinutes: 120, actualMinutes: 40,
  });
  await task({
    title: "Le origini: block party e DJ nel Bronx", areaId: "rap", parentId: rStoria, topicId: tOrigini, status: "COMPLETED", priority: "LOW", estimatedMinutes: 90, actualMinutes: 100,
  });
  await task({
    title: "Leggere How to Rap: la parte sul flow", areaId: "rap", topicId: tTecnica, status: "IN_PROGRESS", priority: "LOW", estimatedMinutes: 240, actualMinutes: 90,
    resourceIds: [rHowToRap], tags: ["lettura"],
  });
  const rDuplicata = await task({ title: "Bozza duplicata della strofa", areaId: "rap", projectId: pStrofa, status: "TODO", priority: "LOW" });
  await call("DELETE", `/tasks/${rDuplicata}`);

  // ------------------------------------------------------------------ Allenamento fisico · missioni (contenuti fittizi)
  const fFisio = await task({
    title: "Appuntamento di fisioterapia (fittizio)", areaId: "allenamento-fisico", goalId: gPallavolo, status: "TODO", priority: "HIGH", importance: 4,
    label: "Appuntamento", startsAt: "2026-12-09T17:00:00+01:00", endsAt: "2026-12-09T17:45:00+01:00", estimatedMinutes: 45,
    notes: "Appuntamento inventato per la demo. Portare il registro delle attività; domande da annotare prima.",
  });
  const fPalestra = await task({
    title: "Allenamento leggero in palestra", areaId: "allenamento-fisico", projectId: pDiario, goalId: gPallavolo, topicId: tRientro,
    status: "TODO", priority: "MEDIUM", importance: 3, estimatedMinutes: 60, tags: ["palestra", "dati-fittizi"],
    description: "Serie dimostrativa: lunedì e giovedì alle 18:00. Le attività registrate sono inventate e non sono indicazioni mediche.",
  });
  const fBorsa = await task({
    title: "Preparare la borsa sportiva", areaId: "allenamento-fisico", status: "TODO", priority: "LOW", scheduledOn: "2026-12-07", estimatedMinutes: 10,
  });
  await task({
    title: "Partita amatoriale del giovedì", areaId: "allenamento-fisico", goalId: gPallavolo, status: "CANCELLED", priority: "LOW",
    notes: "Annullata nella demo: in campo si torna quando lo dice il fisioterapista.",
  });

  // ------------------------------------------------------------------ Lavoro mentale · missioni
  const eRevisione = await task({
    title: "Revisione settimanale", areaId: "lavoro-mentale", otherAreaIds: ["lavoro", "universita"], goalId: gComunicazione, status: "TODO", priority: "HIGH",
    importance: 4, estimatedMinutes: 45, tags: ["revisione"], description: "Domenica alle 18: cosa è andato, cosa no, tre priorità per la settimana.",
  });
  const eAscolto = await task({
    title: "Praticare l'ascolto attivo in una conversazione difficile", areaId: "lavoro-mentale", otherAreaIds: ["lavoro"], goalId: gComunicazione,
    topicId: tAscolto, status: "IN_PROGRESS", priority: "MEDIUM", importance: 3,
  });
  const eFeedback = await task({
    title: "Preparare il feedback per la retrospettiva del team", areaId: "lavoro-mentale", otherAreaIds: ["lavoro"], goalId: gComunicazione,
    status: "TODO", priority: "HIGH", importance: 3, dueAt: "2026-12-11T10:00:00+01:00", estimatedMinutes: 40,
    description: "Fatti, effetto, richiesta: tre punti, nessun giudizio sulle persone.",
  });

  // ------------------------------------------------------------------ Dipendenze valide (anche fra aree)
  await depends(uGrafi, uHeap);
  await depends(uSimulazione, uGrafi);
  await depends(lCd, lCi);
  await depends(lChecklist, lCd);
  await depends(mMix, mBasso);
  await depends(rDemo, mMix);
  await depends(eFeedback, eAscolto);

  // ------------------------------------------------------------------ Checklist (parzialmente completate)
  await checklist(lChecklist, [
    ["Test unitari e di integrazione verdi", true], ["Migrazioni provate su un database isolato", true], ["Changelog aggiornato", false],
    ["Backup verificato del database personale", false], ["Tag di versione", false], ["Smoke test dopo il rilascio", false],
  ]);
  await checklist(uHeap, [["sift-up e sift-down a mano", true], ["build-heap in O(n): dimostrazione", true], ["heapsort su carta", false], ["Esercizio 1 della dispensa", false]]);
  await checklist(rStrofa, [["Tema e immagini", true], ["Prime 8 barre", true], ["Seconde 8 barre", false], ["Rilettura ad alta voce sul beat", false]]);
  await checklist(fBorsa, [["Scarpe da pallavolo", true], ["Borraccia", true], ["Asciugamano", false], ["Cambio completo", false], ["Lucchetto per l'armadietto", false]]);
  await checklist(eAscolto, [["Riformulare prima di rispondere", true], ["Fare domande aperte", true], ["Non interrompere fino alla fine", false]]);

  // ------------------------------------------------------------------ Allegati reali (formati supportati: PDF, PNG, JPEG)
  await attach(uEsame, "dispensa-asd-heap-grafi.pdf");
  await attach(mBeat, "cortile-piano-roll.png");
  await attach(fPalestra, "registro-attivita-sportive.pdf");

  // ------------------------------------------------------------------ Ricorrenze e occorrenze
  // Sessione di studio: martedì e giovedì alle 18:30 dal 17 novembre.
  await recur(uStudio, { kind: "weekly", anchorDate: "2026-11-17", interval: 1, weekdays: [2, 4], time: "18:30" });
  await occurrence(uStudio, "2026-11-17", { status: "completed" });
  await occurrence(uStudio, "2026-11-19", { status: "completed", notes: "Heap: sift-down capito bene." });
  await occurrence(uStudio, "2026-11-24", { status: "skipped", notes: "Saltata: consegna di lavoro." });
  await occurrence(uStudio, "2026-11-26", { status: "completed" });
  await occurrence(uStudio, "2026-12-01", { scheduledDate: "2026-12-02", scheduledTime: "17:00" });
  await occurrence(uStudio, "2026-12-01", { status: "completed", notes: "Spostata a mercoledì." });
  await occurrence(uStudio, "2026-12-03", { status: "completed" });
  await occurrence(uStudio, "2026-12-10", { scheduledDate: "2026-12-11", scheduledTime: "19:00", notes: "Giovedì c'è il ricevimento: sposto a venerdì." });

  // Listening in inglese: obiettivo di due volte a settimana, giorni liberi.
  await recur(uListening, { kind: "weekly-target", anchorDate: "2026-11-16", timesPerWeek: 2 });
  for (const [monday, done] of [["2026-11-16", 2], ["2026-11-23", 1], ["2026-11-30", 1]] as const) {
    const week = await slots(uListening, monday);
    for (const slot of week.slice(0, done)) await occurrence(uListening, slot.key, { status: "completed" });
  }

  // Piano: tre volte a settimana.
  await recur(mPiano, { kind: "weekly-target", anchorDate: "2026-11-16", timesPerWeek: 3 });
  for (const [monday, done, skipped] of [["2026-11-16", 3, 0], ["2026-11-23", 2, 1], ["2026-11-30", 2, 0]] as const) {
    const week = await slots(mPiano, monday);
    for (const slot of week.slice(0, done)) await occurrence(mPiano, slot.key, { status: "completed" });
    for (const slot of week.slice(done, done + skipped)) await occurrence(mPiano, slot.key, { status: "skipped", notes: "Settimana piena." });
  }

  // Freestyle: martedì e sabato alle 21:30 (stasera è sabato: occorrenza di oggi ancora da fare).
  await recur(rFreestyle, { kind: "weekly", anchorDate: "2026-11-17", interval: 1, weekdays: [2, 6], time: "21:30" });
  for (const day of ["2026-11-17", "2026-11-21", "2026-11-24", "2026-12-01"]) await occurrence(rFreestyle, day, { status: "completed" });
  await occurrence(rFreestyle, "2026-11-28", { status: "skipped", notes: "Concerto in città." });

  // Allenamento leggero: lunedì e giovedì alle 18:00 (coerente con il registro allegato).
  await recur(fPalestra, { kind: "weekly", anchorDate: "2026-11-16", interval: 1, weekdays: [1, 4], time: "18:00" });
  for (const day of ["2026-11-16", "2026-11-19", "2026-11-23", "2026-12-03"]) await occurrence(fPalestra, day, { status: "completed" });
  await occurrence(fPalestra, "2026-11-26", { status: "skipped", notes: "Esame e consegna in ufficio." });
  await occurrence(fPalestra, "2026-11-30", { scheduledDate: "2026-12-01", scheduledTime: "19:00" });
  await occurrence(fPalestra, "2026-11-30", { status: "completed", notes: "Spostata a martedì." });

  // Revisione settimanale: domenica alle 18:00.
  await recur(eRevisione, { kind: "weekly", anchorDate: "2026-11-15", interval: 1, weekdays: [7], time: "18:00" });
  await occurrence(eRevisione, "2026-11-15", { status: "completed" });
  await occurrence(eRevisione, "2026-11-22", { scheduledDate: "2026-11-23", scheduledTime: "08:30", notes: "Domenica fuori casa: fatta lunedì mattina." });
  await occurrence(eRevisione, "2026-11-22", { status: "completed" });
  await occurrence(eRevisione, "2026-11-29", { status: "completed", notes: "Settimana buona: tre priorità su tre." });

  // ------------------------------------------------------------------ Completamento automatico (attivato dopo i sottotask)
  for (const id of [uEsame, mBeat, rStoria]) await call("PATCH", `/tasks/${id}`, { autoCompleteChildren: true });

  // ------------------------------------------------------------------ Calendario
  await call("POST", "/calendar-events", {
    title: "Fisioterapia (appuntamento fittizio)", taskId: fFisio, startsAt: "2026-12-09T17:00:00+01:00", endsAt: "2026-12-09T17:45:00+01:00", flexibility: "FIXED",
    notes: "Evento dimostrativo.",
  });
  count.events++;
  await call("POST", "/calendar-events", {
    title: "Ricevimento del docente di ASD", projectId: pEsame, startsAt: "2026-12-10T11:00:00+01:00", endsAt: "2026-12-10T11:30:00+01:00", flexibility: "FIXED",
  });
  count.events++;
  await call("POST", "/schedule-blocks", { taskId: uHeap, startsAt: "2026-12-07T15:00:00+01:00", endsAt: "2026-12-07T17:00:00+01:00", flexibility: "FLEXIBLE" });
  await call("POST", "/schedule-blocks", { taskId: mBasso, startsAt: "2026-12-06T16:00:00+01:00", endsAt: "2026-12-06T17:30:00+01:00", flexibility: "FLEXIBLE" });
  await call("POST", "/schedule-blocks", { taskId: lCi, startsAt: "2026-12-08T09:30:00+01:00", endsAt: "2026-12-08T12:30:00+01:00", flexibility: "FIXED" });
  count.blocks += 3;

  // ------------------------------------------------------------------ Contenuti specialistici delle aree (records)
  // Università
  await world("universita", "records", { kind: "exam", title: "Esame ASD · appello del 20 gennaio", date: "2027-01-20", subject: "Algoritmi e Strutture Dati", progress: 45, status: "ACTIVE", projectId: pEsame, goalId: gEsame, taskIds: [uEsame] });
  await world("universita", "records", { kind: "course", title: "Algoritmi e Strutture Dati", subject: "Informatica · secondo anno", progress: 50, status: "ACTIVE", topicId: tAsd });
  await world("universita", "records", { kind: "study-session", title: "Heap: sift-down ed esercizi", date: "2026-12-02", subject: "ASD", durationMinutes: 90, actualMinutes: 105, status: "COMPLETED", topicId: tHeap, taskIds: [uStudio] });
  await world("universita", "records", { kind: "study-session", title: "Ripasso O-grande", date: "2026-12-04", subject: "ASD", durationMinutes: 60, actualMinutes: 50, status: "COMPLETED", taskIds: [uOGrande] });
  await world("universita", "records", { kind: "language", title: "Inglese tecnico", subject: "Inglese · obiettivo B2", progress: 30, status: "ACTIVE", goalId: gInglese, topicId: tInglese, taskIds: [uListening] });
  // Lavoro
  await world("lavoro", "records", { kind: "note", title: "Documento di architettura tecnica", text: text("architettura-tecnica-the-plan.md"), status: "COMPLETED", projectId: pThePlan, topicId: tArch, taskIds: [lRilascio] });
  await world("lavoro", "records", { kind: "skill", title: "Kubernetes", subject: "DevOps", progress: 15, status: "PLANNED", topicId: tK8s, taskIds: [lK8s] });
  await world("lavoro", "records", { kind: "note", title: "Appunti · Kubernetes per chi viene da Compose", text: text("appunti-kubernetes.md"), topicId: tK8s });
  await world("lavoro", "records", { kind: "work-activity", title: "Revisione dell'architettura del Task Engine", date: "2026-12-03", durationMinutes: 120, actualMinutes: 150, status: "COMPLETED", projectId: pThePlan });
  // Musica
  const recAccordi = await world("musica", "records", { kind: "note", title: "Accordi e intervalli", text: text("accordi-e-intervalli.md"), topicId: tAccordi, taskIds: [mPiano] });
  await world("musica", "records", { kind: "music-theory", title: "Armonia: triadi, settime e none", subject: "Teoria", progress: 40, status: "ACTIVE", topicId: tTeoria });
  await world("musica", "records", { kind: "piano-practice", title: "Scale di La minore e rivolti", date: "2026-12-02", subject: "Pianoforte", durationMinutes: 30, actualMinutes: 35, status: "COMPLETED", taskIds: [mPiano] });
  await world("musica", "records", { kind: "music-production", title: "«Cortile» · arrangiamento", date: "2026-12-04", subject: "FL Studio · MPK Mini Plus", progress: 40, status: "ACTIVE", projectId: pBeat, taskIds: [mBeat] });
  await world("musica", "records", { kind: "sound-design", title: "EQ sottrattivo sulla cassa", date: "2026-11-29", subject: "Mixing", durationMinutes: 45, actualMinutes: 40, status: "PAUSED", projectId: pMix, topicId: tMix });
  // Rap
  await world("rap", "records", { kind: "lyrics", title: "Bozza · «Linee di quartiere»", text: text("bozza-linee-di-quartiere.txt"), status: "ACTIVE", projectId: pStrofa, taskIds: [rStrofa] });
  await world("rap", "records", {
    kind: "rhymes", title: "Raccolta rime e assonanze", subject: "Rime per «Linee di quartiere»", status: "ACTIVE", topicId: tRime,
    text: "Rime piene: conta / sconta / affronta · sera / sincera / bandiera · mano / piano / lontano\nAssonanze (stesse vocali): cassa / rullante (a-a) · silenzi / compromessi (e-i) · cemento / momento\nMultisillabiche: «passo di chi conta» / «tasto che non sconta»\nParole chiave per il freestyle: cortile, campetto, quaderno, metro, nona, inverno",
  });
  await world("rap", "records", { kind: "reading", title: "How to Rap · scheda", subject: "Paul Edwards", progress: 40, status: "ACTIVE", text: text("scheda-how-to-rap.md"), topicId: tTecnica });
  await world("rap", "records", { kind: "freestyle", title: "Tre round su beat diversi", date: "2026-12-01", subject: "Parole chiave casuali", durationMinutes: 20, actualMinutes: 25, status: "COMPLETED", taskIds: [rFreestyle] });
  await world("rap", "records", { kind: "freestyle", title: "Round a 90 BPM sul beat «Cortile»", date: "2026-11-24", subject: "Tema: il quartiere", durationMinutes: 20, actualMinutes: 20, status: "COMPLETED", taskIds: [rFreestyle] });
  await world("rap", "records", {
    kind: "hip-hop-reference", title: "Le origini: block party e DJ", subject: "Bronx, anni '70", topicId: tOrigini,
    text: "Feste di quartiere all'aperto, il DJ al centro: i break delle canzoni funk allungati alternando due copie dello stesso disco. L'MC nasce come chi presenta e anima la festa. Le quattro discipline: DJing, MCing, breaking, writing.",
  });
  await world("rap", "records", {
    kind: "note", title: "Figure retoriche nel rap", topicId: tFigure,
    text: "Similitudine: «come il piano che studio la sera».\nMetafora: «il cortile fa da cassa».\nAnafora: ripetere l'inizio di più barre per costruire tensione.\nAllitterazione: suoni consonantici ripetuti per il ritmo (es. «passo, piano, pieno»).\nIperbole e doppio senso: usarli poco, ma nel punto giusto della strofa.",
  });
  // Allenamento fisico (fittizio)
  await world("allenamento-fisico", "records", { kind: "physio", title: "Seduta di fisioterapia (fittizia)", date: "2026-12-09", durationMinutes: 45, status: "PLANNED", goalId: gPallavolo, taskIds: [fFisio], text: "Appuntamento inventato per la demo. Nessuna diagnosi o indicazione: le note reali le scrive solo il professionista." });
  await world("allenamento-fisico", "records", { kind: "workout", title: "Cyclette e palleggio in coppia", date: "2026-12-03", durationMinutes: 60, actualMinutes: 60, status: "COMPLETED", projectId: pDiario, taskIds: [fPalestra] });
  await world("allenamento-fisico", "records", { kind: "workout", title: "Cyclette e bagher contro il muro", date: "2026-12-01", durationMinutes: 60, actualMinutes: 65, status: "COMPLETED", projectId: pDiario, taskIds: [fPalestra] });
  await world("allenamento-fisico", "records", {
    kind: "recovery-journal", title: "Diario delle sessioni · settimana 30 nov – 6 dic (dimostrativo)", date: "2026-12-04", projectId: pDiario,
    text: "DATI FITTIZI. Due sessioni su due, una spostata di un giorno. Sensazioni annotate da 1 a 10 nel foglio «registro-attivita-sportive». Nessuna indicazione medica in questo diario.",
  });
  // Lavoro mentale
  await world("lavoro-mentale", "records", {
    kind: "journal", title: "Pagina di diario — ESEMPIO FITTIZIO", date: "2026-12-04", subject: "Una giornata piena",
    text: "Questa pagina è inventata per mostrare la sezione Diario.\n\nMattina in università, pomeriggio sul rilascio, sera al piano. Mi sono accorto di aver interrotto due volte un collega: domani provo a riformulare prima di rispondere. Cosa ha funzionato: lista corta, telefono lontano.",
  });
  await world("lavoro-mentale", "records", {
    kind: "communication", title: "Appunti sull'ascolto attivo", date: "2026-12-02", subject: "Ascolto attivo", topicId: tAscolto, taskIds: [eAscolto],
    text: "1. Lasciare finire: la risposta può aspettare.\n2. Riformulare: «quindi per te il problema è…?»\n3. Domande aperte: cosa, come, che cosa ti servirebbe.\n4. Nominare l'emozione senza giudicarla.\n5. Chiudere con un passo concreto concordato.",
  });
  await world("lavoro-mentale", "records", {
    kind: "reflection", title: "Riflessione dimostrativa sull'equilibrio", date: "2026-11-29", subject: "Studio, lavoro e musica nella stessa settimana", principleKey: "equilibrio",
    text: "Riflessione di esempio collegata al principio Equilibrio già presente nel manifesto (nessun nuovo principio). Quando una sola area prende tutto lo spazio, le altre diventano debiti: meglio tre sessioni brevi di piano che una lunga rimandata.",
  });
  await world("lavoro-mentale", "records", { kind: "review", title: "Revisione del 29 novembre", date: "2026-11-29", taskIds: [eRevisione], text: "Andato: tre sessioni di studio, beat quasi arrangiato. Non andato: freestyle saltato sabato. Priorità: CI, heap, strofa." });

  // Resources pointing at the notes that hold their content.
  await call("PATCH", `/worlds/musica/resources/${rTeoria}`, { recordId: recAccordi });

  return count;
}
