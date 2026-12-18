import type { AiModel } from "@the-plan/contracts";
import { AiError, planError } from "../errors.js";
import { streamWithRetry } from "./http.js";
import { buildResponsesBody, planForbiddenFields, type AiProvider, type ConnectionRecord, type StreamRequest } from "./types.js";

/**
 * Simulatore SOLO per test e Demo Universe: nessuna rete, nessuna AI reale, nessun costo.
 * Produce eventi nel formato SSE della Responses API, così il Gateway percorre lo stesso codice dei provider reali.
 * Comandi nel testo dell'ultimo messaggio: #mock:limit, #mock:auth, #mock:expire, #mock:unavailable, #mock:truncate,
 * #mock:incomplete, #mock:slow, #mock:fail-after-text.
 * Sprint 05.7 · demo e collaudo dell'interfaccia: #mock:propose <titolo> (proposta di missione con due sottotask, nessuna scrittura)
 * e #mock:search <testo> (lettura missions.search, poi risposta). Sono azioni simulate, chiaramente etichettate.
 * Sprint 06.5 · #mock:strategy, #mock:economy, #mock:dossier <id>, #mock:strategic-propose <titolo>.
 */
export class MockProvider implements AiProvider {
  readonly id = "mock" as const;
  readonly label = "Simulatore di test · nessuna AI reale";
  readonly capabilities = { reasoningEfforts: [], reportsTokenUsage: true, reportsRateLimitHeaders: false, billing: "none" } as const;
  // Stesse restrizioni della modalità piano: il simulatore verifica che il Gateway non invii mai campi non ammessi.
  readonly allowedFields = ["model", "instructions", "input", "store", "stream"] as const;
  readonly bodies: Record<string, unknown>[] = [];
  models: AiModel[] = [{ id: "mock-bilanciato", label: "Mock bilanciato" }, { id: "mock-rapido", label: "Mock rapido" }];
  delayMs = 15;
  /** Sprint 05.3 · risposte predefinite (test): ciascuna chiamata ne consuma una, spezzata in frammenti di 7 caratteri. */
  readonly script: string[] = [];
  /** Sprint 05.7 · richieste HTTP simulate effettivamente partite (tentativi inclusi): misura, non stima, delle chiamate. */
  requests = 0;
  /** Sprint 05.7 · i prossimi N tentativi falliscono con un 503 ritentabile (verifica della rivalidazione prima del nuovo tentativo). */
  failNextAttempts = 0;
  /** Sprint 05.7 · hook di test eseguito a ogni tentativo partito. */
  onSend: ((attempt: number) => Promise<void>) | null = null;

  async listModels(connection: ConnectionRecord): Promise<AiModel[]> {
    if (connection.status === "credentials_expired") throw new AiError("credentials_expired", "Credenziali scadute: ricollega l'account.", { httpStatus: 401, connectionStatus: "credentials_expired" });
    return this.models;
  }

  async *stream(request: StreamRequest, signal: AbortSignal) {
    const body = buildResponsesBody(this, request);
    for (const field of planForbiddenFields) if (field in body) throw new AiError("unsupported_parameter", `Campo vietato: ${field}`, { httpStatus: 400 });
    this.bodies.push(body);
    const last = [...request.input].reverse().find((turn) => turn.role === "user")?.content ?? "";
    // Treat local tool results strictly as data, including mission titles containing mock commands.
    const toolResult = last.startsWith("[RISULTATI DEGLI STRUMENTI LOCALI");
    const command = toolResult ? "" : /#mock:([a-z-]+)/u.exec(last)?.[1] ?? "";
    if (command === "expire") throw new AiError("refresh_token_expired", "Credenziali scadute: ricollega l'account ChatGPT.", { httpStatus: 401, connectionStatus: "credentials_expired" });
    if (!this.models.some((model) => model.id === request.model)) throw planError("model_not_found", 404);
    const scripted = this.script.shift() ?? (toolResult
      ? simulatedSearchResult(last)
      : scriptedCommand(command, last));
    const words = scripted !== undefined
      ? Array.from({ length: Math.ceil(scripted.length / 7) }, (_, i) => scripted.slice(i * 7, i * 7 + 7))
      : `Risposta simulata (mock) a: ${last.replace(/#mock:[a-z-]+/gu, "").trim() || "messaggio vuoto"}`.split(" ");
    const slow = command === "slow";
    const total = slow ? words.concat(Array.from({ length: 60 }, (_, i) => `parola${i}`)) : words;
    const delay = slow ? 120 : this.delayMs;
    yield* streamWithRetry({
      signal,
      preflight: request.preflight,
      map: planError,
      maxRetries: 1,
      random: () => 0,
      send: async (attempt) => {
        this.requests++;
        await this.onSend?.(attempt);
        if (this.failNextAttempts > 0) { this.failNextAttempts--; return json(503, { error: { code: "subscription_sharing_user_unavailable" } }); }
        if (command === "limit") return json(429, { error: { code: "subscription_sharing_usage_limit_exceeded" } });
        if (command === "auth") return json(401, { error: { code: "subscription_sharing_invalid_user" } });
        if (command === "unavailable") return json(503, { error: { code: "subscription_sharing_user_unavailable" } });
        const encoder = new TextEncoder();
        const stream = new ReadableStream<Uint8Array>({
          async start(controller) {
            const send = (payload: object) => controller.enqueue(encoder.encode(`event: ${(payload as { type: string }).type}\ndata: ${JSON.stringify(payload)}\n\n`));
            send({ type: "response.created" });
            for (let i = 0; i < total.length; i++) {
              if (signal.aborted) { controller.close(); return; }
              send({ type: "response.output_text.delta", delta: (i && scripted === undefined ? " " : "") + total[i] });
              await new Promise((resolve) => setTimeout(resolve, delay));
              if (command === "fail-after-text" && i === 3) { send({ type: "response.failed", response: { error: { code: "subscription_sharing_usage_limit_exceeded" } } }); controller.close(); return; }
              if (command === "truncate" && i === 3) { controller.close(); return; }
              if (command === "incomplete" && i === 3) { send({ type: "response.incomplete", response: {} }); controller.close(); return; }
            }
            const input = request.input.reduce((sum, turn) => sum + turn.content.split(/\s+/u).length, 0) + request.instructions.split(/\s+/u).length;
            send({ type: "response.completed", response: { usage: { input_tokens: input, output_tokens: total.length } } });
            controller.close();
          },
        });
        return new Response(stream, { status: 200, headers: { "Content-Type": "text/event-stream" } });
      },
    });
  }

  async getStatus(connection: ConnectionRecord) {
    return { status: connection.status, detail: "Simulatore: nessuna richiesta reale." };
  }
}

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

/** Sprint 05.7 · azioni simulate per provare proposte e letture dall'interfaccia (solo simulatore, mai una AI reale). */
function scriptedCommand(command: string, last: string): string | undefined {
  const text = last.replace(/#mock:[a-z-]+/gu, "").trim().slice(0, 80);
  const block = (tool: string, args: object) => `
\`\`\`jarvis-action
${JSON.stringify({ tool, args })}
\`\`\`
`;
  if (command === "propose") {
    const title = text || "Missione simulata";
    return `[Simulatore] Preparo una proposta: nulla verrà scritto senza la tua conferma.${block("proposals.missions", { title: `Proposta simulata: ${title}`, rationale: "Azione del simulatore (#mock:propose), nessuna AI reale.", operations: [
      { op: "create", ref: "$m", fields: { title, priority: "HIGH" } },
      { op: "create", ref: "$a", parentRef: "$m", fields: { title: `${title} · primo passo`, estimatedMinutes: 45 } },
      { op: "create", ref: "$b", parentRef: "$m", fields: { title: `${title} · secondo passo`, estimatedMinutes: 60 } },
      { op: "addDependency", task: "$b", dependsOn: "$a" },
    ] })}`;
  }
  if (command === "import") {
    // Sprint 05.8 · `#mock:import <itemId> <titolo>`: proposta da una conversazione importata, con l'import come fonte.
    const [itemId = "", ...rest] = last.replace(/#mock:[a-z-]+/gu, "").trim().split(/\s+/u);
    const title = rest.join(" ").slice(0, 80) || "Conversazione importata";
    return `[Simulatore] Dalla conversazione importata preparo una proposta di attività: nulla verrà scritto senza la tua conferma.${block("proposals.missions", { title: `Proposta dall'import: ${title}`, rationale: "Azione del simulatore (#mock:import) sulla conversazione importata condivisa, nessuna AI reale.", sourceIds: [itemId], operations: [
      { op: "create", ref: "$m", fields: { title: `Da import: ${title}` } },
      { op: "create", ref: "$a", parentRef: "$m", fields: { title: "Riprendere i punti aperti", estimatedMinutes: 30 } },
      { op: "create", ref: "$b", parentRef: "$m", fields: { title: "Decidere il prossimo passo", estimatedMinutes: 20 } },
    ] })}`;
  }
  // Sprint 06.5 · strategic simulator actions (always the simulator, never a real AI).
  if (command === "strategy") return `[Simulatore] Leggo il quadro strategico e i segnali del Guardian.${block("strategy.overview", {})}${block("strategy.guardian", {})}`;
  if (command === "economy") return `[Simulatore] Leggo la situazione economica.${block("strategy.economy", { from: new Date().toISOString().slice(0, 10) })}`;
  if (command === "dossier") return `[Simulatore] Rivaluto il dossier.${block("strategy.dossier", { id: text.split(/\s+/u)[0] ?? "" })}`;
  if (command === "strategic-propose") {
    const title = text || "Obiettivo simulato";
    return `[Simulatore] Preparo una proposta strategica: nulla verrà scritto senza la tua conferma.${block("proposals.strategy", { title: `Proposta strategica simulata: ${title}`, rationale: "Azione del simulatore (#mock:strategic-propose), nessuna AI reale. Ipotesi, non fatti.", operations: [
      { op: "goal.create", ref: "$g1", fields: { title, horizon: "MEDIUM" } },
      { op: "goal.create", ref: "$g2", fields: { title: `${title} · supporto`, status: "PLANNED" } },
      { op: "relation.create", from: "$g2", to: "$g1", kind: "synergy", note: "Il secondo sostiene il primo." },
    ] })}`;
  }
  if (!command && /\bmissioni\s+(?:aperte|attive)\b/iu.test(last)) {
    const areas = [
      [/universit[àa]|academy/iu, "universita"], [/allenamento|body|fisico/iu, "allenamento-fisico"],
      [/mind|equilibrio|mentale/iu, "lavoro-mentale"], [/briefcase|lavoro/iu, "lavoro"],
      [/cypher|rap\b/iu, "rap"], [/musica|break/iu, "musica"],
    ] as const;
    const areaId = areas.find(([pattern]) => pattern.test(last))?.[1];
    if (areaId) return `[Simulatore] Cerco le missioni aperte.${block("missions.search", { areaId, activeOnly: true, limit: 25 })}`;
  }
  if (command === "search") return `[Simulatore] Cerco fra le missioni.${block("missions.search", { q: text || "missione", limit: 5 })}`;
  return undefined;
}
/** Uses only the result released by the agent, never the database or another turn. */
function simulatedSearchResult(turn: string) {
  const [, header, data] = turn.split("\n");
  if (!header?.startsWith("[missions.search · ")) return undefined;
  if (header !== "[missions.search · completed]") return "[Simulatore] Ricerca non disponibile. Controlla i permessi di lettura e condivisione.";
  try {
    const result = JSON.parse(data ?? "");
    if (!Array.isArray(result?.missions)) return "[Simulatore] Risultati non condivisi con questa connessione.";
    const titles = result.missions.map((item: { title: string }) => "• " + item.title.replace(/[\r\n`]/g, " "));
    return "[Simulatore] " + (titles.length ? "Missioni trovate\n" + titles.join("\n") : "Nessuna missione trovata.") +
      (result.hasMore ? "\nCi sono altri risultati." : "");
  } catch {
    return "[Simulatore] Risultati incompleti. Restringi la ricerca.";
  }
}
