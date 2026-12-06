import { useEffect, useState } from "react";
import type { AgentPermissionKey, AgentPermissionsResponse } from "@the-plan/contracts/agent";
import { aiRequest } from "./aiClient";

/** Sprint 05.8 · valore effettivo di un permesso per una connessione (specifica > tutte le connessioni > predefinito). */
export function effectivePermission(data: AgentPermissionsResponse, key: AgentPermissionKey, connectionId: string | null) {
  const specific = connectionId ? data.grants.find((grant) => grant.permission === key && grant.connectionId === connectionId) : undefined;
  if (specific) return specific.granted;
  const general = data.grants.find((grant) => grant.permission === key && grant.connectionId === null);
  return general ? general.granted : data.defaults[key];
}

/** Permessi richiesti da un'azione che mancano per la connessione attiva (letti dal backend, mai stato solo grafico). */
export function useMissingPermissions(keys: AgentPermissionKey[], connectionId: string | null, refreshKey = 0) {
  const [state, setState] = useState<{ missing: AgentPermissionKey[]; data: AgentPermissionsResponse } | null>(null);
  const signature = keys.join(",");
  useEffect(() => {
    let live = true;
    aiRequest<AgentPermissionsResponse>("/ai/agent/permissions").then((data) => {
      if (live) setState({ data, missing: signature.split(",").filter(Boolean).map((key) => key as AgentPermissionKey).filter((key) => !effectivePermission(data, key, connectionId)) });
    }, () => { if (live) setState(null); });
    return () => { live = false; };
  }, [signature, connectionId, refreshKey]);
  return state;
}
