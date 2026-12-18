import type { AiConnection, AiMessage } from "@the-plan/contracts";
import type { AgentProposal, MissionOperation, ProposalApplyResult, ShownMissionDraft } from "@the-plan/contracts/proposals";
import type { Pool } from "pg";
import { AiError } from "../errors.js";
import type { AiRuntime } from "../runtime.js";
import { readMessage, updateMessage } from "../store.js";
import { readAgentSettings, toRun, type AgentEvent } from "./agent.js";
import { chatConfirmationPrefix, confirmProposal, getProposal, listProposals } from "./proposals.js";

/**
 * Sprint 08.4 · «crea le missioni» scritto nella chat. È un consenso solo se:
 * - arriva in un NUOVO messaggio dell'utente (mai testo del modello, citazioni, materiale importato o messaggi riprodotti);
 * - è una richiesta inequivocabile di creare (non negata, non ipotetica, non una domanda, senza altre modifiche);
 * - riguarda una bozza che la chat mostrava all'invio (`shownDrafts`), alla stessa revisione e impronta.
 * La versione da applicare non la sceglie il modello: la decide questo modulo e la applica `confirmProposal`, lo stesso
 * percorso transazionale del pulsante. Il modello non viene chiamato: la bozza pronta si applica così com'è.
 */

const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/iu;

export function parseShownDrafts(value: unknown): ShownMissionDraft[] {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value) || value.length > 5) throw new AiError("invalid_drafts", "Bozze mostrate non valide.", { httpStatus: 400 });
  return value.map((entry) => {
    const item = entry as Partial<ShownMissionDraft> | null;
    if (!item || typeof item.proposalId !== "string" || !uuid.test(item.proposalId) || typeof item.revision !== "number" || !Number.isInteger(item.revision)
      || typeof item.hash !== "string" || !/^[0-9a-f]{64}$/u.test(item.hash)) {
      throw new AiError("invalid_drafts", "Bozze mostrate non valide.", { httpStatus: 400 });
    }
    return { proposalId: item.proposalId.toLowerCase(), revision: item.revision, hash: item.hash };
  });
}

const courtesy = /^(?:(?:ok(?:ay)?|okk?|sì|si|perfetto|va bene|bene|benissimo|ottimo|d'accordo|allora|jarvis|dai|ecco|bene così|bene cosi|così va bene|cosi va bene|mi piace|fatto)\s*[,;:!.]?\s+)+/u;
const tail = /(?:[,;]?\s+(?:grazie|jarvis|per favore|perfavore|pure|subito|ora|adesso))+$/u;
const negation = /\b(?:non|no|né|mai|niente|nulla|aspetta|aspettiamo|fermo|fermati|stop|annulla|scarta|rifiuta|rinvia|rimanda|evita)\b/u;
const hypothesis = /\b(?:se|ipotizz\w*|immagin\w*|suppon\w*|magari|forse|potrei|potresti|potremmo|dovrei|dovresti|vorrei|sarebbe|faresti|creeresti|come mai|quando|perché|perche)\b/u;
const otherChange = /\b(?:cambi\w*|modific\w*|togli\w*|rimuov\w*|elimin\w*|aggiung\w*|unisc\w*|uniscil\w*|accorp\w*|spost\w*|rinomin\w*|sostitu\w*|divid\w*|metti|mettil\w*|impost\w*|riduc\w*|aument\w*|prima|poi|dopo|ma|però|pero|invece|anche|oppure|piano per|un piano)\b/u;
const verb = "(?:crea|creale|crealo|creala|creami|creamele|creamela|creamelo|creiamo|creiamole|creiamola|procedi (?:pure )?(?:a creare|con la creazione)|conferma e crea|confermo e crea|vai e crea)";
const object = "(?:le missioni|la missione|le sotto-?missioni|queste missioni|questa missione|tutte le missioni|tutte|tutto|la bozza|questa bozza)";
const preposition = "(?:per|del|della|dello|dei|degli|delle|di|sul|sulla|sui|sulle)";
const createCommand = new RegExp(`^${verb}(?: ${object})?(?: (?:così|cosi|come (?:proposto|mostrato|indicato|descritto)|in the plan))?(?: ${preposition} (.{2,80}))?$`, "u");
const confirmCommand = /^(?:conferm[oa]|confermata|approvo|approvata)(?: (?:la bozza|questa bozza|il piano|le missioni|la missione|tutto))?$/u;

/** Normalizzazione prudente: minuscole, apostrofi e spazi uniformi; nessuna correzione «creativa» del testo. */
function normalize(text: string) {
  return text.normalize("NFC").toLocaleLowerCase("it-IT").replace(/[’`´]/gu, "'").replace(/\s+/gu, " ").trim();
}

/**
 * Riconosce una richiesta inequivocabile di creare le missioni della bozza. Restituisce l'eventuale indicazione della bozza
 * («crea le missioni del sito portfolio» → «sito portfolio»), oppure null: in quel caso il messaggio segue la conversazione normale.
 */
export function confirmationIntent(raw: string): { target: string | null } | null {
  if (raw.length > 140 || /[\r\n]/u.test(raw.trim())) return null;
  // Citazioni e testo riportato non sono consenso.
  if (/["“”«»„‟‹›]/u.test(raw) || /^\s*>/u.test(raw)) return null;
  let text = normalize(raw);
  if (text.includes("?")) return null;
  text = text.replace(/[.!…]+$/u, "").trim().replace(courtesy, "").replace(tail, "").replace(/[.!…]+$/u, "").trim();
  if (!text || negation.test(text) || hypothesis.test(text) || otherChange.test(text)) return null;
  if (confirmCommand.test(text)) return { target: null };
  const match = createCommand.exec(text);
  if (!match) return null;
  return { target: match[1]?.trim() || null };
}

const words = (text: string) => normalize(text).split(/[^\p{L}\p{N}]+/u).filter((word) => word.length >= 3);

/** Una bozza corrisponde all'indicazione se tutte le parole significative compaiono nel titolo del piano o della missione padre. */
export function draftMatches(draft: Pick<AgentProposal, "title" | "operations">, target: string) {
  const wanted = words(target).filter((word) => !["missioni", "missione", "bozza", "piano", "sotto"].includes(word));
  if (!wanted.length) return false;
  const titles = [draft.title, ...(draft.operations ?? []).filter((op) => op.op === "create" && !op.parentRef && !op.parentId).map((op) => (op as Extract<MissionOperation, { op: "create" }>).fields.title)];
  const pool = new Set(titles.flatMap(words));
  return wanted.every((word) => pool.has(word) || [...pool].some((candidate) => candidate.startsWith(word.slice(0, Math.max(4, word.length - 2)))));
}

export type ChatDecision =
  | { action: "apply"; draft: AgentProposal; shown: ShownMissionDraft }
  | { action: "reply"; code: string; text: string; draft: AgentProposal | null };

const statusText: Partial<Record<AgentProposal["status"], string>> = {
  rejected: "è stata scartata", expired: "è scaduta", failed: "non è più applicabile", draft: "non è ancora pronta",
};

function closedReply(draft: AgentProposal): ChatDecision {
  return { action: "reply", code: `proposal_${draft.status}`, draft,
    text: `La bozza «${rootTitle(draft)}» ${statusText[draft.status] ?? "non è confermabile"}: non ho creato nulla.${draft.status === "failed" && draft.error ? ` ${draft.error.message}` : ""} Se vuoi, chiedimi di prepararla di nuovo.` };
}

/**
 * Decide che cosa fa un messaggio che sembra una conferma. Null se non è una conferma (o se l'indicazione non corrisponde ad
 * alcuna bozza mostrata: allora è una nuova richiesta e risponde il modello, che prepara prima il piano).
 */
export async function decideChatConfirmation(pool: Pool, environment: AiRuntime["environment"], conversationId: string, content: string, shown: ShownMissionDraft[]): Promise<ChatDecision | null> {
  const intent = confirmationIntent(content);
  if (!intent) return null;
  const all = (await listProposals(pool, environment, { conversationId, limit: 100 })).filter((proposal) => proposal.kind === "missions");
  const visible = shown.map((entry) => ({ entry, draft: all.find((proposal) => proposal.id === entry.proposalId) ?? null }))
    .filter((item): item is { entry: ShownMissionDraft; draft: AgentProposal } => item.draft !== null);
  if (!visible.length) {
    const pending = all.filter((proposal) => proposal.status === "awaiting_confirmation");
    if (!pending.length) {
      // Stessa frase dopo una creazione (doppio invio, pagina ricaricata): stesso esito registrato, nessuna seconda copia.
      const latest = [...all].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0];
      const recent = latest && Date.now() - Date.parse(latest.decidedAt ?? latest.updatedAt) < 24 * 3_600_000;
      if (intent.target || !latest || !recent) return null;
      if (latest.status === "applied") return { action: "apply", draft: latest, shown: { proposalId: latest.id, revision: latest.revision, hash: latest.hash } };
      // Bozza appena scartata (o scaduta): la frase non la riporta in vita; nessuna scrittura, si dice perché.
      if (statusText[latest.status]) return closedReply(latest);
      return null;
    }
    return { action: "reply", code: "draft_not_shown", draft: pending[0]!, text: "Prima di creare qualcosa guarda la bozza: è qui sotto. Quando ti va bene scrivi «crea le missioni» oppure usa il pulsante della bozza." };
  }
  const candidates = intent.target ? visible.filter((item) => draftMatches(item.draft, intent.target!)) : visible;
  if (!candidates.length) return null;
  if (candidates.length > 1) {
    const names = candidates.map((item) => `«${rootTitle(item.draft)}»`).join(" e ");
    return { action: "reply", code: "ambiguous_draft", draft: null, text: `Nella chat ci sono ${candidates.length} bozze: ${names}. Quale creo? Scrivi per esempio «crea le missioni di ${rootTitle(candidates[0]!.draft)}» oppure usa il pulsante della bozza. Non ho creato nulla.` };
  }
  const { entry, draft } = candidates[0]!;
  if (draft.status === "applied") return { action: "apply", draft, shown: entry };
  if (draft.status !== "awaiting_confirmation") return closedReply(draft);
  if (draft.revision !== entry.revision || draft.hash !== entry.hash) {
    return { action: "reply", code: "proposal_changed", draft, text: `Nel frattempo la bozza «${rootTitle(draft)}» è stata aggiornata (revisione ${draft.revision}): non ho creato nulla. Controlla la versione aggiornata qui sotto e, se va bene, conferma di nuovo.` };
  }
  if (draft.conflicts.length) return { action: "reply", code: "draft_conflicts", draft, text: `Non ho creato nulla: ${draft.conflicts[0]} Cambia il titolo o chiedimi di aggiornare la bozza.` };
  return { action: "apply", draft, shown: entry };
}

const areaLabels: Record<string, string> = {
  universita: "Università", lavoro: "Lavoro", musica: "Musica", rap: "Rap", "allenamento-fisico": "Allenamento fisico", "lavoro-mentale": "Lavoro mentale",
};

type Create = Extract<MissionOperation, { op: "create" }>;
function rootOps(draft: Pick<AgentProposal, "operations">) {
  return (draft.operations ?? []).filter((op): op is Create => op.op === "create" && !op.parentRef && !op.parentId);
}
function rootTitle(draft: Pick<AgentProposal, "title" | "operations">) {
  return rootOps(draft)[0]?.fields.title ?? draft.title;
}

/** Frase dell'esito, scritta solo dopo la conferma del server e con i dati salvati (mai con quelli del modello). */
export function appliedText(draft: Pick<AgentProposal, "title" | "operations">, result: ProposalApplyResult | null, again = false) {
  const ops = draft.operations ?? [];
  const roots = rootOps(draft);
  const already = again ? " Era già stata creata: nessuna seconda copia." : "";
  if (roots.length === 1) {
    const root = roots[0]!;
    const children = ops.filter((op) => op.op === "create" && op !== root).length;
    const area = root.fields.areaId ? ` in ${areaLabels[root.fields.areaId] ?? root.fields.areaId}` : " nella Inbox";
    return `Creata «${root.fields.title}»${children ? ` con ${children} ${children === 1 ? "sotto-missione" : "sotto-missioni"}` : ""}${area}.${already}`;
  }
  const created = result?.created.length ?? 0;
  const updated = result?.updated.length ?? 0;
  const parts = [created ? `create ${created} ${created === 1 ? "missione" : "missioni"}` : "", updated ? `applicate ${updated} ${updated === 1 ? "modifica" : "modifiche"}` : ""].filter(Boolean);
  const sentence = parts.length ? parts.join(" e ") : "bozza applicata";
  return `${sentence[0]!.toUpperCase()}${sentence.slice(1)}.${already}`;
}

/**
 * Esecuzione deterministica della conferma scritta: stesso `confirmProposal` del pulsante, chiave derivata dal messaggio
 * dell'utente (`chat-<id>`): un nuovo tentativo dello stesso invio non può applicare due volte. La risposta «Creata» è scritta
 * nella stessa transazione delle missioni: o esistono entrambe, o nessuna.
 */
export async function* runChatConfirmation(input: {
  pool: Pool; runtime: AiRuntime; connection: AiConnection; conversationId: string; userMessage: AiMessage; assistantMessage: AiMessage; decision: ChatDecision;
}): AsyncGenerator<AgentEvent> {
  const { pool, runtime, connection, conversationId, userMessage, assistantMessage, decision } = input;
  const environment = runtime.environment;
  const { limits } = await readAgentSettings(pool);
  const runRow = (await pool.query(`insert into the_plan.ai_agent_runs(environment,conversation_id,message_id,connection_id,provider,model,limits,context_mode)
    values ($1,$2,$3,$4,$5,null,$6,'fallback-current-message') returning *`, [environment, conversationId, assistantMessage.id, connection.id, connection.provider, JSON.stringify(limits)])).rows[0];
  const runId: string = runRow.id;
  let text = "";
  let applyMs: number | null = null;
  let status: "completed" | "failed" = "completed";
  let errorCode: string | null = null;
  let proposalEvent: Extract<AgentEvent, { type: "proposal" }> | null = null;
  const eventFor = (proposal: AgentProposal, result: ProposalApplyResult | null = null): Extract<AgentEvent, { type: "proposal" }> => ({
    type: "proposal", v: 1, runId,
    proposal: { id: proposal.id, kind: proposal.kind, status: proposal.status, title: proposal.title, revision: proposal.revision, hash: proposal.hash, preview: proposal.preview, expiresAt: proposal.expiresAt, entities: result?.created ?? [] },
    ...(result ? { result } : {}),
  });
  try {
    if (decision.action === "reply") {
      yield { type: "activity", v: 1, runId, kind: "context", status: "completed", label: "Conferma non applicata: nessuna scrittura" };
      text = decision.text;
      errorCode = decision.code;
      if (decision.draft) proposalEvent = eventFor(decision.draft);
      await updateMessage(pool, assistantMessage.id, { content: text, status: "completed", completed: true });
    } else {
      yield { type: "activity", v: 1, runId, kind: "tool", status: "started", label: "Creazione delle missioni della bozza", tool: "proposals.confirm" };
      const started = performance.now();
      const key = `${chatConfirmationPrefix}${userMessage.id}`;
      try {
        const outcome = await confirmProposal(pool, environment, decision.draft.id, { revision: decision.shown.revision, hash: decision.shown.hash, confirmationKey: key }, undefined, {
          expect: { conversationId, connectionId: connection.id },
          within: async (db, done) => {
            text = appliedText(done.proposal, done.operation.result);
            await updateMessage(db, assistantMessage.id, { content: text, status: "completed", completed: true });
          },
        });
        applyMs = Math.round(performance.now() - started);
        if (outcome.replayed) {
          text = outcome.operation.status === "applied" ? appliedText(outcome.proposal, outcome.operation.result, true) : `Non ho creato nulla: ${outcome.operation.error?.message ?? "applicazione non riuscita"}`;
          await updateMessage(pool, assistantMessage.id, { content: text, status: "completed", completed: true });
        }
        proposalEvent = eventFor(outcome.proposal, outcome.operation.result);
        yield { type: "activity", v: 1, runId, kind: "tool", status: "completed", label: "Missioni create e verificate dal server", tool: "proposals.confirm" };
      } catch (error) {
        applyMs = Math.round(performance.now() - started);
        const aiError = error instanceof AiError ? error : new AiError("apply_failed", "Applicazione non riuscita: nessuna missione salvata.", { httpStatus: 503 });
        const details = aiError.options.details as { proposal?: AgentProposal; operation?: { result: ProposalApplyResult | null } } | undefined;
        const current = await getProposal(pool, environment, decision.draft.id).catch(() => decision.draft);
        if (aiError.code === "already_applied" && details?.operation) {
          // Pulsante e frase arrivati insieme (o due finestre): un solo albero, stesso esito per entrambi.
          text = appliedText(current, details.operation.result, true);
          proposalEvent = eventFor(current, details.operation.result);
          yield { type: "activity", v: 1, runId, kind: "tool", status: "completed", label: "Missioni già create: stesso esito", tool: "proposals.confirm" };
        } else {
          status = "failed"; errorCode = aiError.code;
          text = aiError.code === "proposal_changed"
            ? `Nel frattempo la bozza è stata aggiornata (revisione ${current.revision}): non ho creato nulla. Controlla la versione aggiornata e conferma di nuovo.`
            : `Non ho creato nulla: ${aiError.message}${current.status === "awaiting_confirmation" ? " La bozza resta qui sotto." : ""}`;
          proposalEvent = eventFor(current);
          yield { type: "activity", v: 1, runId, kind: "tool", status: "failed", label: `Creazione non riuscita: ${aiError.message}`, tool: "proposals.confirm" };
        }
        await updateMessage(pool, assistantMessage.id, { content: text, status: "completed", completed: true });
      }
      await pool.query(`insert into the_plan.ai_tool_invocations(run_id,seq,tool,category,status,args,error_code,result_chars,duration_ms) values ($1,1,'proposals.confirm','write',$2,$3,$4,0,$5)`,
        [runId, status, JSON.stringify({ proposalId: decision.draft.id, revision: decision.shown.revision, origin: "chat" }), errorCode, applyMs ?? 0]).catch(() => undefined);
    }
    if (proposalEvent) yield proposalEvent;
    yield { type: "delta", text };
    const run = toRun((await pool.query(`update the_plan.ai_agent_runs set status='completed',stop_reason=$2,tool_calls=$3,steps=1,ended_at=now() where id=$1 returning *`,
      [runId, errorCode, decision.action === "apply" ? 1 : 0])).rows[0]);
    const message = (await readMessage(pool, assistantMessage.id))!;
    yield { type: "metrics", providerMs: null, previewMs: null, applyMs };
    yield { type: "run", v: 1, run, message };
    yield { type: "done", message };
  } catch (error) {
    const message = error instanceof AiError ? error.message : "Conferma non riuscita: nessuna missione dichiarata come creata.";
    await updateMessage(pool, assistantMessage.id, { content: text, status: "failed", errorCode: "internal_error", errorMessage: message, completed: true }).catch(() => undefined);
    await pool.query("update the_plan.ai_agent_runs set status='failed',stop_reason='internal_error',ended_at=now() where id=$1", [runId]).catch(() => undefined);
    yield { type: "error", message: await readMessage(pool, assistantMessage.id).catch(() => null), code: "internal_error", text: message };
  }
}
