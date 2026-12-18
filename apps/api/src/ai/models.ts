import type { AiMode, AiModel, AiProviderId, AiReasoningEffort } from "@the-plan/contracts";

/**
 * Sprint 08 · capacità documentate dei modelli, per coppia provider·modello.
 *
 * Fonti lette il 2026-12-18: developers.openai.com/api/docs/models e /api/docs/guides/reasoning (Platform API);
 * developers.openai.com/siwc/token-sharing-open-source/models-and-inference (Sign in with ChatGPT).
 * - OpenAI API: `reasoning.effort` solo per i modelli elencati qui, con i valori della loro pagina. Un modello sconosciuto
 *   non riceve il parametro: meglio nessun livello che un valore rifiutato o ignorato in silenzio.
 * - Sign in with ChatGPT: la documentazione non menziona `reasoning.effort` per questa modalità; il parametro non si invia.
 * - Simulatore: un solo modello di prova con livelli, per collaudare interfaccia e Gateway.
 * Il server ha comunque l'ultima parola: un 400 del provider resta un errore esplicito, mai un nuovo invio senza parametro.
 */
const full: AiReasoningEffort[] = ["low", "medium", "high", "xhigh", "max"];
const withNone: AiReasoningEffort[] = ["none", "low", "medium", "high", "xhigh", "max"];

interface Documented { pattern: RegExp; efforts: AiReasoningEffort[]; tier: NonNullable<AiModel["tier"]>; suggestedFor?: AiMode[] }

/** Ordine significativo: vince la prima voce che corrisponde all'ID (snapshot datati inclusi, per esempio `-2026-11-20`). */
const openAiModels: Documented[] = [
  { pattern: /^gpt-6\.3-astra(?:-\d{4}-\d{2}-\d{2})?$/u, efforts: full, tier: "flagship", suggestedFor: ["approfondita"] },
  { pattern: /^gpt-6\.2-sol(?:-\d{4}-\d{2}-\d{2})?$/u, efforts: full, tier: "balanced", suggestedFor: ["bilanciata"] },
  { pattern: /^gpt-6\.1-terra(?:-\d{4}-\d{2}-\d{2})?$/u, efforts: withNone, tier: "fast", suggestedFor: ["rapida"] },
  { pattern: /^gpt-6-luna(?:-\d{4}-\d{2}-\d{2})?$/u, efforts: withNone, tier: "efficient" },
];

/** Profili suggeriti anche per ChatGPT quando lo slug coincide (nessun livello di ragionamento in quella modalità). */
function documented(id: string) {
  return openAiModels.find((entry) => entry.pattern.test(id)) ?? null;
}

export const mockReasoningModel = "mock-ragionamento";

export function describeModel(provider: AiProviderId, model: AiModel): AiModel {
  if (provider === "mock") {
    return { ...model, reasoningEfforts: model.id === mockReasoningModel ? ["low", "medium", "high"] : [], tier: null, suggestedFor: [] };
  }
  const entry = documented(model.id);
  return {
    ...model,
    reasoningEfforts: provider === "openai-api" && entry ? [...entry.efforts] : [],
    tier: entry?.tier ?? null,
    suggestedFor: entry?.suggestedFor ? [...entry.suggestedFor] : [],
  };
}

/** Livelli ammessi per un modello del catalogo della connessione (vuoto se il modello non è nel catalogo). */
export function effortsFor(models: AiModel[], modelId: string | null | undefined): AiReasoningEffort[] {
  return models.find((model) => model.id === modelId)?.reasoningEfforts ?? [];
}

/** Valori accettati dal contratto (validazione dell'input, prima del controllo per modello). */
export const reasoningValues: readonly AiReasoningEffort[] = ["none", "minimal", "low", "medium", "high", "xhigh", "max"];
