import { useEffect } from "react";
import type { WorldProps } from "../registry";
import { BreakPortal, rememberBreakTrack, type BreakTrackLink } from "./portal/BreakPortal";
import { breakHref } from "./api";
import { BreakLibrary } from "./rooms/Library";
import { LegacyImportPanel } from "./rooms/LegacyImportPanel";
import "./break.css";

const grooves: readonly BreakTrackLink[] = [
  { id: "libri", label: "Libri", description: "Scaffale personale, raccolte e letture.", href: breakHref("biblioteca", { vista: "libri" }) },
  { id: "ascolti", label: "Ascolti", description: "Album, brani e riferimenti sonori.", href: breakHref("biblioteca", { vista: "ascolti" }) },
  { id: "glossario", label: "Glossario", description: "Termini, concetti e linguaggio musicale.", href: breakHref("biblioteca", { vista: "glossario" }) },
  { id: "missioni", label: "Missioni", description: "Obiettivi operativi e studio di THE BREAK.", href: breakHref("missioni") },
];

export default function BreakWorld({ path, query }: WorldProps) {
  const [section = ""] = path.split("/");
  const vista = query.get("vista");

  useEffect(() => {
    if (section === "biblioteca") {
      if (vista === "ascolti" || vista === "glossario" || vista === "libri") rememberBreakTrack(vista);
      else rememberBreakTrack("libri");
    } else if (section === "missioni") {
      rememberBreakTrack("missioni");
    }
  }, [section, vista]);

  let view;
  switch (section) {
    case "":
      view = <BreakPortal links={grooves} />;
      break;
    case "biblioteca":
      view = <BreakLibrary query={query} />;
      break;
    case "glossary":
      view = <BreakLibrary query={query} initialView="glossario" />;
      break;
    case "crates":
      view = <BreakLibrary query={query} initialView="ascolti" />;
      break;
    case "impostazioni":
    case "settings":
      view = <BreakArchiveSettings />;
      break;
    default:
      view = (
        <section className="brk-empty">
          <p className="brk-empty__kicker">THE BREAK</p>
          <h1 id="page-title" tabIndex={-1}>Sezione non disponibile</h1>
          <p>Torna al giradischi oppure apri direttamente la Biblioteca o le Missioni.</p>
          <div className="brk-empty__actions">
            <a className="brk-btn brk-btn--primary" href={breakHref()}>Torna al giradischi</a>
            <a className="brk-btn brk-btn--ghost" href={breakHref("biblioteca")}>Apri Biblioteca</a>
          </div>
        </section>
      );
  }

  return <main className="break-world" data-section={section || "portal"}>{view}</main>;
}

function BreakArchiveSettings() {
  return (
    <div className="brk-settings">
      <header className="brk-library__header">
        <div>
          <p className="brk-eyebrow">THE BREAK · ARCHIVIO & IMPORT</p>
          <h1 id="page-title" tabIndex={-1}>Archivio e Impostazioni</h1>
        </div>
        <a className="brk-btn brk-btn--ghost" href={breakHref()}>← Torna al giradischi</a>
      </header>
      <LegacyImportPanel />
      <section className="brk-panel">
        <h2>Archivio audio e integrazione con THE CYPHER</h2>
        <p className="brk-hint">
          Tutte le versioni audio e i file caricati in THE BREAK restano preservati integralmente nel database e negli allegati locali,
          e continuano a essere disponibili in THE CYPHER (sezione Flow) tramite i riferimenti <code>break:&lt;versionId&gt;</code>.
        </p>
      </section>
    </div>
  );
}
