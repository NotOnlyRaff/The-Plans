import type { StrategicMode, StrategicPerspective } from "@the-plan/contracts/agent";

/** Sprint 06.5 · one JARVIS, four behaviours and seven reasoning lenses (applied in one answer). */
export const strategicModeLabels: Record<StrategicMode, { label: string; hint: string }> = {
  observer: { label: "Observer", hint: "Descrive stato e segnali, senza consigli né proposte" },
  advisor: { label: "Advisor", hint: "Interpreta e raccomanda, senza proposte di modifica" },
  architect: { label: "Architect", hint: "Può preparare proposte strategiche da confermare" },
  "strategic-guardian": { label: "Strategic Guardian", hint: "Controlla coerenza, condizioni e soglie; segnala" },
};
export const perspectiveLabels: Record<StrategicPerspective, string> = {
  architect: "Architetto", analyst: "Analista", strategist: "Stratega", "red-team": "Red Team",
  "opportunity-scout": "Opportunità", mediator: "Mediatore", advisor: "Consigliere",
};
