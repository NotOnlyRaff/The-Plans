import { useMemo, useState } from "react";
import type { BodyAnatomy, BodyOverview } from "@the-plan/contracts/world-body";
import { RequestError } from "../../../missions/missionClient";
import { worldHref } from "../../registry";
import { bodySend, formatDate, formatDuration, useBody } from "../api";
import { Body2D } from "../anatomy/Body2D";
import type { MeshState } from "../anatomy/Body3D";
import { manifest } from "../manifest";

/** Sprint 07 · Body Portal: the body is the protagonist (2D map of the last 28 days, no 3D here), then the next actions. */
export function Portal({ navigate }: { navigate: (path: string, params?: Record<string, string | undefined>) => void }) {
  const overview = useBody<BodyOverview>("/overview");
  const map = useBody<{ sets: Record<string, number> }>("/training-map?days=28");
  const anatomy = useBody<BodyAnatomy>("/anatomy");
  const [error, setError] = useState<string | null>(null);
  const states = useMemo(() => {
    const result = new Map<string, MeshState>();
    const byId = new Map((anatomy.data?.structures ?? []).map((s) => [s.id, s]));
    const children = new Map<string, string[]>();
    for (const s of anatomy.data?.structures ?? []) if (s.parentId) children.set(s.parentId, [...(children.get(s.parentId) ?? []), s.id]);
    const walk = (id: string): string[] => [id, ...(children.get(id) ?? []).flatMap(walk)];
    for (const id of Object.keys(map.data?.sets ?? {})) for (const s of walk(id)) for (const m of byId.get(s)?.meshes ?? []) result.set(m, "related");
    return result;
  }, [map.data, anatomy.data]);
  const quickStart = async () => {
    setError(null);
    try {
      const s = await bodySend<{ id: string }>("/sessions", "POST", { title: `Allenamento libero · ${new Date().toLocaleDateString("it-IT")}`, exercises: [] });
      await bodySend(`/sessions/${s.id}/transition`, "POST", { action: "start" });
      navigate(`allenamento/${s.id}`);
    } catch (e) { setError(e instanceof RequestError ? e.message : "Avvio non riuscito."); }
  };
  const o = overview.data;
  const live = o?.sessions.inProgress;
  return (
    <div className="portal">
      <section className="portal__hero">
        <div className="portal__intro">
          <p className="eyebrow">World 01 · Allenamento fisico</p>
          <h1 id="page-title" tabIndex={-1}>THE BODY</h1>
          <p className="portal__tagline">{manifest.tagline}</p>
          <p>Anatomia, esercizi, schede, allenamenti e recupero in un unico mondo, con il corpo al centro.</p>
          {live ? (
            <a className="button primary big" href={worldHref("body", `allenamento/${live.id}`)}>Riprendi «{live.title}» · {formatDuration(live.activeSeconds)}</a>
          ) : (
            <div className="actions">
              <button className="primary" onClick={() => void quickStart()}>Allenamento libero</button>
              <a className="button" href={worldHref("body", "schede/nuovo")}>Nuova scheda</a>
              <a className="button" href={worldHref("body", "anatomia")}>Esplora il corpo</a>
            </div>
          )}
          {error && <p className="body-error" role="alert">{error}</p>}
        </div>
        <figure className="portal__body">
          <div className="portal__figures">
            <Body2D view="front" states={states} onPick={(id) => { const owner = anatomy.data?.structures.filter((s) => s.meshes.includes(id)).sort((a, b) => a.meshes.length - b.meshes.length)[0]; navigate("anatomia", { s: owner?.id }); }} onHover={() => undefined} label="Corpo, vista anteriore: muscoli allenati negli ultimi 28 giorni" />
            <Body2D view="back" states={states} onPick={(id) => { const owner = anatomy.data?.structures.filter((s) => s.meshes.includes(id)).sort((a, b) => a.meshes.length - b.meshes.length)[0]; navigate("anatomia", { s: owner?.id }); }} onHover={() => undefined} label="Corpo, vista posteriore: muscoli allenati negli ultimi 28 giorni" />
          </div>
          <figcaption>{Object.keys(map.data?.sets ?? {}).length ? "In blu i muscoli principali allenati negli ultimi 28 giorni (serie reali)." : "Nessuna serie negli ultimi 28 giorni: il corpo si colorerà con i tuoi allenamenti."}</figcaption>
        </figure>
      </section>
      <section className="portal__grid">
        <article className="tile">
          <h2>Prossime sessioni</h2>
          {o?.nextSessions.length ? <ul>{o.nextSessions.map((s) => <li key={s.id}><a href={worldHref("body", `allenamento/${s.id}`)}>{s.title}</a> <small>{s.plannedFor ? formatDate(s.plannedFor) : "senza data"}</small></li>)}</ul> : <p className="body-note">Niente in programma. Pianifica da una scheda.</p>}
          <a className="more" href={worldHref("body", "schede")}>Schede →</a>
        </article>
        <article className="tile">
          <h2>Ultime settimane</h2>
          <p><strong>{o?.sessions.completed ?? "—"}</strong> allenamenti completati in totale</p>
          <p>{o?.weeks.reduce((n, w) => n + w.sets, 0) ?? "—"} serie di lavoro nelle ultime 8 settimane</p>
          <a className="more" href={worldHref("body", "storico")}>Storico →</a>
        </article>
        <article className="tile">
          <h2>Recupero</h2>
          <p>{o ? `${o.activeInjuries} episodi attivi · ${o.activeRestrictions} restrizioni in vigore` : "—"}</p>
          <p className="body-note">Dati sanitari locali, visibili solo a te.</p>
          <a className="more" href={worldHref("body", "recupero")}>Infortuni e recupero →</a>
        </article>
        <article className="tile">
          <h2>Atlante</h2>
          <p>{anatomy.data ? `${anatomy.data.structures.length} strutture anatomiche, ${anatomy.data.movements.length} movimenti` : "—"}</p>
          <a className="more" href={worldHref("body", "esercizi")}>Esercizi →</a> <a className="more" href={worldHref("body", "esercizi", { vista: "copertura" })}>Copertura →</a>
        </article>
      </section>
    </div>
  );
}
