import type { Pool } from "pg";
import type { GuidedAnalysisData, GuidedStepKey } from "../../../../packages/contracts/strategy/strategic.js";
import { decisionRef, list, uuid } from "../decision/validation.js";
import { choice, object, StrategicError, text } from "./validation.js";

/**
 * Sprint 06.5 · Guided Analysis, the third Scenario Lab mode. The record keeps the path of the analysis and references:
 * the JARVIS conversation (Conversation Engine), scenario and dossier versions (pinned in strategic_links) and proposals.
 * It never stores a second chat history or a copy of the scenarios.
 */
export const guidedSteps = ["problem", "goals", "information", "alternatives", "dimensions", "hypotheses", "simulation", "results", "risks", "comparison", "dossier", "conclusions"] as const satisfies readonly GuidedStepKey[];
export const strategicModes = ["observer", "advisor", "architect", "strategic-guardian"] as const;
export const perspectives = ["architect", "analyst", "strategist", "red-team", "opportunity-scout", "mediator", "advisor"] as const;

export async function readGuidedAnalysis(pool: Pool, value: unknown): Promise<{ data: GuidedAnalysisData; links: { id: string; version: number; role: string }[] }> {
  const raw = object(value);
  const stepsRaw = new Map(list(raw.steps, guidedSteps.length, (entry) => {
    const row = object(entry);
    return [choice(row.key, guidedSteps), { status: choice(row.status ?? "todo", ["todo", "done", "skipped"] as const), note: text(row.note ?? "", 4000) }] as const;
  }));
  // Every step exists with a neutral default: simple requests can skip most of them.
  const steps = guidedSteps.map((key) => ({ key, status: stepsRaw.get(key)?.status ?? "todo" as const, note: stepsRaw.get(key)?.note ?? "" }));
  const dimensions = raw.dimensions == null ? { time: false, economy: false, strategy: true } : (() => {
    const row = object(raw.dimensions);
    return { time: row.time === true, economy: row.economy === true, strategy: row.strategy === true };
  })();
  const data: GuidedAnalysisData = {
    question: text(raw.question, 4000, true),
    mode: raw.mode === undefined ? "advisor" : choice(raw.mode, strategicModes),
    perspectives: [...new Set(list(raw.perspectives, perspectives.length, (entry) => choice(entry, perspectives)))],
    conversationId: raw.conversationId == null || raw.conversationId === "" ? null : uuid(raw.conversationId),
    steps, goalIds: [...new Set(list(raw.goalIds, 30, uuid).map((entry) => entry.toLowerCase()))],
    information: list(raw.information, 40, (entry) => {
      const row = object(entry);
      return { text: text(row.text, 2000, true), kind: choice(row.kind ?? "fact", ["fact", "estimate", "hypothesis", "missing"] as const) };
    }),
    dimensions,
    alternatives: list(raw.alternatives, 4, (entry) => {
      const row = object(entry);
      return { id: uuid(row.id), title: text(row.title, 160, true), scenario: decisionRef(row.scenario) };
    }),
    findings: list(raw.findings, 40, (entry) => {
      const row = object(entry);
      return { text: text(row.text, 2000, true), basis: choice(row.basis ?? "qualitative", ["deterministic", "qualitative", "generative"] as const), source: row.source == null ? null : text(row.source, 200) };
    }),
    risks: text(raw.risks ?? "", 8000), dossier: decisionRef(raw.dossier), conclusion: text(raw.conclusion ?? "", 8000),
    proposalIds: [...new Set(list(raw.proposalIds, 20, uuid))],
    phase: raw.phase === undefined ? "open" : choice(raw.phase, ["open", "paused", "concluded"] as const),
  };
  if (!dimensions.time && !dimensions.economy && !dimensions.strategy) throw new StrategicError(400, "Scegli almeno una dimensione: tempo, economia o strategia.");
  const refs = [...data.alternatives.flatMap((row) => row.scenario ? [{ ...row.scenario, role: "scenario", kind: "scenario" }] : []),
    ...(data.dossier ? [{ ...data.dossier, role: "dossier", kind: "dossier" }] : [])];
  for (const ref of refs) {
    const found = await pool.query("select 1 from the_plan.strategic_revisions r join the_plan.strategic_records s on s.id=r.record_id where r.record_id=$1 and r.version=$2 and s.kind=$3", [ref.id, ref.version, ref.kind]);
    if (!found.rowCount) throw new StrategicError(409, `La versione ${ref.version} ${ref.kind === "scenario" ? "dello scenario" : "del dossier"} non è disponibile.`);
  }
  if (data.goalIds.length) {
    const found = await pool.query("select id from the_plan.goals where id=any($1::uuid[])", [data.goalIds]);
    if (found.rowCount !== data.goalIds.length) throw new StrategicError(409, "Un obiettivo dell’analisi non è più disponibile.");
  }
  if (data.conversationId) {
    const found = await pool.query("select 1 from the_plan.ai_conversations where id=$1", [data.conversationId]);
    if (!found.rowCount) throw new StrategicError(409, "La conversazione collegata non esiste più.");
  }
  return { data, links: refs.map(({ id, version, role }) => ({ id, version, role })) };
}
