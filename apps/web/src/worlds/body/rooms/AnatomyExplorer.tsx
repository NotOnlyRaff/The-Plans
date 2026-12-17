import { lazy, Suspense, useMemo, useState } from "react";
import type { BodyAnatomy, BodyInjurySummary, BodyStructureDetail, BodyStructureSummary } from "@the-plan/contracts/world-body";
import { worldHref } from "../../registry";
import { ecoMode, kindLabel, setEcoMode, useBody } from "../api";
import { Body2D } from "../anatomy/Body2D";
import type { BodyLayer, BodyView, MeshState } from "../anatomy/Body3D";
import { KneeSchematic, kneeSchematicIds } from "../anatomy/KneeSchematic";
import { useReducedMotion, webglAvailable } from "../hooks";

const Body3D = lazy(() => import("../anatomy/Body3D"));

type Mode = "anatomia" | "allenamento" | "recupero" | "performance";
const modes: { id: Mode; label: string; hint: string }[] = [
  { id: "anatomia", label: "Anatomia", hint: "Struttura selezionata in verde, sinergici in blu." },
  { id: "allenamento", label: "Allenamento", hint: "Muscoli principali con serie reali negli ultimi 28 giorni." },
  { id: "recupero", label: "Recupero", hint: "Strutture collegate a infortuni attivi (dati sanitari locali)." },
  { id: "performance", label: "Performance", hint: "Muscoli con storico registrato nell’ultimo anno." },
];
const specificity: Record<string, number> = { head: 0, portion: 0, muscle: 1, ligament: 1, tendon: 1, fascia: 1, group: 2, region: 3 };

/** Sprint 07 · Anatomy Explorer: one data model drives the 3D body, the 2D atlas, the hierarchy and the cards. */
export function AnatomyExplorer({ selectedId, initialMode, onSelect }: { selectedId: string | null; initialMode?: string | null; onSelect: (id: string | null) => void }) {
  const anatomy = useBody<BodyAnatomy>("/anatomy");
  const detail = useBody<BodyStructureDetail>(selectedId ? `/anatomy/${selectedId}` : null);
  const reducedMotion = useReducedMotion();
  const [eco, setEco] = useState(ecoMode);
  const [canWebgl] = useState(webglAvailable);
  const [renderer, setRenderer] = useState<"3d" | "2d">(() => (canWebgl && !ecoMode() ? "3d" : "2d"));
  const [view, setView] = useState<BodyView>("front");
  const [viewNonce, setViewNonce] = useState(0);
  const [layer, setLayer] = useState<BodyLayer>("muscles");
  const [mode, setMode] = useState<Mode>(() => (modes.some((m) => m.id === initialMode) ? initialMode as Mode : "anatomia"));
  const [hover, setHover] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [deep, setDeep] = useState(false);
  const [modelError, setModelError] = useState<string | null>(null);
  const [ready, setReady] = useState<string | null>(null);
  const training = useBody<{ sets: Record<string, number> }>(mode === "allenamento" ? "/training-map?days=28" : mode === "performance" ? "/training-map?days=365" : null);
  const injuries = useBody<{ items: BodyInjurySummary[] }>(mode === "recupero" || selectedId ? "/injuries" : null);

  const structures = anatomy.data?.structures;
  const byId = useMemo(() => new Map((structures ?? []).map((s) => [s.id, s])), [structures]);
  const children = useMemo(() => {
    const map = new Map<string | null, BodyStructureSummary[]>();
    for (const s of structures ?? []) map.set(s.parentId, [...(map.get(s.parentId) ?? []), s]);
    return map;
  }, [structures]);
  const family = useMemo(() => (id: string) => {
    const out = [id];
    for (let i = 0; i < out.length; i += 1) for (const c of children.get(out[i]!) ?? []) out.push(c.id);
    return out;
  }, [children]);
  /** Mesh → most specific structure that owns it (fewest meshes, deepest kind). */
  const meshOwner = useMemo(() => {
    const owner = new Map<string, BodyStructureSummary>();
    const sorted = [...(structures ?? [])].filter((s) => s.meshes.length).sort((a, b) => a.meshes.length - b.meshes.length || (specificity[a.kind] ?? 2) - (specificity[b.kind] ?? 2));
    for (const s of sorted) for (const m of s.meshes) if (!owner.has(m)) owner.set(m, s);
    return owner;
  }, [structures]);
  const meshesOf = useMemo(() => (ids: string[]) => new Set(ids.flatMap((id) => family(id)).flatMap((id) => byId.get(id)?.meshes ?? [])), [family, byId]);

  const injuredStructures = useMemo(() => new Set((injuries.data?.items ?? []).filter((i) => !i.archived && i.status !== "resolved").flatMap((i) => i.structures)), [injuries.data]);
  const states = useMemo(() => {
    const map = new Map<string, MeshState>();
    if (mode === "anatomia" && selectedId && detail.data?.structure.id === selectedId) {
      const selected = meshesOf([selectedId]);
      const related = meshesOf(detail.data.structure.synergists ?? []);
      for (const m of meshOwner.keys()) map.set(m, selected.has(m) ? "selected" : related.has(m) ? "related" : "dim");
      for (const m of selected) map.set(m, "selected");
    } else if ((mode === "allenamento" || mode === "performance") && training.data) {
      for (const m of meshesOf(Object.keys(training.data.sets))) map.set(m, "related");
    } else if (mode === "recupero") {
      for (const m of meshesOf([...injuredStructures])) map.set(m, "injury");
    }
    // In the other modes the selection still wins over the mode colouring, so the camera and the card agree.
    if (mode !== "anatomia" && selectedId) for (const m of meshesOf([selectedId])) map.set(m, "selected");
    return map;
  }, [mode, selectedId, detail.data, meshesOf, meshOwner, training.data, injuredStructures]);

  const pick = (meshId: string) => { const owner = meshOwner.get(meshId); if (owner) onSelect(owner.id); };
  const results = useMemo(() => {
    const q = query.trim().toLocaleLowerCase("it");
    if (q.length < 2 || !structures) return [];
    return structures.filter((s) => s.nameIt.toLocaleLowerCase("it").includes(q) || s.nameEn.toLowerCase().includes(q) || s.id.includes(q)).slice(0, 12);
  }, [query, structures]);

  if (anatomy.error) return <p className="body-error" role="alert">{anatomy.error}</p>;
  if (!structures) return <p className="body-loading" aria-busy="true">Carico la tassonomia anatomica…</p>;

  const selected = selectedId ? byId.get(selectedId) ?? null : null;
  const trail = selected ? [...(detail.data?.ancestors ?? []).slice().reverse(), selected] : [];
  const knee = selectedId !== null && (selectedId === "knee" || detail.data?.ancestors.some((a) => a.id === "knee") || (kneeSchematicIds as readonly string[]).includes(selectedId));
  const hoverName = hover ? meshOwner.get(hover)?.nameIt : null;
  const list = selected ? children.get(selected.id) ?? [] : children.get(null) ?? [];
  const info = modes.find((m) => m.id === mode)!;

  return (
    <div className="anatomy">
      <section className="anatomy__stage" aria-label="Corpo interattivo">
        <div className="anatomy__toolbar">
          <div className="seg" role="radiogroup" aria-label="Modalità">
            {modes.map((m) => <button key={m.id} role="radio" aria-checked={mode === m.id} onClick={() => setMode(m.id)}>{m.label}</button>)}
          </div>
          <div className="seg" role="radiogroup" aria-label="Rappresentazione">
            <button role="radio" aria-checked={renderer === "3d"} disabled={!canWebgl || eco} onClick={() => setRenderer("3d")} title={!canWebgl ? "WebGL non disponibile" : eco ? "Disattivato in modalità Eco" : undefined}>3D</button>
            <button role="radio" aria-checked={renderer === "2d"} onClick={() => setRenderer("2d")}>2D</button>
          </div>
          <label className="eco"><input type="checkbox" checked={eco} onChange={(e) => { setEco(e.target.checked); setEcoMode(e.target.checked); if (e.target.checked) setRenderer("2d"); }} /> Eco</label>
        </div>
        <div className="anatomy__viewer">
          {renderer === "3d" && !modelError ? (
            <Suspense fallback={<div className="body3d body3d--loading" aria-busy="true">Carico il modello 3D…</div>}>
              <Body3D states={states} layer={layer} view={view} viewNonce={viewNonce} focusKey={selectedId} reducedMotion={reducedMotion} onPick={pick} onHover={setHover}
                onReady={(r) => setReady(`${r.meshes} strutture in ${r.ms} ms`)} onError={(m) => { setModelError(m); setRenderer("2d"); }} />
            </Suspense>
          ) : (
            <Body2D view={view === "back" ? "back" : "front"} states={states} onPick={pick} onHover={setHover} label={`Atlante anatomico, vista ${view === "back" ? "posteriore" : "anteriore"}`} />
          )}
          <p className="anatomy__hover" aria-live="polite">{hoverName ?? (selected ? selected.nameIt : "Tocca un muscolo o usa l’elenco")}</p>
        </div>
        <div className="anatomy__toolbar anatomy__toolbar--bottom">
          <div className="seg" role="radiogroup" aria-label="Vista">
            {(["front", "back", ...(renderer === "3d" ? ["left", "right"] as const : [])] as BodyView[]).map((v) => (
              <button key={v} role="radio" aria-checked={view === v} onClick={() => { setView(v); setViewNonce((n) => n + 1); }}>{{ front: "Fronte", back: "Retro", left: "Lato sx", right: "Lato dx" }[v]}</button>
            ))}
          </div>
          {renderer === "3d" && (
            <div className="seg" role="radiogroup" aria-label="Strati">
              {([["muscles", "Muscoli"], ["all", "Muscoli + ossa"], ["skeleton", "Scheletro"]] as const).map(([v, l]) => <button key={v} role="radio" aria-checked={layer === v} onClick={() => setLayer(v)}>{l}</button>)}
            </div>
          )}
        </div>
        <p className="body-note">{info.hint} {modelError ? `${modelError} ` : ""}{ready && renderer === "3d" ? `Modello: ${ready}. ` : ""}Geometria: BodyParts3D © DBCLS, CC BY‑SA 2.1 JP.</p>
      </section>

      <section className="anatomy__panel" aria-label="Navigazione anatomica">
        <div className="anatomy__search">
          <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Cerca: medio gluteo, LCA, soleo…" aria-label="Cerca una struttura anatomica" />
          {results.length > 0 && (
            <ul className="anatomy__results">
              {results.map((s) => <li key={s.id}><button onClick={() => { onSelect(s.id); setQuery(""); }}>{s.nameIt} <small>{kindLabel[s.kind]}</small></button></li>)}
            </ul>
          )}
        </div>
        <nav className="anatomy__trail" aria-label="Percorso nella gerarchia">
          <button onClick={() => onSelect(null)}>Corpo</button>
          {trail.map((s) => <span key={s.id}> / <button onClick={() => onSelect(s.id)} aria-current={s.id === selectedId ? "true" : undefined}>{s.nameIt}</button></span>)}
        </nav>
        {list.length > 0 && (
          <ul className="anatomy__children" aria-label={selected ? `Parti di ${selected.nameIt}` : "Regioni del corpo"}>
            {list.map((s) => (
              <li key={s.id}><button onClick={() => onSelect(s.id)}>
                <span>{s.nameIt}</span><small>{kindLabel[s.kind]}{s.kind !== "region" && meshesOf([s.id]).size === 0 ? " · non nel modello 3D" : ""}</small>
              </button></li>
            ))}
          </ul>
        )}
        {knee && <KneeSchematic selected={selectedId} injured={injuredStructures} onPick={onSelect} />}
        {selected && detail.data?.structure.id === selectedId && <StructureCard detail={detail.data} in3d={meshesOf([selected.id]).size > 0} deep={deep} onDeep={setDeep} onSelect={onSelect} byId={byId} />}
        {selected && detail.loading && <p className="body-loading" aria-busy="true">Carico la scheda…</p>}
      </section>
    </div>
  );
}

function StructureCard({ detail, in3d, deep, onDeep, onSelect, byId }: { detail: BodyStructureDetail; in3d: boolean; deep: boolean; onDeep: (v: boolean) => void; onSelect: (id: string) => void; byId: Map<string, BodyStructureSummary> }) {
  const s = detail.structure;
  const links = (ids: string[] | undefined) => (ids ?? []).filter((id) => byId.has(id)).map((id) => <button key={id} className="chip" onClick={() => onSelect(id)}>{byId.get(id)!.nameIt}</button>);
  return (
    <article className="structure-card" aria-labelledby="structure-title">
      <header>
        <p className="eyebrow">{kindLabel[s.kind]}{in3d ? "" : " · non presente nel modello 3D"}</p>
        <h2 id="structure-title">{s.nameIt}</h2>
        <p className="structure-card__en">{s.nameEn}{s.latin ? ` · ${s.latin}` : ""}{s.synonyms?.length ? ` · ${s.synonyms.join(", ")}` : ""}</p>
      </header>
      <p>{s.summary}</p>
      {s.caution && <p className="callout">{s.caution}</p>}
      <dl className="facts">
        {s.origin && <><dt>Origine</dt><dd>{s.origin}</dd></>}
        {s.insertion && <><dt>Inserzione</dt><dd>{s.insertion}</dd></>}
        {s.actions?.length ? <><dt>Azioni</dt><dd><ul>{s.actions.map((a) => <li key={a}>{a}</li>)}</ul></dd></> : null}
      </dl>
      <div className="seg seg--small" role="radiogroup" aria-label="Livello di consultazione">
        <button role="radio" aria-checked={!deep} onClick={() => onDeep(false)}>Essenziale</button>
        <button role="radio" aria-checked={deep} onClick={() => onDeep(true)}>Approfondisci</button>
      </div>
      {deep && (
        <dl className="facts">
          {s.innervation && <><dt>Innervazione</dt><dd>{s.innervation}</dd></>}
          {s.synergists?.length ? <><dt>Sinergici</dt><dd>{links(s.synergists)}</dd></> : null}
          {s.antagonists?.length ? <><dt>Antagonisti</dt><dd>{links(s.antagonists)}</dd></> : null}
          {s.joints?.length ? <><dt>Articolazioni</dt><dd>{links(s.joints)}</dd></> : null}
          {s.stability && <><dt>Stabilità e controllo</dt><dd>{s.stability}</dd></>}
          {s.sport && <><dt>Nello sport</dt><dd>{s.sport}</dd></>}
          {s.deep && <><dt>Approfondimento</dt><dd>{s.deep}</dd></>}
          <dt>Fonti</dt><dd>{(s.sources ?? []).join(", ")} · <a href={worldHref("body", "anatomia", { fonti: "1" })}>elenco fonti</a></dd>
        </dl>
      )}
      {detail.injuries.length > 0 && (
        <section className="structure-card__health" aria-label="Collegamenti personali">
          <h3>Nel tuo archivio</h3>
          <ul>{detail.injuries.map((i) => <li key={i.id}><a href={worldHref("body", `recupero/${i.id}`)}>{i.title}</a></li>)}</ul>
        </section>
      )}
      <section aria-label="Esercizi collegati">
        <h3>Esercizi ({detail.exercises.length})</h3>
        {detail.exercises.length === 0 ? <p className="body-note">Nessun esercizio del catalogo elenca questa struttura: è una lacuna dichiarata, non un errore.</p> : (
          <ul className="exercise-links">
            {detail.exercises.slice(0, 24).map((e) => (
              <li key={e.id}><a href={worldHref("body", `esercizi/${e.id}`)}>{e.nameIt}</a> <small>{{ primary: "principale", secondary: "secondario", stabilizer: "stabilizzatore" }[e.role]}{e.via !== s.id ? ` · ${byId.get(e.via)?.nameIt ?? e.via}` : ""}</small></li>
            ))}
          </ul>
        )}
        <a className="more" href={worldHref("body", "esercizi", { struttura: s.id })}>Apri nell’Atlante esercizi →</a>
      </section>
    </article>
  );
}
