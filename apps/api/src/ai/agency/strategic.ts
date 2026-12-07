import type { AgentDataCategory, AgentPermissionKey, StrategicMode, StrategicPerspective, StrategicRunOptions } from "@the-plan/contracts/agent";
import type { ProposalSourceRef, StrategyOperation } from "@the-plan/contracts/proposals";
import type { Pool } from "pg";
import { evaluateDossier } from "../../decision/dossier.js";
import { evaluateConditions, readStandaloneConditions } from "../../life/conditions.js";
import { indicatorStatuses } from "../../life/indicators.js";
import { collectCandidates } from "../../life/signals.js";
import { clipPeriod, economicSituation, euros, timeSituation } from "../../life/situation.js";
import { today } from "../../life/common.js";
import { plusDay } from "../../mission/planning.js";
import { goalProgress, relationIssues } from "../../strategic/goals.js";
import { readHorizon } from "../../strategic/horizon.js";
import { AiError } from "../errors.js";
import type { AiEnvironment } from "../runtime.js";
import { canShare } from "./permissions.js";
import { createStrategyProposal } from "./proposals.js";
import { s } from "./schema.js";
import { strategyOperationsSchema } from "./strategicProposals.js";
import { registerTool, type ToolContext, type ToolOutput } from "./tools.js";

/**
 * Sprint 06.5 · JARVIS Strategic Intelligence.
 * One JARVIS with four behaviours (modes) and seven reasoning lenses (perspectives) applied inside a single generation.
 * Every figure comes from the deterministic engines (Temporal, Economic, Decision Lab, Strategic Life): the model interprets,
 * it never computes scores or percentages, and it never writes. Economic content is a category of its own: it is read
 * and shared only with `read.economy` / `share.economy`, also when it is derived (dossiers, scenarios, seasons, signals).
 */

export const strategicModes: readonly StrategicMode[] = ["observer", "advisor", "architect", "strategic-guardian"];
export const strategicPerspectives: readonly StrategicPerspective[] = ["architect", "analyst", "strategist", "red-team", "opportunity-scout", "mediator", "advisor"];

const modeText: Record<StrategicMode, string> = {
  observer: "OSSERVATORE: descrivi lo stato e i segnali con fatti verificati. Nessun consiglio non richiesto, nessuna proposta.",
  advisor: "CONSULENTE: interpreta i fatti, evidenzia tensioni e alternative, raccomanda con motivazioni. Nessuna proposta di modifica.",
  architect: "ARCHITETTO: puoi preparare proposte strategiche (proposals.strategy) che il proprietario conferma o seleziona in parte. Mai scritture dirette.",
  "strategic-guardian": "GUARDIANO STRATEGICO: controlla coerenza, condizioni, relazioni obsolete, cicli, fotografie superate e soglie. Segnala, non modificare.",
};
const perspectiveText: Record<StrategicPerspective, string> = {
  architect: "Architetto (struttura: obiettivi, relazioni, dipendenze)",
  analyst: "Analista (solo numeri dei motori deterministici, con la loro natura: effettivo, previsto, stima, ipotesi, sconosciuto)",
  strategist: "Stratega (direzione, priorità, orizzonti, alternative)",
  "red-team": "Red Team (cosa può andare storto, ipotesi deboli, dati mancanti)",
  "opportunity-scout": "Esploratore di opportunità (sinergie, risorse condivise, finestre di tempo)",
  mediator: "Mediatore (conflitti fra obiettivi e aree, compromessi espliciti)",
  advisor: "Consigliere (sintesi finale e prossimo passo concreto)",
};
export const modeLabels: Record<StrategicMode, string> = { observer: "Observer", advisor: "Advisor", architect: "Architect", "strategic-guardian": "Strategic Guardian" };

export function readStrategicOptions(value: unknown): StrategicRunOptions | null {
  if (value === undefined || value === null) return null;
  const raw = value as { mode?: unknown; perspectives?: unknown; analysisId?: unknown };
  if (typeof raw !== "object" || !strategicModes.includes(raw.mode as StrategicMode)) throw new AiError("invalid_strategic", "Modalità strategica non valida.", { httpStatus: 400 });
  const perspectives = raw.perspectives === undefined ? [] : raw.perspectives;
  if (!Array.isArray(perspectives) || perspectives.length > 7 || perspectives.some((entry) => !strategicPerspectives.includes(entry as StrategicPerspective))) {
    throw new AiError("invalid_strategic", "Prospettive non valide.", { httpStatus: 400 });
  }
  const analysisId = raw.analysisId === undefined || raw.analysisId === null ? null : String(raw.analysisId);
  if (analysisId !== null && !/^[0-9a-f-]{36}$/iu.test(analysisId)) throw new AiError("invalid_strategic", "Analisi non valida.", { httpStatus: 400 });
  return { mode: raw.mode as StrategicMode, perspectives: [...new Set(perspectives as StrategicPerspective[])], analysisId: analysisId?.toLowerCase() ?? null };
}

/** Only Architect may prepare proposals: the other modes do not even see propose tools. Limits and permissions are never raised. */
export function toolsForMode<T extends { category: string }>(tools: T[], options: StrategicRunOptions | null): T[] {
  if (!options || options.mode === "architect") return tools;
  return tools.filter((tool) => tool.category !== "propose");
}

/** Mode and perspectives as reasoning instructions of the same single generation (never one call per perspective). */
export function strategicInstructions(options: StrategicRunOptions | null) {
  if (!options) return "";
  const lenses = options.perspectives?.length ? options.perspectives : strategicPerspectives.slice(0, 3);
  return `

MODALITÀ STRATEGICA DI JARVIS: ${modeText[options.mode]}
Prospettive da applicare in QUESTA sola risposta, in sezioni brevi e distinte: ${lenses.map((key) => perspectiveText[key]).join("; ")}.
Regole strategiche: distingui sempre FATTI (letti con gli strumenti), STIME e PREVISIONI (dai motori, con la loro natura), IPOTESI (di scenario) e DATI MANCANTI.
Non inventare percentuali, punteggi universali o probabilità. Un'ipotesi non diventa mai un movimento economico effettivo. Nessun pagamento.
Se mancano autorizzazioni (es. economia), dichiaralo invece di supporre i valori.${options.analysisId ? `\nStai lavorando dentro l'analisi guidata ${options.analysisId}: leggila con strategy.record.` : ""}`;
}

/* ---------- economic redaction (derived data keeps its category) ---------- */

const economicKey = /econom|Eur$|Euros?$|^cents$|Cents$|reserve|^balance|^opening$|^closing$|^minimum$/u;
/** Removes economic fields and economic conditions/metrics from any nested value. */
export function redactEconomy(value: unknown): unknown {
  if (Array.isArray(value)) return value.filter((entry) => !economicEntry(entry)).map(redactEconomy);
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).filter(([key]) => !economicKey.test(key)).map(([key, entry]) => [key, redactEconomy(entry)]));
  }
  return value;
}
function economicEntry(value: unknown) {
  if (typeof value === "string") return /^economic-/u.test(value);
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  return Object.values(value).some((entry) => typeof entry === "string" && /^economic-/u.test(entry));
}
const mentionsMoney = (text: string) => /€|\beur\b|econom|liquidit|saldo|riserva/iu.test(text);
function containsEconomicData(value: unknown): boolean {
  if (Array.isArray(value)) return value.some(containsEconomicData);
  if (value && typeof value === "object") return economicEntry(value) || Object.entries(value).some(([key, entry]) =>
    entry != null && entry !== false && (economicKey.test(key) || containsEconomicData(entry)));
  return false;
}

/** Purpose decides the gate: a local reading needs `read.economy`; a result for the provider also needs `share.economy`. */
export function economyAllowed(permissions: Set<AgentPermissionKey>, purpose: "local" | "provider") {
  return purpose === "local" ? permissions.has("read.economy") : canShare(permissions, "economy");
}

/* ---------- deterministic builders (shared by tools and the local advisor) ---------- */

export async function strategicOverview(pool: Pool) {
  const [horizon, issues, indicators] = await Promise.all([readHorizon(pool, 200), relationIssues(pool), indicatorStatuses(pool, null, 60)]);
  const goals = horizon.entities.filter((entity) => entity.kind === "goal");
  const seasons = (await pool.query<{ id: string; title: string; version: number; mode: string; from: string; to: string; active: boolean }>(
    `select id,title,version,data->>'mode' as mode,data->>'from' as "from",data->>'to' as "to",coalesce((data->>'active')::boolean,false) as active
     from the_plan.strategic_records where kind='season' and status='active' order by data->>'from' desc limit 10`)).rows;
  const records = (await pool.query<{ id: string; kind: string; title: string; version: number; status: string }>(
    `select id,kind,title,version,status from the_plan.strategic_records where kind in ('vision','scenario','dossier','decision','analysis','review') and status<>'archived'
     order by updated_at desc limit 40`)).rows;
  return {
    goals: goals.slice(0, 80).map((goal) => ({ id: goal.id, title: goal.title, status: goal.status, targetDate: goal.targetDate, horizon: goal.horizon, areaIds: goal.areaIds,
      timing: goal.targetDate ? "data precisa" : goal.horizon ? "periodo indicativo" : "senza scadenza" })),
    goalsTruncated: goals.length > 80,
    relations: horizon.relations.filter((relation) => goals.some((goal) => goal.id === relation.from)).slice(0, 100),
    relationIssues: issues.slice(0, 30),
    indicators: indicators.items.map((item) => ({ id: item.id, goalId: item.goalId, title: item.title, evidence: item.evidence, nature: item.nature, unit: item.unit,
      current: item.current, target: item.target, remaining: item.remaining, reached: item.reached, stale: item.stale, measuredAt: item.measuredAt })),
    seasons,
    records,
    notes: ["Gli indicatori riportano valori e distanza dal target, non percentuali o punteggi.", "evidence: actual = effettivo, planned = previsto, estimate = stima, hypothesis = ipotesi, missing = mancante."],
  };
}

export async function strategicGoal(pool: Pool, goalId: string) {
  const goal = (await pool.query<{ id: string; title: string; status: string; targetDate: string | null; horizon: string | null; archived: boolean; revision: string; areaIds: string[] }>(
    `select g.id,g.title,g.status::text as status,g.target_date::text as "targetDate",g.horizon::text as horizon,g.archived_at is not null as archived,g.updated_at::text as revision,
      coalesce((select array_agg(area_id order by area_id) from the_plan.goal_areas where goal_id=g.id),'{}') as "areaIds" from the_plan.goals g where g.id=$1`, [goalId])).rows[0];
  if (!goal) throw new AiError("not_found", "Obiettivo non trovato.", { httpStatus: 404 });
  const [progress, indicators, relations, history, visions] = await Promise.all([
    goalProgress(pool, goalId),
    indicatorStatuses(pool, goalId, 20),
    pool.query(`select r.from_goal as "from",r.to_goal as "to",r.kind,r.note,a.title as "fromTitle",b.title as "toTitle" from the_plan.strategic_goal_relations r
      join the_plan.goals a on a.id=r.from_goal join the_plan.goals b on b.id=r.to_goal where r.from_goal=$1 or r.to_goal=$1 limit 40`, [goalId]),
    pool.query(`select action,detail,created_at as at from the_plan.strategic_events where subject_kind='goal' and subject_id=$1 order by created_at desc limit 10`, [goalId]),
    pool.query(`select id,title,version from the_plan.strategic_records where kind='vision' and status<>'archived' and data->'goalIds' ? $1 limit 10`, [goalId]),
  ]);
  return {
    goal, milestones: progress.milestones, frequencies: progress.frequencies.slice(0, 20).map((entry) => ({ ...entry })), partial: progress.partial,
    indicators: indicators.items.map((item) => ({ title: item.title, evidence: item.evidence, current: item.current, target: item.target, unit: item.unit, remaining: item.remaining, reached: item.reached, stale: item.stale })),
    relations: relations.rows, history: history.rows, visions: visions.rows,
  };
}

export async function strategicGuardian(pool: Pool, economy: boolean) {
  const collected = await collectCandidates(pool, today(), economy);
  let hidden = 0;
  const candidates = collected.candidates.flatMap((candidate) => {
    const economic = candidate.subjectKind === "economy" || mentionsMoney(candidate.reason) || mentionsMoney(JSON.stringify(candidate.evidence));
    if (economic && !economy) { hidden++; return []; }
    return [{ origin: candidate.origin, subjectKind: candidate.subjectKind, subjectId: candidate.subjectId, title: candidate.title, reason: candidate.reason, evidence: candidate.evidence }];
  });
  const unevaluable = collected.unevaluable.filter((entry) => economy || !(entry.source === "economy" || mentionsMoney(entry.reason)));
  return {
    candidates: candidates.slice(0, 40), unevaluable: unevaluable.slice(0, 20), skipped: collected.skipped,
    ...(hidden ? { economicHidden: `${hidden} segnali economici non inclusi: serve l'autorizzazione economia.` } : {}),
    note: "Segnali calcolati ora, in sola lettura: nulla è stato registrato o modificato.",
  };
}

export async function strategicTime(pool: Pool, from: string, to: string) {
  const period = clipPeriod(from, to, 92);
  const analysis = await timeSituation(pool, period.from, period.to);
  const m = analysis.original;
  return {
    from: period.from, to: period.to, clipped: period.clipped, unit: "minuti",
    metrics: { capacity: m.capacity, occupied: m.occupied, planned: m.planned, protected: m.protected, declaredAvailability: m.declared, free: m.free,
      overlap: m.overlap, protectedOverlap: m.protectedOverlap, unestimated: m.unestimated, byArea: m.byArea },
    conflicts: analysis.conflicts.length, frequencyShortfalls: analysis.frequencyChanges.filter((entry) => entry.simulatedPlanned < entry.required).length,
    warnings: analysis.warnings.slice(0, 10),
    nature: "Pianificato (non effettivo). free è null quando la disponibilità non è dichiarata: un periodo vuoto non è tempo libero.",
  };
}

export async function strategicEconomy(pool: Pool, from: string, to: string) {
  const period = clipPeriod(from, to, 365);
  const analysis = await economicSituation(pool, period.from, period.to);
  const path = analysis.original;
  return {
    from: period.from, to: period.to, clipped: period.clipped, currency: "EUR",
    opening: euros(path.opening), closing: euros(path.closing), minimum: euros(path.minimum), firstBelowReserve: path.firstBelowReserve, firstNegative: path.firstNegative,
    actual: { income: euros(path.actualIncome), expense: euros(path.actualExpense) }, expected: { income: euros(path.expectedIncome), expense: euros(path.expectedExpense) },
    reserve: euros(analysis.reserveCents), warnings: analysis.warnings.slice(0, 10),
    nature: "Effettivo = movimenti registrati; previsto = flussi pianificati o stimati. Nessuna stima personale aggiunta. null = dato mancante (es. nessuna rilevazione di saldo).",
  };
}

export async function strategicDossier(pool: Pool, dossierId: string, economy: boolean) {
  const row = (await pool.query<{ id: string; title: string; version: number; status: string; data: unknown }>(
    "select id,title,version,status,data from the_plan.strategic_records where id=$1 and kind='dossier'", [dossierId])).rows[0];
  if (!row) throw new AiError("not_found", "Dossier non trovato.", { httpStatus: 404 });
  const economic = containsEconomicData(row.data);
  if (economic && !economy) return { data: { id: row.id, title: row.title, version: row.version, status: row.status,
    economicHidden: "Risultati misti del dossier omessi: serve l'autorizzazione economia." }, economic: false };
  const evaluated = await evaluateDossier(pool, row.data);
  const statusText = { met: "soddisfatta", unmet: "non soddisfatta", unknown: "indeterminata" } as const;
  const summary = {
    id: row.id, title: row.title, version: row.version, status: row.status,
    scenarios: evaluated.result.scenarios.map((scenario) => ({ id: scenario.id, version: scenario.version, title: scenario.title, from: scenario.from, to: scenario.to,
      dimensions: { time: scenario.time, economy: scenario.economy, strategy: scenario.strategy }, metrics: scenario.metrics, reserveBreach: scenario.reserveBreach, warnings: scenario.warnings.slice(0, 5) })),
    alternatives: evaluated.result.matrix.map((entry) => ({ id: entry.id, eligibility: entry.eligibility, score: entry.score })),
    conditions: evaluated.result.conditions.map((entry) => ({ ...entry, status: statusText[entry.status] })),
    path: { status: evaluated.result.path.status, duration: evaluated.result.path.duration, unresolved: evaluated.result.path.unresolved },
    note: "score è la somma pesata dei criteri scelti dal proprietario nel dossier, non un punteggio universale.",
  };
  return { data: summary, economic: economic || containsEconomicData(summary) };
}

const recordKinds = ["vision", "season", "review-plan", "review", "decision", "analysis", "indicator", "scenario"] as const;
export async function strategicRecord(pool: Pool, id: string, economy: boolean) {
  const row = (await pool.query<{ id: string; kind: string; title: string; version: number; status: string; goalId: string | null; data: Record<string, unknown> }>(
    `select id,kind,title,version,status,goal_id as "goalId",data from the_plan.strategic_records where id=$1 and kind=any($2::text[])`, [id, recordKinds])).rows[0];
  if (!row) throw new AiError("not_found", "Elemento strategico non trovato (o non leggibile con questo strumento: per i dossier usa strategy.dossier).", { httpStatus: 404 });
  let data: unknown = row.data;
  if (row.kind === "scenario") {
    // Scenario analyses can be large: only the input hypotheses and the headline results.
    const scenario = row.data as { from?: string; to?: string; temporalAnalysis?: { input?: unknown; simulated?: unknown; warnings?: string[] }; economicAnalysis?: { input?: unknown; original?: unknown; prudent?: unknown; warnings?: string[] }; strategicAnalysis?: { input?: unknown; summary?: unknown; warnings?: string[] }; limitations?: string[] };
    data = { from: scenario.from, to: scenario.to, limitations: scenario.limitations,
      time: scenario.temporalAnalysis ? { hypotheses: scenario.temporalAnalysis.input, warnings: scenario.temporalAnalysis.warnings } : null,
      economy: scenario.economicAnalysis ? { hypotheses: scenario.economicAnalysis.input, warnings: scenario.economicAnalysis.warnings } : null,
      strategy: scenario.strategicAnalysis ? { hypotheses: scenario.strategicAnalysis.input, warnings: scenario.strategicAnalysis.warnings } : null };
  }
  const economic = containsEconomicData(data);
  // Mixed snapshots and comparisons can encode a financial result outside the original economic field.
  const visible = !economy && economic ? row.kind === "scenario" ? redactEconomy(data) : null : data;
  const text = JSON.stringify(visible);
  return {
    data: { id: row.id, kind: row.kind, title: row.title, version: row.version, status: row.status, goalId: row.goalId,
      data: text.length > 6000 ? `${text.slice(0, 6000)}…[troncato]` : visible,
      ...(economic && !economy ? { economicHidden: "Parti economiche omesse: serve l'autorizzazione economia." } : {}) },
    economic: economic && economy,
  };
}

/* ---------- Tool Registry ---------- */

const strategySource = (id: string, version: number | null, title: string): ProposalSourceRef => ({ kind: "strategic_record", id, revision: version === null ? null : String(version), title });
const withEconomy = (output: ToolOutput, economic: boolean): ToolOutput => economic ? { ...output, categories: ["economy" as AgentDataCategory] } : output;
const providerEconomy = (context: ToolContext) => economyAllowed(context.permissions, "provider");

registerTool({
  name: "strategy.overview",
  description: "Quadro strategico locale: obiettivi (data precisa, periodo indicativo o senza scadenza), relazioni e loro problemi (cicli, obsolete), indicatori con la natura del dato, stagioni, visioni, scenari, dossier, decisioni, analisi guidate.",
  category: "read", permissions: ["read.strategy"], persistentEffects: "none", requiresConfirmation: false, modelCallable: true, maxResults: 80,
  params: s.object({}), parameters: {},
  async run({ pool }) {
    const data = await strategicOverview(pool);
    return { data, sources: data.goals.slice(0, 40).map((goal) => ({ kind: "goal", id: goal.id, revision: null, title: goal.title })) };
  },
});

registerTool({
  name: "strategy.goal",
  description: "Dettaglio di un obiettivo: stato, tempi, aree, traguardi, frequenze, indicatori, relazioni, visioni che lo orientano, storico dei cambi di direzione.",
  category: "read", permissions: ["read.strategy"], persistentEffects: "none", requiresConfirmation: false, modelCallable: true, maxResults: 1,
  params: s.object({ id: s.uuid() }), parameters: { id: "uuid dell'obiettivo" },
  async run({ pool }, args: { id: string }) {
    const data = await strategicGoal(pool, args.id);
    return { data, sources: [{ kind: "goal", id: data.goal.id, revision: data.goal.revision, title: data.goal.title }] };
  },
});

registerTool({
  name: "strategy.guardian",
  description: "Strategic Guardian: segnali calcolati ora in sola lettura (scadenze di revisione, condizioni soddisfatte, relazioni obsolete, cicli, fotografie superate, indicatori fermi). Le soglie economiche solo con l'autorizzazione economia.",
  category: "deterministic", permissions: ["read.strategy"], persistentEffects: "none", requiresConfirmation: false, modelCallable: true, maxResults: 40,
  params: s.object({}), parameters: {},
  async run(context) {
    const economy = providerEconomy(context);
    const data = await strategicGuardian(context.pool, economy);
    return withEconomy({ data, sources: [] }, economy);
  },
});

registerTool({
  name: "strategy.time",
  description: "Situazione temporale di un periodo dal motore Temporal Intelligence (TimeSnapshot + evaluateTime, senza ipotesi): capacità, occupato, disponibilità dichiarata, sovrapposizioni, frequenze. Max 92 giorni.",
  category: "deterministic", permissions: ["read.strategy", "read.calendar"], persistentEffects: "none", requiresConfirmation: false, modelCallable: true, maxResults: 1,
  params: s.object({ from: s.date(), to: s.optional(s.date()) }), parameters: { from: "AAAA-MM-GG", to: "AAAA-MM-GG (facoltativo, +30 giorni)" },
  async run({ pool }, args: { from: string; to?: string }) {
    return { data: await strategicTime(pool, args.from, args.to ?? plusDay(args.from, 30)), sources: [{ kind: "calendar", id: `${args.from}/${args.to ?? ""}`, revision: null, title: "Temporal Intelligence" }] };
  },
});

registerTool({
  name: "strategy.economy",
  description: "Situazione economica di un periodo dal motore Economic Intelligence (EconomicSnapshot + evaluateEconomy, senza ipotesi): saldi, minimo, riserva, effettivo vs previsto. Max 365 giorni.",
  category: "deterministic", permissions: ["read.strategy", "read.economy"], persistentEffects: "none", requiresConfirmation: false, modelCallable: true, maxResults: 1,
  params: s.object({ from: s.date(), to: s.optional(s.date()) }), parameters: { from: "AAAA-MM-GG", to: "AAAA-MM-GG (facoltativo, +90 giorni)" },
  async run({ pool }, args: { from: string; to?: string }) {
    return { data: await strategicEconomy(pool, args.from, args.to ?? plusDay(args.from, 90)), sources: [] };
  },
});

registerTool({
  name: "strategy.dossier",
  description: "Rivaluta ora un dossier del Decision Lab (evaluateDossier): scenari, alternative, condizioni soddisfatte/non soddisfatte/indeterminate, percorso critico. Parti economiche solo con l'autorizzazione economia.",
  category: "deterministic", permissions: ["read.strategy"], persistentEffects: "none", requiresConfirmation: false, modelCallable: true, maxResults: 1,
  params: s.object({ id: s.uuid() }), parameters: { id: "uuid del dossier" },
  async run(context, args: { id: string }) {
    const result = await strategicDossier(context.pool, args.id, providerEconomy(context));
    return withEconomy({ data: result.data, sources: [strategySource(args.id, (result.data as { version: number }).version, (result.data as { title: string }).title)] }, result.economic);
  },
});

registerTool({
  name: "strategy.record",
  description: "Legge una visione, stagione, piano di revisione, revisione, decisione, indicatore, scenario (solo ipotesi e avvisi) o analisi guidata. Parti economiche solo con l'autorizzazione economia.",
  category: "read", permissions: ["read.strategy"], persistentEffects: "none", requiresConfirmation: false, modelCallable: true, maxResults: 1,
  params: s.object({ id: s.uuid() }), parameters: { id: "uuid dell'elemento strategico" },
  async run(context, args: { id: string }) {
    const result = await strategicRecord(context.pool, args.id, providerEconomy(context));
    return withEconomy({ data: result.data, sources: [strategySource(result.data.id, result.data.version, result.data.title)] }, result.economic);
  },
});

registerTool({
  name: "strategy.conditions",
  description: "Valuta condizioni decisionali (date, indicatori, stato di obiettivi, traguardi completati) con gli operatori del Decision Lab: soddisfatta, non soddisfatta o indeterminata. Nessun dato inventato.",
  category: "deterministic", permissions: ["read.strategy"], persistentEffects: "none", requiresConfirmation: false, modelCallable: true, maxResults: 10,
  params: s.object({ conditions: s.array(s.record(1000), 10, 1) }),
  parameters: { conditions: "[{id: uuid, title, source: date|indicator|goal-status|milestone-completed, sourceId?: uuid, operator: lt|lte|eq|gte|gt, target}] (max 10)" },
  async run({ pool }, args: { conditions: Record<string, unknown>[] }) {
    let conditions;
    try { conditions = readStandaloneConditions(args.conditions, 10); }
    catch (error) { throw new AiError("invalid_arguments", error instanceof Error ? error.message : "Condizioni non valide.", { httpStatus: 400 }); }
    const results = await evaluateConditions(pool, conditions);
    const label = { met: "soddisfatta", unmet: "non soddisfatta", unknown: "indeterminata" } as const;
    return { data: { results: results.map((entry) => ({ title: entry.condition.title, status: label[entry.status], observed: entry.observed })) }, sources: [] };
  },
});

registerTool({
  name: "proposals.strategy",
  description: "Solo in modalità Architect. Prepara una proposta strategica (obiettivi, relazioni, indicatori, stagioni, piani di revisione, progetti, traguardi, missioni, flussi economici solo previsti/stimati) o la parte applicabile di uno scenario salvato. Validata con i servizi reali; NON scrive nulla: il proprietario conferma tutto o una selezione. Nessuna eliminazione, nessun pagamento.",
  category: "propose", permissions: ["propose.strategy", "read.strategy"], persistentEffects: "proposal-only", requiresConfirmation: true, modelCallable: true, maxResults: 25,
  params: s.object({
    title: s.string({ max: 200, min: 1 }), rationale: s.string({ max: 2000 }),
    operations: s.optional(strategyOperationsSchema),
    fromScenario: s.optional(s.object({ id: s.uuid(), version: s.int(1, 100000) })),
    analysisId: s.optional(s.uuid()),
  }),
  parameters: {
    title: "titolo", rationale: "motivazione basata su fatti letti (distingui fatti, stime, ipotesi)",
    operations: "[{op:'goal.create', ref:'$g1', fields:{title, status?, targetDate?, horizon?: SHORT|MEDIUM|LONG, areaIds?}} | {op:'goal.update', goalId, fields:{…}, reason?, direction?} | {op:'relation.create', from: id|$ref, to: id|$ref, kind: dependency|synergy|conflict|shared-resource|consequence, note?} | {op:'indicator.create', goal, title, data} | {op:'season.create', title, data} | {op:'review-plan.create', title, data} | {op:'mission.create', ref:'$m1', fields:{title,…}, goal?}] (max 25)",
    fromScenario: "{id, version} di uno scenario salvato (facoltativo)", analysisId: "analisi guidata di riferimento (facoltativa)",
  },
  async run(context, args: { title: string; rationale: string; operations?: StrategyOperation[]; fromScenario?: { id: string; version: number }; analysisId?: string }) {
    if (!args.operations && !args.fromScenario) throw new AiError("invalid_arguments", "Indica le operazioni o lo scenario di origine.", { httpStatus: 400 });
    if (args.operations?.some((op) => op.op === "economic.planned-flow") && !providerEconomy(context)) {
      throw new AiError("permission_denied", "Un flusso economico richiede l'autorizzazione economia.", { httpStatus: 403 });
    }
    const { proposal, duplicate } = await createStrategyProposal(context.pool, { environment: context.environment, origin: "agent", conversationId: context.conversationId, runId: context.runId, connectionId: context.connectionId },
      { title: args.title, rationale: args.rationale, operations: args.operations, scenario: args.fromScenario ?? null, analysisId: args.analysisId ?? null });
    return {
      data: { proposalId: proposal.id, status: proposal.status, duplicate,
        note: "Proposta in attesa di conferma (anche parziale) del proprietario: nulla è stato modificato." },
      sources: proposal.sources, proposal,
    };
  },
});

/* ---------- local Strategic Advisor (deterministic, no AI call, no provider) ---------- */

export type Dimension = "time" | "economy" | "strategy";
export interface AdvisorFinding { text: string; basis: "fact" | "estimate" | "hypothesis" | "missing"; source: string }

/**
 * Local, deterministic Strategic Advisor: reads canonical data with the local `read.*` permissions only (nothing is sent anywhere),
 * applies the mode, and labels every finding as fact, estimate, hypothesis or missing data. It never writes.
 */
export async function strategicAdvisor(pool: Pool, permissions: Set<AgentPermissionKey>, input: { mode: StrategicMode; dimensions: Dimension[]; from: string; to: string }) {
  const findings: AdvisorFinding[] = [];
  const denied: string[] = [];
  const dims = new Set(input.dimensions);
  if (dims.has("strategy")) {
    if (!permissions.has("read.strategy")) denied.push("strategia (read.strategy)");
    else {
      const overview = await strategicOverview(pool);
      const active = overview.goals.filter((goal) => goal.status === "ACTIVE");
      findings.push({ text: `${overview.goals.length} obiettivi (${active.length} attivi): ${overview.goals.filter((goal) => goal.timing === "data precisa").length} con data precisa, ${overview.goals.filter((goal) => goal.timing === "periodo indicativo").length} con periodo indicativo, ${overview.goals.filter((goal) => goal.timing === "senza scadenza").length} senza scadenza.`, basis: "fact", source: "Horizon" });
      for (const issue of overview.relationIssues.slice(0, 5)) findings.push({ text: issue.message, basis: "fact", source: "Relazioni" });
      const unknown = overview.indicators.filter((item) => item.current === null || item.evidence === "missing");
      if (unknown.length) findings.push({ text: `${unknown.length} indicatori senza un valore attuale o con natura sconosciuta: mancano dati, non sono stati stimati.`, basis: "missing", source: "Indicatori" });
      for (const item of overview.indicators.filter((entry) => entry.current !== null && entry.evidence !== "actual").slice(0, 5)) {
        findings.push({ text: `«${item.title}»: ${item.current}${item.unit ? ` ${item.unit}` : ""}${item.target !== null ? ` su target ${item.target}` : ""} (${item.evidence}).`, basis: item.evidence === "hypothesis" ? "hypothesis" : "estimate", source: "Indicatori" });
      }
      if (input.mode === "strategic-guardian") {
        const guardian = await strategicGuardian(pool, economyAllowed(permissions, "local"));
        for (const candidate of guardian.candidates.slice(0, 12)) findings.push({ text: `${candidate.title}: ${candidate.reason}`, basis: "fact", source: "Strategic Guardian" });
        for (const entry of guardian.unevaluable.slice(0, 5)) findings.push({ text: `${entry.title}: ${entry.reason}`, basis: "missing", source: "Strategic Guardian" });
        if (guardian.economicHidden) findings.push({ text: guardian.economicHidden, basis: "missing", source: "Autorizzazioni" });
      }
    }
  }
  if (dims.has("time")) {
    if (!permissions.has("read.calendar") || !permissions.has("read.strategy")) denied.push("tempo (read.calendar)");
    else {
      const time = await strategicTime(pool, input.from, input.to);
      findings.push({ text: `Periodo ${time.from} → ${time.to}: ${time.metrics.occupied} minuti occupati, ${time.metrics.planned} pianificati.`, basis: "fact", source: "Temporal Intelligence" });
      findings.push(time.metrics.free === null
        ? { text: "Disponibilità non dichiarata: il tempo libero non è calcolabile.", basis: "missing", source: "Temporal Intelligence" }
        : { text: `Tempo libero entro la disponibilità dichiarata: ${time.metrics.free} minuti (previsione dal piano, non effettivo).`, basis: "estimate", source: "Temporal Intelligence" });
      if (time.conflicts) findings.push({ text: `${time.conflicts} sovrapposizioni nel calendario.`, basis: "fact", source: "Temporal Intelligence" });
    }
  }
  if (dims.has("economy")) {
    if (!permissions.has("read.economy")) denied.push("economia (read.economy)");
    else {
      const economy = await strategicEconomy(pool, input.from, input.to);
      if (economy.minimum === null) findings.push({ text: "Manca una rilevazione dei saldi: la proiezione di liquidità non è calcolabile.", basis: "missing", source: "Economic Intelligence" });
      else findings.push({ text: `Liquidità minima prevista ${economy.minimum} € (chiusura ${economy.closing} €) sulla base di movimenti effettivi e flussi previsti.`, basis: "estimate", source: "Economic Intelligence" });
      if (economy.firstBelowReserve) findings.push({ text: `Sotto la riserva dichiarata dal ${economy.firstBelowReserve}.`, basis: "estimate", source: "Economic Intelligence" });
    }
  }
  const recommendation = input.mode === "observer" ? null
    : input.mode === "architect" ? "Per trasformare un'idea in modifiche usa una proposta strategica: vedrai entità, valori precedenti, dipendenze e potrai applicarne solo una parte."
    : input.mode === "strategic-guardian" ? "Apri il Review Workspace per gestire i segnali: nulla viene applicato automaticamente."
    : findings.some((finding) => finding.basis === "missing") ? "Prima di decidere completa i dati mancanti indicati: le conclusioni su dati assenti sarebbero ipotesi." : "Confronta le alternative in uno scenario prima di cambiare il piano.";
  return { mode: input.mode, label: modeLabels[input.mode], dimensions: [...dims], from: input.from, to: input.to, findings, denied, recommendation,
    sharedWithProvider: false as const, generatedAt: new Date().toISOString() };
}

export function readDimensions(value: unknown): Dimension[] {
  const list = typeof value === "string" ? value.split(",").filter(Boolean) : ["strategy"];
  const allowed: Dimension[] = ["time", "economy", "strategy"];
  if (!list.length || list.some((entry) => !allowed.includes(entry as Dimension))) throw new AiError("invalid_dimensions", "Dimensioni: time, economy, strategy (almeno una).", { httpStatus: 400 });
  return [...new Set(list as Dimension[])];
}

export type { AiEnvironment };
