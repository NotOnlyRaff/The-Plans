import type { SavingsGlance } from "../strategy/savings.js";
import type { TaskPriority, TaskStatus } from "./missions.js";

/**
 * Sprint 09.2 · lettura canonica «che cosa conta oggi».
 *
 * - principale: l'antenato più alto ancora presente di un ramo con almeno una missione aperta;
 * - passo: ogni missione aperta sotto una principale, a qualunque livello. I passi di una serie contano solo se
 *   appartengono alla seduta di oggi ancora da finire (o se hanno una scadenza propria rilevante oggi);
 * - oggi: giorno civile Europe/Rome;
 * - "planned-past": arretrato di oggi, pianificato per un giorno passato e senza scadenza. Si presenta come
 *   «Pianificata il 14 dic, non svolta», mai come scadenza o «Scaduta»;
 * - priorità effettiva: quella del candidato che spiega il posto, mai una combinazione di missioni diverse.
 */
export type FocusReasonKind =
  | "overdue" | "due-today" | "rescheduled-today" | "session-today" | "planned-today" | "planned-past"
  | "due-later" | "session-later" | "planned-later" | "undated";

export interface FocusReason {
  kind: FocusReasonKind;
  /** Giorno civile che spiega la ragione; null quando la missione non ha date. */
  date: string | null;
  time: string | null;
  /** Identità originaria della seduta (09.1), anche dopo Ripianifica. */
  occurrenceKey?: string;
  originalDate?: string | null;
}

export interface FocusProgress {
  done: number;
  total: number;
  /** "session": passi della seduta indicata dalla ragione. "steps": passi diretti della missione. */
  of: "session" | "steps";
}

/** La missione che spiega il posto: data, motivo, priorità e stato vengono tutti da qui. */
export interface FocusLead {
  taskId: string;
  title: string;
  /** False quando è la principale stessa. */
  isStep: boolean;
  status: TaskStatus;
  priority: TaskPriority;
  /** In corso: stato della missione oppure seduta di oggi già iniziata. */
  inProgress: boolean;
  reason: FocusReason;
  progress: FocusProgress | null;
  /** Sprint 09.5.B · cifra raccolta dalla missione che spiega il posto: distinta dai passi, mai usata per l'ordine. */
  savings?: SavingsGlance;
  /** Antenati fra la principale e il passo, esclusi entrambi. */
  path: { id: string; title: string }[];
}

export interface FocusMission {
  id: string;
  title: string;
  /** Valori salvati sulla principale: la promozione non li cambia mai. */
  status: TaskStatus;
  priority: TaskPriority;
  version: number;
  areaIds: string[];
  isSeries: boolean;
  band: "today" | "other";
  lead: FocusLead;
  nextStep: { taskId: string; title: string } | null;
  progress: FocusProgress | null;
  /** Sprint 09.5.B · cifra raccolta dalla principale, accanto ai passi e mai fusa con loro. */
  savings?: SavingsGlance;
  openSteps: number;
  /** Passi mostrati aprendo il ramo: quelli della seduta di oggi per una serie, altrimenti le figlie dirette non annullate. */
  stepCount: number;
  /** La principale è fuori dal mondo richiesto: compare solo come contesto del passo. */
  contextOnly: boolean;
  /** Missioni trovate dalla ricerca dentro il ramo (vuoto senza ricerca). */
  matches: { taskId: string; title: string }[];
}

/** Una riga del ramo aperto, nell'ordine manuale del 09.1: i passi completati restano al loro posto. */
export interface FocusStep {
  id: string;
  parentId: string | null;
  /** 1 per le figlie dirette della principale. */
  depth: number;
  title: string;
  status: TaskStatus;
  priority: TaskPriority;
  version: number;
  reason: FocusReason;
  /** Una serie dentro il ramo si gestisce dal suo Dossier, seduta per seduta. */
  isSeries: boolean;
}

export interface FocusBranch {
  id: string;
  /**
   * "steps": missioni figlie. "session": passi della seduta di oggi, spuntabili solo lì.
   * "template": struttura di una serie senza seduta oggi, in sola lettura.
   */
  of: "steps" | "session" | "template";
  session: { key: string; version: number; originalDate: string | null } | null;
  steps: FocusStep[];
}

/** Tutti i numeri usano lo stesso ambito e gli stessi filtri. */
export interface FocusCounts {
  main: number;
  openSteps: number;
  mainToday: number;
}

export interface FocusPage {
  today: string;
  timezone: "Europe/Rome";
  scope: { areaId: string | null; q: string };
  counts: FocusCounts;
  items: FocusMission[];
  offset: number;
  hasMore: boolean;
}

export interface FocusOverview {
  today: string;
  timezone: "Europe/Rome";
  counts: FocusCounts;
  top: FocusMission[];
  /** Una voce per mondo, più «none» per Senza mondo: una sola lettura per tutte le anteprime. */
  worlds: Record<string, { counts: FocusCounts; top: FocusMission | null }>;
}
