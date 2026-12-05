import type { RefObject } from "react";
import { Icon } from "./Icon";
import type { Principle } from "./principles";

export function PrincipleDialog({ principle, dialogRef, onClose }: {
  principle: Principle;
  dialogRef: RefObject<HTMLDialogElement | null>;
  onClose: () => void;
}) {
  return (
    <dialog
      className="principle-dialog"
      ref={dialogRef}
      onClose={onClose}
      aria-labelledby="principle-dialog-title"
      onKeyDown={(event) => {
        if (event.key === "Escape") event.stopPropagation();
      }}
    >
      <div className="principle-dialog__header">
        <div>
          <p>Principi di THE PLAN</p>
          <h2 id="principle-dialog-title">{principle.number}. {principle.title}</h2>
        </div>
        <form method="dialog">
          <button type="submit" className="hud-button hud-button--icon" aria-label="Chiudi il principio">
            <Icon name="close" />
          </button>
        </form>
      </div>
      <div className="principle-dialog__body">
        {principle.text.split("\n\n").map((paragraph) => <p key={paragraph}>{paragraph}</p>)}
      </div>
    </dialog>
  );
}
