import { useState } from "react";
import type { JarvisProposal } from "../../../../packages/contracts/jarvis-experience.js";
import { confirmReviewedProposal } from "./proposalClient";

/**
 * Sprint 06.5 · review of a strategic proposal: every operation with its previous values, dependencies and the parts that
 * cannot be applied. The owner applies all or a selection; a selection must include what its operations depend on.
 * Nothing is applied without the explicit confirmation; the server re-checks permissions, versions and freshness.
 */
export function StrategyProposalReview({ proposal, busy, onDone, onError }: {
  proposal: JarvisProposal; busy: boolean; onDone: () => void | Promise<void>; onError: (message: string) => void;
}) {
  const operations = proposal.strategy?.operations ?? [];
  const dependencies = proposal.strategy?.dependencies ?? [];
  const [selected, setSelected] = useState<Set<number>>(() => new Set(operations.map((_, index) => index)));
  const [working, setWorking] = useState(false);
  const pending = proposal.status === "awaiting_confirmation";

  /** Selecting an operation selects what it depends on; deselecting one deselects what depends on it. */
  function toggle(index: number, on: boolean) {
    const next = new Set(selected);
    const visit = (at: number) => {
      if (on) { next.add(at); for (const dep of dependencies[at] ?? []) if (!next.has(dep)) visit(dep); }
      else { next.delete(at); dependencies.forEach((deps, other) => { if (deps.includes(at) && next.has(other)) visit(other); }); }
    };
    visit(index);
    setSelected(next);
  }

  async function apply() {
    const chosen = [...selected].sort((a, b) => a - b);
    if (!chosen.length) { onError("Seleziona almeno un'operazione."); return; }
    const partial = chosen.length < operations.length;
    setWorking(true);
    try {
      const applied = await confirmReviewedProposal(proposal,
        () => window.confirm(partial ? `Applicare ${chosen.length} operazioni su ${operations.length} di «${proposal.title}»?` : `Applicare tutte le operazioni di «${proposal.title}»?`),
        undefined, partial ? chosen : undefined);
      if (applied) { window.dispatchEvent(new Event("the-plan:data-change")); await onDone(); }
    } catch (cause) { onError(cause instanceof Error ? cause.message : "Applicazione non riuscita: nessuna modifica salvata."); await onDone(); }
    finally { setWorking(false); }
  }

  return <div className="jv-strategy" data-testid="strategy-proposal">
    <ol className="jv-strategy__ops">{proposal.preview.map((line, index) => <li key={index}>
      <label>
        {pending && <input type="checkbox" checked={selected.has(index)} disabled={busy || working} onChange={(event) => toggle(index, event.target.checked)}
          aria-label={`Includi l'operazione ${index + 1}`} />}
        <span>{line.text}</span>
      </label>
      {line.before && <small className="jv-ai__detail">Prima: {line.before}</small>}
      {(dependencies[index]?.length ?? 0) > 0 && <small className="jv-ai__detail"> · richiede {dependencies[index]!.map((dep) => `#${dep + 1}`).join(", ")}</small>}
    </li>)}</ol>
    {(proposal.strategy?.unsupported.length ?? 0) > 0 && <details className="jv-ai__box" open>
      <summary>Non applicabile con questa proposta ({proposal.strategy!.unsupported.length})</summary>
      <ul>{proposal.strategy!.unsupported.map((text, index) => <li key={index}>{text}</li>)}</ul>
    </details>}
    {proposal.strategy?.scenario && <p className="jv-ai__detail">Deriva dalla versione V{proposal.strategy.scenario.version} dello scenario: se lo scenario cambia la proposta va rivalutata.</p>}
    <p className="jv-ai__detail">Nessuna eliminazione, nessun pagamento, nessun movimento economico effettivo: i flussi proposti restano previsti o stimati.</p>
    {pending && <div className="jv-agent__actions">
      <button type="button" disabled={busy || working || !selected.size || proposal.conflicts.length > 0} onClick={() => void apply()}>
        {selected.size === operations.length ? "Applica tutto" : `Applica la selezione (${selected.size}/${operations.length})`}
      </button>
    </div>}
  </div>;
}
