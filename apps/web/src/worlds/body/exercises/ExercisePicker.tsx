import { useEffect, useMemo, useState } from "react";
import type { BodyExerciseSummary } from "@the-plan/contracts/world-body";
import { groupForExercise, type MuscleGroupId, type RegionId } from "../muscleGroups";
import { answersTo, byMuscle, equipmentText, fold } from "./browse";
import { MuscleFilter } from "./MuscleFilter";

/** Dialog used by the program editor and by the live workout: the same muscle division as the Esercizi page. */
export function ExercisePicker({ items, onPick, onClose }: { items: BodyExerciseSummary[]; onPick: (id: string) => void; onClose: () => void }) {
  const [query, setQuery] = useState("");
  const [region, setRegion] = useState<RegionId | null>(null);
  const [group, setGroup] = useState<MuscleGroupId | null>(null);
  const matching = useMemo(() => { const q = fold(query.trim()); return q ? items.filter((e) => answersTo(e, q)) : items; }, [items, query]);
  const sections = useMemo(() => byMuscle(matching.filter((e) => { const owner = groupForExercise(e); return (!region || owner?.region === region) && (!group || owner?.id === group); })), [matching, region, group]);
  useEffect(() => {
    const close = (event: KeyboardEvent) => { if (event.key === "Escape") onClose(); };
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [onClose]);
  return (
    <div className="picker" role="dialog" aria-modal="true" aria-label="Scegli un esercizio" onPointerDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="picker__box picker__box--exercises">
        <header className="picker__head">
          <h2>Scegli un esercizio</h2>
          <button type="button" onClick={onClose}>Chiudi</button>
          <input autoFocus type="search" placeholder="Cerca per nome o muscolo" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Cerca esercizio" />
          <MuscleFilter items={matching} region={region} group={group} onChange={(r, g) => { setRegion(r); setGroup(g); }} />
        </header>
        <div className="picker__list">
          {sections.length === 0 && <p className="empty">Nessun esercizio con questi filtri.</p>}
          {sections.flatMap((r) => r.groups).map(({ group: g, items: list }) => (
            <section key={g.id} aria-label={g.name}>
              <h3>{g.name}<b>{list.length}</b></h3>
              <ul className="lines">{list.map((e) => <li key={e.id}><button type="button" onClick={() => onPick(e.id)}>{e.nameIt}<small>{equipmentText(e)}</small></button></li>)}</ul>
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}
