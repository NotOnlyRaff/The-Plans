import type { ReactNode } from "react";
import { worldHref } from "../registry";

/** `#/mondo/body/missioni?task=new&titolo=…`: the shared mission sheet, opened with the proposed title. */
export function newMissionHref(title: string) {
  return worldHref("body", "missioni", { task: "new", titolo: title.slice(0, 200) });
}

/** «+ Crea Missione» wherever THE BODY offers one: exercise, program, planned session, recovery episode, muscle. */
export function MissionLink({ title, children, primary = false, quiet = false }: { title: string; children: ReactNode; primary?: boolean; quiet?: boolean }) {
  return <a className={quiet ? "bd-link" : `button${primary ? " primary" : ""}`} href={newMissionHref(title)}>{children}</a>;
}
