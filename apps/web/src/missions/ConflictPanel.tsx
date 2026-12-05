import { useEffect, useId, useRef, type ReactNode } from "react";
import { describeChangedFields } from "./conflict";

/**
 * The conflict panel of Sprint 03.3, shared by every editor that saves with a version (Sprint 03.4.3):
 * the save was refused, the user's change is still there, and the user chooses explicitly what happens.
 */
export function ConflictPanel({ title, children, fields, note, busy, overwriteLabel = "Salva le mie modifiche sopra la nuova versione", discardLabel = "Scarta le mie modifiche e carica la nuova versione", onOverwrite, onDiscard, onContinue }: {
  title: string;
  children?: ReactNode;
  /** Fields changed elsewhere; undefined to omit the line. */
  fields?: readonly string[];
  /** A line shown after the choices. */
  note?: string;
  busy?: boolean;
  overwriteLabel?: string;
  discardLabel?: string;
  /** Omitted when overwriting is impossible, for example when the item was removed elsewhere. */
  onOverwrite?: () => void;
  onDiscard: () => void;
  onContinue: () => void;
}) {
  const panel = useRef<HTMLElement>(null);
  useEffect(() => { panel.current?.scrollIntoView?.({ block: "nearest" }); }, []);
  const heading = useId();
  return <section ref={panel} className="architect-conflict" role="group" aria-labelledby={heading}>
    <h2 id={heading}>{title}</h2>
    {children ?? <p>Un'altra scheda o un'altra vista ha salvato una versione più recente. Il salvataggio è stato rifiutato per non sovrascriverla senza chiedertelo; le tue modifiche sono ancora qui.</p>}
    {fields && <p>{describeChangedFields(fields)}</p>}
    <div>
      {onOverwrite && <button type="button" disabled={busy} onClick={onOverwrite}>{overwriteLabel}</button>}
      <button type="button" disabled={busy} onClick={onDiscard}>{discardLabel}</button>
      <button type="button" disabled={busy} onClick={onContinue}>Continua a modificare</button>
    </div>
    {note && <p>{note}</p>}
  </section>;
}
