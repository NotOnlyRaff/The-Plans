import { KeyRound, RotateCcw } from "lucide-react";
import type { AgentPermissionNeed } from "@the-plan/contracts/agent";
import { shortPermissionLabel } from "./permissionLabels";

/**
 * Sprint 09.4 · riquadro «Permesso necessario» sotto una risposta di JARVIS. È dell'interfaccia, non del modello: dice quale
 * capacità manca, quali permessi e per quale account, e apre esattamente quel controllo. Concedere resta un'azione di Raffaele.
 */
export function PermissionNeedCard({ need, onOpenPermissions, onRetry }: {
  need: AgentPermissionNeed;
  onOpenPermissions: (need: AgentPermissionNeed) => void;
  /** Rimette nel composer la richiesta a cui la risposta rispondeva, senza inviarla. */
  onRetry: (() => void) | null;
}) {
  const account = need.connectionLabel ? `con l'account «${need.connectionLabel}»` : "con l'account usato";
  const labels = need.missing.map(shortPermissionLabel);
  return (
    <li className="jv-need" data-resolved={need.resolved ? "true" : undefined} data-tool={need.tool}>
      <span className="jv-need__icon" aria-hidden="true"><KeyRound size={15} strokeWidth={1.8} /></span>
      <div className="jv-need__body">
        <p className="jv-need__title">{need.resolved ? "Permesso concesso" : need.revoked ? "Permesso revocato durante la risposta" : "Permesso necessario"}</p>
        {need.resolved ? (
          <p>Ora JARVIS può {need.capability} {account}. Riprova la richiesta.</p>
        ) : need.revoked ? (
          <p>Hai revocato {labels.join(", ")} {account}: nessun altro dato è stato inviato al modello.</p>
        ) : (
          <p>Per {need.capability} {account} serve {labels.length > 1 ? "concedere" : ""} <strong>{labels.join(", ")}</strong>. JARVIS non ha preparato nulla.</p>
        )}
        <div className="jv-need__actions">
          {need.resolved
            ? onRetry && <button type="button" className="jv-need__primary" onClick={onRetry}><RotateCcw size={13} strokeWidth={1.9} aria-hidden="true" />Riprova la richiesta</button>
            : <button type="button" className="jv-need__primary" onClick={() => onOpenPermissions(need)}>Apri Autorizzazioni{need.connectionLabel ? ` · ${need.connectionLabel}` : ""}</button>}
        </div>
      </div>
    </li>
  );
}
