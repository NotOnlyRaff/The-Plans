import type { BodyInjurySummary, BodyStructureSummary } from "@the-plan/contracts/world-body";
import { worldHref } from "../../registry";
import { formatDate } from "../api";
import { MissionLink } from "../missions";
import { muscleGroups, type MuscleGroupId } from "../muscleGroups";

/** Training map: logged sets per group in the last 28 days, and the groups still at rest. */
export function TrainingPanel({ sets, loading, onFocus }: { sets: Map<MuscleGroupId, number>; loading: boolean; onFocus: (id: string) => void }) {
  const trained = muscleGroups.filter((g) => sets.get(g.id)).sort((a, b) => sets.get(b.id)! - sets.get(a.id)!);
  const idle = muscleGroups.filter((g) => !sets.get(g.id));
  const top = Math.max(1, ...sets.values());
  return (
    <>
      <header className="dossier__head">
        <h1 id="page-title" tabIndex={-1}>Ultimi 28 giorni</h1>
        <p className="dossier__lead">Serie registrate per ogni gruppo, quando è un muscolo principale dell’esercizio.</p>
      </header>
      {!loading && trained.length === 0 && <p className="empty">Nessuna serie registrata negli ultimi 28 giorni. Il corpo si colora con i tuoi allenamenti.</p>}
      {trained.length > 0 && (
        <ol className="meter">
          {trained.map((g) => <li key={g.id}><button onClick={() => onFocus(g.id)}><span>{g.short}</span><b>{sets.get(g.id)}</b><i style={{ width: `${(sets.get(g.id)! / top) * 100}%` }} /></button></li>)}
        </ol>
      )}
      {trained.length > 0 && idle.length > 0 && <section><h2>Senza serie</h2><div className="pills">{idle.map((g) => <button key={g.id} className="pill" onClick={() => onFocus(g.id)}>{g.short}</button>)}</div></section>}
    </>
  );
}

/** Recovery lens: the open episodes behind the amber areas. */
export function RecoveryPanel({ injuries, structures, onFocus }: { injuries: BodyInjurySummary[]; structures: BodyStructureSummary[]; onFocus: (id: string) => void }) {
  const names = new Map(structures.map((s) => [s.id, s.nameIt]));
  return (
    <>
      <header className="dossier__head">
        <h1 id="page-title" tabIndex={-1}>Aree in recupero</h1>
        <p className="dossier__lead">In ambra le strutture collegate ai tuoi episodi aperti.</p>
      </header>
      {injuries.length === 0 && <p className="empty">Nessun episodio aperto.</p>}
      <ul className="episodes">
        {injuries.map((i) => (
          <li key={i.id}>
            <a href={worldHref("body", `recupero/${i.id}`)}>{i.title}</a>
            <small>esordio {formatDate(i.onsetOn, i.onsetPrecision)}</small>
            {i.structures.length > 0 && <div className="pills">{i.structures.map((s) => <button key={s} className="pill" onClick={() => onFocus(s)}>{names.get(s) ?? s}</button>)}</div>}
            <MissionLink quiet title={`Recupero: ${i.title}`}>+ Crea Missione recupero</MissionLink>
          </li>
        ))}
      </ul>
      <a className="button" href={worldHref("body", "recupero")}>Apri Recupero →</a>
    </>
  );
}
