import { useMemo, useState } from "react";
import type { BodyAnatomy, BodyInjury, BodyInjuryEvent, BodyInjurySummary, BodyJournalEntry, BodyJourney, BodyMeasurement, BodyRecoveryPhase } from "@the-plan/contracts/world-body";
import { RequestError } from "../../../missions/missionClient";
import { worldHref } from "../../registry";
import { KneeSchematic, kneeSchematicIds } from "../anatomy/KneeSchematic";
import { bodySend, bodyUpload, fileUrl, formatDate, sideLabel, useBody } from "../api";
import { MissionLink } from "../missions";
import { chartWidth, LineChart, num } from "./charts";
import { StructurePicker } from "./StructurePicker";

const statusText = { active: "Attivo", recovering: "In recupero", resolved: "Risolto", chronic: "Cronico", unknown: "Non noto" } as const;
const eventText: Record<BodyInjuryEvent["kind"], string> = { onset: "Esordio", diagnosis: "Diagnosi", procedure: "Intervento", revision: "Revisione", visit: "Visita", imaging: "Esame strumentale", therapy: "Terapia", milestone: "Traguardo", setback: "Ricaduta", note: "Nota" };
const measureText: Record<BodyMeasurement["kind"], string> = { rom: "Ampiezza di movimento", circumference: "Circonferenza", strength: "Forza", pain: "Dolore", hop: "Test di salto", balance: "Equilibrio", bodyweight: "Peso corporeo", other: "Altro" };

/** Closed episodes stay in the archive, but nobody needs a new mission for them. */
const isOpen = (injury: { status: BodyInjurySummary["status"]; archived: boolean }) => !injury.archived && injury.status !== "resolved";

function Safeguard() {
  return <p className="body-note" role="note">Qui documenti ciò che ti hanno indicato i professionisti. THE PLAN non fa diagnosi, non prescrive terapie e non decide il ritorno allo sport; i dati restano nel tuo database locale.</p>;
}

type Nav = (path: string, params?: Record<string, string | undefined>) => void;

const views = [["archivio", "Episodi"], ["diario", "Diario"], ["misure", "Misure"], ["biblioteca", "Biblioteca clinica"]] as const;

/** Sprint 07 / 07.15 · Recupero: episodes with their timeline and recovery path, journal, measurements and clinical library. */
export function Recovery({ id, query, navigate }: { id: string | null; query: URLSearchParams; navigate: Nav }) {
  if (id) return <InjuryDetail id={id} navigate={navigate} />;
  const view = query.get("vista") ?? "archivio";
  return (
    <div className="recovery">
      <header className="body-head"><h1 id="page-title" tabIndex={-1}>Recupero</h1></header>
      <nav className="tabs" aria-label="Viste di Recupero">
        {views.map(([key, label]) => <a key={key} href={worldHref("body", "recupero", key === "archivio" ? undefined : { vista: key })} aria-current={view === key ? "page" : undefined}>{label}</a>)}
      </nav>
      {view === "archivio" && <Archive navigate={navigate} />}
      {view === "diario" && <Journal injuryId={null} />}
      {view === "misure" && <Measurements injuryId={null} />}
      {view === "biblioteca" && <Library navigate={navigate} />}
      <Safeguard />
    </div>
  );
}

function Archive({ navigate }: { navigate: Nav }) {
  const [archived, setArchived] = useState(false);
  const list = useBody<{ items: BodyInjurySummary[] }>(`/injuries?archived=${archived}`);
  const [creating, setCreating] = useState(false);
  const open = (list.data?.items ?? []).filter(isOpen);
  const closed = (list.data?.items ?? []).filter((i) => !isOpen(i));
  const row = (i: BodyInjurySummary) => (
    <li key={i.id}>
      <a href={worldHref("body", `recupero/${i.id}`)}><strong>{i.title}</strong><span><em className={`state state--${i.status}`}>{statusText[i.status]}</em>{[i.side === "unknown" || i.side === "none" ? null : `lato ${sideLabel[i.side]!.toLowerCase()}`, i.onsetOn ? `esordio ${formatDate(i.onsetOn, i.onsetPrecision)}` : null, i.events === 1 ? "1 evento" : `${i.events} eventi`, i.archived ? "archiviato" : null].filter(Boolean).join(" · ")}</span></a>
      {isOpen(i) && <MissionLink quiet title={`Fisioterapia: ${i.title}`}>+ Crea Missione fisioterapia / recupero</MissionLink>}
    </li>
  );
  return (
    <>
      <div className="section-head">
        <h2>Episodi aperti{open.length > 0 && <b>{open.length}</b>}</h2>
        <div className="actions"><label className="check"><input type="checkbox" checked={archived} onChange={(e) => setArchived(e.target.checked)} /> Mostra archiviati</label><button className="primary" aria-expanded={creating} onClick={() => setCreating(!creating)}>{creating ? "Chiudi" : "+ Nuovo episodio"}</button></div>
      </div>
      {creating && <InjuryForm onSaved={(newId) => navigate(`recupero/${newId}`)} />}
      {list.error && <p className="body-error" role="alert">{list.error}</p>}
      {list.data && open.length === 0 && <p className="empty">Nessun episodio aperto. Ogni infortunio, anche ripetuto, è una scheda con la propria cronologia.</p>}
      <ul className="rows">{open.map(row)}</ul>
      {closed.length > 0 && <><h2>Conclusi<b>{closed.length}</b></h2><ul className="rows">{closed.map(row)}</ul></>}
    </>
  );
}

function PartialDate({ label, value, precision, onChange }: { label: string; value: string; precision: string; onChange: (value: string, precision: string) => void }) {
  return (
    <div className="row">
      <label>{label} — precisione<select value={precision} onChange={(e) => onChange(e.target.value === "unknown" ? "" : value, e.target.value)}>
        <option value="day">Giorno</option><option value="month">Mese</option><option value="year">Anno</option><option value="unknown">Non nota</option>
      </select></label>
      {precision !== "unknown" && <label>Data<input type={precision === "day" ? "date" : precision === "month" ? "month" : "number"} min={precision === "year" ? 1900 : undefined} max={precision === "year" ? 2100 : undefined}
        value={precision === "day" ? value : precision === "month" ? value.slice(0, 7) : value.slice(0, 4)}
        onChange={(e) => onChange(precision === "day" ? e.target.value : precision === "month" ? `${e.target.value}-01` : `${e.target.value}-01-01`, precision)} /></label>}
    </div>
  );
}

function InjuryForm({ initial, onSaved }: { initial?: BodyInjury; onSaved: (id: string) => void }) {
  const [form, setForm] = useState({ title: initial?.title ?? "", side: initial?.side ?? "unknown", status: initial?.status ?? "unknown", onsetOn: initial?.onsetOn ?? "", onsetPrecision: initial?.onsetPrecision ?? "unknown", notes: initial?.notes ?? "", structures: initial?.structures ?? [] as string[] });
  const [error, setError] = useState<string | null>(null);
  const save = async () => {
    setError(null);
    const body = { ...form, onsetOn: form.onsetOn || null, ...(initial ? { version: initial.version } : {}) };
    try {
      if (initial) { await bodySend(`/injuries/${initial.id}`, "PUT", body); onSaved(initial.id); }
      else onSaved((await bodySend<{ id: string }>("/injuries", "POST", body)).id);
    } catch (e) { setError(e instanceof RequestError ? e.message : "Salvataggio non riuscito."); }
  };
  return (
    <form className="body-form" onSubmit={(e) => { e.preventDefault(); void save(); }}>
      <label>Titolo<input required maxLength={160} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="es. Distorsione caviglia destra 2019" /></label>
      <div className="row">
        <label>Lato<select value={form.side} onChange={(e) => setForm({ ...form, side: e.target.value as typeof form.side })}>{Object.entries(sideLabel).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
        <label>Stato<select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value as typeof form.status })}>{Object.entries(statusText).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
      </div>
      <PartialDate label="Esordio" value={form.onsetOn} precision={form.onsetPrecision} onChange={(v, p) => setForm({ ...form, onsetOn: v, onsetPrecision: p as typeof form.onsetPrecision })} />
      <StructurePicker value={form.structures} onChange={(structures) => setForm({ ...form, structures })} />
      <label>Note<textarea value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} rows={3} /></label>
      {error && <p className="body-error" role="alert">{error}</p>}
      <button className="primary" disabled={!form.title.trim()}>Salva</button>
    </form>
  );
}

function InjuryDetail({ id, navigate }: { id: string; navigate: Nav }) {
  const injury = useBody<BodyInjury>(`/injuries/${id}`);
  const anatomy = useBody<BodyAnatomy>("/anatomy");
  const names = useMemo(() => new Map((anatomy.data?.structures ?? []).map((s) => [s.id, s.nameIt])), [anatomy.data]);
  const [editing, setEditing] = useState(false);
  const [eventForm, setEventForm] = useState<{ supersedes: BodyInjuryEvent | null } | null>(null);
  const [journeyForm, setJourneyForm] = useState(false);
  if (injury.error) return <p className="body-error" role="alert">{injury.error}</p>;
  const i = injury.data;
  if (!i) return <p className="body-loading" aria-busy="true">Carico l’episodio…</p>;
  const knee = i.structures.some((s) => s === "knee" || s === "knee-joint" || (kneeSchematicIds as readonly string[]).includes(s));
  return (
    <div className="recovery">
      <header className="body-head">
        <div>
          <a className="back" href={worldHref("body", "recupero")}>← Recupero</a>
          <h1 id="page-title" tabIndex={-1}>{i.title}</h1>
          <p className="body-note"><em className={`state state--${i.status}`}>{statusText[i.status]}</em>lato {sideLabel[i.side]?.toLowerCase()} · esordio: {formatDate(i.onsetOn, i.onsetPrecision).toLowerCase()}</p>
        </div>
        <div className="actions">
          {isOpen(i) && <MissionLink primary title={`Fisioterapia: ${i.title}`}>+ Crea Missione fisioterapia / recupero</MissionLink>}
          <button onClick={() => setEditing(!editing)}>{editing ? "Chiudi" : "Modifica"}</button>
        </div>
      </header>
      {editing && <InjuryForm initial={i} onSaved={() => setEditing(false)} />}
      {i.notes && <p className="lead">{i.notes}</p>}
      <div className={knee ? "involved" : undefined}>
        <div>
          {i.structures.length > 0 && (
            <section aria-label="Strutture coinvolte">
              <h2>Strutture coinvolte</h2>
              <div className="pills">{i.structures.map((s) => <a key={s} className="pill" href={worldHref("body", "", { s, modo: "recupero" })}>{names.get(s) ?? s}</a>)}</div>
              <p><a className="bd-link" href={worldHref("body", "", { modo: "recupero" })}>Vedi sul Corpo 3D ↗</a></p>
            </section>
          )}
          <section aria-label="Cronologia">
            <div className="section-head"><h2>Cronologia</h2><button onClick={() => setEventForm({ supersedes: null })}>Aggiungi evento</button></div>
            <p className="body-note">Gli eventi non si sovrascrivono: una correzione crea una nuova versione e la precedente resta visibile.</p>
            {eventForm && <EventForm injuryId={id} supersedes={eventForm.supersedes} onDone={() => setEventForm(null)} />}
            <ol className="timeline">
              {i.timeline.map((e) => (
                <li key={e.id} className={e.supersededBy ? "is-superseded" : undefined}>
                  <span className="timeline__date">{formatDate(e.occurredOn, e.precision)}</span>
                  <div>
                    <strong>{eventText[e.kind]} · {e.title}</strong>{e.side !== "unknown" && e.side !== "none" ? ` · ${sideLabel[e.side]?.toLowerCase()}` : ""}
                    {e.supersededBy && <em> (corretto)</em>}{e.supersedes && <em> (correzione)</em>}
                    {e.professional && <p className="body-note">{e.professional}</p>}
                    {e.details && <p>{e.details}</p>}
                    {e.files.length > 0 && <ul className="files">{e.files.map((f) => <li key={f.id}><a href={fileUrl(f.url)} target="_blank" rel="noreferrer">{f.title}</a> <small>{f.mime === "application/pdf" ? "PDF" : "immagine"}</small></li>)}</ul>}
                    {!e.supersededBy && <span className="actions">
                      <button className="link" onClick={() => setEventForm({ supersedes: e })}>Correggi</button>
                      <label className="link upload-inline">Allega documento<input type="file" accept="application/pdf,image/png,image/jpeg" onChange={(ev) => { const f = ev.target.files?.[0]; if (f) void bodyUpload("injury_event", e.id, f, { title: f.name }); }} /></label>
                    </span>}
                  </div>
                </li>
              ))}
            </ol>
          </section>
        </div>
        {knee && <KneeSchematic selected={null} injured={new Set(i.structures)} onPick={(s) => navigate("", { s, modo: "recupero" })} />}
      </div>

      <section aria-label="Percorsi di recupero">
        <div className="section-head"><h2>Percorso di recupero</h2><button onClick={() => setJourneyForm(!journeyForm)}>Nuovo percorso</button></div>
        {journeyForm && <JourneyForm injuryId={id} onDone={() => setJourneyForm(false)} />}
        {i.journeys.length === 0 && <p className="empty">Nessun percorso. Trascrivi fasi, obiettivi, criteri e restrizioni così come indicati dal tuo professionista.</p>}
        {i.journeys.map((j) => <Journey key={j.id} journey={j} names={names} />)}
      </section>

      <section aria-label="Misure"><h2>Misure</h2><Measurements injuryId={id} /></section>
      <section aria-label="Diario"><h2>Diario</h2><Journal injuryId={id} /></section>
      <Safeguard />
    </div>
  );
}

function EventForm({ injuryId, supersedes, onDone }: { injuryId: string; supersedes: BodyInjuryEvent | null; onDone: () => void }) {
  const [form, setForm] = useState({ kind: supersedes?.kind ?? "visit", title: supersedes?.title ?? "", occurredOn: supersedes?.occurredOn ?? "", precision: supersedes?.precision ?? "day", side: supersedes?.side ?? "unknown", details: supersedes?.details ?? "", professional: supersedes?.professional ?? "" });
  const [error, setError] = useState<string | null>(null);
  const save = async () => {
    try { await bodySend(`/injuries/${injuryId}/events`, "POST", { ...form, occurredOn: form.occurredOn || null, ...(supersedes ? { supersedes: supersedes.id } : {}) }); onDone(); }
    catch (e) { setError(e instanceof RequestError ? e.message : "Salvataggio non riuscito."); }
  };
  return (
    <form className="body-form" onSubmit={(e) => { e.preventDefault(); void save(); }}>
      {supersedes && <p className="callout">Stai correggendo «{supersedes.title}»: l’evento originale resterà nella cronologia.</p>}
      <div className="row">
        <label>Tipo<select value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value as typeof form.kind })}>{Object.entries(eventText).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
        <label>Lato<select value={form.side} onChange={(e) => setForm({ ...form, side: e.target.value as typeof form.side })}>{Object.entries(sideLabel).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
      </div>
      <label>Titolo<input required maxLength={200} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} /></label>
      <PartialDate label="Data" value={form.occurredOn} precision={form.precision} onChange={(v, p) => setForm({ ...form, occurredOn: v, precision: p as typeof form.precision })} />
      <label>Professionista / struttura<input maxLength={160} value={form.professional} onChange={(e) => setForm({ ...form, professional: e.target.value })} /></label>
      <label>Dettagli<textarea value={form.details} onChange={(e) => setForm({ ...form, details: e.target.value })} rows={3} /></label>
      {error && <p className="body-error" role="alert">{error}</p>}
      <div className="actions"><button type="button" onClick={onDone}>Annulla</button><button className="primary" disabled={!form.title.trim()}>Salva evento</button></div>
    </form>
  );
}

function JourneyForm({ injuryId, onDone }: { injuryId: string; onDone: () => void }) {
  const [title, setTitle] = useState("");
  const [indicatedBy, setIndicatedBy] = useState("");
  const [phases, setPhases] = useState("");
  const save = async () => {
    await bodySend(`/injuries/${injuryId}/journeys`, "POST", { title, indicatedBy, phases: phases.split("\n").map((t) => t.trim()).filter(Boolean).map((t) => ({ title: t })) });
    onDone();
  };
  return (
    <form className="body-form" onSubmit={(e) => { e.preventDefault(); void save(); }}>
      <label>Titolo<input required value={title} onChange={(e) => setTitle(e.target.value)} /></label>
      <label>Indicato da<input value={indicatedBy} onChange={(e) => setIndicatedBy(e.target.value)} placeholder="es. fisioterapista, chirurgo" /></label>
      <label>Fasi (una per riga, come indicate)<textarea value={phases} onChange={(e) => setPhases(e.target.value)} rows={4} /></label>
      <div className="actions"><button type="button" onClick={onDone}>Annulla</button><button className="primary" disabled={!title.trim()}>Crea percorso</button></div>
    </form>
  );
}

function Journey({ journey, names }: { journey: BodyJourney; names: Map<string, string> }) {
  const [restriction, setRestriction] = useState({ description: "", limitText: "", source: "", structureId: "", validTo: "" });
  const setPhase = (p: BodyRecoveryPhase, status: BodyRecoveryPhase["status"]) => bodySend(`/phases/${p.id}`, "PUT", { ...p, status, startedOn: status === "active" && !p.startedOn ? new Date().toISOString().slice(0, 10) : p.startedOn, endedOn: status === "completed" ? new Date().toISOString().slice(0, 10) : p.endedOn });
  return (
    <article className="panel journey">
      <h3>{journey.title} <small>{journey.indicatedBy ? `indicato da ${journey.indicatedBy}` : ""}</small></h3>
      <ol className="phases">
        {journey.phases.map((p) => (
          <li key={p.id} className={`is-${p.status}`}>
            <strong>{p.title}</strong> <small>{{ planned: "da iniziare", active: "in corso", completed: "conclusa" }[p.status]}</small>
            {p.criteria && <p className="body-note">Criteri indicati: {p.criteria}</p>}
            <span className="actions">
              {p.status === "planned" && <button className="link" onClick={() => void setPhase(p, "active")}>Segna come iniziata</button>}
              {p.status === "active" && <button className="link" onClick={() => void setPhase(p, "completed")}>Segna come conclusa</button>}
            </span>
          </li>
        ))}
      </ol>
      <p className="body-note">Le fasi cambiano solo quando lo indichi tu: THE PLAN non valuta i criteri.</p>
      <h4>Restrizioni</h4>
      <ul className="restrictions">
        {journey.restrictions.map((r) => (
          <li key={r.id} className={r.liftedAt ? "is-lifted" : undefined}>{r.description}{r.limitText ? ` · ${r.limitText}` : ""}{r.structureId ? ` · ${names.get(r.structureId) ?? r.structureId}` : ""}{r.source ? ` · ${r.source}` : ""}{r.validTo ? ` · fino al ${formatDate(r.validTo)}` : ""}
            {!r.liftedAt && <> <button className="link" onClick={() => void bodySend(`/restrictions/${r.id}/lift`, "POST")}>Rimuovi</button></>}</li>
        ))}
      </ul>
      <form className="row" onSubmit={(e) => { e.preventDefault(); void bodySend(`/journeys/${journey.id}/restrictions`, "POST", { ...restriction, structureId: restriction.structureId || null, validTo: restriction.validTo || null }).then(() => setRestriction({ description: "", limitText: "", source: "", structureId: "", validTo: "" })); }}>
        <label>Restrizione<input required value={restriction.description} onChange={(e) => setRestriction({ ...restriction, description: e.target.value })} placeholder="es. niente accosciate profonde" /></label>
        <label>Limite<input value={restriction.limitText} onChange={(e) => setRestriction({ ...restriction, limitText: e.target.value })} placeholder="es. 0–90°" /></label>
        <label>Fonte<input value={restriction.source} onChange={(e) => setRestriction({ ...restriction, source: e.target.value })} /></label>
        <label>Fino al<input type="date" value={restriction.validTo} onChange={(e) => setRestriction({ ...restriction, validTo: e.target.value })} /></label>
        <button disabled={!restriction.description.trim()}>Aggiungi</button>
      </form>
    </article>
  );
}

function Measurements({ injuryId }: { injuryId: string | null }) {
  const list = useBody<{ items: BodyMeasurement[] }>(`/measurements${injuryId ? `?injuryId=${injuryId}` : ""}`);
  const [form, setForm] = useState({ measuredOn: new Date().toISOString().slice(0, 10), kind: "rom", label: "", side: "none", value: "", unit: "°", method: "", source: "self", context: "" });
  const [error, setError] = useState<string | null>(null);
  const series = useMemo(() => {
    const map = new Map<string, BodyMeasurement[]>();
    for (const m of list.data?.items ?? []) if (!m.supersededBy) map.set(`${m.label} · ${sideLabel[m.side] ?? m.side} · ${m.unit}`, [...(map.get(`${m.label} · ${sideLabel[m.side] ?? m.side} · ${m.unit}`) ?? []), m]);
    return [...map];
  }, [list.data]);
  const save = async () => {
    setError(null);
    try { await bodySend("/measurements", "POST", { ...form, injuryId, value: form.value === "" ? null : Number(form.value.replace(",", ".")) }); setForm({ ...form, value: "" }); }
    catch (e) { setError(e instanceof RequestError ? e.message : "Misura non salvata."); }
  };
  return (
    <div className="measurements">
      {series.length === 0 && <p className="empty">Nessuna misura. Una misura non registrata resta assente: non viene mai considerata zero.</p>}
      {series.length > 0 && <div className="measurements__series">{series.map(([label, points]) => <Series key={label} label={label} points={points} />)}</div>}
      <form className="body-form" onSubmit={(e) => { e.preventDefault(); void save(); }}>
        <div className="row">
          <label>Data<input type="date" value={form.measuredOn} onChange={(e) => setForm({ ...form, measuredOn: e.target.value })} /></label>
          <label>Tipo<select value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value })}>{Object.entries(measureText).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
          <label>Nome<input required value={form.label} onChange={(e) => setForm({ ...form, label: e.target.value })} placeholder="es. Flessione ginocchio" /></label>
          <label>Lato<select value={form.side} onChange={(e) => setForm({ ...form, side: e.target.value })}>{["none", "left", "right", "bilateral"].map((k) => <option key={k} value={k}>{sideLabel[k]}</option>)}</select></label>
          <label>Valore<input required inputMode="decimal" value={form.value} onChange={(e) => setForm({ ...form, value: e.target.value })} /></label>
          <label>Unità<input required value={form.unit} onChange={(e) => setForm({ ...form, unit: e.target.value })} /></label>
          <label>Metodo<input value={form.method} onChange={(e) => setForm({ ...form, method: e.target.value })} placeholder="es. goniometro" /></label>
          <label>Fonte<select value={form.source} onChange={(e) => setForm({ ...form, source: e.target.value })}><option value="self">Io</option><option value="professional">Professionista</option><option value="device">Dispositivo</option></select></label>
        </div>
        <label>Contesto<input value={form.context} onChange={(e) => setForm({ ...form, context: e.target.value })} placeholder="es. a freddo, dopo seduta" /></label>
        {error && <p className="body-error" role="alert">{error}</p>}
        <button className="primary" disabled={!form.label.trim() || form.value === ""}>Registra misura</button>
      </form>
    </div>
  );
}

function Series({ label, points }: { label: string; points: BodyMeasurement[] }) {
  const last = points.at(-1)!;
  return (
    <figure className="series">
      <figcaption>{label}</figcaption>
      <LineChart dates={points.map((p) => p.measuredOn)} unit={last.unit} width={Math.min(chartWidth(), 640)} height={200}
        label={`${label}: ${points.map((p) => `${formatDate(p.measuredOn)} ${num(p.value)} ${p.unit}`).join(", ")}`}
        series={[{ key: "m", className: "line-chart__measure", values: points.map((p) => p.value),
          title: (i, v) => `${formatDate(points[i]!.measuredOn)} · ${num(v)} ${points[i]!.unit}${points[i]!.method ? ` (${points[i]!.method})` : ""}` }]} />
      <small>{points.length === 1 ? "1 misura" : `${points.length} misure`} · ultima {num(last.value)} {last.unit} il {formatDate(last.measuredOn)}</small>
    </figure>
  );
}

function Journal({ injuryId }: { injuryId: string | null }) {
  const list = useBody<{ items: BodyJournalEntry[] }>(`/journal${injuryId ? `?injuryId=${injuryId}` : ""}`);
  const [form, setForm] = useState({ entryOn: new Date().toISOString().slice(0, 10), pain: "", swelling: "", sleep: "", notes: "" });
  const save = async () => {
    await bodySend("/journal", "POST", { injuryId, entryOn: form.entryOn, pain: form.pain === "" ? null : Number(form.pain), swelling: form.swelling || null, sleep: form.sleep || null, notes: form.notes });
    setForm({ ...form, pain: "", swelling: "", notes: "" });
  };
  return (
    <div className="journal">
      <form className="body-form" onSubmit={(e) => { e.preventDefault(); void save(); }}>
        <div className="row">
          <label>Giorno<input type="date" value={form.entryOn} onChange={(e) => setForm({ ...form, entryOn: e.target.value })} /></label>
          <label>Dolore 0–10 (facoltativo)<input type="number" min={0} max={10} value={form.pain} onChange={(e) => setForm({ ...form, pain: e.target.value })} /></label>
          <label>Gonfiore<select value={form.swelling} onChange={(e) => setForm({ ...form, swelling: e.target.value })}><option value="">Non indicato</option><option value="none">Assente</option><option value="mild">Lieve</option><option value="moderate">Moderato</option><option value="marked">Marcato</option></select></label>
          <label>Sonno<input value={form.sleep} onChange={(e) => setForm({ ...form, sleep: e.target.value })} placeholder="facoltativo" /></label>
        </div>
        <label>Note<textarea value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} rows={2} /></label>
        <button className="primary">Aggiungi al diario</button>
      </form>
      <ul className="journal-list">
        {list.data?.items.map((j) => <li key={j.id}><strong>{formatDate(j.entryOn)}</strong> {j.pain !== null ? `· dolore ${j.pain}/10 ` : ""}{j.swelling ? `· gonfiore ${{ none: "assente", mild: "lieve", moderate: "moderato", marked: "marcato" }[j.swelling]} ` : ""}{j.sleep ? `· sonno ${j.sleep} ` : ""}<p>{j.notes}</p></li>)}
      </ul>
    </div>
  );
}

/** Clinical Library: educational knee/ankle/hip content from the catalog and its sources; never a protocol. */
function Library({ navigate }: { navigate: Nav }) {
  const anatomy = useBody<BodyAnatomy>("/anatomy");
  const topics = ["knee", "acl", "medial-meniscus", "patellar-tendon", "ankle-lateral-ligaments", "calcaneal-tendon", "hip-joint", "rotator-cuff"];
  const names = new Map((anatomy.data?.structures ?? []).map((s) => [s.id, s.nameIt]));
  return (
    <div className="involved">
      <div>
        <section aria-label="Schede educative">
          <h2>Schede educative</h2>
          <p>Le strutture più coinvolte negli infortuni sportivi. Tempi, carichi e criteri reali li stabilisce chi ti segue.</p>
          <div className="pills">{topics.map((t) => <a key={t} className="pill" href={worldHref("body", "", { s: t })}>{names.get(t) ?? t}</a>)}</div>
        </section>
        <section aria-label="Fonti">
          <h2>Fonti</h2>
          <ul className="sources">{anatomy.data?.sources.map((s) => <li key={s.id}><a href={s.url} target="_blank" rel="noreferrer">{s.title}</a> · {s.publisher} ({s.year}) · {s.license}<br /><small>{s.use}</small></li>)}</ul>
        </section>
      </div>
      <KneeSchematic selected={null} injured={new Set()} onPick={(s) => navigate("", { s })} />
    </div>
  );
}
