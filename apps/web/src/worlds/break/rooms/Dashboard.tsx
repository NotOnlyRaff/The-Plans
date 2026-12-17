import type { BreakItem } from "@the-plan/contracts/world-break";
import { requestJarvis } from "../../../jarvis/jarvisBridge";
import { useMissionData } from "../../../missions/missionClient";
import { asText, breakBase, breakHref, missionMusicHref, useBreakRows } from "../api";
import { BreakCollection, BreakHeading } from "./Records";

type Overview = { completed: number; actualMinutes: number; practice: number; items: BreakItem[] };

export function BreakDashboard({ mode }: { mode: string }) {
  if (mode === "practice") return <><BreakHeading title="Pratica musicale" /><div className="brk-actions">
    <a href={missionMusicHref()}>Pianifica in Mission Architect</a><a href="#/calendar">Temporal Command</a>
  </div><BreakCollection kind="practice" title="Registro di pratica" /></>;
  return <Overview />;
}

function Overview() {
  const overview = useMissionData<Overview>(breakBase + "/overview");
  const settings = useBreakRows("settings");
  const preferences = settings.data?.[0]?.data;
  const progress = asText(preferences?.nextActivityKey).split("--");
  const hidden = new Set(asText(preferences?.hidden).toLowerCase().split(",").map((label) => label.trim()));
  const data = overview.data;
  return <>
    <BreakHeading title="The Dashboard"><div className="brk-actions">
      <a href={breakHref("school" + (progress[0] && progress[1] ? "/" + progress.join("/") : ""))}>Riprendi il percorso</a>
      <a href={breakHref("dashboard/practice")}>Registra pratica</a>
      <button type="button" onClick={() => requestJarvis({ conversationId: null, strategic: null,
        draft: "Aiutami a scegliere il prossimo esercizio musicale usando solo il percorso e i progressi che sei autorizzato a consultare." })}>Apri JARVIS</button>
    </div></BreakHeading>
    {overview.loading && <p role="status">Caricamento…</p>}{overview.error && <p role="alert">{overview.error}</p>}
    {!hidden.has("pratica") && data && <div className="brk-grid">
      <section className="brk-panel"><h2>Attività completate</h2><strong>{data.completed}</strong><p>Attività segnate come completate nel percorso attuale.</p></section>
      <section className="brk-panel"><h2>Tempo effettivo</h2><strong>{data.actualMinutes} min</strong><p>Solo i minuti registrati in {data.practice} sessioni di pratica.</p></section>
      <section className="brk-panel"><h2>Dal percorso alla prova</h2><div className="brk-actions"><a href={breakHref("lab/rhythm")}>Ritmo</a>
        <a href={breakHref("lab/piano")}>Piano</a><a href={breakHref("lab/ear")}>Allenamento dell’orecchio</a></div></section>
    </div>}
    {!hidden.has("recenti") && data && <section className="brk-panel"><h2>Attività recenti</h2>
      {data.items.every((row) => row.kind === "settings") && <p>Le pratiche, le produzioni e gli appunti appariranno qui quando li registri.</p>}
      <ul className="brk-list">{data.items.filter((row) => row.kind !== "settings").map((row) => <li key={row.id}><a href={breakHref("item/" + row.id)}>{row.title}</a><span>{row.date ?? row.state}</span></li>)}</ul>
    </section>}
    <a href={breakHref("settings")}>Personalizza la dashboard</a>
  </>;
}
