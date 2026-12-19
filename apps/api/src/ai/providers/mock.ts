import type { AiModel } from "@the-plan/contracts";
import { AiError, planError } from "../errors.js";
import { describeModel, mockReasoningModel } from "../models.js";
import { streamWithRetry, type transportTimeouts } from "./http.js";
import { buildResponsesBody, planForbiddenFields, type AiProvider, type ConnectionRecord, type StreamRequest } from "./types.js";

/**
 * Simulatore SOLO per test e Demo Universe: nessuna rete, nessuna AI reale, nessun costo.
 * Produce eventi nel formato SSE della Responses API, così il Gateway percorre lo stesso codice dei provider reali.
 * Comandi nel testo dell'ultimo messaggio: #mock:limit, #mock:auth, #mock:expire, #mock:unavailable, #mock:truncate,
 * #mock:incomplete, #mock:slow, #mock:fail-after-text.
 * Sprint 08 · trasporto: #mock:drop (socket caduta dopo il testo), #mock:drop-early (socket caduta prima del testo),
 * #mock:stall (nessun evento dopo l'apertura), #mock:long (risposta lunga per le misure), #mock:code (blocco di codice e link).
 * Sprint 05.7 · demo e collaudo dell'interfaccia: #mock:propose <titolo> (proposta di missione con due sottotask, nessuna scrittura)
 * e #mock:search <testo> (lettura missions.search, poi risposta). Sono azioni simulate, chiaramente etichettate.
 * Sprint 06.5 · #mock:strategy, #mock:economy, #mock:dossier <id>, #mock:strategic-propose <titolo>.
 * Sprint 08.4 · progettazione in conversazione (`simulatedPlanner`): poche frasi naturali riconosciute per collaudare la chat
 * («creami un piano per un sito portfolio», «unisci le ultime due», «i contenuti sono già pronti»…). Legge le bozze SOLO dalle
 * istruzioni ricevute, come un modello reale; ogni risposta è etichettata «[Simulatore]».
 */
export class MockProvider implements AiProvider {
  readonly id = "mock" as const;
  readonly label = "Simulatore di test · nessuna AI reale";
  // Sprint 08 · solo `mock-ragionamento` dichiara livelli (src/ai/models.ts): verifica il percorso per modello.
  readonly capabilities = { reasoningEfforts: ["low", "medium", "high"], reportsTokenUsage: true, reportsRateLimitHeaders: false, billing: "none" } as const;
  // Stesse restrizioni della modalità piano: il simulatore verifica che il Gateway non invii mai campi non ammessi.
  readonly allowedFields = ["model", "instructions", "input", "store", "stream", "reasoning"] as const;
  readonly bodies: Record<string, unknown>[] = [];
  models: AiModel[] = [{ id: "mock-bilanciato", label: "Mock bilanciato" }, { id: "mock-rapido", label: "Mock rapido" }, { id: mockReasoningModel, label: "Mock con ragionamento" }];
  delayMs = 15;
  /** Sprint 08 · latenza simulata prima delle intestazioni della risposta (misure con latenza nota). */
  firstByteMs = 0;
  /** Sprint 08 · tempi del trasporto per i test (stallo, risposta lenta). */
  timeouts: Partial<typeof transportTimeouts> = {};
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
    return this.models.map((model) => describeModel(this.id, model));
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
    // Sprint 09.0 · «#mock:long» davanti a una richiesta di piano: risposta lunga da leggere e poi la vera bozza del planner.
    const longPlan = command === "long" && !toolResult ? simulatedPlanner(last.replace(/#mock:[a-z-]+/gu, "").trim(), request.instructions) : undefined;
    const scripted = this.script.shift() ?? (toolResult
      ? simulatedSearchResult(last)
      : longPlan !== undefined ? withLongReading(longPlan)
      : scriptedCommand(command, last) ?? (command ? undefined : simulatedPlanner(last, request.instructions)));
    const words = scripted !== undefined
      ? Array.from({ length: Math.ceil(scripted.length / 7) }, (_, i) => scripted.slice(i * 7, i * 7 + 7))
      : `Risposta simulata (mock) a: ${last.replace(/#mock:[a-z-]+/gu, "").trim() || "messaggio vuoto"}`.split(" ");
    const slow = command === "slow";
    const long = command === "long";
    const total = slow ? words.concat(Array.from({ length: 60 }, (_, i) => `parola${i}`))
      : long && longPlan === undefined ? words.concat(Array.from({ length: 1200 }, (_, i) => i % 40 === 39 ? "fine.\n\n" : `termine${i}`)) : words;
    const delay = slow ? 120 : this.delayMs;
    const firstByteMs = this.firstByteMs;
    yield* streamWithRetry({
      signal,
      preflight: request.preflight,
      map: planError,
      maxRetries: 1,
      random: () => 0,
      timeouts: this.timeouts,
      send: async (attempt, attemptSignal) => {
        this.requests++;
        await this.onSend?.(attempt);
        if (firstByteMs) await new Promise((resolve) => setTimeout(resolve, firstByteMs));
        if (this.failNextAttempts > 0) { this.failNextAttempts--; return json(503, { error: { code: "subscription_sharing_user_unavailable" } }); }
        if (command === "limit") return json(429, { error: { code: "subscription_sharing_usage_limit_exceeded" } });
        if (command === "auth") return json(401, { error: { code: "subscription_sharing_invalid_user" } });
        if (command === "unavailable") return json(503, { error: { code: "subscription_sharing_user_unavailable" } });
        const encoder = new TextEncoder();
        const stream = new ReadableStream<Uint8Array>({
          async start(controller) {
            const send = (payload: object) => controller.enqueue(encoder.encode(`event: ${(payload as { type: string }).type}\ndata: ${JSON.stringify(payload)}\n\n`));
            send({ type: "response.created" });
            if (command === "drop-early") { controller.error(new TypeError("terminated")); return; }
            if (command === "stall") {
              await new Promise<void>((resolve) => { if (attemptSignal.aborted) resolve(); attemptSignal.addEventListener("abort", () => resolve(), { once: true }); });
              controller.close();
              return;
            }
            for (let i = 0; i < total.length; i++) {
              if (attemptSignal.aborted) { controller.close(); return; }
              send({ type: "response.output_text.delta", delta: (i && scripted === undefined ? " " : "") + total[i] });
              await new Promise((resolve) => setTimeout(resolve, delay));
              if (command === "fail-after-text" && i === 3) { send({ type: "response.failed", response: { error: { code: "subscription_sharing_usage_limit_exceeded" } } }); controller.close(); return; }
              if (command === "truncate" && i === 3) { controller.close(); return; }
              if (command === "drop" && i === 3) { controller.error(new TypeError("terminated")); return; }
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

/** Sprint 09.0 · testo lungo (paragrafi, un elenco, un blocco di codice) inserito prima del blocco d'azione del planner. */
function withLongReading(planned: string) {
  const at = planned.indexOf("```jarvis-action");
  const head = at >= 0 ? planned.slice(0, at) : planned;
  const tail = at >= 0 ? planned.slice(at) : "";
  const paragraphs = Array.from({ length: 24 }, (_, i) => `Paragrafo ${i + 1} della risposta lunga simulata: ragiono sulle priorità, sui tempi realistici e sulle dipendenze tra i passi, così la bozza che segue è facile da correggere a parole.`);
  const reading = `\n\n${paragraphs.slice(0, 12).join("\n\n")}\n\n- primo punto da verificare\n- secondo punto da verificare\n- terzo punto da verificare\n\n\`\`\`text\nesempio di blocco di codice\n\`\`\`\n\n${paragraphs.slice(12).join("\n\n")}\n\nEcco la bozza.\n`;
  return head.trimEnd() + reading + tail;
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
  if (command === "code") return "[Simulatore] Ecco un esempio con codice e un riferimento.\n\n```ts\nconst saluto = (nome: string) => `Ciao ${nome}`;\nconsole.log(saluto(\"JARVIS\"));\n```\n\nDocumentazione: https://developers.openai.com/api/docs/guides/streaming-responses e un link non sicuro javascript:alert(1) resta testo.";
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

type PlanOp = { op: string; ref?: string; parentRef?: string; parentId?: string | null; fields?: Record<string, unknown>; checklist?: string[]; areaAssumed?: boolean; task?: string; dependsOn?: string; items?: string[] };
type Draft = { draftId: string; revision: number; status: string; title: string; operations: PlanOp[] };

const numberWords: Record<string, number> = { "un'": 1, una: 1, due: 2, tre: 3, quattro: 4, cinque: 5, sei: 6, sette: 7, otto: 8, nove: 9, dieci: 10 };
const ordinals: Record<string, number> = { prima: 0, primo: 0, seconda: 1, secondo: 1, terza: 2, terzo: 2, quarta: 3, quarto: 3, quinta: 4, quinto: 4 };

/** Sprint 08.4 · bozze passate nelle istruzioni (righe `BOZZA {...}`), la più recente per prima. */
function draftsFrom(instructions: string): Draft[] {
  return instructions.split("\n").filter((line) => line.startsWith("BOZZA {")).flatMap((line) => {
    try { return [JSON.parse(line.slice(6)) as Draft]; } catch { return []; }
  });
}

const actionBlock = (tool: string, args: object) => `\n\`\`\`jarvis-action\n${JSON.stringify({ tool, args })}\n\`\`\`\n`;

function portfolioPlan(): { title: string; rationale: string; operations: PlanOp[] } {
  return {
    title: "Sito portfolio online",
    rationale: "Ipotesi: portfolio personale statico, non un e-commerce. Mondo Lavoro ipotizzato.",
    operations: [
      { op: "create", ref: "$sito", areaAssumed: true, fields: { title: "Sito portfolio online", description: "Un portfolio pubblicato online che presenta i progetti migliori.", areaId: "lavoro", priority: "HIGH" } },
      { op: "create", ref: "$contenuti", parentRef: "$sito", fields: { title: "Definire contenuti", description: "Testi, immagini e progetti scelti e pronti da pubblicare.", areaId: "lavoro", priority: "HIGH", estimatedMinutes: 180 }, checklist: ["Scegliere 4–6 progetti", "Scrivere la presentazione"] },
      { op: "create", ref: "$realizza", parentRef: "$sito", fields: { title: "Realizzare il sito", description: "Sito completo in locale, con tutte le pagine.", areaId: "lavoro", priority: "MEDIUM", estimatedMinutes: 480 } },
      { op: "create", ref: "$pubblica", parentRef: "$sito", fields: { title: "Verificare e pubblicare", description: "Sito online, controllato su desktop e telefono.", areaId: "lavoro", priority: "MEDIUM", estimatedMinutes: 120 }, checklist: ["Controllare il modulo contatti", "Provare il sito su telefono", "Collegare il dominio"] },
      { op: "addDependency", task: "$realizza", dependsOn: "$contenuti" },
      { op: "addDependency", task: "$pubblica", dependsOn: "$realizza" },
    ],
  };
}

function genericPlan(topic: string): { title: string; rationale: string; operations: PlanOp[] } {
  const title = (topic.charAt(0).toUpperCase() + topic.slice(1)).slice(0, 120);
  return {
    title, rationale: "Bozza generica del simulatore: struttura minima da correggere a parole.",
    operations: [
      { op: "create", ref: "$piano", fields: { title, description: `Obiettivo «${title}» raggiunto e verificato.`, priority: "MEDIUM" } },
      { op: "create", ref: "$definire", parentRef: "$piano", fields: { title: "Definire l'obiettivo", estimatedMinutes: 60 } },
      { op: "create", ref: "$fare", parentRef: "$piano", fields: { title: "Realizzare il lavoro", estimatedMinutes: 240 } },
      { op: "create", ref: "$verificare", parentRef: "$piano", fields: { title: "Verificare il risultato", estimatedMinutes: 60 } },
    ],
  };
}

function childrenOf(draft: Draft) {
  const root = draft.operations.find((op) => op.op === "create" && !op.parentRef && !op.parentId);
  return { root, children: draft.operations.filter((op) => op.op === "create" && op.parentRef === root?.ref) };
}

function withoutTask(operations: PlanOp[], ref: string, replacement: string | null) {
  const next: PlanOp[] = [];
  const seen = new Set<string>();
  for (const op of operations) {
    if (op.op === "create" && op.ref === ref) continue;
    if (op.op === "addDependency") {
      const task = op.task === ref ? replacement : op.task;
      const dependsOn = op.dependsOn === ref ? replacement : op.dependsOn;
      if (!task || !dependsOn || task === dependsOn) continue;
      const key = `${task}>${dependsOn}`;
      if (seen.has(key)) continue;
      seen.add(key);
      next.push({ ...op, task, dependsOn });
      continue;
    }
    if (op.op === "addChecklist" && op.task === ref) { if (replacement) next.push({ ...op, task: replacement }); continue; }
    next.push(op);
  }
  return next;
}

function revise(draft: Draft, operations: PlanOp[], text: string) {
  return `[Simulatore] ${text}${actionBlock("proposals.missions.revise", { draftId: draft.draftId, revision: draft.revision, operations })}`;
}

/** Sprint 08.4 · progettazione simulata: esplorazione, bozza, revisioni a parole, negazioni e ipotesi. Mai una scrittura. */
function simulatedPlanner(last: string, instructions: string): string | undefined {
  const text = last.trim();
  const lower = text.toLocaleLowerCase("it-IT");
  const drafts = draftsFrom(instructions).filter((draft) => draft.status === "confermabile");
  const draft = drafts[0];
  if (/\bnon creare\b|\bnon crearle\b|\bnon ancora\b/u.test(lower)) return "[Simulatore] D'accordo: non creo nulla. La bozza resta qui finché ti serve.";
  if (/\bse ti dicessi\b|\bse scrivessi\b/u.test(lower)) return "[Simulatore] Se me lo chiedessi davvero, THE PLAN creerebbe esattamente la bozza mostrata. Per ora non ho creato nulla.";
  if (/sto cercando di capire|sto pensando|non so come/u.test(lower)) {
    return "[Simulatore] Ragioniamoci insieme. Una sola domanda, perché cambia il piano: quanto tempo a settimana puoi dedicarci davvero? Intanto non preparo nessuna bozza.";
  }
  const direct = /\b(?:crea(?:mi)?|preparami|fammi|organizzami|progettami) (?:un )?piano (?:per|di) (?:fare |realizzare |creare )?(.+)$/u.exec(lower);
  if (direct) {
    const topic = direct[1]!.replace(/[.!?]+$/u, "").trim();
    const plan = /portfolio|sito/u.test(topic) ? portfolioPlan() : genericPlan(topic);
    const intro = /portfolio|sito/u.test(topic)
      ? "Ti propongo tre risultati distinti: contenuti, realizzazione, verifica e pubblicazione. Ho ipotizzato un portfolio personale (non un e-commerce) nel mondo Lavoro: correggimi se serve."
      : "Ecco una prima suddivisione, facile da correggere a parole.";
    return `[Simulatore] ${intro}${actionBlock("proposals.missions", plan)}`;
  }
  if (!draft) {
    // «Crea le missioni» senza una bozza mostrata: prima si presenta il piano (THE PLAN non ha applicato nulla).
    if (/\bcrea(?:le)?\b.*\bmission/u.test(lower)) return "[Simulatore] Non c'è ancora una bozza da creare in questa conversazione: dimmi l'obiettivo e ti preparo prima il piano.";
    return undefined;
  }
  const { children } = childrenOf(draft);
  if (/unisci (?:le )?ultime due/u.test(lower) && children.length >= 2) {
    const [a, b] = children.slice(-2) as [PlanOp, PlanOp];
    const fa = a.fields ?? {}; const fb = b.fields ?? {};
    const minutes = (Number(fa.estimatedMinutes) || 0) + (Number(fb.estimatedMinutes) || 0);
    const merged: PlanOp = { ...a, fields: { ...fa, title: `${String(fa.title)} e ${String(fb.title).charAt(0).toLowerCase()}${String(fb.title).slice(1)}`, ...(minutes ? { estimatedMinutes: minutes } : {}) }, checklist: [...(a.checklist ?? []), ...(b.checklist ?? [])].slice(0, 20) };
    if (!merged.checklist?.length) delete merged.checklist;
    const operations = withoutTask(draft.operations.map((op) => op === a ? merged : op), b.ref!, a.ref!);
    return revise(draft, operations, `Ho unito «${String(fa.title)}» e «${String(fb.title)}» in una sola sotto-missione, con le loro checklist.`);
  }
  if (/contenuti (?:sono )?già pronti|già pronti i contenuti/u.test(lower)) {
    const done = children.find((op) => /contenut/iu.test(String(op.fields?.title)));
    if (!done) return "[Simulatore] Nella bozza non c'è una parte sui contenuti: resta com'è.";
    return revise(draft, withoutTask(draft.operations, done.ref!, null), `Bene: tolgo «${String(done.fields?.title)}», resta il lavoro su realizzazione e pubblicazione.`);
  }
  const hours = /\bsolo (\d+|un'|una|due|tre|quattro|cinque|sei|sette|otto|nove|dieci) or[ae]\b/u.exec(lower);
  if (hours) {
    const estimate = children.reduce((sum, op) => sum + (Number(op.fields?.estimatedMinutes) || 0), 0);
    const available = numberWords[hours[1]!] ?? Number(hours[1]);
    return `[Simulatore] Hai ${available} ${available === 1 ? "ora" : "ore"} a disposizione, mentre la mia stima è di circa ${Math.round(estimate / 60)} ore: sono due cose diverse. Propongo di ridurre il perimetro (per esempio una sola pagina con tre progetti). Vuoi che aggiorni la bozza?`;
  }
  const remove = /\b(?:togli|rimuovi|elimina) la (prima|seconda|terza|quarta|quinta)\b/u.exec(lower);
  if (remove) {
    const target = children[ordinals[remove[1]!]!];
    if (!target) return "[Simulatore] Non trovo quella sotto-missione nella bozza.";
    return revise(draft, withoutTask(draft.operations, target.ref!, null), `Ho tolto «${String(target.fields?.title)}».`);
  }
  const rename = /\b(?:cambia|rinomina|modifica) la (prima|seconda|terza|quarta|quinta)(?: (?:in|con) ([^,.]+?))?(?: e poi (crea|creale|crea tutto).*)?$/u.exec(lower);
  if (rename) {
    const target = children[ordinals[rename[1]!]!];
    if (!target) return "[Simulatore] Non trovo quella sotto-missione nella bozza.";
    const original = text.slice(rename.index).match(/ (?:in|con) ([^,.]+?)(?: e poi .*)?$/iu)?.[1]?.trim();
    const title = original ? original.charAt(0).toUpperCase() + original.slice(1) : `${String(target.fields?.title)} (rivista)`;
    const operations = draft.operations.map((op) => op === target ? { ...op, fields: { ...op.fields, title } } : op);
    const then = rename[3] ? " Prima di creare guarda la versione aggiornata: quando va bene scrivi «crea le missioni»." : "";
    return revise(draft, operations, `Ho cambiato «${String(target.fields?.title)}» in «${title}».${then}`);
  }
  return undefined;
}
