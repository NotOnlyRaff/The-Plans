import { Confirm, useAction } from "../ui";

/** Taking a page out of the Taccuino: where it goes, how it comes back, and which version leaves. Nothing is deleted. */
export function ArchiveDialog({ title, pending = false, blocked = false, onArchive, onClose }: {
  title: string; pending?: boolean; blocked?: boolean; onArchive: () => Promise<void>; onClose: () => void;
}) {
  const action = useAction();
  return <Confirm title={`Archiviare «${title}»?`} confirm={pending ? "Salva e archivia" : "Archivia pagina"} busy={action.busy} disabled={blocked} error={action.error} onClose={onClose}
    onConfirm={() => void action.run(onArchive)}>
    <p>La pagina esce dal Taccuino e da «Riprendi scrittura», con i suoi commenti. Non viene cancellata: la ritrovi nel Taccuino attivando «Archivio», e da lì la ripristini.</p>
    {blocked ? <p className="cy-confirm__warn">Questo testo è stato salvato anche altrove. Chiudi qui e scegli prima quale versione tenere.</p>
      : pending && <p className="cy-confirm__warn">Ci sono modifiche non ancora salvate. Verranno salvate prima: in archivio va la versione che hai davanti.</p>}
  </Confirm>;
}

/** The only way a text disappears for good: it says what goes with it and what stays. */
export function DeleteDialog({ title, archived = false, blocked = false, onDelete, onClose }: {
  title: string; archived?: boolean; blocked?: boolean; onDelete: () => Promise<void>; onClose: () => void;
}) {
  const action = useAction();
  return <Confirm title={`Eliminare «${title}»?`} confirm="Elimina per sempre" busy={action.busy} disabled={blocked} error={action.error} onClose={onClose}
    onConfirm={() => void action.run(onDelete)}>
    <p>Spariscono il testo, i suoi commenti e le versioni precedenti. Le Barre Sparse che hai usato restano.</p>
    <p className="cy-confirm__warn">{blocked ? "Questo testo è stato salvato anche altrove. Chiudi qui e scegli prima quale versione tenere."
      : `Non si può annullare.${archived ? "" : " Se vuoi solo toglierlo di mezzo, archivialo: lo ritrovi quando vuoi."}`}</p>
  </Confirm>;
}
