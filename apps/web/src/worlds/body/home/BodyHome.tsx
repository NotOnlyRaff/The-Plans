import { lazy, Suspense, useMemo, useState } from "react";
import type { BodyAnatomy, BodyInjurySummary } from "@the-plan/contracts/world-body";
import { useBody } from "../api";
import type { BodyLayer, BodyView, MeshState } from "../anatomy/Body3D";
import { useReducedMotion, webglAvailable } from "../hooks";
import { groupForMesh, groupForStructure, resolveFocus, setsByGroup, type MuscleGroupId } from "../muscleGroups";
import { GroupDossier } from "./GroupDossier";
import { MuscleNavigator } from "./MuscleNavigator";
import { RecoveryPanel, TrainingPanel } from "./LensPanels";
import { StructureCard } from "./StructureCard";

const Body3D = lazy(() => import("../anatomy/Body3D"));

type Lens = "muscoli" | "allenamento" | "recupero";
const lenses: { id: Lens; label: string }[] = [
  { id: "muscoli", label: "Esplora Muscoli" },
  { id: "allenamento", label: "Mappa Allenamento 28g" },
  { id: "recupero", label: "Recupero" },
];
const views: { id: BodyView; label: string }[] = [{ id: "front", label: "Fronte" }, { id: "back", label: "Retro" }, { id: "left", label: "Lato SX" }, { id: "right", label: "Lato DX" }];
const layers: { id: BodyLayer; label: string }[] = [{ id: "muscles", label: "Muscoli" }, { id: "all", label: "Muscoli + Scheletro" }, { id: "skeleton", label: "Scheletro" }];

type Navigate = (path: string, params?: Record<string, string | undefined>) => void;

/**
 * Sprint 07.15 · «Corpo 3D», the home of THE BODY: one interactive body on the stage, the muscle dossier beside it.
 * `?s=` takes a muscle group or any anatomical structure, so every earlier deep link to `anatomia` still lands here.
 */
export function BodyHome({ focus: requested, mode, navigate }: { focus: string | null; mode: string | null; navigate: Navigate }) {
  const anatomy = useBody<BodyAnatomy>("/anatomy");
  const training = useBody<{ sets: Record<string, number> }>("/training-map?days=28");
  const injuries = useBody<{ items: BodyInjurySummary[] }>("/injuries");
  const reducedMotion = useReducedMotion();
  const [canWebgl] = useState(webglAvailable);
  const [failed, setFailed] = useState(false);
  const [ready, setReady] = useState(false);
  const [layer, setLayer] = useState<BodyLayer>("muscles");
  const [view, setView] = useState<{ id: BodyView; nonce: number }>({ id: "front", nonce: 0 });
  const lens: Lens = lenses.some((item) => item.id === mode) ? (mode as Lens) : "muscoli";

  const { group, structure } = useMemo(() => resolveFocus(requested), [requested]);
  const go = (s: string | null, nextLens: Lens = lens) => navigate("", { s: s ?? undefined, modo: nextLens === "muscoli" ? undefined : nextLens });

  const structures = anatomy.data?.structures;
  /** Meshes of a structure and its parts; a ligament has none, so the nearest region that has some stands for it. */
  const meshesOf = useMemo(() => {
    const byId = new Map((structures ?? []).map((s) => [s.id, s]));
    return (id: string): string[] => {
      const family = [id];
      for (let i = 0; i < family.length; i += 1) for (const s of structures ?? []) if (s.parentId === family[i]) family.push(s.id);
      const own = family.flatMap((item) => byId.get(item)?.meshes ?? []);
      const parent = byId.get(id)?.parentId;
      return own.length || !parent ? own : byId.get(parent)?.meshes ?? [];
    };
  }, [structures]);
  const muscles = useMemo(() => [...new Set((structures ?? []).flatMap((s) => s.meshes))].filter((mesh) => groupForMesh(mesh)), [structures]);
  const openInjuries = useMemo(() => (injuries.data?.items ?? []).filter((i) => !i.archived && i.status !== "resolved"), [injuries.data]);
  const sets = useMemo(() => setsByGroup(training.data?.sets ?? {}), [training.data]);

  const states = useMemo(() => {
    const map = new Map<string, MeshState>();
    const injured = new Set<string>();
    const focused = Boolean(group || structure);
    if (focused || lens !== "muscoli") for (const mesh of muscles) map.set(mesh, "dim");
    if (lens === "allenamento") {
      const top = Math.max(1, ...sets.values());
      for (const mesh of muscles) { const n = sets.get(groupForMesh(mesh)!.id); if (n) map.set(mesh, n / top > 0.66 ? "heat3" : n / top > 0.33 ? "heat2" : "heat1"); }
    } else {
      for (const injury of openInjuries) for (const id of injury.structures) for (const mesh of meshesOf(id)) {
        injured.add(mesh);
        map.set(injury.side === "left" || injury.side === "right" ? `${mesh}@${injury.side}` : mesh, "injury");
      }
    }
    const choose = (mesh: string, state: MeshState) => { map.delete(`${mesh}@left`); map.delete(`${mesh}@right`); map.set(mesh, state); };
    if (group) {
      const part = structure && structure !== group.structure && !group.structures.includes(structure) ? new Set(meshesOf(structure)) : null;
      for (const mesh of muscles) {
        const owner = groupForMesh(mesh)!;
        if (owner === group) choose(mesh, part?.size && !part.has(mesh) ? "group" : "selected");
        else if (lens === "muscoli" && group.synergists.includes(owner.id) && !injured.has(mesh)) map.set(mesh, "related");
      }
    } else if (structure) for (const mesh of meshesOf(structure)) choose(mesh, "selected");
    return map;
  }, [group, structure, lens, muscles, sets, openInjuries, meshesOf]);

  const title = group?.name ?? structures?.find((s) => s.id === structure)?.nameIt ?? null;
  const available = canWebgl && !failed;

  return (
    <div className="home">
      <section className="stage" aria-label="Corpo 3D interattivo">
        <header className="stage__top">
          <div className="seg" role="radiogroup" aria-label="Lente">
            {lenses.map((item) => <button key={item.id} role="radio" aria-checked={lens === item.id} onClick={() => go(requested, item.id)}>{item.label}</button>)}
          </div>
        </header>
        <div className="stage__viewer">
          {available ? (
            <Suspense fallback={null}>
              <Body3D states={states} layer={layer} view={view.id} viewNonce={view.nonce} focusKey={structures ? requested : null} focusView={group?.view ?? null} reducedMotion={reducedMotion}
                onPick={(id: MuscleGroupId) => go(id)} onReady={() => setReady(true)} onError={() => setFailed(true)} />
            </Suspense>
          ) : <p className="stage__fallback" role="status">{failed ? "Il modello 3D non si è caricato. Ricarica la pagina per riprovare." : "Questo browser non offre WebGL, necessario per il corpo 3D."} Puoi comunque scegliere ogni muscolo dall’elenco.</p>}
          {available && !ready && <p className="stage__loading" role="status">Preparo il corpo 3D…</p>}
          {title && <p className="stage__title" aria-live="polite">{title}</p>}
          {lens === "allenamento" && <p className="stage__legend"><i className="is-1" />poche serie<i className="is-2" /><i className="is-3" />molte serie</p>}
          {lens !== "allenamento" && group && <p className="stage__legend"><i className="is-3" />scelto<i className="is-related" />sinergici{openInjuries.length > 0 && <><i className="is-injury" />infortunio</>}</p>}
        </div>
        <footer className="stage__controls">
          <div className="seg" role="group" aria-label="Vista">
            {views.map((v) => <button key={v.id} disabled={!available} onClick={() => setView((old) => ({ id: v.id, nonce: old.nonce + 1 }))}>{v.label}</button>)}
            <button disabled={!available} onClick={() => { setLayer("muscles"); setView((old) => ({ id: "front", nonce: old.nonce + 1 })); }}>Reset</button>
          </div>
          <div className="seg" role="radiogroup" aria-label="Strato">
            {layers.map((l) => <button key={l.id} role="radio" aria-checked={layer === l.id} disabled={!available} onClick={() => setLayer(l.id)}>{l.label}</button>)}
          </div>
        </footer>
      </section>

      <section className="dossier" aria-label="Dossier muscolare">
        {anatomy.error && <p className="body-error" role="alert">{anatomy.error}</p>}
        {group ? <GroupDossier key={group.id} group={group} structure={structure} structures={structures ?? []} sets={sets.get(group.id) ?? 0} injuries={openInjuries.filter((i) => i.structures.some((id) => groupForStructure(id) === group))} onFocus={(s) => go(s)} />
          : structure ? <StructureDossier id={structure} onFocus={(s) => go(s)} />
            : lens === "allenamento" ? <TrainingPanel sets={sets} loading={!training.data} onFocus={(s) => go(s)} />
              : lens === "recupero" ? <RecoveryPanel injuries={openInjuries} structures={structures ?? []} onFocus={(s) => go(s)} />
                : <MuscleNavigator structures={structures ?? []} onFocus={(s) => go(s)} navigate={navigate} />}
        <p className="credit">Geometria 3D: BodyParts3D © DBCLS, CC BY‑SA 2.1 JP, adattata per THE PLAN.</p>
      </section>
    </div>
  );
}

/** Joints, ligaments, tendons and bones: reached from recovery and older links, they keep their own card. */
function StructureDossier({ id, onFocus }: { id: string; onFocus: (id: string | null) => void }) {
  return (
    <>
      <button className="back" onClick={() => onFocus(null)}>← Tutti i muscoli</button>
      <StructureCard id={id} onSelect={onFocus} heading="h1" />
    </>
  );
}
