import { useId, useState } from "react";
import type { JarvisProposal } from "@the-plan/contracts/jarvis-experience";
import type { MissionDraftChange } from "@the-plan/contracts/proposals";
import { BodyDraftView } from "./BodyDraftView";
import { SavingsDraftView } from "./SavingsDraftView";
import { ambiguousPrefix, leftOut, recordLinks, savingsWorld, worldStatusLabels, worldTitle } from "./worldProposal";

/**
 * Sprint 09.4 · E3 · proposta di un mondo (es. una sessione di THE BODY) nel flusso della chat, accanto alla risposta che la
 * introduce. Mostra che cosa verrà salvato (nomi degli esercizi), che cosa resta fuori (non trovati nel catalogo) e, dopo la
 * conferma, i collegamenti ai record creati davvero. Il pulsante è l'unica conferma: il testo della chat non lo è mai.
 */
export function WorldProposalCard({ proposal, change = null, busy, locked, notice, onConfirm, onReject }: {
  proposal: JarvisProposal;
  /** Sprint 09.5.A · che cosa è cambiato rispetto alla revisione precedente (calcolato dal server). */
  change?: MissionDraftChange | null;
  busy: boolean;
  /** Perché la conferma non è disponibile ora (risposta in corso, altra conferma in corso). */
  locked: string | null;
  notice: string | null;
  onConfirm: () => void;
  onReject: () => void;
}) {
  const id = useId();
  const [discarding, setDiscarding] = useState(false);
  const worldId = proposal.world?.worldId ?? null;
  const world = worldTitle(worldId);
  const awaiting = proposal.status === "awaiting_confirmation";
  const applied = proposal.status === "applied";
  const missing = leftOut(proposal);
  const links = applied ? recordLinks(proposal) : [];
  const [head, ...rest] = proposal.preview;
  const body = proposal.world?.body ?? null;
  const savings = proposal.world?.savings ?? null;
  const shownChange = change && change.toRevision === proposal.revision && proposal.status === "awaiting_confirmation" ? change : null;
  const blocked = busy || Boolean(locked) || proposal.conflicts.length > 0;
  const titleId = `${id}-title`;

  return (
    <article className="jv-draft jv-world" data-status={proposal.status} data-world={worldId ?? undefined} aria-labelledby={titleId}
      aria-busy={busy || undefined} data-proposal-id={proposal.id} data-revision={proposal.revision}>
      <header className="jv-draft__head">
        <span className="jv-draft__state" data-status={proposal.status}><span className="sr-only">Stato: </span>{worldStatusLabels[proposal.status]}</span>
        <span className="jv-draft__world"><i aria-hidden="true" /><span className="sr-only">Mondo: </span>{world}</span>
      </header>
      <h4 id={titleId} className="jv-draft__title">{proposal.title}</h4>
      {proposal.rationale && <p className="jv-draft__result">{proposal.rationale}</p>}
      {shownChange && <p className="jv-draft__change" role="status"><strong>Aggiornata</strong> · {shownChange.summary}</p>}
      {body ? <BodyDraftView body={body} headingId={titleId} /> : savings ? <SavingsDraftView draft={savings} /> : <>
      {head && <p className="jv-world__lead">{head.text}</p>}
      {rest.length > 0 && <ul className="jv-world__lines" aria-label="Che cosa verrà salvato">
        {rest.map((line, index) => <li key={index}>{line.text}</li>)}
      </ul>}
      </>}
      {!body && missing.notFound.length > 0 && <div className="jv-world__missing" role="note">
        <p>Non trovati nel catalogo</p>
        <ul>{missing.notFound.map((name) => <li key={name}>{name}</li>)}</ul>
        <small>Non sono nella bozza: puoi aggiungerli al catalogo di {world} e poi chiedere di nuovo.</small>
      </div>}
      {(body ? missing.other.filter((item) => !item.startsWith(ambiguousPrefix)) : missing.other).length > 0 && <div className="jv-world__missing" role="note">
        <p>Non incluso</p>
        <ul>{(body ? missing.other.filter((item) => !item.startsWith(ambiguousPrefix)) : missing.other).map((item) => <li key={item}>{item}</li>)}</ul>
      </div>}

      {proposal.conflicts.map((conflict, index) => <p key={index} className="jv-ai__warning">{conflict}</p>)}
      {proposal.error && (awaiting || proposal.status === "failed") && <p className="jv-ai__alert" role={awaiting ? undefined : "alert"}>{proposal.error.message}</p>}
      {notice && <p className="jv-ai__alert" role="alert">{notice}</p>}
      {!awaiting && !applied && <p className="jv-draft__note">{closedText(proposal.status)}</p>}

      {awaiting && <footer className="jv-draft__foot">
        {discarding ? <div className="jv-draft__actions" role="group" aria-label="Scartare la bozza?">
          <span className="jv-draft__ask">Scartare la bozza? Non verrà salvato nulla.</span>
          <button type="button" className="jv-draft__danger" disabled={busy} onClick={() => { setDiscarding(false); onReject(); }}>Scarta bozza</button>
          <button type="button" onClick={() => setDiscarding(false)}>Annulla</button>
        </div> : <div className="jv-draft__actions">
          <button type="button" className="jv-draft__create" disabled={blocked} onClick={onConfirm}>{busy ? "Salvataggio…" : savings ? "Conferma e salva" : `Salva in ${world}`}</button>
          <button type="button" disabled={busy} onClick={() => setDiscarding(true)}>Scarta</button>
        </div>}
        <p className="jv-draft__hint">{locked ?? "Nulla è salvato finché non premi il pulsante. Per cambiare la bozza scrivilo a JARVIS."}</p>
      </footer>}

      {applied && <footer className="jv-draft__foot">
        <p className="jv-draft__done" role="status">{appliedText(proposal)}</p>
        {links.length > 0 && <div className="jv-draft__actions">
          {links.map((link, index) => <a key={`${link.id}-${index}`} className={index === 0 ? "jv-draft__world-link jv-world__open" : "jv-draft__world-link"} href={link.href} data-record-id={link.id}>{link.label}</a>)}
        </div>}
      </footer>}
    </article>
  );
}

function appliedText(proposal: JarvisProposal) {
  const count = proposal.result?.world?.records.length ?? proposal.result?.created.length ?? 0;
  const when = proposal.result?.appliedAt ? new Date(proposal.result.appliedAt).toLocaleString("it-IT", { dateStyle: "short", timeStyle: "short" }) : null;
  if (proposal.world?.worldId === savingsWorld) {
    const created = proposal.world.savings?.items.some((item) => item.op === "createMission");
    return `${created ? "Missione di risparmio creata" : "Risparmio aggiornato"}${when ? ` il ${when}` : ""}.`;
  }
  return `Salvata in ${worldTitle(proposal.world?.worldId ?? proposal.result?.world?.worldId)}: ${count === 1 ? "1 elemento creato" : `${count} elementi creati`}${when ? ` il ${when}` : ""}.`;
}

function closedText(status: JarvisProposal["status"]) {
  switch (status) {
    case "rejected": return "Bozza scartata: non è stato salvato nulla.";
    case "expired": return "Bozza scaduta senza salvare nulla. Se ti serve ancora, chiedi a JARVIS di riproporla.";
    case "failed": return "Non è stato salvato nulla.";
    default: return "";
  }
}
