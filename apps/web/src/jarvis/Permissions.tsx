import { useCallback, useEffect, useRef, useState } from "react";
import type { AgentDataCategory, AgentPermissionKey, AgentPermissionsResponse, AgentToolInfo } from "@the-plan/contracts/agent";
import type { AiConnection } from "@the-plan/contracts";
import { aiRequest } from "./aiClient";
import { shortPermissionLabel } from "./permissionLabels";

const errorText = (error: unknown) => error instanceof Error ? error.message : "Operazione non riuscita.";

/**
 * Sprint 05.7 · autorizzazioni persistenti di JARVIS, lette e scritte su `/ai/agent/permissions` (nessuno stato solo grafico).
 * Tre livelli distinti: consultazione locale, condivisione con la connessione AI, preparazione di proposte.
 * Ambito: tutte le connessioni oppure una connessione specifica (che prevale). «Revoca» scrive un divieto esplicito.
 */
export function Permissions({ connections, initialScope = null, highlight = [] }: {
  connections: AiConnection[];
  /** Sprint 09.4 · ambito iniziale (un account) e permessi da evidenziare, quando si arriva da un riquadro della chat. */
  initialScope?: string | null;
  highlight?: string[];
}) {
  const [data, setData] = useState<AgentPermissionsResponse>();
  const [scope, setScope] = useState<string>(() => initialScope && connections.some((item) => item.id === initialScope) ? initialScope : "*");
  const highlightRef = useRef<HTMLTableRowElement | null>(null);
  const [error, setError] = useState<string>();
  const [saved, setSaved] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [tools, setTools] = useState<AgentToolInfo[]>([]);
  useEffect(() => { void aiRequest<AgentToolInfo[]>("/ai/agent/tools").then(setTools, () => setTools([])); }, []);

  const load = useCallback(() => aiRequest<AgentPermissionsResponse>("/ai/agent/permissions").then((next) => { setData(next); setError(undefined); }, (reason) => setError(errorText(reason))), []);
  useEffect(() => { void load(); }, [load]);

  useEffect(() => {
    if (data && highlight.length) highlightRef.current?.scrollIntoView({ block: "center" });
  }, [data, highlight.length]);

  if (error && !data) return <p role="alert" className="jv-ai__alert">{error}</p>;
  if (!data) return <p role="status">Caricamento…</p>;
  const connectionId = scope === "*" ? null : scope;

  /** Valore effettivo nell'ambito scelto e sua provenienza (connessione, tutte le connessioni, predefinito). */
  function effective(key: AgentPermissionKey): { granted: boolean; from: "connection" | "all" | "default" } {
    const specific = connectionId ? data!.grants.find((grant) => grant.permission === key && grant.connectionId === connectionId) : undefined;
    if (specific) return { granted: specific.granted, from: "connection" };
    const general = data!.grants.find((grant) => grant.permission === key && grant.connectionId === null);
    if (general) return { granted: general.granted, from: "all" };
    return { granted: data!.defaults[key], from: "default" };
  }

  async function set(key: AgentPermissionKey, granted: boolean) {
    setBusy(true); setSaved(undefined);
    try {
      const next = await aiRequest<AgentPermissionsResponse>("/ai/agent/permissions", { method: "PUT", body: JSON.stringify({ permission: key, granted, ...(connectionId ? { connectionId } : {}) }) });
      setData(next); setError(undefined);
      setSaved(`${granted ? "Concessa" : "Revocata"}: ${permissionLabel(key)}${connectionId ? ` per «${connections.find((item) => item.id === connectionId)?.label ?? connectionId}»` : " per tutte le connessioni"}. Effetto dal prossimo passaggio di JARVIS.`);
    } catch (reason) { setError(errorText(reason)); }
    finally { setBusy(false); }
  }

  const source = (from: "connection" | "all" | "default") => from === "connection" ? "impostata per questa connessione" : from === "all" ? "impostata per tutte le connessioni" : "predefinita";
  const cell = (key: AgentPermissionKey, label: string) => {
    const value = effective(key);
    return (
      <td>
        <label className="jv-ai__check" title={data.descriptions[key]}>
          <input type="checkbox" checked={value.granted} disabled={busy} onChange={(event) => void set(key, event.target.checked)}
            aria-label={`${label}: ${data.descriptions[key]}`} />
          {value.granted ? "Sì" : "No"} <small>({source(value.from)})</small>
        </label>
      </td>
    );
  };

  return (
    <div className="jv-ai__panel jv-ai__permissions">
      <p className="jv-ai__detail">
        Ambiente: <strong>{{ personal: "personale", demo: "demo", test: "test", live: "collaudo live" }[data.environment]}</strong>. Consultare in locale non autorizza l'invio al modello;
        poter proporre modifiche non equivale ad approvarle: ogni proposta richiede comunque la tua conferma. Il modello non può cambiare queste impostazioni.
        Una revoca vale dal passaggio successivo e non può richiamare dati già trasmessi.
      </p>
      <label>Ambito
        <select value={scope} onChange={(event) => setScope(event.target.value)}>
          <option value="*">Tutte le connessioni</option>
          {connections.map((connection) => <option key={connection.id} value={connection.id}>{connection.label}</option>)}
        </select>
      </label>
      {error && <p role="alert" className="jv-ai__alert">{error}</p>}
      {saved && <p role="status" className="jv-ai__detail">{saved}</p>}
      {permissionGroups.map((group) => {
        const rows = group.rows.filter((row) => data.categories.some((category) => category.id === row.category));
        if (!rows.length) return null;
        return (
          <table key={group.title} className="jv-ai__permission-table">
            <caption>{group.title}</caption>
            <thead><tr><th scope="col">Dati</th><th scope="col">Consultazione locale</th><th scope="col">Condivisione con il modello</th><th scope="col">Proposte di modifica</th></tr></thead>
            <tbody>
              {rows.map((row) => {
                const category = data.categories.find((item) => item.id === row.category)!;
                const keys: AgentPermissionKey[] = [`read.${category.id}`, `share.${category.id}`, ...(row.propose ? [row.propose] : [])];
                const marked = keys.some((key) => highlight.includes(key));
                return (
                  <tr key={category.id} data-highlight={marked || undefined} ref={marked ? (element) => { if (element && !highlightRef.current) highlightRef.current = element; } : undefined}>
                    <th scope="row">{category.label}<small className="jv-ai__detail"> · usata da: {category.consumers.join(", ")}</small></th>
                    {cell(`read.${category.id}`, `Consultazione locale · ${category.label}`)}
                    {cell(`share.${category.id}`, `Condivisione · ${category.label}`)}
                    {row.propose ? cell(row.propose, `${row.proposeLabel} · ${category.label}`) : <td><small className="jv-ai__detail">—</small></td>}
                  </tr>
                );
              })}
            </tbody>
          </table>
        );
      })}
      <fieldset className="jv-ai__box">
        <legend>Conferma delle modifiche</legend>
        <p className="jv-ai__detail">Solo tu, dall'interfaccia: non è un'autorizzazione concedibile a JARVIS né al modello. Ogni proposta mostra l'anteprima e attende la tua approvazione.</p>
      </fieldset>
      <p className="jv-ai__detail">I dati economici restano economici anche dentro scenari, dossier, stagioni e segnali: senza condivisione dell'economia JARVIS riceve quelle parti omesse.</p>
      <p className="jv-ai__detail">Per la memoria vale anche la condivisione del singolo ricordo con la connessione, impostata nel Memory Center.</p>
      <p className="jv-ai__detail">Documenti e allegati: non sono accessibili a JARVIS in questa versione, nessuna autorizzazione da impostare.</p>
      {tools.length > 0 && <details className="jv-ai__box">
        <summary>Strumenti di JARVIS e motivo se non utilizzabili {connectionId ? "con questa connessione" : "(tutte le connessioni)"}</summary>
        <table className="jv-ai__permission-table"><tbody>
          {tools.map((tool) => {
            // Un dato letto da uno strumento arriva al modello solo se è anche condiviso: servono consultazione e condivisione.
            const required = tool.permissions.flatMap((key) => key.startsWith("read.") ? [key, `share.${key.slice(5)}` as AgentPermissionKey] : [key]);
            const missing = required.filter((key) => !effective(key).granted);
            return (
              <tr key={tool.name}>
                <th scope="row">{tool.name}<small className="jv-ai__detail"> · {tool.description}</small></th>
                <td>{!tool.modelCallable ? "Riservato a te" : missing.length ? <>Non utilizzabile: manca {missing.map((key) => permissionLabel(key)).join(", ")}</> : "Utilizzabile"}</td>
              </tr>
            );
          })}
        </tbody></table>
      </details>}
    </div>
  );
}

/** Nome leggibile di un permesso, per spiegare perché uno strumento o una fonte non è utilizzabile. */
export function permissionLabel(key: AgentPermissionKey) {
  return shortPermissionLabel(key);
}

/**
 * Sprint 09.4 · righe raggruppate per destinazione: ogni categoria di dati ha accanto la proposta che la riguarda,
 * così le proposte dei sei mondi (prima senza controllo nell'interfaccia) si concedono dove servono.
 */
const permissionGroups: { title: string; rows: { category: AgentDataCategory; propose?: AgentPermissionKey; proposeLabel?: string }[] }[] = [
  { title: "Missioni e tempo", rows: [
    { category: "missions", propose: "propose.missions", proposeLabel: "Proposte di missioni e date" },
    { category: "calendar", propose: "propose.planning", proposeLabel: "Proposte di pianificazione" },
    { category: "areas" },
    { category: "history" },
  ] },
  { title: "Strategia ed economia", rows: [
    { category: "strategy", propose: "propose.strategy", proposeLabel: "Proposte strategiche (solo Architect)" },
    { category: "economy", propose: "propose.economy", proposeLabel: "Proposte di risparmio (versamenti e obiettivi)" },
  ] },
  { title: "Mondi", rows: [
    { category: "body", propose: "propose.body", proposeLabel: "Proposte THE BODY" },
    { category: "health" },
    { category: "academy", propose: "propose.academy", proposeLabel: "Proposte THE ACADEMY" },
    { category: "briefcase", propose: "propose.briefcase", proposeLabel: "Proposte THE BRIEFCASE" },
    { category: "break", propose: "propose.break", proposeLabel: "Proposte THE BREAK" },
    { category: "cypher", propose: "propose.cypher", proposeLabel: "Proposte THE CYPHER" },
    { category: "mind", propose: "propose.mind", proposeLabel: "Proposte THE MIND" },
  ] },
  { title: "Memoria e conversazioni", rows: [
    { category: "memory" },
    { category: "conversations" },
    { category: "imports" },
  ] },
];
