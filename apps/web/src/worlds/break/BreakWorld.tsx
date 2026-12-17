import { lazy, Suspense, useEffect, useState } from "react";
import type { WorldProps } from "../registry";
import type { BreakKind } from "@the-plan/contracts/world-break";
import { BreakPortal, rememberBreakTrack } from "./portal/BreakPortal";
import { asText, addBreak, audioUrl, breakHref, changeBreak, uploadBreakAudio, useBreakRows } from "./api";
import { BreakDashboard } from "./rooms/Dashboard";
import { Crates, Glossary, Knowledge, Roots } from "./rooms/Library";
import { BreakHeading, BreakDetail } from "./rooms/Records";
import { School } from "./rooms/School";
import { Workshop } from "./rooms/Workshop";
import { LegacyImportPanel } from "./rooms/LegacyImportPanel";
import "./break.css";

const BreakLab = lazy(() => import("./labs/BreakLab"));

const tracks = [
  ["dashboard", "The Dashboard", "Riprendi il percorso e registra la pratica."],
  ["school", "The School", "Il metodo e il percorso originale di 24 settimane."],
  ["roots", "The Roots", "Storia, scene e cultura hip-hop."],
  ["crates", "The Crates", "Ascolti, discografia e biblioteca."],
  ["theory", "The Theory", "Dalle note all’armonia e alla composizione."],
  ["studio", "The Studio", "Tecniche, plugin e strumenti di produzione."],
  ["lab", "The Lab", "Suona, prova, ascolta e confronta."],
  ["workshop", "The Workshop", "Produzioni, versioni audio e diario."],
].map(([id, label, description]) => ({ id: id!, label: label!, description: description!, href: breakHref(id) }));

export default function BreakWorld({ path }: WorldProps) {
  const [section = "", item = "", detail = ""] = path.split("/");
  useEffect(() => { if (tracks.some((entry) => entry.id === section)) rememberBreakTrack(section); }, [section]);
  let view;
  switch (section) {
    case "": view = <BreakPortal links={tracks} glossaryHref={breakHref("glossary")} settingsHref={breakHref("settings")} />; break;
    case "dashboard": view = <BreakDashboard mode={item} />; break;
    case "school": view = <School key={path} moduleId={item} weekId={detail} />; break;
    case "roots": view = <Roots />; break;
    case "crates": view = <Crates section={item} />; break;
    case "theory": view = <Knowledge key="theory" studio={false} />; break;
    case "studio": view = <Knowledge key="studio" studio />; break;
    case "lab": view = <LabRoute key={item} lab={item} />; break;
    case "workshop": view = <Workshop key={item} section={item} />; break;
    case "glossary": view = <Glossary />; break;
    case "settings": view = <Settings />; break;
    case "item": view = <BreakDetail key={item} id={item} />; break;
    default: view = <><BreakHeading title="Sezione non disponibile" /><a href={breakHref()}>Torna al giradischi</a></>;
  }
  return <main className="break-world" data-section={section || "portal"}>{view}</main>;
}

function LabRoute({ lab }: { lab: string }) {
  const loadKinds: BreakKind[] = lab === "sampling" ? ["sample"] : lab === "ear" ? ["attempt"] : lab === "harmony" ? ["progression"] : lab === "midi" ? ["preset"] : ["pattern"];
  const items = useBreakRows(loadKinds[0]!);
  return <>
    <BreakHeading title="The Lab" />
    {items.error && <p role="alert">{items.error}</p>}
    <Suspense fallback={<p role="status">Apertura degli strumenti…</p>}>
      <BreakLab initial={lab || undefined} assets={items.data ?? []} assetUrl={audioUrl}
        onUploadSample={uploadBreakAudio}
        onSave={async (kind, title, data) => { await addBreak(kind, { title, data }); }} />
    </Suspense>
  </>;
}

function Settings() {
  const settings = useBreakRows("settings");
  const row = settings.data?.[0];
  return <>
    <BreakHeading title="Impostazioni" />
    <section className="brk-panel"><h2>Dashboard</h2>
      {settings.error && <p role="alert">{settings.error}</p>}
      {settings.loading ? <p role="status">Caricamento…</p> : settings.data && <DashboardSettings key={row?.version ?? "initial"} row={row} />}
    </section>
    <section className="brk-panel"><h2>Importa archivio originale</h2><LegacyImportPanel /></section>
  </>;
}

function DashboardSettings({ row }: { row?: import("@the-plan/contracts/world-break").BreakItem }) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  return <form className="brk-editor" onSubmit={async (event) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const hidden = ["pratica", "recenti"].filter((key) => form.get(key) !== "on").join(",");
    setBusy(true); setError("");
    try {
      if (row) await changeBreak(row, { data: { ...row.data, hidden } });
      else await addBreak("settings", { title: "Preferenze di THE BREAK", data: { hidden } });
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Salvataggio non riuscito."); }
    finally { setBusy(false); }
  }}>
    <label className="brk-check"><input name="pratica" type="checkbox" defaultChecked={!asText(row?.data.hidden).includes("pratica")} /> Mostra indicatori di pratica</label>
    <label className="brk-check"><input name="recenti" type="checkbox" defaultChecked={!asText(row?.data.hidden).includes("recenti")} /> Mostra attività recenti</label>
    <button disabled={busy}>Salva impostazioni</button>{error && <p role="alert">{error}</p>}
  </form>;
}
