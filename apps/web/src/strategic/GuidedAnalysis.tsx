import { useState } from "react";
import type { StrategicMode, StrategicPerspective } from "@the-plan/contracts/agent";
import type { GuidedAnalysisData, GuidedStepKey, HorizonData, StrategicRecord } from "../../../../packages/contracts/strategic.js";
import type { JarvisProposal } from "../../../../packages/contracts/jarvis-experience.js";
import { announceMissionChange, missionRequest, useMissionData } from "../missions/missionClient";
import { requestJarvis } from "../jarvis/jarvisBridge";
import { perspectiveLabels, strategicModeLabels } from "../jarvis/strategicLabels";
import { StrategyProposalReview } from "../jarvis/StrategyProposal";

const stepLabels: Record<GuidedStepKey, string> = {
  problem: "Problema", goals: "Obiettivi coinvolti", information: "Informazioni disponibili", alternatives: "Alternative", dimensions: "Dimensioni",
  hypotheses: "Ipotesi", simulation: "Simulazione", results: "Risultati", risks: "Rischi", comparison: "Confronto", dossier: "Dossier", conclusions: "Conclusioni",
};
const infoKinds = { fact: "Fatto", estimate: "Stima", hypothesis: "Ipotesi", missing: "Dato mancante" } as const;
const phaseLabels = { open: "Aperta", paused: "In pausa", concluded: "Conclusa" } as const;
type Record_ = StrategicRecord<GuidedAnalysisData>;
type ScenarioRow = StrategicRecord<Record<string, unknown>>;

const empty = (): GuidedAnalysisData => ({
  question: "", mode: "advisor", perspectives: [], conversationId: null, goalIds: [], information: [],
  steps: (Object.keys(stepLabels) as GuidedStepKey[]).map((key) => ({ key, status: "todo", note: "" })),
  dimensions: { time: false, economy: false, strategy: true }, alternatives: [], findings: [], risks: "", dossier: null, conclusion: "", proposalIds: [], phase: "open",
});

/**
 * Sprint 06.5 · Guided Analysis, the third mode of the Scenario Lab beside Quick and Advanced analysis.
 * Same engines and records: alternatives point to saved scenario versions, the dossier to the Decision Lab, the dialogue to the
 * one JARVIS conversation. Nothing changes the plan: applying a scenario goes through a strategic proposal to confirm.
 */
export function GuidedAnalysis() {
  const list = useMissionData<{ items: Record_[] }>("/strategic/records?kind=analysis");
  const [editing, setEditing] = useState<Record_ | null>(null);
  const [draft, setDraft] = useState<{ title: string; data: GuidedAnalysisData } | null>(null);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  function start(record: Record_ | null) {
    setEditing(record); setNotice(""); setError("");
    setDraft(record ? { title: record.title, data: structuredClone(record.data) } : { title: "", data: empty() });
  }

  async function save(phase?: GuidedAnalysisData["phase"], patch: Partial<GuidedAnalysisData> = {}) {
    if (!draft) return null;
    setError("");
    const data = { ...draft.data, ...patch, ...(phase ? { phase } : {}) };
    try {
      const saved = await missionRequest<Record_>(editing ? `/strategic/records/${editing.id}` : "/strategic/records", {
        method: editing ? "PATCH" : "POST", body: JSON.stringify({ kind: "analysis", title: draft.title, version: editing?.version, data }),
      });
      setEditing(saved); setDraft({ title: saved.title, data: saved.data });
      setNotice(phase === "paused" ? "Analisi messa in pausa: puoi riprenderla dall'elenco." : phase === "concluded" ? "Analisi conclusa." : "Analisi salvata.");
      announceMissionChange();
      return saved;
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Salvataggio non riuscito."); return null; }
  }

  return <section className="strat-surface strat-guided" aria-label="Analisi guidata">
    <p className="strat-note">Un percorso in dodici passi con JARVIS. Le alternative usano scenari salvati, il dialogo resta nella conversazione di JARVIS, nulla modifica il piano senza una proposta confermata.</p>
    {!draft && <>
      <button type="button" onClick={() => start(null)}>Nuova analisi guidata</button>
      {list.error && <p role="alert">{list.error}</p>}
      <ul className="strat-list">{list.data?.items.map((record) => <li key={record.id}>
        <strong>{record.title}</strong> <small>{phaseLabels[record.data.phase]} · V{record.version} · {record.data.steps.filter((step) => step.status !== "todo").length}/12 passi</small>
        <p className="strat-text">{record.data.question}</p>
        <div className="strat-actions"><button type="button" onClick={() => start(record)}>{record.data.phase === "paused" ? "Riprendi" : "Apri"}</button></div>
      </li>)}</ul>
      {list.data && !list.data.items.length && <p>Nessuna analisi guidata salvata.</p>}
    </>}
    {draft && <GuidedForm draft={draft} setDraft={setDraft} record={editing} save={save} close={() => { setDraft(null); setEditing(null); }} onError={setError} />}
    {notice && <p role="status">{notice}</p>}
    {error && <p role="alert">{error}</p>}
  </section>;
}

function GuidedForm({ draft, setDraft, record, save, close, onError }: {
  draft: { title: string; data: GuidedAnalysisData }; setDraft: (next: { title: string; data: GuidedAnalysisData }) => void; record: Record_ | null;
  save: (phase?: GuidedAnalysisData["phase"], patch?: Partial<GuidedAnalysisData>) => Promise<Record_ | null>; close: () => void; onError: (message: string) => void;
}) {
  const horizon = useMissionData<HorizonData>("/strategic/horizon");
  const scenarios = useMissionData<{ items: ScenarioRow[] }>("/strategic/records?kind=scenario&summary=1");
  const dossiers = useMissionData<{ items: StrategicRecord[] }>("/strategic/records?kind=dossier&summary=1");
  const [proposals, setProposals] = useState<JarvisProposal[]>([]);
  const [infoText, setInfoText] = useState("");
  const [infoKind, setInfoKind] = useState<keyof typeof infoKinds>("fact");
  const data = draft.data;
  const set = (patch: Partial<GuidedAnalysisData>) => setDraft({ ...draft, data: { ...data, ...patch } });
  const goals = horizon.data?.entities.filter((entity) => entity.kind === "goal") ?? [];

  async function askJarvis() {
    let conversationId = data.conversationId;
    try {
      if (!conversationId) {
        const conversation = await missionRequest<{ id: string }>("/ai/conversations", { method: "POST", body: JSON.stringify({ title: `Analisi: ${draft.title || data.question}`.slice(0, 160) }) });
        conversationId = conversation.id;
      }
      const saved = await save(undefined, { conversationId });
      if (!saved) return;
      const open = data.steps.find((step) => step.status === "todo");
      requestJarvis({ conversationId, strategic: { mode: data.mode, perspectives: data.perspectives, analysisId: saved.id },
        draft: `Analisi guidata «${saved.title}». Domanda: ${data.question}${open ? `\nProssimo passo: ${stepLabels[open.key]}.` : ""}` });
    } catch (cause) { onError(cause instanceof Error ? cause.message : "Apertura di JARVIS non riuscita."); }
  }

  async function propose(alternative: GuidedAnalysisData["alternatives"][number]) {
    if (!alternative.scenario || !record) { onError("Salva l'analisi e collega uno scenario all'alternativa."); return; }
    try {
      const result = await missionRequest<{ proposal: JarvisProposal }>("/ai/strategic/proposals", { method: "POST",
        body: JSON.stringify({ title: `Applica «${alternative.title}»`, rationale: `Dall'analisi guidata «${record.title}».`, scenario: alternative.scenario, analysisId: record.id }) });
      setProposals((current) => [result.proposal, ...current.filter((item) => item.id !== result.proposal.id)]);
      if (!data.proposalIds.includes(result.proposal.id)) await save(undefined, { proposalIds: [...data.proposalIds, result.proposal.id] });
    } catch (cause) { onError(cause instanceof Error ? cause.message : "Proposta non preparata."); }
  }
  async function reload(proposal: JarvisProposal) {
    const next = await missionRequest<JarvisProposal>(`/ai/proposals/${proposal.id}`);
    setProposals((current) => current.map((item) => item.id === next.id ? next : item));
  }

  return <form className="strat-form" onSubmit={(event) => { event.preventDefault(); void save(); }}>
    <label>Titolo <input value={draft.title} required maxLength={160} onChange={(event) => setDraft({ ...draft, title: event.target.value })} /></label>
    <label>Domanda o problema <textarea value={data.question} required maxLength={4000} rows={2} onChange={(event) => set({ question: event.target.value })} /></label>
    <fieldset><legend>Dimensioni (almeno una)</legend>
      {(["time", "economy", "strategy"] as const).map((key) => <label key={key} className="strat-inline"><input type="checkbox" checked={data.dimensions[key]}
        onChange={(event) => set({ dimensions: { ...data.dimensions, [key]: event.target.checked } })} /> {{ time: "Tempo", economy: "Economia", strategy: "Strategia" }[key]}</label>)}
    </fieldset>
    <fieldset><legend>JARVIS</legend>
      <label>Modalità <select value={data.mode} onChange={(event) => set({ mode: event.target.value as StrategicMode })}>
        {(Object.keys(strategicModeLabels) as StrategicMode[]).map((id) => <option key={id} value={id}>{strategicModeLabels[id].label}</option>)}
      </select></label>
      {(Object.keys(perspectiveLabels) as StrategicPerspective[]).map((id) => <label key={id} className="strat-inline"><input type="checkbox" checked={data.perspectives.includes(id)}
        onChange={(event) => set({ perspectives: event.target.checked ? [...data.perspectives, id] : data.perspectives.filter((item) => item !== id) })} /> {perspectiveLabels[id]}</label>)}
    </fieldset>
    <label>Obiettivi coinvolti <select multiple value={data.goalIds} size={Math.min(6, Math.max(2, goals.length))}
      onChange={(event) => set({ goalIds: [...event.target.selectedOptions].map((option) => option.value) })}>
      {goals.map((goal) => <option key={goal.id} value={goal.id}>{goal.title}</option>)}
    </select></label>
    <fieldset><legend>Informazioni</legend>
      <ul>{data.information.map((item, index) => <li key={index}>{infoKinds[item.kind]}: {item.text} <button type="button" onClick={() => set({ information: data.information.filter((_, other) => other !== index) })}>Rimuovi</button></li>)}</ul>
      <div className="strat-inline">
        <input aria-label="Nuova informazione" value={infoText} maxLength={2000} onChange={(event) => setInfoText(event.target.value)} />
        <select aria-label="Natura dell'informazione" value={infoKind} onChange={(event) => setInfoKind(event.target.value as keyof typeof infoKinds)}>
          {Object.entries(infoKinds).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
        </select>
        <button type="button" disabled={!infoText.trim()} onClick={() => { set({ information: [...data.information, { text: infoText.trim(), kind: infoKind }] }); setInfoText(""); }}>Aggiungi</button>
      </div>
    </fieldset>
    <fieldset><legend>Alternative (scenari salvati, max 4)</legend>
      <ul>{data.alternatives.map((alternative, index) => <li key={alternative.id}>
        <input aria-label={`Alternativa ${index + 1}`} value={alternative.title} maxLength={160}
          onChange={(event) => set({ alternatives: data.alternatives.map((item, other) => other === index ? { ...item, title: event.target.value } : item) })} />
        <select aria-label={`Scenario dell'alternativa ${index + 1}`} value={alternative.scenario ? `${alternative.scenario.id}:${alternative.scenario.version}` : ""}
          onChange={(event) => { const [id, version] = event.target.value.split(":"); set({ alternatives: data.alternatives.map((item, other) => other === index ? { ...item, scenario: id ? { id, version: Number(version) } : null } : item) }); }}>
          <option value="">Nessuno scenario</option>
          {scenarios.data?.items.map((scenario) => <option key={scenario.id} value={`${scenario.id}:${scenario.version}`}>{scenario.title} · V{scenario.version}</option>)}
        </select>
        <button type="button" disabled={!record || !alternative.scenario} onClick={() => void propose(alternative)}>Proponi l'applicazione</button>
        <button type="button" onClick={() => set({ alternatives: data.alternatives.filter((_, other) => other !== index) })}>Rimuovi</button>
      </li>)}</ul>
      {data.alternatives.length < 4 && <button type="button" onClick={() => set({ alternatives: [...data.alternatives, { id: crypto.randomUUID(), title: `Alternativa ${data.alternatives.length + 1}`, scenario: null }] })}>Aggiungi alternativa</button>}
      <p className="strat-note">Le simulazioni si creano e si salvano con l'analisi rapida o avanzata: qui si collegano le versioni.</p>
    </fieldset>
    {proposals.map((proposal) => <div key={proposal.id} className="strat-box">
      <strong>{proposal.title}</strong> <small>{proposal.status === "awaiting_confirmation" ? "Attende conferma" : proposal.status === "applied" ? "Applicata" : proposal.status}</small>
      <StrategyProposalReview proposal={proposal} busy={false} onDone={() => reload(proposal)} onError={onError} />
    </div>)}
    <label>Dossier del Decision Lab <select value={data.dossier ? `${data.dossier.id}:${data.dossier.version}` : ""}
      onChange={(event) => { const [id, version] = event.target.value.split(":"); set({ dossier: id ? { id, version: Number(version) } : null }); }}>
      <option value="">Nessuno</option>
      {dossiers.data?.items.map((dossier) => <option key={dossier.id} value={`${dossier.id}:${dossier.version}`}>{dossier.title} · V{dossier.version}</option>)}
    </select></label>
    <fieldset><legend>Percorso</legend>
      <ol className="strat-steps">{data.steps.map((step, index) => <li key={step.key}>
        <label className="strat-inline"><input type="checkbox" checked={step.status === "done"}
          onChange={(event) => set({ steps: data.steps.map((item, other) => other === index ? { ...item, status: event.target.checked ? "done" : "todo" } : item) })} /> {stepLabels[step.key]}</label>
        {step.status !== "skipped" && <input aria-label={`Nota: ${stepLabels[step.key]}`} value={step.note} maxLength={4000} placeholder="Nota facoltativa"
          onChange={(event) => set({ steps: data.steps.map((item, other) => other === index ? { ...item, note: event.target.value } : item) })} />}
        <button type="button" onClick={() => set({ steps: data.steps.map((item, other) => other === index ? { ...item, status: item.status === "skipped" ? "todo" : "skipped" } : item) })}>{step.status === "skipped" ? "Ripristina" : "Salta"}</button>
      </li>)}</ol>
    </fieldset>
    <label>Rischi <textarea value={data.risks} maxLength={8000} rows={2} onChange={(event) => set({ risks: event.target.value })} /></label>
    <label>Conclusione <textarea value={data.conclusion} maxLength={8000} rows={2} onChange={(event) => set({ conclusion: event.target.value })} /></label>
    {data.findings.length > 0 && <ul>{data.findings.map((finding, index) => <li key={index}>{finding.text} <small>({finding.basis})</small></li>)}</ul>}
    <div className="strat-actions">
      <button type="submit">Salva</button>
      <button type="button" onClick={() => void save("paused")}>Metti in pausa</button>
      {data.phase !== "open" && <button type="button" onClick={() => void save("open")}>Riprendi</button>}
      <button type="button" onClick={() => void save("concluded")}>Concludi</button>
      <button type="button" disabled={!draft.title || !data.question} onClick={() => void askJarvis()}>{data.conversationId ? "Continua con JARVIS" : "Chiedi a JARVIS"}</button>
      <button type="button" onClick={close}>Chiudi</button>
    </div>
    {record && <p className="strat-note">Versione V{record.version} · {phaseLabels[record.data.phase]}{data.conversationId ? " · conversazione JARVIS collegata" : ""}</p>}
  </form>;
}
