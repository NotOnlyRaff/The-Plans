import { useCallback, useEffect, useState } from "react";
import type { AgentPermissionKey, AgentPermissionsResponse } from "@the-plan/contracts/agent";
import type { AiConnection } from "@the-plan/contracts";
import { aiRequest } from "./aiClient";

const errorText = (error: unknown) => error instanceof Error ? error.message : "Operazione non riuscita.";

/**
 * Sprint 05.7 · autorizzazioni persistenti di JARVIS, lette e scritte su `/ai/agent/permissions` (nessuno stato solo grafico).
 * Tre livelli distinti: consultazione locale, condivisione con la connessione AI, preparazione di proposte.
 * Ambito: tutte le connessioni oppure una connessione specifica (che prevale). «Revoca» scrive un divieto esplicito.
 */
export function Permissions({ connections }: { connections: AiConnection[] }) {
  const [data, setData] = useState<AgentPermissionsResponse>();
  const [scope, setScope] = useState<string>("*");
  const [error, setError] = useState<string>();
  const [saved, setSaved] = useState<string>();
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => aiRequest<AgentPermissionsResponse>("/ai/agent/permissions").then((next) => { setData(next); setError(undefined); }, (reason) => setError(errorText(reason))), []);
  useEffect(() => { void load(); }, [load]);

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
      setSaved(`${granted ? "Concessa" : "Revocata"}: ${key}${connectionId ? ` per «${connections.find((item) => item.id === connectionId)?.label ?? connectionId}»` : " per tutte le connessioni"}. Effetto dal prossimo passaggio di JARVIS.`);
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
      <table className="jv-ai__permission-table">
        <caption className="sr-only">Autorizzazioni per categoria</caption>
        <thead><tr><th scope="col">Categoria</th><th scope="col">Consultazione locale</th><th scope="col">Condivisione con il modello</th></tr></thead>
        <tbody>
          {data.categories.map((category) => (
            <tr key={category.id}>
              <th scope="row">{category.label}<small className="jv-ai__detail"> · usata da: {category.consumers.join(", ")}</small></th>
              {cell(`read.${category.id}`, `Consultazione locale · ${category.label}`)}
              {cell(`share.${category.id}`, `Condivisione · ${category.label}`)}
            </tr>
          ))}
        </tbody>
      </table>
      <fieldset className="jv-ai__box">
        <legend>Proposte di modifica</legend>
        <table className="jv-ai__permission-table"><tbody>
          <tr><th scope="row">Missioni</th>{cell("propose.missions", "Proposte di missione")}</tr>
          <tr><th scope="row">Pianificazione</th>{cell("propose.planning", "Proposte di pianificazione")}</tr>
        </tbody></table>
      </fieldset>
      <p className="jv-ai__detail">Per la memoria vale anche la condivisione del singolo ricordo con la connessione, impostata nel Memory Center.</p>
    </div>
  );
}
