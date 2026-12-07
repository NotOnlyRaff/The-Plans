import { useEffect, useState } from "react";
import { announceMissionChange, missionRequest, mutateMission, useMissionData } from "../../missions/missionClient";

/** Sprint 07 · THE ACADEMY client: every call goes to the API under `/world/academy` (same error and conflict conventions as missions). */
export const academyPath = (path: string) => `/world/academy${path}`;

export function useAcademy<T>(path: string | null) {
  return useMissionData<T>(path === null ? null : academyPath(path));
}

export const academyGet = <T,>(path: string) => missionRequest<T>(academyPath(path));

/** Same as `useAcademy`, plus the browser time at which the answer arrived (to correct server-clock timers without reading the clock during render). */
async function timedRequest<T>(path: string, init?: RequestInit) {
  const data = await missionRequest<T>(path, init);
  return { ...data, receivedAt: Date.now() };
}
export function useAcademyTimed<T extends object>(path: string | null) {
  return useMissionData<T & { receivedAt: number }>(path === null ? null : academyPath(path), timedRequest as (path: string, init?: RequestInit) => Promise<T & { receivedAt: number }>);
}

export function academySend<T = unknown>(path: string, method: "POST" | "PUT" | "PATCH" | "DELETE", input?: unknown) {
  return mutateMission<T>(academyPath(path), method, input);
}

export interface UploadedFile { id: string; filename: string; mime: string; size: number; width: number | null; height: number | null; deduplicated: boolean }

/** Binary upload of a PDF, PNG or JPEG (magic bytes checked by the API, stored locally, never sent elsewhere). */
export async function academyUpload(file: File) {
  const headers = { "Content-Type": "application/octet-stream", "X-File-Name": encodeURIComponent(file.name) };
  const result = await missionRequest<UploadedFile>(academyPath("/files"), { method: "POST", body: await file.arrayBuffer(), headers });
  announceMissionChange();
  return result;
}

export const fileUrl = (id: string) => `/api/world/academy/files/${id}`;

// ── Labels (Italian UI, English identifiers) ────────────────────────────────
export const subjectKindLabel: Record<string, string> = { subject: "Materia", topic: "Argomento", course: "Corso", path: "Percorso", language: "Lingua", collection: "Raccolta" };
export const moduleLabel: Record<string, string> = {
  intro: "Introduzione", program: "Programma", notes: "Appunti", library: "Biblioteca", exercises: "Esercizi", exams: "Esami", review: "Ripasso", sessions: "Sessioni", progress: "Progressi",
};
export const moduleSlug: Record<string, string> = { intro: "", program: "programma", notes: "appunti", library: "biblioteca", exercises: "esercizi", exams: "esami", review: "ripasso", sessions: "sessioni", progress: "progressi" };
export const slugModule: Record<string, string> = Object.fromEntries(Object.entries(moduleSlug).filter(([, v]) => v).map(([k, v]) => [v, k]));
export const learningStateLabel: Record<string, string> = {
  to_study: "Da studiare", studying: "In studio", read: "Letto", understood: "Compreso", applied: "Applicato", to_review: "Da ripassare", verified: "Verificato",
};
export const certaintyLabel: Record<string, string> = { confirmed: "Confermata", provisional: "Provvisoria", estimated: "Stimata", unknown: "Data sconosciuta" };
export const sittingStatusLabel: Record<string, string> = { scheduled: "In programma", changed: "Data cambiata", cancelled: "Annullato", held: "Svolto" };
export const bookingLabel: Record<string, string> = { none: "Nessuna prenotazione", planned: "Da prenotare", booked: "Prenotato", cancelled: "Prenotazione annullata" };
export const examModeLabel: Record<string, string> = { written: "Scritto", oral: "Orale", written_oral: "Scritto e orale", project: "Progetto", practical: "Prova pratica", other: "Altro" };
export const outcomeLabel: Record<string, string> = { pending: "In attesa", passed: "Superato", failed: "Non superato", withdrawn: "Ritirato", absent: "Assente", declined: "Voto rifiutato" };
export const sessionKindLabel: Record<string, string> = { study: "Studio", review: "Ripasso", exercises: "Esercizi", reading: "Lettura", exam_prep: "Preparazione esame", other: "Altro" };
export const sessionStatusLabel: Record<string, string> = { planned: "Pianificata", running: "In corso", paused: "In pausa", completed: "Completata", abandoned: "Interrotta", cancelled: "Annullata" };
export const lessonKindLabel: Record<string, string> = { lesson: "Lezione", lab: "Laboratorio", exercise_class: "Esercitazione", office_hours: "Ricevimento", seminar: "Seminario" };
export const resourceKindLabel: Record<string, string> = {
  pdf: "PDF", handout: "Dispensa", slides: "Slide", document: "Documento", image: "Immagine", chart: "Grafico", photo: "Foto", book: "Libro", article: "Articolo",
  video: "Video", recording: "Registrazione", website: "Sito web", teacher_material: "Materiale del docente", past_exam: "Prova d’esame precedente", other: "Altro",
};
export const consultLabel: Record<string, string> = { to_read: "Da leggere", reading: "In lettura", read: "Letto", reference: "Di consultazione" };
export const provenanceLabel: Record<string, string> = { real_exam: "Esame reale", teacher: "Docente", user: "Personale", generated: "Generata", official: "Ufficiale", personal: "Personale", import: "Importata", other: "Altro" };
export const exerciseKindLabel: Record<string, string> = { math: "Matematica", theory: "Teoria", programming: "Programmazione", text: "Testo", other: "Altro" };
export const exerciseSourceLabel: Record<string, string> = { official: "Ufficiale", teacher: "Docente", past_exam: "Esame passato", book: "Libro", personal: "Personale", generated: "Generato" };
export const attemptOutcomeLabel: Record<string, string> = { unassessed: "Da valutare", correct: "Corretto", partial: "Parziale", wrong: "Errato" };
export const evaluationLabel: Record<string, string> = { none: "nessuna valutazione", self: "autovalutazione", manual: "correzione manuale", deterministic: "verifica automatica", jarvis: "JARVIS" };
export const errorCauseLabel: Record<string, string> = { unknown: "Non chiara", concept: "Concetto", method: "Metodo", calculation: "Calcolo", reading: "Lettura della traccia", memory: "Memoria", distraction: "Distrazione", other: "Altro" };
export const errorStatusLabel: Record<string, string> = { open: "Aperto", reviewing: "In revisione", resolved: "Risolto" };
export const pageKindLabel: Record<string, string> = { notes: "Appunti", summary: "Riassunto", lesson: "Lezione", outline: "Schema", definitions: "Definizioni", other: "Altro" };
export const materialLabel: Record<string, string> = { ribbon: "Nastro di tessuto", card: "Cartoncino", leather: "Linguetta in pelle" };

// ── Dates (Europe/Rome civil dates; instants shown in local time) ───────────
export function romeToday(now = new Date()) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Rome", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}
export function addDays(date: string, days: number) {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
export function mondayOf(date: string) {
  const day = new Date(`${date}T12:00:00Z`).getUTCDay() || 7;
  return addDays(date, 1 - day);
}
export function daysBetween(from: string, to: string) {
  return Math.round((Date.parse(`${to}T12:00:00Z`) - Date.parse(`${from}T12:00:00Z`)) / 86_400_000);
}
export function formatDate(value: string | null | undefined, style: "short" | "long" | "weekday" = "short") {
  if (!value) return "Data non indicata";
  const d = new Date(`${value.slice(0, 10)}T12:00:00`);
  if (style === "weekday") return d.toLocaleDateString("it-IT", { weekday: "long", day: "numeric", month: "long" });
  return d.toLocaleDateString("it-IT", style === "long" ? { day: "numeric", month: "long", year: "numeric" } : { day: "numeric", month: "short" });
}
export function formatTime(value: string | null | undefined) {
  return value ? new Date(value).toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit" }) : "";
}
export function formatDuration(seconds: number) {
  const h = Math.floor(seconds / 3600); const m = Math.floor((seconds % 3600) / 60); const s = Math.floor(seconds % 60);
  return h ? `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}` : `${m}:${String(s).padStart(2, "0")}`;
}
export function formatMinutes(minutes: number) {
  if (!minutes) return "0 min";
  const h = Math.floor(minutes / 60); const m = Math.round(minutes % 60);
  return h ? `${h} h${m ? ` ${m} min` : ""}` : `${m} min`;
}
/** A local date-time input value (YYYY-MM-DDTHH:MM) → ISO instant. */
export const localToIso = (value: string) => (value ? new Date(value).toISOString() : null);

/** Fewer effects (no 3D, no paper noise, no page turns): persisted locally; reduced motion is always honoured. */
const lightKey = "the-plan.academy.light";
export function useLightMode() {
  const [light, setLight] = useState(() => localStorage.getItem(lightKey) === "1");
  useEffect(() => { localStorage.setItem(lightKey, light ? "1" : "0"); }, [light]);
  return [light, setLight] as const;
}

export function useReducedMotion() {
  const [reduced, setReduced] = useState(() => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false);
  useEffect(() => {
    const query = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    if (!query) return;
    const update = () => setReduced(query.matches);
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);
  return reduced;
}

export function useNarrow(width = 900) {
  const [narrow, setNarrow] = useState(() => window.matchMedia?.(`(max-width: ${width}px)`).matches ?? false);
  useEffect(() => {
    const query = window.matchMedia?.(`(max-width: ${width}px)`);
    if (!query) return;
    const update = () => setNarrow(query.matches);
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, [width]);
  return narrow;
}

/** Ticks once per second while `running` (display only: the timer itself is computed by the server). */
export function useTicker(running: boolean) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!running) return;
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [running]);
  return now;
}

export function errorText(reason: unknown) {
  return reason instanceof Error ? reason.message : "Operazione non riuscita.";
}
