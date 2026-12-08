import type { BriefcaseInput, BriefcaseKind } from "@the-plan/contracts/world-briefcase";
import { worldHref } from "../registry";

export const href = (path = "") => worldHref("briefcase", path);
export const base = "/world/briefcase";
export const area = "/worlds/lavoro";
export const missionHref = ({ projectId, goalId }: { projectId?: string | null; goalId?: string | null } = {}) => {
  const params = new URLSearchParams({ area: "lavoro" });
  if (projectId) params.set("project", projectId);
  if (goalId) params.set("goal", goalId);
  return `#/mission/new?${params}`;
};

type RefKey = Extract<keyof BriefcaseInput, `${string}Id`>;
type Field = [name: string, label: string, type?: "date" | "url" | "long" | "color" | readonly string[]];
type Reference = [key: RefKey, label: string, source: string];
interface Module {
  title: string;
  add: string;
  intro: string;
  states?: readonly string[];
  date?: string;
  fields?: Field[];
  refs?: Reference[];
}

const experience: Reference = ["experienceId", "Esperienza", "experience"];
const skill: Reference = ["parentId", "Competenza", "skill"];
const project: Reference = ["projectId", "Progetto", "projects"];
const goal: Reference = ["goalId", "Obiettivo", "goals"];
const task: Reference = ["taskId", "Missione", "tasks"];
const resource: Reference = ["resourceId", "Risorsa canonica", "resources"];
const stage: Reference = ["milestoneId", "Traguardo", "milestones"];
const link: Field = ["url", "URL", "url"];
const type = (choices: readonly string[]): Field => ["type", "Tipologia", choices];
const progression = ["Da conoscere", "In apprendimento", "Conoscenza teorica", "In esercitazione", "Applicata in un progetto", "Applicata professionalmente", "Da approfondire"];
export const projectTypes = ["Software", "Personale", "Professionale", "Freelance", "Prodotto digitale", "Imprenditoriale", "Creativo", "Sperimentale", "Altro"];

export const modules: Record<BriefcaseKind, Module> = {
  experience: {
    title: "Esperienze professionali", add: "Nuova esperienza", intro: "Ruoli, responsabilità e traguardi, in organizzazioni diverse.",
    states: ["Attiva", "Conclusa", "In pausa"], date: "Inizio",
    fields: [["company", "Organizzazione"], type(["Dipendente", "Autonomo", "Tirocinio", "Collaborazione", "Volontariato", "Altro"]), ["endDate", "Fine", "date"], ["workMode", "Modalità di lavoro"], ["responsibilities", "Responsabilità", "long"], ["stack", "Tecnologie"], ["terms", "Condizioni contrattuali", "long"], ["hours", "Orari di riferimento"], ["days", "Giorni di lavoro"], link],
    refs: [skill, goal, resource],
  },
  role: { title: "Ruoli e transizioni", add: "Nuovo ruolo", intro: "Ogni cambio di ruolo mantiene la propria data e le proprie responsabilità.", date: "Inizio", fields: [["endDate", "Fine", "date"], ["responsibilities", "Responsabilità", "long"], ["stack", "Tecnologie"]], refs: [experience] },
  progress: {
    title: "Professional Progress", add: "Nuovo progresso", intro: "Registra un risultato, una responsabilità acquisita o una competenza applicata.", date: "Data del progresso",
    fields: [type(["Risultato", "Automazione", "Feedback", "Formazione", "Certificazione", "Responsabilità", "Altro"]), ["situation", "Situazione e compito", "long"], ["action", "Azione", "long"], ["result", "Risultato documentato", "long"]],
    refs: [experience, skill, project, goal, task, resource],
  },
  "career-settings": { title: "Impostazioni Career Center", add: "Personalizza", intro: "Scegli quali riquadri rendere visibili nella panoramica.", fields: [["hidden", "Riquadri da nascondere (Esperienze, Progressi, Missioni, Economia)"], ["workMode", "Modalità di lavoro"], ["hours", "Orari di riferimento"], ["days", "Giorni di lavoro"]] },
  "project-profile": {
    title: "Configurazione tecnica", add: "Configura progetto", intro: "Riferimenti di sviluppo, identità e preferenze del dossier.",
    fields: [type(projectTypes), ["purpose", "Finalità", "long"], ["priority", "Priorità", ["Alta", "Media", "Bassa"]], ["accent", "Colore (es. #b99461)"], ["hidden", "Moduli da nascondere (Roadmap, Missioni, Documentazione, Configurazione, Economia)"], ["repository", "Repository"], ["localPath", "Percorso locale"], link, ["stack", "Stack tecnologico"], ["branch", "Branch"], ["release", "Versione o release"], ["checkpoint", "Checkpoint"], ["environment", "Ambiente"]],
    refs: [experience, goal, resource],
  },
  phase: {
    title: "Fasi e sprint", add: "Nuova fase", intro: "Organizza il lavoro in fasi e collega i traguardi e le missioni canonici.", date: "Data indicativa",
    states: ["Da pianificare", "In corso", "In pausa", "Completata"],
    fields: [type(["Fase", "Sprint", "Release"]), ["endDate", "Fine indicativa", "date"], ["dependency", "Dipendenze operative"]], refs: [stage, task, goal],
  },
  skill: {
    title: "Skill Tree", add: "Nuova competenza", intro: "Costruisci la tua mappa di competenze ed esplora le evidenze che le sostengono.",
    states: progression, fields: [["domain", "Dominio"], ["area", "Area"], ["rationale", "Motivazione dello stato", "long"], ["academyUrl", "Collegamento interno a THE ACADEMY"]],
    refs: [["parentId", "Competenza superiore", "skill"], ["prerequisiteId", "Prerequisito", "skill"], project, experience, goal, resource],
  },
  evidence: { title: "Evidenze", add: "Nuova evidenza", intro: "Associa una prova concreta alla competenza che hai sviluppato.", date: "Data dell’evidenza", fields: [type(["Esercitazione", "Progetto", "Esperienza professionale", "Certificazione", "Altro"]), ["result", "Risultato", "long"], link], refs: [skill, project, experience, resource] },
  knowledge: {
    title: "Knowledge Base", add: "Nuova procedura", intro: "Procedure, note e soluzioni ricercabili da riaprire quando servono.", date: "Data del documento",
    fields: [type(["Procedura", "Runbook", "Troubleshooting", "Cheatsheet", "Appunto tecnico", "Documentazione", "Configurazione", "Comando", "ADR", "Post-mortem"]), ["tags", "Tag"], ["stack", "Tecnologie"], ["version", "Versione"], link, ["code", "Referenza di codice", "long"], ["symptoms", "Sintomi e diagnosi", "long"], ["cause", "Cause e tentativi", "long"], ["verification", "Verifica", "long"]],
    refs: [experience, skill, resource, task, project],
  },
  tool: {
    title: "Professional Toolkit", add: "Nuovo strumento", intro: "Tecnologie, ambienti, licenze e procedure riutilizzabili.",
    fields: [type(["Strumento", "Tecnologia", "Workspace", "Ambiente", "Configurazione", "Modello"]), ["license", "Licenza"], ["version", "Versione"], link, ["localPath", "Percorso locale"], ["environment", "Ambiente"], ["port", "Porta"], ["configuration", "Configurazione con segnaposto", "long"], ["renewal", "Rinnovo", "date"]],
    refs: [project, skill, task, resource, ["economicEntryId", "Costo nel registro economico", "economic"]],
  },
  opportunity: {
    title: "Opportunity Radar", add: "Nuova opportunità", intro: "Segui candidature, colloqui e collaborazioni che hai scelto di registrare.", date: "Data di rilevazione",
    states: ["Da valutare", "Interessante", "Da approfondire", "Candidatura preparata", "Candidatura inviata", "Colloquio", "Offerta ricevuta", "Accettata", "Rifiutata"],
    fields: [["company", "Organizzazione"], type(["Posizione", "Collaborazione", "Progetto potenziale"]), ["contact", "Riferimento contatto"], ["deadline", "Scadenza", "date"], ["requirements", "Competenze richieste", "long"], ["terms", "Condizioni documentate", "long"], link],
    refs: [skill, goal, task, project, resource],
  },
  portfolio: {
    title: "Professional Portfolio", add: "Nuovo risultato", intro: "Raccogli i lavori e le evidenze da presentare nel tuo portfolio privato.",
    fields: [type(["Risultato", "Progetto", "Certificazione", "Esperienza"]), ["result", "Risultato documentato", "long"], ["version", "Versione"], ["selected", "Selezione", ["Includi", "Bozza"]], link],
    refs: [experience, project, ["parentId", "Progresso documentato", "progress"], resource],
  },
  idea: {
    title: "Entrepreneurship", add: "Nuova idea", intro: "Esamina ipotesi e prove prima di decidere se avviare un progetto.", date: "Data della valutazione",
    states: ["Da valutare", "In validazione", "Validata", "Scartata", "Convertita"],
    fields: [["problem", "Problema", "long"], ["audience", "Pubblico"], ["hypothesis", "Proposta e ipotesi", "long"], ["validation", "Esperimenti e soglie", "long"], ["result", "Esiti degli esperimenti", "long"], ["risks", "Rischi e risorse", "long"], ["costs", "Ipotesi sui costi"], ["revenue", "Ipotesi sui ricavi"]],
    refs: [goal, resource],
  },
};
