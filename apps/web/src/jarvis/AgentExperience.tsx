import { useCallback, useEffect, useState } from "react";
import type { JarvisActivityEvent, JarvisAgentEvent, JarvisProposal, JarvisSourcesEvent } from "@the-plan/contracts/jarvis-experience";
import { aiRequest } from "./aiClient";
import { confirmReviewedProposal } from "./proposalClient";
import { StrategyProposalReview } from "./StrategyProposal";

const proposalState: Record<JarvisProposal["status"], string> = {
  draft: "Bozza", awaiting_confirmation: "Attende conferma", applied: "Applicata",
  rejected: "Rifiutata", expired: "Scaduta", failed: "Non applicata",
};

/** Proposte lette in autonomia (Briefing): tutte le conversazioni, tutti i tipi. */
export function ProposalFeed({ refreshKey, onOpenMission }: { refreshKey: number; onOpenMission: (taskId: string) => void }) {
  const [proposals, setProposals] = useState<JarvisProposal[]>([]);
  const [unavailable, setUnavailable] = useState(false);
  const refresh = useCallback(async () => {
    try { setProposals(await aiRequest<JarvisProposal[]>("/ai/proposals?limit=20")); setUnavailable(false); }
    catch { setUnavailable(true); }
  }, []);
  useEffect(() => {
    let active = true;
    void aiRequest<JarvisProposal[]>("/ai/proposals?limit=20").then(
      (items) => { if (active) { setProposals(items); setUnavailable(false); } },
      () => { if (active) setUnavailable(true); },
    );
    return () => { active = false; };
  }, [refreshKey]);
  return <AgentExperience events={[]} proposals={proposals} unavailable={unavailable} onRefresh={refresh} onOpenMission={onOpenMission} />;
}

/**
 * Attività, fonti e proposte non di missioni (pianificazione, strategia, mondi). Sprint 08.4 · le proposte arrivano dalla chat,
 * che le legge una volta per conversazione: le bozze di missioni sono schede nel flusso della conversazione, non qui.
 */
export function AgentExperience({ events, proposals, unavailable, onRefresh, onOpenMission }: {
  events: JarvisAgentEvent[];
  proposals: JarvisProposal[];
  unavailable: boolean;
  onRefresh: () => Promise<void>;
  onOpenMission: (taskId: string) => void;
}) {
  const [error, setError] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const refresh = onRefresh;

  async function confirm(proposal: JarvisProposal) {
    setBusyId(proposal.id); setError("");
    try {
      const applied = await confirmReviewedProposal(proposal,
        () => window.confirm(`Applicare «${proposal.title}»? Le modifiche mostrate nell'anteprima saranno salvate.`));
      if (!applied) return;
      await refresh();
      window.dispatchEvent(new Event("the-plan:data-change"));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Conferma non riuscita. Nessuna modifica dichiarata come salvata.");
      await refresh();
    } finally { setBusyId(null); }
  }

  async function reject(proposal: JarvisProposal) {
    if (!window.confirm(`Rifiutare «${proposal.title}»?`)) return;
    setBusyId(proposal.id); setError("");
    try {
      await aiRequest(`/ai/proposals/${proposal.id}/reject`, { method: "POST", body: JSON.stringify({ revision: proposal.revision }) });
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Rifiuto non riuscito.");
      await refresh();
    } finally { setBusyId(null); }
  }

  const activity = events.filter((event): event is JarvisActivityEvent => event.type === "activity");
  const sources = events.filter((event): event is JarvisSourcesEvent => event.type === "sources");
  const latestSources = sources.at(-1);
  if (unavailable && !activity.length && !latestSources) return <p className="jv-ai__detail" role="status">Proposte e bozze non caricate. <button type="button" className="jv-ai__link" onClick={() => void refresh()}>Riprova</button></p>;
  if (!activity.length && !latestSources && !proposals.length) return null;

  return <details className="jv-agent">
    <summary>Attività e proposte{proposals.some((proposal) => proposal.status === "awaiting_confirmation") ? " · conferma richiesta" : ""}</summary>
    {error && <p role="alert" className="jv-ai__alert">{error}</p>}
    {activity.length > 0 && <section aria-label="Attività effettive dell'agente">
      <h4>Attività di questa risposta</h4>
      <ol>{activity.slice(-12).map((event, index) => <li key={`${event.runId}-${index}`}><span>{event.label}</span> <small>{event.status === "started" ? "in corso" : event.status === "completed" ? "completata" : event.status === "limit_reached" ? "limite raggiunto" : event.status === "denied" ? "non autorizzata" : "fallita"}</small></li>)}</ol>
    </section>}
    {latestSources && <section aria-label="Fonti comunicate dal backend">
      <h4>Fonti consultate</h4>
      <ul>{latestSources.sources.map((source) => <li key={`${source.kind}-${source.id}`}>
        {source.kind === "task" ? <button type="button" onClick={() => onOpenMission(source.id)}>{source.title ?? "Apri missione"} ↗</button> : <span>{source.title ?? source.kind}</span>}
        <small> · {source.kind === "import_item" ? "conversazione importata" : source.kind}</small>
      </li>)}</ul>
      {latestSources.contextSources.length > 0 && <p className="jv-ai__detail">{latestSources.contextSources.length} fonti del contesto incluse nella richiesta.</p>}
    </section>}
    {proposals.length > 0 && <section aria-label="Proposte operative">
      <h4>Proposte</h4>
      <ul className="jv-agent__proposals">{proposals.map((proposal) => <li key={proposal.id}>
        <div><strong>{proposal.title}</strong> <span>{proposalState[proposal.status]}</span></div>
        <p>{proposal.rationale}</p>
        {proposal.kind === "strategy"
          ? <StrategyProposalReview proposal={proposal} busy={busyId !== null} onDone={refresh} onError={setError} />
          : <ol>{proposal.preview.map((line, index) => <li key={`${proposal.id}-${index}`}>{line.text}</li>)}</ol>}
        {proposal.sources.some((source) => source.kind === "task") && <div className="jv-agent__actions">{proposal.sources.filter((source) => source.kind === "task").map((source) => <button key={source.id} type="button" onClick={() => onOpenMission(source.id)}>Apri {source.title ?? "missione"} ↗</button>)}</div>}
        {proposal.sources.filter((source) => source.kind === "import_item").map((source) => <p key={source.id} className="jv-ai__detail">Fonte: conversazione importata «{source.title ?? "senza titolo"}»</p>)}
        {proposal.conflicts.map((conflict, index) => <p key={index} className="jv-ai__warning">{conflict}</p>)}
        {proposal.error && <p className="jv-ai__alert">{proposal.error.message}</p>}
        {proposal.expiresAt && proposal.status === "awaiting_confirmation" && <p className="jv-ai__detail">Valida fino al {new Date(proposal.expiresAt).toLocaleString("it-IT")}</p>}
        {proposal.status === "awaiting_confirmation" && <div className="jv-agent__actions">
          {proposal.kind !== "strategy" && <button type="button" disabled={busyId !== null || proposal.conflicts.length > 0} onClick={() => void confirm(proposal)}>Conferma questa proposta</button>}
          <button type="button" disabled={busyId !== null} onClick={() => void reject(proposal)}>Rifiuta</button>
        </div>}
      </li>)}</ul>
    </section>}
  </details>;
}
