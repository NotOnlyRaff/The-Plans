import type { ProjectionId } from "./workspaceLayout";

export type { ProjectionId } from "./workspaceLayout";

type WorkspaceCommand =
  | { kind: "open"; projection: ProjectionId }
  | { kind: "focus"; projection: ProjectionId }
  | { kind: "temporal"; view: "day" | "week" | "month" | "backlog" | "conflicts" | "plan" }
  | { kind: "overview" }
  | { kind: "home" }
  | { kind: "reset" };

export type CommandAction =
  | (WorkspaceCommand & { message: string })
  | { kind: "message"; message: string };

type CommandEntry =
  | { name: string; aliases: readonly string[]; action: WorkspaceCommand; message: string }
  | { name: string; aliases: readonly string[]; action: { kind: "help" } }
  /** Sprint 09.4 · comando di una superficie ritirata: risponde dove trovare ora la stessa funzione. */
  | { name: string; aliases: readonly string[]; action: { kind: "retired" }; message: string };

export const localCommandRegistry = [
  {name:"mostra oggi",aliases:["oggi"],action:{kind:"temporal",view:"day"},message:"Temporal Command: giornata di oggi."},
  {name:"mostra settimana",aliases:["settimana"],action:{kind:"temporal",view:"week"},message:"Temporal Command: settimana corrente."},
  {name:"mostra mese",aliases:["mese"],action:{kind:"temporal",view:"month"},message:"Temporal Command: mese corrente."},
  {name:"mostra attività non pianificate",aliases:["mostra attivita non pianificate"],action:{kind:"temporal",view:"backlog"},message:"Pannello delle missioni senza pianificazione aperto."},
  {name:"mostra conflitti",aliases:["conflitti"],action:{kind:"temporal",view:"conflicts"},message:"Filtro sovrapposizioni attivo nel periodo visualizzato."},
  {name:"pianifica task",aliases:["pianifica missione"],action:{kind:"temporal",view:"plan"},message:"Scegli missione e orario. Il salvataggio richiede conferma."},
  { name: "help", aliases: ["aiuto", "?"], action: { kind: "help" } },
  {
    name: "apri priorità",
    aliases: ["apri priorita", "apri priorities", "apri missioni"],
    action: { kind: "open", projection: "priorities" },
    message: "Mission Control aperto.",
  },
  {
    name: "apri calendario",
    aliases: ["apri timeline"],
    action: { kind: "open", projection: "timeline" },
    message: "Time Navigation aperto.",
  },
  {
    name: "apri moduli",
    aliases: ["apri system modules", "apri moduli 3d"],
    action: { kind: "retired" },
    message: "Moduli 3D non c'è più: i mondi sono nell'Universo, Strategia, Task Matrix e Calendario negli Strumenti del Dock.",
  },
  {
    name: "apri jarvis",
    aliases: ["apri console"],
    action: { kind: "open", projection: "jarvis" },
    message: "Jarvis Console aperta.",
  },
  { name: "apri life horizon", aliases: ["apri orizzonte", "apri obiettivi", "life horizon", "obiettivi"], action: { kind: "open", projection: "horizon" }, message: "Life Horizon aperto." },
  { name: "apri indicatori", aliases: ["indicatori"], action: { kind: "open", projection: "indicators" }, message: "Indicatori aperti." },
  { name: "apri stagioni", aliases: ["stagioni"], action: { kind: "open", projection: "seasons" }, message: "Stagioni strategiche aperte." },
  { name: "apri revisioni", aliases: ["revisioni", "apri revisione"], action: { kind: "open", projection: "reviews" }, message: "Revisioni strategiche aperte." },
  { name: "apri scenario lab", aliases: ["scenario lab", "apri scenari"], action: { kind: "open", projection: "scenarios" }, message: "Scenario Lab aperto." },
  { name: "apri decision lab", aliases: ["decision lab", "apri decisioni"], action: { kind: "open", projection: "decision-lab" }, message: "Decision Lab aperto." },
  { name: "apri economic center", aliases: ["economic center", "apri economia"], action: { kind: "open", projection: "economic" }, message: "Economic Center aperto." },
  {
    name: "focus priorità",
    aliases: ["focus priorita", "focus priorities", "priorità", "priorita", "missioni", "moduli"],
    action: { kind: "focus", projection: "priorities" },
    message: "Mission Control in primo piano.",
  },
  {
    name: "focus calendario",
    aliases: ["focus timeline", "timeline", "tempo", "calendario"],
    action: { kind: "focus", projection: "timeline" },
    message: "Time Navigation in primo piano.",
  },
  {
    name: "overview",
    aliases: ["panoramica", "indietro"],
    action: { kind: "overview" },
    message: "Vista panoramica attiva.",
  },
  {
    name: "torna home",
    aliases: ["home", "chiudi", "esci"],
    action: { kind: "home" },
    message: "Ritorno alla Home.",
  },
  {
    name: "ripristina layout",
    aliases: ["reset workspace", "reset layout"],
    action: { kind: "reset" },
    message: "Conferma il ripristino del workspace.",
  },
] as const satisfies readonly CommandEntry[];

const commandByName = new Map<string, CommandEntry>();

for (const entry of localCommandRegistry) {
  for (const phrase of [entry.name, ...entry.aliases]) commandByName.set(phrase, entry);
}

function isHelp(entry: CommandEntry): entry is Extract<CommandEntry, { action: { kind: "help" } }> {
  return entry.action.kind === "help";
}

export function resolveLocalCommand(input: string): CommandAction {
  const command = input.normalize("NFC").trim().replace(/\s+/gu, " ").toLocaleLowerCase("it-IT");
  if (!command) return { kind: "message", message: "Inserisci un comando locale." };

  const entry = commandByName.get(command);
  if (!entry) {
    return { kind: "message", message: "Comando sconosciuto. Digita “help” per vedere i comandi locali." };
  }
  if (entry.action.kind === "retired" && "message" in entry) return { kind: "message", message: entry.message };
  if (isHelp(entry)) {
    return { kind: "message", message: `Comandi locali: ${localCommandRegistry.map(({ name }) => name).join(", ")}.` };
  }

  return { ...(entry.action as WorkspaceCommand), message: (entry as { message: string }).message };
}
