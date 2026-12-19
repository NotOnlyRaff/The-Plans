import { useState } from "react";
import type { SavingsMission, SavingsOverview } from "@the-plan/contracts/savings";
import { draftWorld, missionWorldHref } from "../../../jarvis/missionDraft";
import { MISSION_STATUS_LABELS } from "../../../missions/missionHierarchy";
import { useMissionData } from "../../../missions/missionClient";
import { projectionHref } from "../../../missions/navigationContext";
import { SavingsBar, SavingsGoal } from "../../../savings/SavingsGoal";
import { euro } from "../../../savings/format";
import { href } from "../config";
import { Drawer } from "./ui";

/** Sprint 09.5.B · le missioni di risparmio di tutti i mondi. Il totale accantonato è lo stesso numero del Centro Economico. */
export function Savings() {
  const { data, error } = useMissionData<SavingsOverview>("/savings");
  const [openId, setOpenId] = useState<string>();
  if (!data) return error ? <p role="alert">{error}</p> : <p className="bc-note" role="status">Caricamento dei risparmi…</p>;
  const open = data.items.find((item) => item.positionId === openId);
  const others = data.unlinked.reduce((sum, item) => sum + item.savedCents, 0);
  return <>
    {error && <p role="alert">{error}</p>}
    <section className="bc-panel" aria-label="Totale messo da parte">
      <div className="bc-heading"><div><small>Messi da parte nelle missioni</small><h2>{euro(data.savedCents)}</h2></div>
        <p className="bc-note">{data.earmarkedCents === null ? "Nel Centro Economico un risparmio non ha ancora un valore."
          : data.unlinked.length ? `Accantonato in totale ${euro(data.earmarkedCents)}, di cui ${euro(others)} senza missione.` : "È tutto l’accantonato registrato nel Centro Economico."}</p></div>
      <p className="bc-note">Sono soldi già tuoi e tenuti da parte: non entrano nelle entrate né nelle uscite di lavoro.</p>
    </section>
    {data.items.length ? <ul className="bc-grid bc-savings">{data.items.map((item) => <li key={item.positionId}><Card item={item} onOpen={() => setOpenId(item.positionId)} /></li>)}</ul>
      : <div className="bc-empty"><h2>Nessuna missione di risparmio</h2><p>Apri una missione di qualsiasi mondo e scegli «Aggiungi una cifra obiettivo».</p>
        <a className="bc-btn bc-btn--gold" href={href("missioni")}>Vai alle missioni</a></div>}
    {data.unlinked.length > 0 && <section className="bc-panel"><h2>Risparmi senza missione</h2>
      <ul className="bc-entries">{data.unlinked.map((item) => <li key={item.positionId}><span>{item.title}</span><p className="bc-note">{euro(item.savedCents)}{item.targetCents !== null && ` di ${euro(item.targetCents)}`}</p></li>)}</ul>
      <p className="bc-note">Puoi collegarli da una missione con «Aggiungi una cifra obiettivo».</p></section>}
    {open && <Drawer title={open.mission!.title} onClose={() => setOpenId(undefined)}>
      <SavingsGoal taskId={open.mission!.id} status={open.mission!.status} />
      <a className="bc-link" href={hrefOf(open)}>{open.reached ? "Apri la missione per completarla" : "Apri la missione"}</a></Drawer>}
  </>;
}

const hrefOf = (item: SavingsMission) => missionWorldHref(draftWorld(item.mission!.areaId), item.mission!.id) ?? projectionHref(item.mission!.id);

function Card({ item, onOpen }: { item: SavingsMission; onOpen: () => void }) {
  const mission = item.mission!;
  const world = draftWorld(mission.areaId);
  return <article className="bc-panel sav-card">
    <small>{world?.worldTitle ?? world?.title ?? "Senza mondo"}{mission.status !== "TODO" && ` · ${MISSION_STATUS_LABELS[mission.status]}`}</small>
    <h2><a className="bc-title" href={hrefOf(item)}>{mission.title}</a></h2>
    <div className="sav-card__goal" data-reached={item.reached || undefined}><SavingsBar savings={item} /></div>
    {item.reached && <p className="bc-note">Obiettivo raggiunto: puoi completare la missione quando vuoi.</p>}
    <div className="bc-actions"><button type="button" className="bc-btn bc-btn--small" aria-label={`Versamenti e storico di ${mission.title}`} onClick={onOpen}>Versamenti e storico</button></div>
  </article>;
}
