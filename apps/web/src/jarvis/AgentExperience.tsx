import { useCallback, useEffect, useState } from "react";
import type { JarvisActivityEvent, JarvisAgentEvent, JarvisProposal, JarvisSourcesEvent } from "../../../../packages/contracts/jarvis-experience.js";
import { aiRequest } from "./aiClient";
import { confirmReviewedProposal } from "./proposalClient";
import { StrategyProposalReview } from "./StrategyProposal";

const proposalState: Record<JarvisProposal["status"], string> = {
  draft: "Bozza", awaiting_confirmation: "Attende conferma", applied: "Applicata",
  rejected: "Rifiutata", expired: "Scaduta", failed: "Non applicata",
};

export function AgentExperience({ conversationId, events, refreshKey, onOpenMission }: {
  conversationId: string | null;
  events: JarvisAgentEvent[];
  refreshKey: number;
  onOpenMission: (taskId: string) => void;
}) {
  const [proposals, setProposals] = useState<JarvisProposal[]>([]);
  const [unavailable, setUnavailable] = useState(false);
  const [error, setError] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const refresh = useCallback(async () => {
    const params = new URLSearchParams({ limit: "20" });
    if (conversationId) params.set("conversationId", conversationId);
    try {
      setProposals(await aiRequest<JarvisProposal[]>(`/ai/proposals?${params}`));
      setUnavailable(false);
    } catch { setUnavailable(true); }
  }, [conversationId]);

  useEffect(() => {
    let active = true;
    const params = new URLSearchParams({ limit: "20" });
    if (conversationId) params.set("conversationId", conversationId);
    void aiRequest<JarvisProposal[]>(`/ai/proposals?${params}`).then(
      (items) => { if (active) { setProposals(items); setUnavailable(false); } },
      () => { if (active) setUnavailable(true); },
    );
    return () => { active = false; };
  }, [conversationId, refreshKey]);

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
  if (!activity.length && !latestSources && !proposals.length && unavailable) return null;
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
