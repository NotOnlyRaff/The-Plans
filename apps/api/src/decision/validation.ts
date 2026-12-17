
import type { DecisionDossierInput, DecisionRef, DecisionThreshold, Probability } from "../../../../packages/contracts/strategy/decision-lab.js";
import { choice, date, id, invalid, object, text, version } from "../strategic/validation.js";

export const metrics = ["time-free", "time-margin", "time-occupied", "time-overlap", "economic-minimum", "economic-closing", "strategic-affected"] as const;
export const metricUnits = { "time-free": "min", "time-margin": "min", "time-occupied": "min", "time-overlap": "min", "economic-minimum": "EUR", "economic-closing": "EUR", "strategic-affected": "entità" } as const;
const operators = ["lt", "lte", "eq", "gte", "gt"] as const;
const impact = ["low", "medium", "high"] as const;
export const optionalText = (value: unknown) => text(value ?? "", 4000);
export const uuid = (value: unknown) => id(text(value, 36, true)).toLowerCase();
const optionalId = (value: unknown) => value == null ? null : uuid(value);
const optionalDate = (value: unknown) => value == null || value === "" ? null : date(value);

export function list<T>(value: unknown, limit: number, parse: (entry: unknown, index: number) => T): T[] {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.length > limit) invalid(`Sono consentite al massimo ${limit} voci.`);
  return value.map(parse);
}
export function numeric(value: unknown, min = -1e12, max = 1e12): number {
  if (typeof value !== "number" || !Number.isFinite(value) || value < min || value > max) invalid("Valore numerico fuori intervallo.");
  return value;
}
export function integer(value: unknown, min = 0, max = 1e9): number {
  const result = numeric(value, min, max);
  if (!Number.isSafeInteger(result)) invalid("Serve un numero intero.");
  return result;
}
const optionalNumber = (value: unknown) => value == null ? null : numeric(value);
const bool = (value: unknown, fallback: boolean) => value === undefined ? fallback : choiceBoolean(value);
function choiceBoolean(value: unknown) {
  if (typeof value !== "boolean") invalid("Valore logico non valido.");
  return value;
}
export function decisionRef(value: unknown): DecisionRef | null {
  if (value == null) return null;
  const raw = object(value);
  return { id: uuid(raw.id), version: version(raw.version) };
}
function distinct(values: string[]) {
  if (new Set(values).size !== values.length) invalid("Identificativo duplicato.");
}
function reference(value: string | null, valid: Set<string>) {
  if (value !== null && !valid.has(value)) invalid("Un collegamento interno punta a una voce mancante.");
  return value;
}
function threshold(value: unknown): DecisionThreshold | null {
  if (value == null) return null;
  const raw = object(value);
  return { operator: choice(raw.operator, operators), value: numeric(raw.value) };
}
function probability(value: unknown): Probability {
  if (value == null) return { kind: "unknown" };
  const raw = object(value);
  const kind = choice(raw.kind, ["known", "estimated", "unknown"]);
  if (kind === "known") return { kind, percent: numeric(raw.percent, 0, 100) };
  if (kind === "estimated") return { kind, level: choice(raw.level, impact) };
  return { kind };
}

export function readDossier(value: unknown): DecisionDossierInput {
  const raw = object(value);
  const criteria = list(raw.criteria, 24, (entry) => {
    const row = object(entry);
    const kind = choice(row.kind, ["quantitative", "qualitative"]);
    const metric = row.metric == null ? null : choice(row.metric, metrics);
    if (metric && kind === "qualitative") invalid("Una misura della simulazione richiede un criterio quantitativo.");
    const low = numeric(row.low), high = numeric(row.high);
    if (high <= low) invalid("La scala richiede un massimo superiore al minimo.");
    return { id: uuid(row.id), title: text(row.title, 160, true), kind,
      unit: metric ? metricUnits[metric] : text(row.unit, 30, true), metric, direction: choice(row.direction, ["higher", "lower"]),
      low, high, weight: numeric(row.weight, 0, 1000), required: threshold(row.required) };
  });
  const criteriaIds = new Set(criteria.map((entry) => entry.id));
  const alternatives = list(raw.alternatives, 12, (entry) => {
    const row = object(entry);
    const ratings = list(row.ratings, 24, (value) => {
      const rating = object(value);
      return { criterionId: reference(uuid(rating.criterionId), criteriaIds)!, value: optionalNumber(rating.value), evidence: optionalText(rating.evidence) };
    });
    distinct(ratings.map((entry) => entry.criterionId));
    return { id: uuid(row.id), title: text(row.title, 160, true), scenario: decisionRef(row.scenario), ratings,
      opportunity: optionalText(row.opportunity), reversal: optionalText(row.reversal),
      reversalMinutes: row.reversalMinutes == null ? null : integer(row.reversalMinutes),
      reversalCents: row.reversalCents == null ? null : integer(row.reversalCents, 0, 1e12) };
  });
  const alternativeIds = new Set(alternatives.map((entry) => entry.id));
  const risks = list(raw.risks, 50, (entry) => {
    const risk = object(entry);
    return {
      id: uuid(risk.id), title: text(risk.title, 160, true), cause: optionalText(risk.cause), consequence: optionalText(risk.consequence), source: optionalText(risk.source),
      alternativeId: reference(optionalId(risk.alternativeId), alternativeIds), goalId: optionalId(risk.goalId),
      impact: choice(risk.impact, impact), probability: probability(risk.probability),
      residualImpact: risk.residualImpact == null ? null : choice(risk.residualImpact, impact), residualProbability: probability(risk.residualProbability),
      prevention: optionalText(risk.prevention), contingency: optionalText(risk.contingency), checkpoint: optionalDate(risk.checkpoint),
      status: choice(risk.status ?? "open", ["open", "monitoring", "closed"]),
    };
  });
  const riskIds = new Set(risks.map((entry) => entry.id));
  const conditions = list(raw.conditions, 50, (entry) => {
    const condition = object(entry);
    const source = choice(condition.source, [...metrics, "date", "indicator", "goal-status", "milestone-completed", "constraint-violations", "source-changed"]);
    const operator = choice(condition.operator, operators);
    const isEquality = source === "goal-status" || source === "milestone-completed" || source === "source-changed";
    if (isEquality && operator !== "eq") invalid("Questa condizione supporta soltanto l’uguaglianza.");
    const target = source === "date" ? date(condition.target)
      : source === "goal-status" ? text(condition.target, 40, true)
      : source === "milestone-completed" || source === "source-changed" ? choiceBoolean(condition.target) : numeric(condition.target);
    return { id: uuid(condition.id), title: text(condition.title, 160, true), source, operator, target,
      alternativeId: reference(optionalId(condition.alternativeId), alternativeIds), sourceId: optionalId(condition.sourceId),
      riskId: reference(optionalId(condition.riskId), riskIds), response: optionalText(condition.response) };
  });
  const steps = list(raw.steps, 120, (entry) => {
    const step = object(entry);
    const prerequisites = list(step.prerequisites, 120, uuid);
    distinct(prerequisites);
    return { id: uuid(step.id), title: text(step.title, 160, true), minutes: step.minutes == null ? null : integer(step.minutes, 0, 10_000_000),
      prerequisites, desiredDate: optionalDate(step.desiredDate), entityId: optionalId(step.entityId) };
  });
  const stepIds = new Set(steps.map((step) => step.id));
  for (const step of steps) for (const prerequisite of step.prerequisites) reference(prerequisite, stepIds);
  const tree = list(raw.tree, 120, (entry) => {
    const node = object(entry);
    return { id: uuid(node.id), parentId: optionalId(node.parentId), title: text(node.title, 160, true),
      kind: choice(node.kind, ["decision", "event", "outcome"]),
      probabilityBps: node.probabilityBps == null ? null : integer(node.probabilityBps, 0, 10_000),
      value: optionalNumber(node.value), unit: text(node.unit ?? "", 30), condition: optionalText(node.condition) };
  });
  const nodeById = new Map(tree.map((node) => [node.id, node]));
  if (tree.length && tree.filter((node) => node.parentId === null).length !== 1) invalid("L’albero richiede una radice unica.");
  for (const node of tree) {
    const visited = new Set([node.id]);
    let parentId = node.parentId;
    while (parentId) {
      const parent = nodeById.get(parentId);
      if (!parent || visited.has(parentId) || parent.kind === "outcome") invalid("L’albero contiene un ciclo o un genitore non valido.");
      visited.add(parentId);
      parentId = parent.parentId;
    }
  }
  const notes = list(raw.notes, 60, (entry) => {
    const note = object(entry);
    return { id: uuid(note.id), kind: choice(note.kind, ["strength", "weakness", "opportunity", "threat", "failure", "objection"]),
      statement: text(note.statement, 4000, true), evidence: optionalText(note.evidence), response: optionalText(note.response),
      alternativeId: reference(optionalId(note.alternativeId), alternativeIds), riskId: reference(optionalId(note.riskId), riskIds) };
  });
  for (const group of [alternatives, criteria, conditions, risks, steps, tree, notes]) distinct(group.map((entry) => entry.id));
  const sensitivity = raw.sensitivity == null ? null : readSensitivity(raw.sensitivity, alternativeIds, criteriaIds);
  return {
    mode: choice(raw.mode ?? "advanced", ["quick", "advanced"]), scoring: bool(raw.scoring, false),
    description: optionalText(raw.description), problem: optionalText(raw.problem), context: optionalText(raw.context),
    objectives: optionalText(raw.objectives), constraints: optionalText(raw.constraints), evidence: optionalText(raw.evidence),
    unknowns: optionalText(raw.unknowns), assumptions: optionalText(raw.assumptions), consequences: optionalText(raw.consequences),
    conclusion: optionalText(raw.conclusion), decision: optionalText(raw.decision), revisit: optionalText(raw.revisit),
    journal: decisionRef(raw.journal), alternatives, criteria, risks, conditions, steps, desiredFinish: optionalDate(raw.desiredFinish), tree, notes, sensitivity,
  };
}

function readSensitivity(value: unknown, alternatives: Set<string>, criteria: Set<string>): DecisionDossierInput["sensitivity"] {
  const raw = object(value);
  const axis = choice(raw.axis, ["weight", "rating", "time-allocation", "economic-opening"]);
  const criterionId = reference(optionalId(raw.criterionId), criteria);
  if ((axis === "weight" || axis === "rating") && !criterionId) invalid("Seleziona un criterio per la sensibilità.");
  const min = axis === "weight" || axis === "time-allocation" ? 0 : -1e12;
  const max = axis === "weight" ? 1_000 : axis === "time-allocation" ? 527_040 : 1e12;
  const low = axis === "time-allocation" || axis === "economic-opening" ? integer(raw.low, min, max) : numeric(raw.low, min, max);
  const high = axis === "time-allocation" || axis === "economic-opening" ? integer(raw.high, min, max) : numeric(raw.high, min, max);
  if (low > high) invalid("L’estremo inferiore supera quello superiore.");
  return { axis, criterionId, alternativeId: reference(uuid(raw.alternativeId), alternatives)!, low, high };
}
