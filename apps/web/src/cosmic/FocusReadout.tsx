import type { FocusMission } from "@the-plan/contracts";
import type { FocusLoad } from "./CommandCenter";
import type { Commitment } from "./preview";
import { clock } from "../temporal/dates";
import { MISSION_PRIORITY_LABELS } from "../missions/missionHierarchy";
import { focusSentence, focusStep, mainMissions, openSteps, reasonLabel, savingsLabel, shortReasonLabel, stateLabel, worldsLabel } from "../missions/focusLabels";
import { projectionHref } from "../missions/navigationContext";
import "./focus-home.css";

type View = "today" | "active";
type Props = { view: View; focus: FocusLoad; commitments: Commitment[]; calendarError: boolean };

function commitmentText({ at, title }: Commitment) {
  return <>{at && <time>{clock(at)}</time>}{title}</>;
}

function Commitments({ items, error, limit }: { items: Commitment[]; error: boolean; limit: number }) {
  if (error) return <p className="focus-note">Calendario non disponibile</p>;
  if (!items.length) return null;
  return <p className="focus-commitment"><span className="sr-only">Impegni: </span>
    {items.slice(0, limit).map((item) => <span key={item.key}>{commitmentText(item)}</span>)}
    {items.length > limit && <span className="focus-more">e {items.length - limit === 1 ? "un altro impegno" : `altri ${items.length - limit} impegni`}</span>}
  </p>;
}

function Weight({ mission, world }: { mission: FocusMission; world: boolean }) {
  const { lead } = mission;
  const state = stateLabel(lead.status, lead.inProgress);
  const savings = savingsLabel(mission);
  return <>{savings && <span className="focus-savings">{savings} · </span>}<span data-priority={lead.priority} className="focus-priority">{MISSION_PRIORITY_LABELS[lead.priority]}</span>
    {state && <> · {state}</>}{world && <> · {worldsLabel(mission.areaIds)}</>}</>;
}

const others = (count: number) => count === 1 ? "Un’altra da seguire oggi" : `Altre ${count} da seguire oggi`;

/** Il testo dentro la sfera. Su telefono resta solo ciò che si legge in un colpo d'occhio: il perché è nella scheda. */
export function FocusReadout({ view, focus, commitments, calendarError, compact, todayEmpty }: Props & { compact: boolean; todayEmpty: boolean }) {
  const data = focus.data;
  const label = <b className="focus-label">{view === "today" ? "Oggi" : compact ? "Attive" : "Missioni attive"}</b>;
  if (!data) {
    return <>{label}<p>{focus.error ? "Missioni non disponibili" : "Caricamento…"}</p>
      {view === "today" && !compact && <Commitments items={commitments} error={calendarError} limit={2} />}</>;
  }
  const stale = focus.error && <p className="focus-note">Dati non aggiornati</p>;
  if (view === "today") {
    const top = data.top[0];
    const mission = top?.band === "today" ? top : undefined;
    if (!mission) {
      return <>{label}<p>{commitments.length ? "Nessuna missione per oggi" : "Niente in programma"}</p>
        {!compact && <Commitments items={commitments} error={calendarError} limit={3} />}{stale}</>;
    }
    if (compact) {
      return <>{label}<h2 className="focus-title">{mission.title}</h2>
        <p className="focus-reason" data-kind={mission.lead.reason.kind}>{shortReasonLabel(mission.lead.reason, data.today)}</p></>;
    }
    return <>{label}<h2 className="focus-title">{mission.title}</h2>
      <p className="focus-why">{focusSentence(mission, data.today)}</p>
      <p><Weight mission={mission} world /></p>
      {data.counts.mainToday > 1 && <p className="focus-more">{others(data.counts.mainToday - 1)}</p>}
      <Commitments items={commitments} error={calendarError} limit={1} />{stale}</>;
  }
  if (!data.counts.main) return <>{label}<p>Nessuna missione attiva</p>{stale}</>;
  return <>{label}<strong>{data.counts.main}</strong>
    <p>{data.counts.main === 1 ? "principale" : "principali"}{!compact && <span className="focus-more"> · {openSteps(data.counts.openSteps)}</span>}</p>
    {!compact && todayEmpty && <p className="focus-more">Niente in programma oggi</p>}
    {!compact && <ul>{data.top.slice(0, 2).map((mission) => <li key={mission.id}><span>{mission.title}</span>
      <small>{[savingsLabel(mission), focusSentence(mission, data.today)].filter(Boolean).join(" · ")}</small></li>)}</ul>}
    {stale}</>;
}

function MissionLink({ id, children }: { id: string; children: string }) {
  return <a className="focus-card__title" href={projectionHref(id)}>{children}</a>;
}

/** Telefono: la scheda in basso spiega la missione mostrata nella sfera e porta al suo Dossier. */
export function FocusCard({ view, focus, commitments, calendarError }: Props) {
  const data = focus.data;
  if (!data) return null;
  const mission = data.top[0]?.band === "today" ? data.top[0] : undefined;
  if (view === "today") {
    if (!mission && !commitments.length && !calendarError) return null;
    const step = mission && focusStep(mission);
    return <aside className="focus-card" aria-label="Oggi">
      {mission && <>
        <span className="focus-card__note">{step ? mission.lead.isStep ? "Passo da fare" : "Prossimo passo" : "Da fare"}</span>
        <MissionLink id={step && mission.lead.isStep ? step.id : mission.id}>{step?.title ?? mission.title}</MissionLink>
        <span>{reasonLabel(mission.lead.reason, data.today)} · <Weight mission={mission} world /></span>
        {data.counts.mainToday > 1 && <span className="focus-card__note">{others(data.counts.mainToday - 1)}</span>}
      </>}
      <Commitments items={commitments} error={calendarError} limit={mission ? 1 : 3} />
    </aside>;
  }
  if (!data.counts.main) return null;
  return <aside className="focus-card" aria-label={mainMissions(data.counts.main)}>
    <span className="focus-card__note">{openSteps(data.counts.openSteps)}</span>
    {data.top.slice(0, 2).map((item) => <div key={item.id}><MissionLink id={item.id}>{item.title}</MissionLink>
      <span className="focus-card__note">{[savingsLabel(item), focusSentence(item, data.today)].filter(Boolean).join(" · ")}</span></div>)}
  </aside>;
}
