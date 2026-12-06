import { useCallback, useEffect, useState } from "react";
import type { AiMode } from "@the-plan/contracts";
import type { BriefingSynthesis, DailyBriefing, Situation, WeeklySummary } from "@the-plan/contracts/agent";
import { aiRequest } from "./aiClient";
import { AgentExperience } from "./AgentExperience";
import { useMissingPermissions } from "./permissionsClient";

const errorText = (error: unknown) => error instanceof Error ? error.message : "Operazione non riuscita.";
const time = (value: string | null) => value ? new Date(value).toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Rome" }) : null;
const day = (value: string | null) => value ? new Date(`${value}T12:00:00Z`).toLocaleDateString("it-IT", { day: "numeric", month: "short" }) : null;
const minutes = (value: number) => value >= 60 ? `${Math.floor(value / 60)} h ${value % 60 ? `${value % 60} min` : ""}`.trim() : `${value} min`;
const severity = { info: "Informazione", attention: "Da guardare", warning: "Attenzione" } as const;

/**
 * Sprint 05.8 · Briefing, riepilogo e suggerimenti di JARVIS: calcoli locali e deterministici, zero chiamate AI.
 * Ogni elemento apre il record originale; nessuna modifica automatica. La sintesi generativa è facoltativa, esplicita,
 * usa la connessione scelta e rispetta permessi e soglie.
 */
export function Briefing({ connectionId, mode, onOpenMission }: { connectionId: string | null; mode: AiMode; onOpenMission: (taskId: string) => void }) {
  const [view, setView] = useState<"today" | "week" | "suggestions">("today");
  const [briefing, setBriefing] = useState<DailyBriefing>();
  const [summary, setSummary] = useState<WeeklySummary>();
  const [situations, setSituations] = useState<Situation[]>();
  const [synthesis, setSynthesis] = useState<BriefingSynthesis>();
  const [error, setError] = useState<string>();
  const [message, setMessage] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [proposalKey, setProposalKey] = useState(0);
  const share = useMissingPermissions(["read.missions", "share.missions", "read.calendar", "share.calendar"], connectionId);

  const load = useCallback(async (which: typeof view) => {
    try {
      if (which === "today") setBriefing(await aiRequest<DailyBriefing>("/ai/briefing"));
      else if (which === "week") setSummary(await aiRequest<WeeklySummary>("/ai/summary/weekly"));
      else setSituations(await aiRequest<Situation[]>("/ai/situations"));
      setError(undefined);
    } catch (reason) { setError(errorText(reason)); }
  }, []);
  useEffect(() => {
    const timer = setTimeout(() => void load(view), 0);
    return () => clearTimeout(timer);
  }, [view, load]);

  async function act(action: () => Promise<void>) {
    setBusy(true); setError(undefined); setMessage(undefined);
    try { await action(); } catch (reason) { setError(errorText(reason)); } finally { setBusy(false); }
  }
  const dismiss = (key: string) => act(async () => { await aiRequest(`/ai/suggestions/${encodeURIComponent(key)}/dismiss`, { method: "POST", body: "{}" }); setMessage("Suggerimento ignorato: non verrà riproposto finché i fatti non cambiano."); await load("suggestions"); });
  const snooze = (key: string) => act(async () => {
    const until = new Date(Date.now() + 24 * 3600_000).toISOString();
    await aiRequest(`/ai/suggestions/${encodeURIComponent(key)}/snooze`, { method: "POST", body: JSON.stringify({ until }) });
    setMessage("Suggerimento sospeso fino a domani."); await load("suggestions");
  });
  const propose = (key: string) => act(async () => {
    const result = await aiRequest<{ proposal: unknown; message?: string }>(`/ai/suggestions/${encodeURIComponent(key)}/propose`, { method: "POST", body: "{}" });
    setMessage(result.proposal ? "Proposta di pianificazione pronta qui sotto: nulla è stato modificato, serve la tua conferma." : result.message ?? "Nessuna proposta possibile.");
    setProposalKey((current) => current + 1);
  });
  const synthesize = () => act(async () => {
    if (!connectionId) throw new Error("Scegli una connessione nella Chat.");
    setSynthesis(await aiRequest<BriefingSynthesis>("/ai/briefing/synthesis", { method: "POST", body: JSON.stringify({ connectionId, mode }) }));
  });

  const open = (taskId: string | null) => taskId && onOpenMission(taskId);
  const calendar = () => window.location.assign("#/calendar");

  return (
    <div className="jv-ai__panel jv-brief">
      <p className="jv-ai__detail">Calcoli locali sui tuoi dati, senza AI e senza processi in background. Nessuna modifica automatica: ogni proposta va confermata.</p>
      <div className="jv-ai__modes" role="group" aria-label="Vista">
        {([["today", "Oggi"], ["week", "Settimana"], ["suggestions", "Suggerimenti"]] as const).map(([id, label]) => (
          <button key={id} type="button" aria-pressed={view === id} onClick={() => setView(id)}>{label}</button>
        ))}
      </div>
      {error && <p role="alert" className="jv-ai__alert">{error}</p>}
      {message && <p role="status" className="jv-ai__detail">{message}</p>}

      {view === "today" && briefing && <>
        <section className="jv-ai__box" aria-label="Oggi">
          <h3>{new Date(`${briefing.date}T12:00:00Z`).toLocaleDateString("it-IT", { weekday: "long", day: "numeric", month: "long" })}</h3>
          <p className="jv-ai__detail">
            Occupato: {minutes(briefing.occupiedMinutes)} · {briefing.availableMinutes === null ? "nessuna disponibilità dichiarata: il resto della giornata non è considerato libero" : `libero nelle fasce dichiarate: ${minutes(briefing.availableMinutes)}`}
          </p>
          <BriefList title="Sessioni pianificate" empty="Nessuna sessione pianificata."
            items={briefing.sessions.map((session) => ({ key: session.id, text: `${time(session.startsAt) ?? "in giornata"}${session.endsAt ? `–${time(session.endsAt)}` : ""} · ${session.title}`, onOpen: session.taskId ? () => open(session.taskId) : calendar }))} />
          <BriefList title="Impegni" empty="Nessun impegno in calendario."
            items={briefing.events.map((event) => ({ key: event.id, text: `${event.allDay ? "Tutto il giorno" : `${time(event.startsAt)}–${time(event.endsAt)}`} · ${event.title}${event.occupancy === "REST" ? " · riposo protetto" : event.occupancy === "INFO" ? " · informativo" : ""}`, onOpen: calendar }))} />
          <BriefList title="Scadenze vicine" empty="Nessuna scadenza vicina."
            items={briefing.deadlines.map((item) => ({ key: item.taskId, text: `${day(item.dueOn) ?? time(item.dueAt)} · ${item.title}`, onOpen: () => open(item.taskId) }))} />
          <BriefList title="Scadenze passate" empty="Nessuna."
            items={briefing.overdue.map((item) => ({ key: item.taskId, text: `${day(item.dueOn) ?? time(item.dueAt)} · ${item.title}`, onOpen: () => open(item.taskId) }))} />
          <BriefList title="Frequenze della settimana" empty="Nessuna frequenza attiva."
            items={briefing.frequencies.map((item) => ({ key: item.taskId, text: `${item.title}: ${item.completed} completate, ${item.planned} pianificate su ${item.required}`, onOpen: () => open(item.taskId) }))} />
          {briefing.conflicts.length > 0 && <p className="jv-ai__warning">{briefing.conflicts.length} sovrapposizioni in calendario. <button type="button" className="jv-ai__link" onClick={calendar}>Apri il calendario</button></p>}
          {briefing.limitations.map((limit) => <p key={limit} className="jv-ai__detail">Limite: {limit}</p>)}
        </section>
        <section className="jv-ai__box" aria-label="Sintesi facoltativa">
          <h3>Sintesi di JARVIS <small>· facoltativa, usa la connessione attiva</small></h3>
          <p className="jv-ai__detail">Il briefing qui sopra non usa l'AI. La sintesi invia questi fatti al modello solo quando la chiedi, rispettando autorizzazioni e soglie; resta salvata finché i fatti non cambiano.</p>
          {share?.missing.length ? <p className="jv-ai__warning">Non disponibile: per inviare il briefing serve la condivisione di missioni e calendario con questa connessione (Autorizzazioni).</p> : null}
          <button type="button" onClick={() => void synthesize()} disabled={busy || !connectionId || Boolean(share?.missing.length)}>Chiedi una sintesi</button>
          {synthesis && <div className="jv-ai__message" data-role="assistant"><p className="jv-ai__who">JARVIS <small>· {synthesis.model}{synthesis.cached ? " · già calcolata, nessuna nuova richiesta" : ""}</small></p><p className="jv-ai__text">{synthesis.text}</p></div>}
        </section>
      </>}

      {view === "week" && summary && (
        <section className="jv-ai__box" aria-label="Riepilogo settimanale">
          <h3>Settimana dal {day(summary.weekStart)} al {day(summary.weekEnd)}</h3>
          <p className="jv-ai__detail">Missioni completate: {summary.completed.length} · ancora attive: {summary.activeCount} · nuove: {summary.createdCount}</p>
          <p className="jv-ai__detail">Sessioni: {summary.sessions.completed} completate, {summary.sessions.planned} pianificate, {summary.sessions.cancelled} annullate · sovrapposizioni: {summary.conflicts}</p>
          <BriefList title="Completate" empty="Nessuna missione completata in questa settimana."
            items={summary.completed.map((item) => ({ key: item.taskId, text: item.title, onOpen: () => open(item.taskId) }))} />
          <BriefList title="Tempo pianificato per area (non è tempo effettivo)" empty="Nessuna sessione con orario."
            items={Object.entries(summary.plannedMinutesByArea).map(([area, value]) => ({ key: area, text: `${area === "senza-area" ? "Senza area" : area}: ${minutes(value)}` }))} />
          <p className="jv-ai__detail">Tempo effettivo registrato: {summary.recordedActualMinutes === null ? "non registrato nelle missioni" : minutes(summary.recordedActualMinutes)}</p>
          <BriefList title="Frequenze" empty="Nessuna frequenza." items={summary.frequencies.map((item) => ({ key: item.taskId, text: `${item.title}: ${item.completed}/${item.required}`, onOpen: () => open(item.taskId) }))} />
          {summary.limitations.map((limit) => <p key={limit} className="jv-ai__detail">Limite: {limit}</p>)}
        </section>
      )}

      {view === "suggestions" && situations && (
        <section className="jv-ai__box" aria-label="Suggerimenti">
          <h3>Situazioni rilevate</h3>
          {!situations.length && <p className="jv-ai__detail">Niente da segnalare.</p>}
          <ul className="jv-brief__situations">
            {situations.map((situation) => {
              const task = situation.refs.find((ref) => ref.kind === "task");
              return (
                <li key={situation.key} data-severity={situation.severity}>
                  <strong>{situation.title}</strong> <small>· {severity[situation.severity]}</small>
                  <ul>{situation.facts.map((fact) => <li key={fact}>{fact}</li>)}</ul>
                  <div className="jv-ai__actions">
                    {task && <button type="button" onClick={() => onOpenMission(task.id)}>Apri {task.title ?? "missione"} ↗</button>}
                    {situation.suggestion?.action === "open-calendar" && <button type="button" onClick={calendar}>Apri il calendario</button>}
                    {situation.suggestion?.action === "planning-proposal" && <button type="button" disabled={busy} onClick={() => void propose(situation.key)}>{situation.suggestion.label}</button>}
                    <button type="button" disabled={busy} onClick={() => void snooze(situation.key)}>Sospendi fino a domani</button>
                    <button type="button" disabled={busy} onClick={() => void dismiss(situation.key)}>Ignora</button>
                  </div>
                </li>
              );
            })}
          </ul>
          <AgentExperience conversationId={null} events={[]} refreshKey={proposalKey} onOpenMission={onOpenMission} />
        </section>
      )}
    </div>
  );
}

function BriefList({ title, empty, items }: { title: string; empty: string; items: { key: string; text: string; onOpen?: () => void }[] }) {
  return (
    <div className="jv-brief__list">
      <h4>{title}</h4>
      {!items.length ? <p className="jv-ai__detail">{empty}</p> : (
        <ul>{items.map((item) => <li key={item.key}>{item.onOpen ? <button type="button" className="jv-ai__link" onClick={item.onOpen}>{item.text} ↗</button> : item.text}</li>)}</ul>
      )}
    </div>
  );
}
