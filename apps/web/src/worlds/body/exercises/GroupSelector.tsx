import { groupForStructure, groupsOf, muscleGroup, regions } from "../muscleGroups";

/**
 * Muscles of an exercise as pills, by region. The value stays a list of anatomical structures: choosing a group writes its main
 * structure, and whatever more precise structure the exercise already names is kept until its group is switched off.
 */
export function GroupSelector({ legend, hint, value, onChange }: { legend: string; hint?: string; value: string[]; onChange: (structures: string[]) => void }) {
  const owned = (group: string) => value.filter((id) => groupForStructure(id)?.id === group);
  const toggle = (group: string) => onChange(owned(group).length ? value.filter((id) => groupForStructure(id)?.id !== group) : [...value, muscleGroup(group)!.structure]);
  return (
    <fieldset className="selector">
      <legend>{legend}</legend>
      {hint && <p className="body-note">{hint}</p>}
      {regions.map((region) => (
        <div key={region.id} className="selector__row">
          <span>{region.name}</span>
          <div className="pills">{groupsOf(region.id).map((g) => <button type="button" key={g.id} className="pill" aria-pressed={owned(g.id).length > 0} onClick={() => toggle(g.id)}>{g.short}</button>)}</div>
        </div>
      ))}
    </fieldset>
  );
}

/** Multiple choice as pills (equipment, purposes). */
export function TogglePills({ legend, options, value, onChange }: { legend: string; options: Record<string, string>; value: string[]; onChange: (value: string[]) => void }) {
  return (
    <fieldset className="selector">
      <legend>{legend}</legend>
      <div className="pills">{Object.entries(options).map(([id, label]) => <button type="button" key={id} className="pill" aria-pressed={value.includes(id)} onClick={() => onChange(value.includes(id) ? value.filter((v) => v !== id) : [...value, id])}>{label}</button>)}</div>
    </fieldset>
  );
}

/** Single choice as a segmented control. */
export function Segmented({ legend, options, value, onChange }: { legend: string; options: Record<string, string>; value: string; onChange: (value: string) => void }) {
  return (
    <fieldset className="selector">
      <legend>{legend}</legend>
      <div className="seg" role="radiogroup" aria-label={legend}>{Object.entries(options).map(([id, label]) => <button type="button" key={id} role="radio" aria-checked={value === id} onClick={() => onChange(id)}>{label}</button>)}</div>
    </fieldset>
  );
}
