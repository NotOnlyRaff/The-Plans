import { useMemo, useState } from "react";
import type { AreaTaskStats } from "@the-plan/contracts";
import type { BodyOverview, BodyStructureSummary } from "@the-plan/contracts/world-body";
import { RequestError, useMissionData } from "../../../missions/missionClient";
import { worldHref } from "../../registry";
import { bodySend, formatDate, formatDuration, kindLabel, useBody } from "../api";
import { fold } from "../exercises/browse";
import { groupForStructure, groupsOf, muscleGroups, regions } from "../muscleGroups";

type Navigate = (path: string, params?: Record<string, string | undefined>) => void;

/** Dossier with nothing selected: search, the six regions with their groups, and what is next in training. */
export function MuscleNavigator({ structures, onFocus, navigate }: { structures: BodyStructureSummary[]; onFocus: (id: string) => void; navigate: Navigate }) {
  const [query, setQuery] = useState("");
  const results = useMemo(() => {
    const q = fold(query.trim());
    if (q.length < 2) return null;
    const groups = muscleGroups.filter((g) => fold(g.name).includes(q)).map((g) => ({ id: g.id as string, name: g.name, hint: regions.find((r) => r.id === g.region)!.name }));
    const parts = structures.filter((s) => s.kind !== "region" && s.kind !== "group" && (fold(s.nameIt).includes(q) || fold(s.nameEn).includes(q)))
      .map((s) => ({ id: s.id, name: s.nameIt, hint: groupForStructure(s.id)?.short ?? kindLabel[s.kind]! }));
    return [...groups, ...parts].slice(0, 9);
  }, [query, structures]);
  return (
    <>
      <header className="dossier__head">
        <h1 id="page-title" tabIndex={-1}>Scegli un muscolo</h1>
        <p className="dossier__lead">Tocca il corpo, oppure parti da qui.</p>
      </header>
      <div className="finder">
        <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Cerca: addominali, soleo, crociato…" aria-label="Cerca un muscolo o una struttura" />
        {results && (results.length
          ? <ul className="finder__results">{results.map((r) => <li key={r.id}><button onClick={() => onFocus(r.id)}>{r.name}<small>{r.hint}</small></button></li>)}</ul>
          : <p className="body-note">Nessuna struttura con questo nome.</p>)}
      </div>
      {!results && (
        <div className="regions">
          {regions.map((region) => (
            <section key={region.id} aria-labelledby={`regione-${region.id}`}>
              <h2 id={`regione-${region.id}`}>{region.name}</h2>
              <div className="pills">{groupsOf(region.id).map((g) => <button key={g.id} className="pill" onClick={() => onFocus(g.id)}>{g.short}</button>)}</div>
            </section>
          ))}
        </div>
      )}
      <TrainingStatus navigate={navigate} />
    </>
  );
}

function TrainingStatus({ navigate }: { navigate: Navigate }) {
  const overview = useBody<BodyOverview>("/overview");
  const stats = useMissionData<Record<string, AreaTaskStats>>("/areas/stats");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const quickStart = async () => {
    setError(null); setBusy(true);
    try {
      const s = await bodySend<{ id: string }>("/sessions", "POST", { title: `Allenamento libero · ${new Date().toLocaleDateString("it-IT")}`, exercises: [] });
      await bodySend(`/sessions/${s.id}/transition`, "POST", { action: "start" });
      navigate(`allenamento/${s.id}`);
    } catch (e) { setError(e instanceof RequestError ? e.message : "Avvio non riuscito."); setBusy(false); }
  };
  const live = overview.data?.sessions.inProgress;
  const next = overview.data?.nextSessions[0];
  const missions = stats.data?.["allenamento-fisico"]?.pendingTasks;
  return (
    <section className="status" aria-label="Allenamento in breve">
      {live ? <a className="button primary" href={worldHref("body", `allenamento/${live.id}`)}>Riprendi «{live.title}» · {formatDuration(live.activeSeconds)}</a>
        : <button className="primary" disabled={busy} onClick={() => void quickStart()}>Allenamento libero</button>}
      <ul>
        {next ? <li><a href={worldHref("body", `allenamento/${next.id}`)}>{next.title}</a><small>{next.plannedFor ? formatDate(next.plannedFor) : "senza data"}</small></li>
          : <li><a href={worldHref("body", "schede")}>Pianifica da una scheda</a><small>nessuna sessione in programma</small></li>}
        {missions !== undefined && <li><a href={worldHref("body", "missioni")}>Missioni</a><small>{missions === 1 ? "1 da svolgere" : `${missions} da svolgere`}</small></li>}
      </ul>
      {error && <p className="body-error" role="alert">{error}</p>}
    </section>
  );
}
