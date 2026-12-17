import { useMemo, useState } from "react";
import type { BodyAnatomy } from "@the-plan/contracts/world-body";
import { kindLabel, useBody } from "../api";
import { fold } from "../exercises/browse";

/** Structures most often named by a sports injury, offered before any search. */
const common = ["acl", "medial-meniscus", "lateral-meniscus", "patellar-tendon", "knee", "ankle-lateral-ligaments", "calcaneal-tendon", "hamstrings", "adductors", "rotator-cuff", "lumbar-spine", "hip-joint"];

/** Injuries need the exact structure (a ligament, a meniscus), so the choice is a search over the whole atlas, not a muscle group. */
export function StructurePicker({ value, onChange }: { value: string[]; onChange: (structures: string[]) => void }) {
  const anatomy = useBody<BodyAnatomy>("/anatomy");
  const [query, setQuery] = useState("");
  const structures = useMemo(() => anatomy.data?.structures ?? [], [anatomy.data]);
  const names = useMemo(() => new Map(structures.map((s) => [s.id, s.nameIt])), [structures]);
  const results = useMemo(() => {
    const q = fold(query.trim());
    if (q.length < 2) return [];
    return structures.filter((s) => !value.includes(s.id) && (fold(s.nameIt).includes(q) || fold(s.nameEn).includes(q))).slice(0, 8);
  }, [query, structures, value]);
  const add = (id: string) => { onChange([...value, id]); setQuery(""); };
  return (
    <fieldset className="selector">
      <legend>Strutture coinvolte</legend>
      {value.length > 0 && <div className="pills">{value.map((id) => <button type="button" key={id} className="pill" aria-pressed="true" aria-label={`Togli ${names.get(id) ?? id}`} onClick={() => onChange(value.filter((v) => v !== id))}>{names.get(id) ?? id} ✕</button>)}</div>}
      <div className="finder">
        <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Cerca: crociato, menisco, soleo…" aria-label="Cerca una struttura coinvolta" />
        {results.length > 0 && <ul className="finder__results">{results.map((s) => <li key={s.id}><button type="button" onClick={() => add(s.id)}>{s.nameIt}<small>{kindLabel[s.kind]}</small></button></li>)}</ul>}
      </div>
      <div className="pills">{common.filter((id) => names.has(id) && !value.includes(id)).map((id) => <button type="button" key={id} className="pill" onClick={() => add(id)}>{names.get(id)}</button>)}</div>
    </fieldset>
  );
}
