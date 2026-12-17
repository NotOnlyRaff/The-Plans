import { useEffect, useMemo, useState } from "react";
import type { BodyExerciseSummary } from "@the-plan/contracts/world-body";
import { worldHref } from "../../registry";
import { levelLabel, useBody } from "../api";
import { useExercises, useSecondaryGroups } from "../hooks";
import { groupForExercise, groupForStructure, groupsForStructures, muscleGroup, regionOf, type MuscleGroup } from "../muscleGroups";
import { answersTo, byMuscle, equipmentFamilies, equipmentFamily, equipmentText, fold, usesEquipment } from "./browse";
import { MuscleFilter } from "./MuscleFilter";

type Navigate = (path: string, params?: Record<string, string | undefined>) => void;

/** Sprint 07.15 · the exercise catalog, always divided by region and main muscle group. Filters live in the address. */
export function ExerciseAtlas({ query, navigate }: { query: URLSearchParams; navigate: Navigate }) {
  const { items, error } = useExercises();
  const secondary = useSecondaryGroups();
  // `struttura` is the parameter of earlier links (JARVIS included): the structure is read through its group.
  const group = muscleGroup(query.get("gruppo")) ?? (query.get("struttura") ? groupForStructure(query.get("struttura")!) : null);
  const region = group?.region ?? regionOf(query.get("regione"))?.id ?? null;
  const equipment = equipmentFamily(query.get("attrezzo"));
  const origin = query.get("origine");
  const [text, setText] = useState(query.get("q") ?? "");
  const set = (next: { regione?: string | null; gruppo?: string | null; attrezzo?: string | null; origine?: string | null }) => {
    const all = { q: query.get("q"), regione: region, gruppo: group?.id ?? null, attrezzo: equipment?.id ?? null, origine: origin, ...next };
    navigate("esercizi", Object.fromEntries(Object.entries(all).map(([key, value]) => [key, value ?? undefined])));
  };

  // Names are matched here at every keystroke; aliases are known only to the API, so they join a moment later.
  const [settledText, setSettledText] = useState(text);
  useEffect(() => { const timer = window.setTimeout(() => setSettledText(text.trim()), 220); return () => window.clearTimeout(timer); }, [text]);
  const aliases = useBody<{ items: BodyExerciseSummary[] }>(settledText.length > 1 ? `/exercises?q=${encodeURIComponent(settledText)}` : null);

  const matching = useMemo(() => {
    const q = fold(text.trim());
    const byAlias = new Set(settledText === text.trim() ? aliases.data?.items.map((e) => e.id) : []);
    return (items ?? []).filter((e) => (!q || answersTo(e, q) || byAlias.has(e.id)) && (!equipment || usesEquipment(e, equipment)) && (!origin || e.origin === origin));
  }, [items, text, settledText, aliases.data, equipment, origin]);
  const visible = useMemo(() => matching.filter((e) => { const owner = groupForExercise(e); return (!region || owner?.region === region) && (!group || owner === group); }), [matching, region, group]);
  const also = useMemo(() => (group ? matching.filter((e) => groupForExercise(e) !== group && (groupsForStructures(e.primary).includes(group) || secondary?.get(e.id)?.includes(group))) : []), [matching, group, secondary]);
  const sections = useMemo(() => byMuscle(visible), [visible]);

  return (
    <div className="atlas">
      <header className="body-head">
        <h1 id="page-title" tabIndex={-1}>Esercizi</h1>
        <a className="button primary" href={worldHref("body", "esercizi/nuovo", { gruppo: group?.id })}>+ Nuovo esercizio</a>
      </header>
      <div className="atlas__filters">
        <input type="search" aria-label="Cerca esercizio" placeholder="Cerca per nome o muscolo, in italiano o in inglese" value={text} onChange={(e) => setText(e.target.value)} />
        <div className="pills" role="group" aria-label="Attrezzatura">
          <button className="pill" aria-pressed={!equipment} onClick={() => set({ attrezzo: null })}>Tutti gli attrezzi</button>
          {equipmentFamilies.map((f) => <button key={f.id} className="pill" aria-pressed={equipment === f} onClick={() => set({ attrezzo: equipment === f ? null : f.id })}>{f.label}</button>)}
          {origin && <button className="pill" aria-pressed="true" onClick={() => set({ origine: null })}>{{ import: "Importati", personal: "Personali" }[origin] ?? "Catalogo"} ✕</button>}
        </div>
        <MuscleFilter items={matching} region={region} group={group?.id ?? null} onChange={(r, g) => set({ regione: r, gruppo: g })} />
      </div>
      {error && <p className="body-error" role="alert">{error}</p>}
      {!items && !error && <p className="body-loading" aria-busy="true">Carico gli esercizi…</p>}
      <p className="sr-only" aria-live="polite">{items ? `${visible.length} esercizi` : ""}</p>
      {items && visible.length === 0 && also.length === 0 && <p className="empty">Nessun esercizio con questi filtri. Togline uno, oppure crea un esercizio personale.</p>}
      {sections.map((r) => (
        <section key={r.id} className="atlas__region" aria-labelledby={`atlas-${r.id}`}>
          <h2 id={`atlas-${r.id}`}>{r.name}<b>{r.total}</b></h2>
          {r.groups.map(({ group: g, items: list }) => (
            <section key={g.id} aria-labelledby={`atlas-${g.id}`}>
              <GroupHeading group={g} count={list.length} />
              <ul className="cards">{list.map((e) => <ExerciseTile key={e.id} exercise={e} group={g} secondary={secondary?.get(e.id) ?? []} />)}</ul>
            </section>
          ))}
        </section>
      ))}
      {group && also.length > 0 && (
        <section className="atlas__region" aria-labelledby="atlas-anche">
          <h2 id="atlas-anche">Lavorano anche {group.short}<b>{also.length}</b></h2>
          <ul className="cards">{also.map((e) => <ExerciseTile key={e.id} exercise={e} group={groupForExercise(e)!} secondary={secondary?.get(e.id) ?? []} />)}</ul>
        </section>
      )}
    </div>
  );
}

function GroupHeading({ group, count }: { group: MuscleGroup; count: number }) {
  return (
    <div className="atlas__group">
      <h3 id={`atlas-${group.id}`}>{group.name}<b>{count}</b></h3>
      <a className="bd-link" href={worldHref("body", "", { s: group.id })}>Mostra sul Corpo 3D ↗</a>
    </div>
  );
}

function ExerciseTile({ exercise: e, group, secondary }: { exercise: BodyExerciseSummary; group: MuscleGroup; secondary: MuscleGroup[] }) {
  const others = [...groupsForStructures(e.primary).filter((g) => g !== group), ...secondary];
  return (
    <li>
      <a href={worldHref("body", `esercizi/${e.id}`)} className="card">
        <strong>{e.nameIt}</strong>
        <span className="card__muscles"><em className="badge">{group.short}</em>{others.length > 0 && <small>{others.map((g) => g.short).join(", ")}</small>}</span>
        <span className="card__meta"><span>{equipmentText(e)}</span><span>{levelLabel[e.level]}{e.origin === "catalog" ? "" : " · personale"}</span></span>
      </a>
    </li>
  );
}
