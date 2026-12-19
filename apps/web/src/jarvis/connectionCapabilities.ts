import type { AgentPermissionKey, AgentPermissionsResponse } from "@the-plan/contracts/agent";

/**
 * Sprint 09.4 · C · «Cosa può fare JARVIS con questo account», dai permessi effettivi (connessione → tutte → predefinito).
 * Una riga è una capacità comprensibile, non un permesso: concessa solo se lo sono tutti i suoi permessi.
 */
export interface CapabilityRow {
  id: string;
  label: string;
  keys: AgentPermissionKey[];
}

export const capabilityRows: CapabilityRow[] = [
  { id: "missions", label: "Leggere le tue missioni", keys: ["read.missions", "share.missions"] },
  { id: "missions-propose", label: "Preparare bozze di missioni e date", keys: ["read.missions", "share.missions", "propose.missions"] },
  { id: "calendar", label: "Leggere il calendario", keys: ["read.calendar", "share.calendar"] },
  { id: "planning", label: "Proporre una pianificazione", keys: ["read.calendar", "share.calendar", "propose.planning"] },
  { id: "strategy", label: "Leggere la strategia", keys: ["read.strategy", "share.strategy"] },
  { id: "strategy-propose", label: "Proporre modifiche strategiche", keys: ["read.strategy", "share.strategy", "propose.strategy"] },
  { id: "savings-propose", label: "Preparare versamenti e obiettivi di risparmio", keys: ["read.economy", "share.economy", "read.missions", "share.missions", "propose.economy"] },
  { id: "body", label: "Preparare schede e sessioni di THE BODY", keys: ["read.body", "share.body", "propose.body"] },
  { id: "memory", label: "Usare i ricordi della memoria", keys: ["read.memory", "share.memory"] },
];

export function effectivePermission(data: AgentPermissionsResponse, connectionId: string | null, key: AgentPermissionKey) {
  const specific = connectionId ? data.grants.find((grant) => grant.permission === key && grant.connectionId === connectionId) : undefined;
  if (specific) return specific.granted;
  const general = data.grants.find((grant) => grant.permission === key && grant.connectionId === null);
  if (general) return general.granted;
  return data.defaults[key] ?? false;
}

export interface Capability extends CapabilityRow {
  granted: boolean;
  missing: AgentPermissionKey[];
}

/** Solo le capacità i cui permessi esistono in questo ambiente. */
export function connectionCapabilities(data: AgentPermissionsResponse, connectionId: string): Capability[] {
  return capabilityRows
    .filter((row) => row.keys.every((key) => key in data.defaults))
    .map((row) => {
      const missing = row.keys.filter((key) => !effectivePermission(data, connectionId, key));
      return { ...row, granted: missing.length === 0, missing };
    });
}
