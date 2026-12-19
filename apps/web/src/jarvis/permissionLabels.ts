import type { AgentPermissionKey } from "@the-plan/contracts/agent";

/** Sprint 09.4 · nomi brevi dei permessi, gli stessi in Autorizzazioni, Connessioni e nei riquadri della chat. */
const subjects: Record<string, string> = {
  missions: "Missioni", areas: "Aree e obiettivi", calendar: "Calendario", history: "Storico delle modifiche", imports: "Conversazioni importate",
  memory: "Memoria", conversations: "Cronologia della chat", strategy: "Strategia", economy: "Economia", planning: "Pianificazione",
  body: "THE BODY · allenamento", health: "THE BODY · salute", academy: "THE ACADEMY", briefcase: "THE BRIEFCASE", break: "THE BREAK", cypher: "THE CYPHER", mind: "THE MIND",
};
const levels: Record<string, string> = { read: "Consultazione", share: "Condivisione", propose: "Proposte" };

export function shortPermissionLabel(key: AgentPermissionKey | string) {
  const [level, subject] = key.split(".") as [string, string];
  return `${levels[level] ?? level} · ${subjects[subject] ?? subject}`;
}

/** «Proposte · THE BODY» diventa «preparare proposte per THE BODY»: per le frasi del riquadro. */
export function permissionPhrase(key: AgentPermissionKey | string) {
  const [level, subject] = key.split(".") as [string, string];
  const name = subjects[subject] ?? subject;
  if (level === "read") return `consultare ${name}`;
  if (level === "share") return `inviare al modello ${name}`;
  return `preparare proposte di ${name}`;
}
