import type { BriefcaseInput, BriefcaseKind } from "@the-plan/contracts/world-briefcase";
import { boolValue, choice, dateValue, intValue, invalid, objectValue, stringValue, uuidValue, webUrl } from "../../mission/validation.js";

export const kinds = [
  "experience", "role", "progress", "career-settings", "project-profile", "phase", "skill",
  "evidence", "knowledge", "tool", "opportunity", "portfolio", "idea",
] as const satisfies readonly BriefcaseKind[];

const detailFields: Record<BriefcaseKind, readonly string[]> = {
  experience: ["company", "type", "endDate", "workMode", "responsibilities", "stack", "terms", "hours", "days", "url"],
  role: ["responsibilities", "endDate", "stack"],
  progress: ["type", "situation", "action", "result"],
  "career-settings": ["hidden", "workMode", "hours", "days"],
  "project-profile": ["type", "purpose", "priority", "accent", "hidden", "repository", "localPath", "url", "stack", "branch", "release", "checkpoint", "environment"],
  phase: ["type", "endDate", "dependency"],
  skill: ["domain", "area", "rationale", "academyUrl"],
  evidence: ["type", "url", "result"],
  knowledge: ["type", "tags", "stack", "version", "url", "code", "symptoms", "cause", "verification"],
  tool: ["type", "license", "version", "url", "localPath", "environment", "port", "configuration", "renewal"],
  opportunity: ["company", "type", "contact", "url", "deadline", "requirements", "terms"],
  portfolio: ["type", "result", "url", "version", "selected"],
  idea: ["problem", "audience", "hypothesis", "validation", "risks", "costs", "revenue", "result"],
};
export const references = ["projectId", "experienceId", "parentId", "prerequisiteId", "goalId", "taskId", "resourceId", "milestoneId", "economicEntryId"] as const;

export function parseKind(value: unknown) {
  return choice(value, kinds, "sezione");
}

function parseDetails(kind: BriefcaseKind, value: unknown): Record<string, string> {
  const details = objectValue(value);
  return Object.fromEntries(Object.entries(details).map(([field, entry]) => {
    if (!detailFields[kind].includes(field)) invalid("Campo non disponibile in questa sezione.");
    const text = stringValue(entry, field, ["code", "configuration"].includes(field) ? 16000 : 2000);
    if (!text) return [field, ""];
    if (field === "academyUrl") {
      if (!/^#\/mondo\/academy(?:\/[a-z0-9/-]+)?$/i.test(text)) invalid("Usa un collegamento interno a THE ACADEMY.");
      return [field, text];
    }
    if (field === "url") return [field, webUrl(text)];
    if (["endDate", "renewal", "deadline"].includes(field)) return [field, dateValue(text)];
    if (field === "accent" && !/^#[0-9a-f]{6}$/i.test(text)) invalid("Usa un colore esadecimale a sei cifre.");
    if (field === "port" && (!/^\d{1,5}$/.test(text) || Number(text) < 1 || Number(text) > 65535)) invalid("Porta non valida.");
    return [field, text];
  }));
}

export function parseRecord(kind: BriefcaseKind, value: unknown): Required<BriefcaseInput> {
  const input = objectValue(value);
  const links = Object.fromEntries(references.map((key) => [key, input[key] == null ? null : uuidValue(input[key])])) as Pick<Required<BriefcaseInput>, typeof references[number]>;
  const date = input.date == null ? null : dateValue(input.date);
  const details = input.details === undefined ? {} : parseDetails(kind, input.details);
  if (date && details.endDate && details.endDate < date) invalid("La data finale viene prima di quella iniziale.");
  if (kind === "role" && !links.experienceId) invalid("Collega il ruolo a un’esperienza.");
  if (kind === "evidence" && !links.parentId) invalid("Collega l’evidenza a una competenza.");
  if ((kind === "phase" || kind === "project-profile") && !links.projectId) invalid("Collega il contenuto a un progetto.");
  return {
    title: stringValue(input.title, "titolo", 160, true),
    body: stringValue(input.body ?? "", "descrizione", 20000),
    date, details,
    state: stringValue(input.state ?? "", "stato", 80),
    ...links,
  };
}

export function parseUpdate(value: unknown) {
  const input = objectValue(value);
  return { input, version: intValue(input.expectedVersion, "versione attesa", 1, 2147483646),
    archived: input.archived === undefined ? undefined : boolValue(input.archived, "archiviazione") };
}
