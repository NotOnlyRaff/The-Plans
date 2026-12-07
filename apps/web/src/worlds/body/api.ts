import { announceMissionChange, missionRequest, mutateMission, useMissionData } from "../../missions/missionClient";

/** Sprint 07 · THE BODY client: every call goes to the API under `/world/body` (same error and conflict conventions as missions). */
export const bodyPath = (path: string) => `/world/body${path}`;

export function useBody<T>(path: string | null) {
  return useMissionData<T>(path === null ? null : bodyPath(path));
}

export const bodyGet = <T,>(path: string) => missionRequest<T>(bodyPath(path));

export function bodySend<T = unknown>(path: string, method: "POST" | "PUT" | "PATCH" | "DELETE", input?: unknown) {
  return mutateMission<T>(bodyPath(path), method, input);
}

/** Binary upload of an image or PDF (magic bytes are checked by the API). */
export async function bodyUpload(kind: string, ownerId: string, file: File, meta: { title?: string; author?: string; license?: string } = {}) {
  const headers: Record<string, string> = { "Content-Type": "application/octet-stream", "X-File-Name": encodeURIComponent(file.name) };
  if (meta.title) headers["X-File-Title"] = encodeURIComponent(meta.title);
  if (meta.author) headers["X-File-Author"] = encodeURIComponent(meta.author);
  if (meta.license) headers["X-File-License"] = encodeURIComponent(meta.license);
  const result = await missionRequest<{ id: string }>(bodyPath(`/files/${kind}/${ownerId}`), { method: "POST", body: await file.arrayBuffer(), headers });
  announceMissionChange();
  return result;
}

export const fileUrl = (url: string) => `/api${url}`;

export const levelLabel: Record<string, string> = { base: "Base", intermedio: "Intermedio", avanzato: "Avanzato" };
export const patternLabel: Record<string, string> = {
  squat: "Squat", hinge: "Cerniera d’anca", lunge: "Affondo / monopodalico", "push-horizontal": "Spinta orizzontale", "push-vertical": "Spinta verticale",
  "pull-horizontal": "Trazione orizzontale", "pull-vertical": "Trazione verticale", carry: "Trasporto", core: "Core", rotation: "Rotazione", isolation: "Isolamento",
  jump: "Salto", locomotion: "Locomozione", mobility: "Mobilità", balance: "Equilibrio", unclassified: "Non classificato",
};
export const purposeLabel: Record<string, string> = {
  strength: "Forza", hypertrophy: "Ipertrofia", power: "Potenza", endurance: "Resistenza", mobility: "Mobilità", stability: "Stabilità", control: "Controllo",
  balance: "Equilibrio", conditioning: "Condizionamento", prehab: "Prevenzione", recovery: "Recupero", health: "Salute",
};
export const equipmentLabel: Record<string, string> = {
  bodyweight: "Corpo libero", barbell: "Bilanciere", dumbbell: "Manubri", kettlebell: "Kettlebell", cable: "Cavi", machine: "Macchina", band: "Elastico", bench: "Panca",
  "pullup-bar": "Sbarra", box: "Box", trx: "Anelli / TRX", ball: "Palla", "foam-roller": "Foam roller", sled: "Slitta", rope: "Corde", mat: "Tappetino", step: "Gradino", landmine: "Landmine", plate: "Disco",
};
export const sideLabel: Record<string, string> = { left: "Sinistro", right: "Destro", bilateral: "Bilaterale", none: "—", unknown: "Non noto" };
export const kindLabel: Record<string, string> = { region: "Regione", group: "Gruppo", muscle: "Muscolo", head: "Capo", portion: "Porzione", joint: "Articolazione", ligament: "Legamento", tendon: "Tendine", meniscus: "Menisco", cartilage: "Cartilagine", bone: "Osso", fascia: "Fascia" };

export function formatDate(value: string | null | undefined, precision: string = "day") {
  if (!value) return "Data non nota";
  const d = new Date(`${value.slice(0, 10)}T12:00:00`);
  if (precision === "year") return String(d.getFullYear());
  if (precision === "month") return d.toLocaleDateString("it-IT", { month: "long", year: "numeric" });
  return d.toLocaleDateString("it-IT", { day: "numeric", month: "short", year: "numeric" });
}

export function formatDuration(seconds: number) {
  const h = Math.floor(seconds / 3600); const m = Math.floor((seconds % 3600) / 60); const s = seconds % 60;
  return h ? `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}` : `${m}:${String(s).padStart(2, "0")}`;
}

/** Eco mode (no 3D, fewer effects) persists locally; reduced motion is always honoured. */
export function ecoMode() {
  return localStorage.getItem("the-plan.body.eco") === "1";
}
export function setEcoMode(on: boolean) {
  localStorage.setItem("the-plan.body.eco", on ? "1" : "0");
}
