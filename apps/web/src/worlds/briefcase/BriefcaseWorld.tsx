import { useEffect } from "react";
import type { WorldProps } from "../registry";
import { href, savePreference } from "./config";
import { BriefcasePortal } from "./portal/BriefcasePortal";
import { Career } from "./rooms/Career";
import { ProjectDossier } from "./rooms/ProjectDossier";
import { Projects } from "./rooms/Projects";
import { retiredRoute, type CareerView, type ProjectTab } from "./routes";
import "./briefcase.css";

/** Sprint 07.14 · THE BRIEFCASE: Valigetta, Progetti, Carriera & Finanze (Missioni is the shared view of the shell). */
export default function BriefcaseWorld({ path }: WorldProps) {
  const [section = "", item = "", tab = ""] = path.split("/");
  const moved = retiredRoute(path);
  useEffect(() => {
    if (moved !== null) window.location.replace(href(moved));
    else if (section) savePreference("last", section);
  }, [moved, section]);

  if (moved !== null) return <main className="briefcase-world"><p className="bc-note" role="status">Questa pagina ha cambiato posto…</p></main>;
  return <main className="briefcase-world" data-section={section || "portal"}>
    {section === "projects" ? item ? <ProjectDossier key={item} id={item} tab={tab as ProjectTab} /> : <Projects />
      : section === "career" ? <Career view={item as CareerView} />
        : <BriefcasePortal />}
  </main>;
}
