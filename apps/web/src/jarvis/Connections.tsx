import { useEffect, useRef, useState } from "react";
import { ArrowLeft, Check, Plus, ShieldAlert } from "lucide-react";
import type { AiAuthAttempt, AiConnection, AiMode, AiStatusResponse } from "@the-plan/contracts";
import type { AgentPermissionKey, AgentPermissionsResponse } from "@the-plan/contracts/agent";
import { aiRequest, connectionNextStep, effortLabels, providerNames, readiness } from "./aiClient";
import { connectionCapabilities, type Capability } from "./connectionCapabilities";

/**
 * Sprint 09.4 · C · Connessioni: solo gli account con cui JARVIS risponde. In alto l'account in uso (stato e un'azione
 * primaria), poi che cosa JARVIS può fare con quell'account (permessi effettivi, «Concedi» porta ad Autorizzazioni già
 * filtrate), gli altri account in breve e «Collega un account». Le azioni distruttive si confermano nella scheda, non con
 * finestre del browser. Gli strumenti di JARVIS stanno nel menu Strumenti del Dock.
 */

export const providerShort: Record<AiConnection["provider"], string> = {
  "openai-chatgpt-plan": "ChatGPT",
  "openai-api": "OpenAI API",
  mock: "Simulatore",
};

const modeLabels: Record<AiMode, string> = { rapida: "rapida", bilanciata: "bilanciata", approfondita: "approfondita" };
const json = (body: unknown): RequestInit => ({ method: "POST", body: JSON.stringify(body) });
const errorText = (error: unknown) => error instanceof Error ? error.message : "Operazione non riuscita.";

type Act = (path: string, init: RequestInit) => Promise<boolean>;

export function Connections({ status, statusError, notice, mode, switching, run, catalogNote, onBackToChat, onUse, onRefreshCatalog, onOpenPermissions, onChanged, onError }: {
  status?: AiStatusResponse; statusError?: string; notice?: string; mode: AiMode; switching: boolean; run: { connectionId: string } | null;
  catalogNote: { connectionId: string; text: string } | null;
  onBackToChat: () => void;
  onUse: (id: string) => Promise<void>; onRefreshCatalog: (id: string) => void;
  /** Apre Autorizzazioni filtrate sull'account, con i permessi indicati in evidenza. */
  onOpenPermissions: (connectionId: string | null, highlight: AgentPermissionKey[]) => void;
  onChanged: () => Promise<void>; onError: (text: string) => void;
}) {
  const connections = status?.connections ?? [];
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [linking, setLinking] = useState(false);
  const [label, setLabel] = useState("");
  const [attempt, setAttempt] = useState<AiAuthAttempt | null>(null);
  const [apiKey, setApiKey] = useState("");
  const [apiLabel, setApiLabel] = useState("");
  const [permissions, setPermissions] = useState<AgentPermissionsResponse | null>(null);
  const [permissionsError, setPermissionsError] = useState(false);
  const chatGpt = status?.providers.find((provider) => provider.id === "openai-chatgpt-plan");
  const apiProvider = status?.providers.find((provider) => provider.id === "openai-api");
  const hasMock = status?.providers.some((provider) => provider.id === "mock");
  const active = connections.find((connection) => connection.active) ?? null;
  const selected = connections.find((connection) => connection.id === selectedId) ?? active ?? connections[0] ?? null;
  const others = connections.filter((connection) => connection.id !== selected?.id);

  // Permessi letti a ogni cambio di stato (collegamento, revoca): Autorizzazioni smonta questa vista, quindi al ritorno si rilegge.
  const statusKey = connections.map((connection) => `${connection.id}:${connection.status}`).join("|");
  useEffect(() => {
    let live = true;
    void aiRequest<AgentPermissionsResponse>("/ai/agent/permissions").then(
      (next) => { if (live) { setPermissions(next); setPermissionsError(false); } },
      () => { if (live) setPermissionsError(true); },
    );
    return () => { live = false; };
  }, [statusKey]);

  useEffect(() => {
    if (!attempt || attempt.state !== "waiting") return;
    const timer = setInterval(() => {
      void aiRequest<AiAuthAttempt>(`/ai/auth/attempts/${attempt.id}`).then((next) => {
        setAttempt(next);
        if (next.state !== "waiting") void onChanged();
      }, () => undefined);
    }, 1500);
    return () => clearInterval(timer);
  }, [attempt, onChanged]);

  /** La finestra si apre subito (gesto dell'utente); poi passa dal redirect locale al consenso OpenAI. */
  async function login(connectionId?: string) {
    const popup = window.open("about:blank", "_blank");
    if (popup) popup.opener = null;
    try {
      const next = connectionId
        ? await aiRequest<AiAuthAttempt>(`/ai/connections/${connectionId}/reauth`, json({}))
        : await aiRequest<AiAuthAttempt>("/ai/connections/chatgpt/login", json({ label: label.trim() || undefined }));
      setAttempt(next); setLinking(false); setLabel("");
      if (popup) popup.location.href = `/api${next.startPath}`;
      else window.open(`/api${next.startPath}`, "_blank", "noopener");
      await onChanged();
    } catch (error) { popup?.close(); onError(errorText(error)); }
  }

  const act: Act = async (path, init) => {
    try {
      const result = await aiRequest<{ revoked?: boolean } | undefined>(path, init);
      if (result && result.revoked === false) onError("Revoca non confermata da OpenAI: puoi scollegare l'app anche dalle impostazioni di ChatGPT.");
      await onChanged();
      return true;
    } catch (error) { onError(errorText(error)); return false; }
  };

  async function add(init: RequestInit) {
    if (await act("/ai/connections", init)) { setLinking(false); setApiKey(""); setApiLabel(""); }
  }

  const loading = !status && !statusError;
  return (
    <div className="jv-ai jv-conn" data-version="2">
      <header className="jv-conn__head">
        <button type="button" className="jv-conn__back" onClick={onBackToChat}>
          <ArrowLeft size={14} strokeWidth={1.9} aria-hidden="true" />
          <span>Torna alla chat</span>
        </button>
        <h2 className="sr-only">Connessioni</h2>
      </header>
      {attempt && <p role="status" className="jv-conn__attempt">{attempt.state === "waiting" ? "Autenticazione in corso: completa l'accesso nella finestra OpenAI." : attempt.message}
        {attempt.state === "waiting" && <button type="button" className="jv-ai__link" onClick={() => void aiRequest<AiAuthAttempt>(`/ai/auth/attempts/${attempt.id}/cancel`, json({})).then((next) => { setAttempt(next); void onChanged(); })}>Annulla</button>}</p>}
      {statusError && <p role="alert" className="jv-ai__alert">{statusError}</p>}
      {notice && <p role="alert" className="jv-ai__alert">{notice}</p>}

      {loading ? <p role="status">Caricamento delle connessioni…</p> : !selected ? (
        <div className="jv-conn__empty">
          <strong>Nessun account collegato</strong>
          <p>JARVIS risponde con un tuo account. Collegane uno per scrivergli dalla chat.</p>
        </div>
      ) : <>
        <ConnectionDetail key={selected.id} connection={selected} mode={mode} switching={switching} running={run?.connectionId === selected.id}
          catalogNote={catalogNote?.connectionId === selected.id ? catalogNote.text : null}
          onUse={() => void onUse(selected.id)} onReauth={() => void login(selected.id)} onRefreshCatalog={() => onRefreshCatalog(selected.id)} onAct={act}
          onRemoved={() => setSelectedId(null)} />
        <CapabilitySummary connection={selected} capabilities={permissions ? connectionCapabilities(permissions, selected.id) : null} unavailable={permissionsError}
          onGrant={(missing) => onOpenPermissions(selected.id, missing)} onAll={() => onOpenPermissions(selected.id, [])} />
        {others.length > 0 && <section className="jv-conn__others" aria-labelledby="jv-conn-others">
          <h3 id="jv-conn-others">Altri account</h3>
          <ul>{others.map((connection) => {
            const state = readiness(connection, connection.modes[mode].model);
            return <li key={connection.id} data-ready={state.key}>
              <button type="button" className="jv-conn__other-row" onClick={() => setSelectedId(connection.id)} aria-label={`Mostra ${connection.label}`}>
                <span className="jv-conn__name">{connection.label}{connection.active && <span className="jv-conn__in-use">In uso nella chat</span>}</span>
                <span className="jv-conn__kind">{providerShort[connection.provider]}{connection.accountEmail ? ` · ${connection.accountEmail}` : connection.keyHint ? ` · chiave …${connection.keyHint}` : ""}</span>
                <span className="jv-conn__state"><i aria-hidden="true" />{state.label}{run?.connectionId === connection.id ? " · risposta in corso" : ""}</span>
              </button>
            </li>;
          })}</ul>
        </section>}
      </>}

      {!loading && <section className="jv-conn__add" aria-label="Collega un account">
        {!linking ? <button type="button" className={selected ? "jv-conn__add-open" : "jv-conn__primary jv-conn__add-open"} aria-expanded={false} aria-controls="jarvis-link-account" onClick={() => setLinking(true)}>
          <Plus size={15} strokeWidth={1.9} aria-hidden="true" />Collega un account
        </button> : <div id="jarvis-link-account" className="jv-conn__link">
          <div className="jv-conn__link-head"><strong>Collega un account</strong><button type="button" className="jv-ai__link" onClick={() => setLinking(false)}>Chiudi</button></div>
          {chatGpt?.enabled ? <form className="jv-conn__option" onSubmit={(event) => { event.preventDefault(); void login(); }}>
            <strong>ChatGPT</strong>
            <p>L'accesso richiede l'autorizzazione diretta di OpenAI per questa app: l'abbonamento da solo non la garantisce. Si apre la finestra di OpenAI.</p>
            <label>Etichetta (facoltativa, per distinguere più account)<input value={label} maxLength={80} onChange={(event) => setLabel(event.target.value)} placeholder="Es. Studio, Lavoro" /></label>
            <div className="jv-ai__actions"><button type="submit" className="jv-conn__primary">Apri accesso OpenAI</button></div>
          </form> : <p className="jv-ai__detail jv-conn__unavailable">{chatGpt?.disabledReason ?? (status?.environment === "test" || status?.environment === "demo" ? "In questo ambiente l'accesso ChatGPT non è disponibile: si usa il simulatore." : "Accesso ChatGPT non disponibile.")}</p>}
          {apiProvider && <fieldset className="jv-conn__option" disabled={!apiProvider.enabled}>
            <legend>OpenAI API (a consumo)</legend>
            {!apiProvider.enabled && <p>{apiProvider.disabledReason}</p>}
            <p>Chiave di progetto custodita solo nel backend, cifrata con l'account Windows. Verrà mostrata solo con le ultime 4 cifre.</p>
            <label>Etichetta <input value={apiLabel} maxLength={80} onChange={(event) => setApiLabel(event.target.value)} placeholder="OpenAI API" /></label>
            <label>Chiave di progetto <input type="password" autoComplete="off" value={apiKey} onChange={(event) => setApiKey(event.target.value)} placeholder="sk-…" /></label>
            <div className="jv-ai__actions"><button type="button" disabled={!apiKey} onClick={() => void add(json({ provider: "openai-api", label: apiLabel.trim() || undefined, apiKey }))}>Aggiungi</button></div>
          </fieldset>}
          {hasMock && <div className="jv-conn__option">
            <strong>Simulatore (solo test e demo)</strong>
            <p>Nessuna AI reale e nessuna richiesta di rete.</p>
            <div className="jv-ai__actions"><button type="button" onClick={() => void add(json({ provider: "mock" }))}>Aggiungi simulatore</button></div>
          </div>}
        </div>}
      </section>}
    </div>
  );
}

function CapabilitySummary({ connection, capabilities, unavailable, onGrant, onAll }: {
  connection: AiConnection; capabilities: Capability[] | null; unavailable: boolean;
  onGrant: (missing: AgentPermissionKey[]) => void; onAll: () => void;
}) {
  return <section className="jv-conn__can" aria-labelledby={`jv-conn-can-${connection.id}`}>
    <header>
      <h3 id={`jv-conn-can-${connection.id}`}>Cosa può fare JARVIS con questo account</h3>
      <button type="button" className="jv-ai__link" onClick={onAll}>Tutte le autorizzazioni</button>
    </header>
    {unavailable ? <p className="jv-ai__detail" role="status">Autorizzazioni non caricate.</p>
      : !capabilities ? <p className="jv-ai__detail" role="status">Caricamento delle autorizzazioni…</p>
      : <ul>{capabilities.map((capability) => <li key={capability.id} data-granted={capability.granted} data-capability={capability.id}>
        <span className="jv-conn__can-mark" aria-hidden="true">{capability.granted ? <Check size={13} strokeWidth={2.2} /> : <ShieldAlert size={13} strokeWidth={2} />}</span>
        <span className="jv-conn__can-label">{capability.label}<span className="sr-only">{capability.granted ? ": concesso" : ": non concesso"}</span></span>
        {!capability.granted && <button type="button" onClick={() => onGrant(capability.missing)} aria-label={`Concedi: ${capability.label}`}>Concedi</button>}
      </li>)}</ul>}
    <p className="jv-ai__detail">JARVIS prepara solo bozze: ogni modifica la confermi tu.</p>
  </section>;
}

type Pending = { kind: "disconnect" | "remove"; text: string; confirm: string; path: string; init: RequestInit };

function ConnectionDetail({ connection, mode, switching, running, catalogNote, onUse, onReauth, onRefreshCatalog, onAct, onRemoved }: {
  connection: AiConnection; mode: AiMode; switching: boolean; running: boolean; catalogNote: string | null;
  onUse: () => void; onReauth: () => void; onRefreshCatalog: () => void; onAct: Act; onRemoved: () => void;
}) {
  const [adminKey, setAdminKey] = useState("");
  const [newKey, setNewKey] = useState("");
  const [pending, setPending] = useState<Pending | null>(null);
  const [acting, setActing] = useState(false);
  const keyRef = useRef<HTMLDetailsElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const model = connection.modes[mode].model;
  const ready = readiness(connection, model);
  const step = connectionNextStep(connection, ready);
  const identified = !["not_connected", "authenticating"].includes(connection.status);
  const identity = connection.accountEmail ?? (connection.keyHint ? `chiave …${connection.keyHint}` : connection.provider === "mock" ? "simulatore locale" : null);
  useEffect(() => { if (pending) cancelRef.current?.focus(); }, [pending]);

  const primary = {
    use: <button type="button" className="jv-conn__primary" disabled={switching} onClick={onUse}>Usa nella chat</button>,
    chat: <button type="button" className="jv-conn__primary" onClick={onUse}>Apri la chat</button>,
    reauth: <button type="button" className="jv-conn__primary" onClick={onReauth}>Ricollega</button>,
    key: <button type="button" className="jv-conn__primary" onClick={() => { if (keyRef.current) { keyRef.current.open = true; keyRef.current.querySelector("input")?.focus(); } }}>Sostituisci la chiave</button>,
    remove: null,
  }[step.action ?? "remove"];

  async function confirmPending() {
    if (!pending) return;
    setActing(true);
    const done = await onAct(pending.path, pending.init);
    setActing(false);
    const kind = pending.kind;
    setPending(null);
    if (done && kind === "remove") onRemoved();
  }

  return (
    <section className="jv-conn__detail jv-conn__current" aria-labelledby={`jv-conn-${connection.id}`} data-ready={ready.key} data-connection-id={connection.id}>
      <p className="jv-conn__eyebrow">{connection.active ? "Account in uso" : "Account selezionato"}</p>
      <header>
        <h3 id={`jv-conn-${connection.id}`}>{connection.label}</h3>
        {connection.active && <span className="jv-conn__in-use">In uso nella chat</span>}
      </header>
      <p className="jv-conn__summary">
        <span>{providerNames[connection.provider]}</span>
        {identified ? identity && <span>{identity}</span> : <span>{connection.status === "authenticating" ? "Accesso in corso" : "Non identificato"}</span>}
        <span className="jv-conn__state" data-ok={ready.canSend}><i aria-hidden="true" />{ready.label}</span>
      </p>
      <p className="jv-conn__model">Modello ({modeLabels[mode]}): <strong>{model ?? "non scelto"}</strong>{connection.modes[mode].reasoningEffort ? ` · ragionamento ${effortLabels[connection.modes[mode].reasoningEffort!].toLowerCase()}` : ""}</p>
      {running && <p className="jv-ai__detail">Una risposta partita con questo account sta terminando.</p>}
      <div className="jv-conn__next" role="status">
        <p>{step.text}</p>
        <div className="jv-ai__actions">
          {primary}
          {connection.status === "connected" && <button type="button" onClick={onRefreshCatalog}>Aggiorna catalogo</button>}
        </div>
        {catalogNote && <p className="jv-ai__detail" role="status">{catalogNote}</p>}
      </div>
      {connection.provider === "openai-api" && (
        <details ref={keyRef} className="jv-conn__keys">
          <summary>Chiave API e costi</summary>
          <div className="jv-ai__keys">
            <label>Nuova chiave <input type="password" autoComplete="off" value={newKey} onChange={(event) => setNewKey(event.target.value)} placeholder="sk-…" /></label>
            <button type="button" disabled={!newKey} onClick={() => void onAct(`/ai/connections/${connection.id}/api-key`, { method: "PUT", body: JSON.stringify({ apiKey: newKey }) }).then(() => setNewKey(""))}>Sostituisci</button>
            <label>Admin key facoltativa (solo lettura costi) <input type="password" autoComplete="off" value={adminKey} onChange={(event) => setAdminKey(event.target.value)} placeholder={connection.hasAdminKey ? "configurata" : "sk-admin-…"} /></label>
            <button type="button" disabled={!adminKey} onClick={() => void onAct(`/ai/connections/${connection.id}/admin-key`, { method: "PUT", body: JSON.stringify({ adminKey }) }).then(() => setAdminKey(""))}>Salva</button>
            {connection.hasAdminKey && <button type="button" onClick={() => void onAct(`/ai/connections/${connection.id}/admin-key`, { method: "PUT", body: JSON.stringify({ adminKey: null }) })}>Rimuovi Admin key</button>}
          </div>
        </details>
      )}
      {pending ? <div className="jv-conn__confirm" role="group" aria-label={pending.confirm}>
        <p>{pending.text}</p>
        <div className="jv-ai__actions">
          <button type="button" className="jv-conn__danger" disabled={acting} onClick={() => void confirmPending()}>{acting ? "In corso…" : pending.confirm}</button>
          <button ref={cancelRef} type="button" disabled={acting} onClick={() => setPending(null)}>Annulla</button>
        </div>
      </div> : <div className="jv-conn__secondary">
        {connection.provider === "openai-chatgpt-plan" && step.action !== "reauth" && <button type="button" className="jv-ai__link" onClick={onReauth}>Ricollega</button>}
        {connection.status !== "not_connected" && <button type="button" className="jv-ai__link" onClick={() => setPending({
          kind: "disconnect", confirm: "Scollega", path: `/ai/connections/${connection.id}/disconnect`, init: json({}),
          text: `Scollegare «${connection.label}»? I token vengono revocati e cancellati; l'account resta nell'elenco e puoi ricollegarlo.`,
        })}>Scollega</button>}
        <button type="button" className="jv-ai__link jv-conn__danger-link" onClick={() => setPending({
          kind: "remove", confirm: "Rimuovi", path: `/ai/connections/${connection.id}`, init: { method: "DELETE" },
          text: `Rimuovere «${connection.label}»? Le conversazioni restano in THE PLAN.`,
        })}>Rimuovi</button>
      </div>}
    </section>
  );
}
