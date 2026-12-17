import { useEffect, useRef } from "react";
import type { BodyExerciseSummary } from "@the-plan/contracts/world-body";
import { groupForExercise, groupsOf, regions, type MuscleGroupId, type RegionId } from "../muscleGroups";

/** The one muscle division of the world: six regions, then the groups of the chosen one, always with real counters. */
export function MuscleFilter({ items, region, group, onChange }: { items: readonly BodyExerciseSummary[]; region: RegionId | null; group: MuscleGroupId | null; onChange: (region: RegionId | null, group: MuscleGroupId | null) => void }) {
  const owners = items.map((item) => groupForExercise(item));
  const inRegion = (id: RegionId) => owners.filter((owner) => owner?.region === id).length;
  const bar = useRef<HTMLDivElement>(null);
  // On a phone the six regions scroll sideways: the chosen one is always in sight.
  useEffect(() => {
    const chosen = bar.current?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (bar.current && chosen) bar.current.scrollLeft = chosen.offsetLeft - (bar.current.clientWidth - chosen.offsetWidth) / 2;
  }, [region, items.length]);
  return (
    <div className="muscles">
      <div ref={bar} className="regionbar" role="group" aria-label="Regione muscolare">
        <button type="button" aria-pressed={region === null} onClick={() => onChange(null, null)}>Tutti<b>{items.length}</b></button>
        {regions.map((r) => <button type="button" key={r.id} aria-pressed={region === r.id} onClick={() => onChange(r.id, null)}>{r.short}<b>{inRegion(r.id)}</b></button>)}
      </div>
      {region && (
        <div className="pills" role="group" aria-label={`Gruppi di ${regions.find((r) => r.id === region)!.name}`}>
          {groupsOf(region).map((g) => {
            const count = owners.filter((owner) => owner === g).length;
            return <button type="button" key={g.id} className="pill" aria-pressed={group === g.id} onClick={() => onChange(region, group === g.id ? null : g.id)}>{g.short}<b>{count}</b></button>;
          })}
        </div>
      )}
    </div>
  );
}
