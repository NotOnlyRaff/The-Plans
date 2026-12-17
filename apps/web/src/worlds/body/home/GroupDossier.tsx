import { useMemo, useState } from "react";
import type { BodyExerciseSummary, BodyInjurySummary, BodyStructureSummary } from "@the-plan/contracts/world-body";
import { worldHref } from "../../registry";
import { equipmentText } from "../exercises/browse";
import { useExercises } from "../hooks";
import { MissionLink } from "../missions";
import { groupForExercise, groupForMesh, groupForStructure, groupsForStructures, muscleGroup, regionOf, type MuscleGroup, type MuscleGroupId } from "../muscleGroups";
import { StructureCard } from "./StructureCard";

const preview = 5;
/** Strength work first: it is what most owners look for when they open a muscle. */
const strengthFirst = (a: BodyExerciseSummary, b: BodyExerciseSummary) => Number(b.purposes.includes("strength")) - Number(a.purposes.includes("strength"));

/** The card of one training group: what it does, who works with it, its exercises. Medical detail stays in a drawer. */
export function GroupDossier({ group, structure, structures, sets, injuries, onFocus }: {
  group: MuscleGroup; structure: string | null; structures: BodyStructureSummary[]; sets: number; injuries: BodyInjurySummary[]; onFocus: (id: string | null) => void;
}) {
  const exercises = useExercises();
  const { own, also } = useMemo(() => {
    const own = (exercises.items ?? []).filter((e) => groupForExercise(e) === group);
    return { own, also: (exercises.items ?? []).filter((e) => !own.includes(e) && groupsForStructures(e.primary).includes(group)) };
  }, [exercises.items, group]);
  const list = [...[...own].sort(strengthFirst), ...also].slice(0, preview);
  const chips = (ids: MuscleGroupId[]) => ids.map((id) => <button key={id} className="pill" onClick={() => onFocus(id)}>{muscleGroup(id)!.short}</button>);
  return (
    <article aria-labelledby="page-title">
      <button className="back" onClick={() => onFocus(null)}>← Tutti i muscoli</button>
      <header className="dossier__head">
        <p className="kicker">{regionOf(group.region)!.name}</p>
        <h1 id="page-title" tabIndex={-1}>{group.name}</h1>
      </header>
      <p className="dossier__lead">{group.role}</p>
      <dl className="facts">
        <dt>Movimenti chiave</dt><dd>{group.movement}</dd>
        {group.synergists.length > 0 && <><dt>Sinergici</dt><dd className="pills">{chips(group.synergists)}</dd></>}
        {group.antagonists.length > 0 && <><dt>Antagonisti</dt><dd className="pills">{chips(group.antagonists)}</dd></>}
        <dt>Ultimi 28 giorni</dt><dd>{sets ? `${sets} serie registrate` : "Nessuna serie registrata"}</dd>
      </dl>
      {injuries.length > 0 && <p className="callout callout--health">Episodi aperti su quest’area: {injuries.map((i, n) => <span key={i.id}>{n > 0 && ", "}<a href={worldHref("body", `recupero/${i.id}`)}>{i.title}</a></span>)}</p>}
      <section aria-labelledby="dossier-esercizi">
        <h2 id="dossier-esercizi">Esercizi</h2>
        {exercises.error && <p className="body-error" role="alert">{exercises.error}</p>}
        {exercises.items && list.length === 0 && <p className="body-note">Nel catalogo non c’è ancora un esercizio per questo gruppo.</p>}
        <ul className="lines">
          {list.map((e) => <li key={e.id}><a href={worldHref("body", `esercizi/${e.id}`)}>{e.nameIt}<small>{equipmentText(e)}</small></a></li>)}
        </ul>
      </section>
      <div className="dossier__actions">
        <a className="button primary" href={worldHref("body", "esercizi", { regione: group.region, gruppo: group.id })}>Apri tutti gli Esercizi di {group.short} →</a>
        <MissionLink title={`Allenare ${group.short}`}>+ Crea Missione</MissionLink>
      </div>
      <AnatomyDrawer group={group} structure={structure} structures={structures} onFocus={onFocus} />
    </article>
  );
}

function AnatomyDrawer({ group, structure, structures, onFocus }: { group: MuscleGroup; structure: string | null; structures: BodyStructureSummary[]; onFocus: (id: string | null) => void }) {
  const [open, setOpen] = useState(structure !== null);
  /** Muscles, heads and portions of the group; a muscle listed through its heads is not repeated. */
  const parts = useMemo(() => {
    const own = structures.filter((s) => (s.kind === "muscle" || s.kind === "head" || s.kind === "portion") && groupForStructure(s.id) === group);
    return own.filter((s) => s.meshes.length === 0 || s.meshes.some((mesh) => groupForMesh(mesh) === group));
  }, [structures, group]);
  const shown = structure ?? group.structure;
  return (
    <details className="drawer" open={open} onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>Dettaglio anatomico e capi inclusi</summary>
      {open && (
        <>
          {parts.length > 1 && <div className="pills">{parts.map((s) => <button key={s.id} className="pill" aria-pressed={shown === s.id} onClick={() => onFocus(structure === s.id ? group.id : s.id)}>{s.nameIt}</button>)}</div>}
          <StructureCard id={shown} onSelect={onFocus} heading="h3" />
        </>
      )}
    </details>
  );
}
