import type { BodyDraftExercise, BodyDraftMission, BodyDraftRequest, BodyDraftView, BodyPrescription } from "@the-plan/contracts/world-body";
import type { MissionOperation } from "@the-plan/contracts/proposals";
import { MissionError, type Queryable } from "../../mission/db.js";
import { foldText, matchExerciseNames, type ExerciseMatch } from "./match.js";
import { matchableExercises } from "./catalog.js";

/**
 * Sprint 09.5.A · bozza di una scheda THE BODY preparata da JARVIS.
 *
 * Il modello può indicare gli esercizi per nome (`{ name }`), per id letto dal catalogo (`{ exerciseId }`) o per riferimento a
 * un esercizio personale creato nella stessa bozza (`{ exerciseRef: "$x" }`). Il server risolve i nomi con la stessa regola
 * dell'Atlante: un nome trovato diventa l'id dell'esercizio, un nome ambiguo o mancante resta fuori dalla scheda ed è
 * elencato. Le operazioni salvate contengono solo id e riferimenti: la conferma non ripete la ricerca.
 */

export type BodyOp = { op: string; [key: string]: unknown };

/** Prefissi delle voci di `unsupported` (compatibili con la scheda del 09.4). */
export const unmatchedPrefix = "Esercizio non trovato nel catalogo: ";
export const ambiguousPrefix = "Esercizio da scegliere: ";

export const weekdayLabels = ["", "Lunedì", "Martedì", "Mercoledì", "Giovedì", "Venerdì", "Sabato", "Domenica"] as const;
export const weekdayShort = ["", "Lun", "Mar", "Mer", "Gio", "Ven", "Sab", "Dom"] as const;
const kindLabels: Record<string, string> = { single: "Allenamento singolo", weekly: "Settimanale", progressive: "Progressiva" };

const isRecord = (value: unknown): value is Record<string, unknown> => Boolean(value) && typeof value === "object" && !Array.isArray(value);
const asArray = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
const isRef = (value: unknown): value is string => typeof value === "string" && /^\$[A-Za-z0-9_-]{1,40}$/u.test(value);

interface LooseExercise { exerciseId?: unknown; exerciseRef?: unknown; name?: unknown; prescription?: unknown; blockLabel?: unknown }

/** Ogni voce di esercizio delle operazioni, con la funzione che la sostituisce (o la toglie) nella copia risolta. */
function exerciseSlots(operations: BodyOp[]) {
  const slots: { entry: LooseExercise; owner: unknown[]; }[] = [];
  for (const op of operations) {
    if (op.op === "createProgram" && isRecord(op.program) && isRecord(op.program.structure)) {
      for (const phase of asArray(op.program.structure.phases)) for (const week of asArray(isRecord(phase) ? phase.weeks : null))
        for (const day of asArray(isRecord(week) ? week.days : null)) for (const session of asArray(isRecord(day) ? day.sessions : null))
          for (const block of asArray(isRecord(session) ? session.blocks : null)) if (isRecord(block) && Array.isArray(block.exercises))
            for (const entry of block.exercises) if (isRecord(entry)) slots.push({ entry, owner: block.exercises });
    }
    if (op.op === "createSession" && isRecord(op.session) && Array.isArray(op.session.exercises)) {
      for (const entry of op.session.exercises) if (isRecord(entry)) slots.push({ entry, owner: op.session.exercises });
    }
  }
  return slots;
}

/**
 * Risolve i nomi degli esercizi. Restituisce le operazioni pronte per la validazione canonica, le voci non incluse e
 * l'esito di ogni nome (per la scheda nella chat).
 */
export async function resolveBodyOperations(db: Queryable, raw: unknown, modelUnmatched: string[]) {
  if (!Array.isArray(raw)) throw new MissionError(400, "Le operazioni devono essere un elenco.");
  const operations = structuredClone(raw) as BodyOp[];
  if (operations.some((op) => !isRecord(op) || typeof op.op !== "string")) throw new MissionError(400, "Ogni operazione deve indicare «op».");

  // Esercizi personali proposti nella stessa bozza: il nome chiesto li raggiunge senza passare dal catalogo.
  const created = new Map<string, string>();
  for (const op of operations) {
    if (op.op !== "createExercise") continue;
    if (!isRef(op.ref)) throw new MissionError(400, "createExercise richiede un riferimento «ref» come $nuovo.");
    if (created.has(op.ref)) throw new MissionError(400, `Riferimento ${op.ref} ripetuto.`);
    const name = isRecord(op.exercise) && typeof op.exercise.nameIt === "string" ? op.exercise.nameIt : "";
    created.set(op.ref, name);
  }
  const createdByName = new Map([...created].map(([ref, name]) => [foldText(name), ref]));

  const slots = exerciseSlots(operations);
  const names = [...new Set(slots.filter(({ entry }) => entry.exerciseId === undefined && entry.exerciseRef === undefined && typeof entry.name === "string")
    .map(({ entry }) => String(entry.name).trim()).filter((name) => name && !createdByName.has(foldText(name))))];
  const extra = [...new Set(modelUnmatched.map((name) => name.trim()).filter((name) => name && !names.some((other) => foldText(other) === foldText(name)) && !createdByName.has(foldText(name))))];
  const pool = names.length || extra.length ? await matchableExercises(db) : [];
  const matches = new Map<string, ExerciseMatch>();
  for (const match of matchExerciseNames([...names, ...extra], pool)) matches.set(foldText(match.name), match);

  const requests: BodyDraftRequest[] = [];
  const seen = new Set<string>();
  const remember = (request: BodyDraftRequest) => {
    const key = foldText(request.name);
    if (seen.has(key)) return;
    seen.add(key);
    requests.push(request);
  };
  for (const { entry, owner } of slots) {
    const clean: LooseExercise = { prescription: entry.prescription };
    if (entry.blockLabel !== undefined) clean.blockLabel = entry.blockLabel;
    if (isRef(entry.exerciseRef) || isRef(entry.exerciseId)) {
      const ref = String(isRef(entry.exerciseRef) ? entry.exerciseRef : entry.exerciseId);
      if (!created.has(ref)) throw new MissionError(400, `Il riferimento ${ref} non corrisponde a un esercizio creato nella bozza.`);
      clean.exerciseId = ref;
      remember({ name: typeof entry.name === "string" && entry.name.trim() ? entry.name.trim() : created.get(ref)!, status: "new", exerciseId: null, exerciseName: created.get(ref)!, candidates: [] });
    } else if (entry.exerciseId !== undefined) {
      clean.exerciseId = entry.exerciseId;
    } else if (typeof entry.name === "string" && entry.name.trim()) {
      const name = entry.name.trim();
      const ref = createdByName.get(foldText(name));
      if (ref) {
        clean.exerciseId = ref;
        remember({ name, status: "new", exerciseId: null, exerciseName: created.get(ref)!, candidates: [] });
      } else {
        const match = matches.get(foldText(name))!;
        remember({ name, status: match.status, exerciseId: match.exercise?.id ?? null, exerciseName: match.exercise?.nameIt ?? null, candidates: match.candidates.map(({ id, nameIt }) => ({ id, nameIt })) });
        if (match.status === "found") clean.exerciseId = match.exercise.id;
      }
    } else {
      throw new MissionError(400, "Ogni esercizio della scheda richiede «name», «exerciseId» o «exerciseRef».");
    }
    owner[owner.indexOf(entry)] = clean.exerciseId === undefined ? undefined : clean;
  }
  // Le voci senza esercizio risolto escono dalla scheda; i blocchi rimasti vuoti anche.
  for (const op of operations) {
    if (op.op === "createProgram" && isRecord(op.program) && isRecord(op.program.structure)) {
      for (const phase of asArray(op.program.structure.phases)) for (const week of asArray(isRecord(phase) ? phase.weeks : null))
        for (const day of asArray(isRecord(week) ? week.days : null)) for (const session of asArray(isRecord(day) ? day.sessions : null)) {
          if (!isRecord(session) || !Array.isArray(session.blocks)) continue;
          for (const block of session.blocks) if (isRecord(block) && Array.isArray(block.exercises)) block.exercises = block.exercises.filter(Boolean);
          session.blocks = session.blocks.filter((block) => !isRecord(block) || !Array.isArray(block.exercises) || block.exercises.length > 0);
        }
    }
    if (op.op === "createSession" && isRecord(op.session) && Array.isArray(op.session.exercises)) op.session.exercises = op.session.exercises.filter(Boolean);
  }
  for (const name of extra) {
    const match = matches.get(foldText(name))!;
    // Il modello lo dava per mancante: se il server trova un candidato lo propone come scelta, mai come voce della scheda.
    remember({ name, status: match.status === "missing" ? "missing" : "ambiguous", exerciseId: null, exerciseName: null, candidates: match.candidates.map(({ id, nameIt }) => ({ id, nameIt })) });
  }
  const unsupported = requests.flatMap((request) => request.status === "missing" ? [`${unmatchedPrefix}«${request.name}»`]
    : request.status === "ambiguous" ? [`${ambiguousPrefix}«${request.name}»${request.candidates.length ? `: ${request.candidates.map((c) => c.nameIt).join(", ")}` : ""}`] : []);
  return { operations, requests, unsupported };
}

/** «4 × 6–8 · 60 kg · rec. 90 s · RPE 8». */
export function prescriptionText(p: BodyPrescription | undefined | null) {
  if (!p) return "";
  const parts: string[] = [];
  const reps = p.repsMin != null && p.repsMax != null && p.repsMax !== p.repsMin ? `${p.repsMin}–${p.repsMax}` : p.repsMin ?? p.repsMax ?? null;
  if (p.sets != null && reps != null) parts.push(`${p.sets} × ${reps}`);
  else if (p.sets != null) parts.push(p.sets === 1 ? "1 serie" : `${p.sets} serie`);
  else if (reps != null) parts.push(`${reps} rip.`);
  if (p.durationSeconds != null) parts.push(p.durationSeconds >= 60 && p.durationSeconds % 60 === 0 ? `${p.durationSeconds / 60} min` : `${p.durationSeconds} s`);
  if (p.distanceMeters != null) parts.push(`${p.distanceMeters} m`);
  if (p.loadKg != null) parts.push(`${p.loadKg} kg`);
  else if (p.loadNote) parts.push(p.loadNote);
  if (p.restSeconds != null) parts.push(`rec. ${p.restSeconds >= 60 && p.restSeconds % 60 === 0 ? `${p.restSeconds / 60} min` : `${p.restSeconds} s`}`);
  if (p.rpe != null) parts.push(`RPE ${p.rpe}`);
  if (p.rir != null) parts.push(`RIR ${p.rir}`);
  if (p.tempo) parts.push(`tempo ${p.tempo}`);
  return parts.join(" · ");
}

/** Missione collegata a una scheda (F6): quanto la bozza deve dire e quanto la conferma deve creare. */
export interface MissionLinkInput { title?: string; startsOn: string; endsOn?: string | null; maxOccurrences?: number | null }

interface ProgramShape {
  title: string;
  structure: { phases: { label: string; weeks: { label: string; days: { label: string; weekday?: number | null; sessions: { key: string; title: string; blocks: { label: string; exercises: { exerciseId: string; prescription: BodyPrescription }[] }[] }[] }[] }[] }[] };
}

/** Sessioni distinte della scheda con i giorni della settimana in cui cadono. */
export function programSeries(program: ProgramShape) {
  const series: { title: string; weekdays: number[]; exerciseIds: string[] }[] = [];
  for (const phase of program.structure.phases) for (const week of phase.weeks) for (const day of week.days) for (const session of day.sessions) {
    const exerciseIds = [...new Set(session.blocks.flatMap((block) => block.exercises.map((item) => item.exerciseId)))];
    const same = series.find((item) => item.title === session.title && item.exerciseIds.join() === exerciseIds.join());
    const weekday = day.weekday ?? null;
    if (same) { if (weekday && !same.weekdays.includes(weekday)) same.weekdays.push(weekday); }
    else series.push({ title: session.title, weekdays: weekday ? [weekday] : [], exerciseIds });
  }
  for (const item of series) item.weekdays.sort((a, b) => a - b);
  return series;
}

const shortDate = (date: string) => new Intl.DateTimeFormat("it-IT", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(`${date}T00:00:00Z`));

/**
 * Operazioni di missione per una scheda: una sola sessione → missione padre ricorrente con gli esercizi come passi;
 * più sessioni → missione padre con una figlia ricorrente per sessione, ciascuna con i suoi esercizi come passi.
 * Il progresso è per seduta (Sprint 09.1): la scheda originale non cambia mai.
 */
export function missionPlan(program: ProgramShape, link: MissionLinkInput, names: Map<string, string>) {
  const series = programSeries(program);
  if (series.some((item) => !item.weekdays.length)) throw new MissionError(400, "Per collegare una missione ogni giorno della scheda deve avere il giorno della settimana (1 = lunedì … 7 = domenica).");
  const title = (link.title?.trim() || program.title).slice(0, 200);
  const rule = (weekdays: number[]) => ({ kind: "weekly", anchorDate: link.startsOn, interval: 1, weekdays, endDate: link.endsOn ?? null, maxOccurrences: link.maxOccurrences ?? null });
  const description = `Scheda THE BODY «${program.title}»: una seduta per ogni giorno previsto, con il proprio progresso.`;
  const step = (id: string) => (names.get(id) ?? id).slice(0, 200);
  const operations: MissionOperation[] = [{ op: "create", ref: "$scheda", fields: { title, description, areaId: "allenamento-fisico" } }];
  const layout: BodyDraftMission["layout"] = series.length === 1 ? "single" : "per-session";
  if (layout === "single") {
    series[0]!.exerciseIds.forEach((id, index) => operations.push({ op: "create", ref: `$e${index + 1}`, parentRef: "$scheda", fields: { title: step(id), areaId: "allenamento-fisico" } }));
    operations.push({ op: "setRecurrence", task: "$scheda", rule: rule(series[0]!.weekdays) } as MissionOperation);
  } else {
    series.forEach((item, s) => {
      const ref = `$s${s + 1}` as `$${string}`;
      operations.push({ op: "create", ref, parentRef: "$scheda", fields: { title: item.title.slice(0, 200), areaId: "allenamento-fisico" } });
      item.exerciseIds.forEach((id, index) => operations.push({ op: "create", ref: `${ref}e${index + 1}` as `$${string}`, parentRef: ref, fields: { title: step(id), areaId: "allenamento-fisico" } }));
      operations.push({ op: "setRecurrence", task: ref, rule: rule(item.weekdays) } as MissionOperation);
    });
  }
  if (operations.length > 25) throw new MissionError(400, "La scheda ha troppi esercizi per una missione collegata (massimo 25 voci fra missione, sedute e passi).");
  const allDays = [...new Set(series.flatMap((item) => item.weekdays))].sort((a, b) => a - b);
  const until = link.endsOn ? ` al ${shortDate(link.endsOn)}` : link.maxOccurrences ? ` per ${link.maxOccurrences} sedute` : "";
  const view: BodyDraftMission = {
    title, weekdays: allDays, startsOn: link.startsOn, endsOn: link.endsOn ?? null, maxOccurrences: link.maxOccurrences ?? null, layout,
    schedule: `${allDays.map((day) => weekdayShort[day]).join(", ")} dal ${shortDate(link.startsOn)}${until}`,
    series: series.map((item) => ({ title: item.title, weekdays: item.weekdays.map((day) => weekdayShort[day]).join(", "), steps: item.exerciseIds.map(step) })),
  };
  return { operations, view };
}

/** La bozza in forma leggibile: giorni con il loro nome, sessioni, esercizi con prescrizione, esiti dei nomi chiesti. */
export function describeBody(operations: BodyOp[], names: Map<string, string>, requests: BodyDraftRequest[]): BodyDraftView {
  const created = new Map(operations.filter((op) => op.op === "createExercise").map((op) => [String(op.ref), op.exercise as { nameIt: string; pattern: string }]));
  const exercise = (item: { exerciseId: string; prescription?: BodyPrescription }): BodyDraftExercise => ({
    exerciseId: item.exerciseId, isNew: created.has(item.exerciseId),
    name: created.get(item.exerciseId)?.nameIt ?? names.get(item.exerciseId) ?? item.exerciseId,
    prescription: prescriptionText(item.prescription),
  });
  const view: BodyDraftView = { requests, programs: [], sessions: [], plans: [], newExercises: [...created].map(([ref, e]) => ({ ref, nameIt: e.nameIt, pattern: e.pattern })) };
  for (const op of operations) {
    if (op.op === "createProgram") {
      const program = op.program as ProgramShape & { kind: string; notes?: string };
      const multiPhase = program.structure.phases.length > 1;
      let sessionCount = 0;
      const ids = new Set<string>();
      const groups = program.structure.phases.flatMap((phase) => phase.weeks.map((week) => ({
        label: [multiPhase ? phase.label : null, phase.weeks.length > 1 ? week.label : null].filter(Boolean).join(" · ") || null,
        days: week.days.map((day) => ({
          label: day.label, weekday: day.weekday ?? null, weekdayLabel: day.weekday ? weekdayLabels[day.weekday] ?? null : null,
          sessions: day.sessions.map((session) => {
            sessionCount += 1;
            return { title: session.title, blocks: session.blocks.map((block) => ({ label: block.label, exercises: block.exercises.map((item) => { ids.add(item.exerciseId); return exercise(item); }) })) };
          }),
        })),
      })));
      const link = op.mission as MissionLinkInput | undefined;
      view.programs.push({
        title: program.title, kind: program.kind as BodyDraftView["programs"][number]["kind"], kindLabel: kindLabels[program.kind] ?? program.kind, notes: program.notes ?? "",
        groups, sessionCount, exerciseCount: ids.size,
        mission: link ? missionPlan(program, link, new Map([...names, ...[...created].map(([ref, e]) => [ref, e.nameIt] as const)])).view : null,
      });
    } else if (op.op === "createSession") {
      const session = op.session as { title: string; plannedFor?: string | null; exercises: { exerciseId: string; prescription?: BodyPrescription }[] };
      view.sessions.push({ title: session.title, plannedFor: session.plannedFor ?? null, exercises: session.exercises.map(exercise) });
    }
  }
  return view;
}

/** Voci confrontabili di una bozza: «Sessione · Esercizio» → prescrizione. */
function flatten(view: BodyDraftView) {
  const items = new Map<string, { label: string; prescription: string }>();
  const multi = view.programs.length + view.sessions.length > 1;
  for (const program of view.programs) for (const group of program.groups) for (const day of group.days) for (const session of day.sessions) {
    const where = [multi ? program.title : null, session.title].filter(Boolean).join(" · ");
    for (const block of session.blocks) for (const exercise of block.exercises) items.set(`${where}|${exercise.name}`, { label: `${exercise.name} (${where})`, prescription: exercise.prescription });
  }
  for (const session of view.sessions) for (const exercise of session.exercises) items.set(`${session.title}|${exercise.name}`, { label: `${exercise.name} (${session.title})`, prescription: exercise.prescription });
  return items;
}

/**
 * Sprint 09.5.A · che cosa è cambiato fra due revisioni della stessa bozza: esercizi aggiunti e tolti, prescrizioni,
 * giorni, missione collegata. Una frase breve per la chat («Squat con bilanciere: 3 × 8 → 4 × 8 · Aggiunto: Leg curl seduto»).
 */
export function diffBodyViews(before: BodyDraftView, after: BodyDraftView) {
  const a = flatten(before);
  const b = flatten(after);
  const added = [...b].filter(([key]) => !a.has(key)).map(([, item]) => item.label);
  const removed = [...a].filter(([key]) => !b.has(key)).map(([, item]) => item.label);
  const changed = [...b].filter(([key, item]) => a.has(key) && a.get(key)!.prescription !== item.prescription)
    .map(([key, item]) => `${item.label}: ${a.get(key)!.prescription || "senza prescrizione"} → ${item.prescription || "senza prescrizione"}`);
  const renamed: { from: string; to: string }[] = [];
  before.programs.forEach((program, index) => {
    const next = after.programs[index];
    if (next && next.title !== program.title) renamed.push({ from: program.title, to: next.title });
    const days = (view: typeof program) => view.groups.flatMap((group) => group.days.map((day) => day.weekdayLabel ?? day.label)).join(", ");
    if (next && days(program) !== days(next)) changed.push(`Giorni: ${days(program)} → ${days(next)}`);
    if (next && Boolean(program.mission) !== Boolean(next.mission)) changed.push(next.mission ? `Aggiunta la missione collegata «${next.mission.title}»` : "Tolta la missione collegata");
    else if (next?.mission && program.mission && next.mission.schedule !== program.mission.schedule) changed.push(`Missione: ${program.mission.schedule} → ${next.mission.schedule}`);
  });
  const parts = [
    ...renamed.map((item) => `Rinominata «${item.from}» in «${item.to}»`),
    ...(added.length ? [`Aggiunt${added.length === 1 ? "o" : "i"}: ${added.join(", ")}`] : []),
    ...(removed.length ? [`Tolt${removed.length === 1 ? "o" : "i"}: ${removed.join(", ")}`] : []),
    ...changed,
  ];
  return { added, removed, renamed, changed, summary: parts.length ? parts.join(" · ") : "Nessuna differenza nella scheda" };
}
