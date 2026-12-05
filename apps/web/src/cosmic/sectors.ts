import type { IconName } from "./Icon";

export type OrbitPoint = readonly [x: number, y: number];

export interface SectorTaskStats {
  pendingTasks: number;
  completedTasks: number;
  highPriorityTasks?: number;
}

export interface Sector {
  id: string;
  title: string;
  orbitalLabel: string;
  areas: readonly string[];
  accent: string;
  icon: IconName;
  orbit: { wide: OrbitPoint; compact: OrbitPoint };
}

export const sectors: readonly Sector[] = [
  { id: "universita", title: "Università", orbitalLabel: "Università", areas: ["Studio", "Lingue"], accent: "#439eff", icon: "study", orbit: { wide: [29, 24], compact: [23, 24] } },
  { id: "lavoro", title: "Lavoro", orbitalLabel: "Lavoro", areas: ["Progetti"], accent: "#f3b35d", icon: "work", orbit: { wide: [74, 21], compact: [76, 20] } },
  { id: "musica", title: "Musica", orbitalLabel: "Musica", areas: ["Studio Piano", "Produzione"], accent: "#a47afe", icon: "music", orbit: { wide: [81, 49], compact: [88, 42] } },
  { id: "rap", title: "Rap", orbitalLabel: "Rap", areas: ["Studio Rime", "Lettura Libri", "Freestyle"], accent: "#eb64c2", icon: "rap", orbit: { wide: [70, 76], compact: [76, 68] } },
  { id: "allenamento-fisico", title: "Allenamento Fisico", orbitalLabel: "Fisico", areas: ["Ginocchio", "Fisioterapia"], accent: "#61dcbc", icon: "training", orbit: { wide: [31, 80], compact: [27, 74] } },
  { id: "lavoro-mentale", title: "Lavoro Mentale", orbitalLabel: "Equilibrio", areas: ["Equilibrio", "Comunicazione"], accent: "#93e6fa", icon: "mind", orbit: { wide: [19, 53], compact: [12, 49] } },
];

export function sectorHref(sector: Sector) {
  return `#/settori/${sector.id}`;
}
