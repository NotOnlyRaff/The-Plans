import type { ProjectionId } from "./workspaceLayout";

export type { ProjectionId } from "./workspaceLayout";

type WorkspaceCommand =
  | { kind: "open"; projection: ProjectionId }
  | { kind: "focus"; projection: ProjectionId }
  | { kind: "overview" }
  | { kind: "home" }
  | { kind: "reset" };

export type CommandAction =
  | (WorkspaceCommand & { message: string })
  | { kind: "message"; message: string };

type CommandEntry =
  | { name: string; aliases: readonly string[]; action: WorkspaceCommand; message: string }
  | { name: string; aliases: readonly string[]; action: { kind: "help" } };

export const localCommandRegistry = [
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
    aliases: ["apri system modules"],
    action: { kind: "open", projection: "modules" },
    message: "System Modules aperto.",
  },
  {
    name: "apri jarvis",
    aliases: ["apri console"],
    action: { kind: "open", projection: "jarvis" },
    message: "Jarvis Console aperta.",
  },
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
  if (isHelp(entry)) {
    return { kind: "message", message: `Comandi locali: ${localCommandRegistry.map(({ name }) => name).join(", ")}.` };
  }

  return { ...entry.action, message: entry.message };
}
