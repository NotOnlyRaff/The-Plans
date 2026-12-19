import type { TaskStatus } from "../core/missions.js";

/**
 * Sprint 09.5.B · missioni di risparmio. Importi in centesimi di EUR, percentuali intere.
 *
 * Una missione è collegata a una sola posizione `savings` del Centro Economico: missione, Centro Economico e
 * THE BRIEFCASE leggono lo stesso saldo. Versamenti e prelievi non sono movimenti economici e non cambiano
 * entrate, uscite o liquidità. La cifra raccolta non si somma mai al progresso dei passi.
 */
export type SavingsKind = "deposit" | "withdrawal";

/** Ritmo necessario per arrivare in tempo: un calcolo, mai un versamento programmato. */
export interface SavingsPace { days: number; weekCents: number; monthCents: number }

export interface SavingsSummary {
  positionId: string;
  title: string;
  /** Versione della posizione: ogni scrittura la richiede e la aumenta. */
  version: number;
  taskId: string | null;
  openingCents: number;
  savedCents: number;
  targetCents: number | null;
  /** Zero quando la cifra è raggiunta o superata; null senza cifra obiettivo. */
  remainingCents: number | null;
  overCents: number;
  /** Intera, arrotondata per difetto: 100 compare solo a cifra raggiunta; può superare 100. */
  percent: number | null;
  reached: boolean;
  due: string | null;
  /** La data viene dalla scadenza della missione, non dal risparmio. */
  dueFromMission: boolean;
  /** Solo con una scadenza futura e la cifra non ancora raggiunta. */
  pace: SavingsPace | null;
}

export interface SavingsMission extends SavingsSummary {
  mission: { id: string; title: string; status: TaskStatus; areaId: string | null } | null;
}

/** Risparmi collegati a missioni; `earmarkedCents` è il totale accantonato di tutte le posizioni, come nel Centro Economico. */
export interface SavingsOverview {
  today: string;
  items: SavingsMission[];
  /** Posizioni di risparmio non collegate a una missione: si possono collegare a una missione esistente. */
  unlinked: SavingsMission[];
  savedCents: number;
  earmarkedCents: number | null;
}

export interface SavingsCorrection { at: string; fromCents: number; toCents: number; fromDay: string; toDay: string; fromNote: string; toNote: string }

export interface SavingsContribution {
  id: string;
  kind: SavingsKind;
  cents: number;
  day: string;
  note: string;
  state: "active" | "reversed";
  createdAt: string;
  reversedAt: string | null;
  source: { entryId: string; title: string; day: string; cents: number } | null;
  /** Dalla più vecchia alla più recente. */
  corrections: SavingsCorrection[];
}

export interface SavingsHistory { savings: SavingsMission; items: SavingsContribution[]; total: number; hasMore: boolean }

/** Entrata effettiva da cui destinare una parte al risparmio, senza registrarla due volte. */
export interface SavingsSource { entryId: string; title: string; day: string; cents: number; remainingCents: number }

/** Cifra raccolta accanto al progresso dei passi nelle missioni in primo piano. */
export interface SavingsGlance { savedCents: number; targetCents: number; percent: number; reached: boolean }

/** Operazione di una bozza di JARVIS, con il saldo prima e dopo. */
export interface SavingsDraftItem {
  op: "deposit" | "withdraw" | "correct" | "create" | "createMission";
  title: string;
  taskId: string | null;
  /** Importo del versamento, del prelievo o della riga corretta; null quando si crea l'obiettivo. */
  cents: number | null;
  previousCents: number | null;
  day: string | null;
  previousDay: string | null;
  note: string;
  beforeCents: number;
  afterCents: number;
  targetCents: number | null;
  /** Percentuale dopo l'operazione. */
  percent: number | null;
  due: string | null;
}
export interface SavingsDraftView { items: SavingsDraftItem[] }
