import type { MouseEvent, ReactNode } from "react";
import { worldHref } from "../registry";

/** `#/mondo/body/missioni?task=new`: the shared overlay of the world's missions, with the proposed title in the address. */
export function newMissionHref(title: string) {
  return worldHref("body", "missioni", { task: "new", title });
}

/**
 * The shared mission sheet opens with an empty title and takes no initial value. The proposal is typed into its field as soon as
 * it appears; a title already there (or a sheet that one day fills it by itself) is left alone.
 */
function proposeTitle(title: string) {
  const started = performance.now();
  const attempt = () => {
    const field = document.querySelector<HTMLInputElement>('[data-wms-world="body"] .wms-title-input');
    if (field) {
      if (field.value) return;
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(field, title);
      field.dispatchEvent(new Event("input", { bubbles: true }));
      field.focus();
      field.setSelectionRange(title.length, title.length);
      return;
    }
    if (performance.now() - started < 4000) requestAnimationFrame(attempt);
  };
  requestAnimationFrame(attempt);
}

/** «+ Crea Missione» wherever THE BODY offers one: exercise, program, planned session, recovery episode, muscle. */
export function MissionLink({ title, children, primary = false, quiet = false }: { title: string; children: ReactNode; primary?: boolean; quiet?: boolean }) {
  const clean = title.slice(0, 200);
  const open = (event: MouseEvent) => {
    if (event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    proposeTitle(clean);
  };
  return <a className={quiet ? "bd-link" : `button${primary ? " primary" : ""}`} href={newMissionHref(clean)} onClick={open}>{children}</a>;
}
