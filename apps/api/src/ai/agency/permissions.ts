import type { AgentPermission, AgentPermissionKey, AgentPermissionsResponse } from "@the-plan/contracts/agent";
import type { Pool, PoolClient } from "pg";
import { AiError } from "../errors.js";
import type { AiEnvironment } from "../runtime.js";

type Db = Pick<Pool | PoolClient, "query">;

/** Proprietario locale (unico utente dell'installazione): distinto dall'account AI e dalla connessione. */
export const localOwner = "local-owner";

export const permissionKeys: AgentPermissionKey[] = [
  "read.missions", "read.areas", "read.calendar", "read.history", "read.imports", "propose.missions", "propose.planning",
];

export const permissionDescriptions: Record<AgentPermissionKey, string> = {
  "read.missions": "Leggere missioni, sottotask, checklist, dipendenze e risorse e inviarne gli estratti alla connessione AI scelta.",
  "read.areas": "Leggere aree, obiettivi, progetti e milestone e inviarne gli estratti alla connessione AI scelta.",
  "read.calendar": "Leggere calendario, sessioni, eventi, scadenze, frequenze e disponibilità e inviarne gli estratti alla connessione AI scelta.",
  "read.history": "Leggere lo storico delle modifiche delle missioni.",
  "read.imports": "Leggere estratti delle conversazioni importate (fonti non fidate) e inviarli alla connessione AI scelta.",
  "propose.missions": "Preparare proposte di creazione o modifica di missioni (nessuna scrittura senza la tua conferma).",
  "propose.planning": "Preparare proposte di pianificazione con lo Smart Planning (nessuna scrittura senza la tua conferma).",
};

/** Personale: nulla esce dal computer senza un consenso esplicito. Demo e test: dati fittizi e solo simulatore. */
export function defaultPermissions(environment: AiEnvironment): Record<AgentPermissionKey, boolean> {
  const value = environment !== "personal";
  return Object.fromEntries(permissionKeys.map((key) => [key, value])) as Record<AgentPermissionKey, boolean>;
}

interface Row { permission: AgentPermissionKey; connection_scope: string; granted: boolean; updated_at: Date }

export async function listPermissions(db: Db, environment: AiEnvironment): Promise<AgentPermissionsResponse> {
  const { rows } = await db.query<Row>("select permission,connection_scope,granted,updated_at from the_plan.ai_agent_permissions where environment=$1 order by permission,connection_scope", [environment]);
  return {
    environment,
    defaults: defaultPermissions(environment),
    descriptions: permissionDescriptions,
    grants: rows.map((row): AgentPermission => ({ permission: row.permission, connectionId: row.connection_scope === "*" ? null : row.connection_scope, granted: row.granted, updatedAt: row.updated_at.toISOString() })),
  };
}

/** Autorizzazioni effettive per una connessione: la concessione specifica prevale su quella generale, che prevale sul default. */
export async function effectivePermissions(db: Db, environment: AiEnvironment, connectionId: string | null): Promise<Set<AgentPermissionKey>> {
  const { rows } = await db.query<Row>(
    "select permission,connection_scope,granted,updated_at from the_plan.ai_agent_permissions where environment=$1 and (connection_scope='*' or connection_scope=$2)",
    [environment, connectionId ?? "*"],
  );
  const defaults = defaultPermissions(environment);
  const result = new Set<AgentPermissionKey>();
  for (const key of permissionKeys) {
    const specific = connectionId ? rows.find((row) => row.permission === key && row.connection_scope === connectionId) : undefined;
    const general = rows.find((row) => row.permission === key && row.connection_scope === "*");
    if (specific?.granted ?? general?.granted ?? defaults[key]) result.add(key);
  }
  return result;
}

export async function setPermission(db: Db, environment: AiEnvironment, body: unknown) {
  const value = body as { permission?: unknown; granted?: unknown; connectionId?: unknown } | null;
  if (!value || typeof value !== "object") throw new AiError("invalid_permission", "Autorizzazione non valida.", { httpStatus: 400 });
  if (typeof value.permission !== "string" || !permissionKeys.includes(value.permission as AgentPermissionKey)) throw new AiError("invalid_permission", "Autorizzazione sconosciuta.", { httpStatus: 400 });
  if (typeof value.granted !== "boolean") throw new AiError("invalid_permission", "Indica se l'autorizzazione è concessa (true/false).", { httpStatus: 400 });
  let scope = "*";
  if (value.connectionId !== undefined && value.connectionId !== null) {
    if (typeof value.connectionId !== "string" || !/^[0-9a-f-]{36}$/iu.test(value.connectionId)) throw new AiError("invalid_permission", "Connessione non valida.", { httpStatus: 400 });
    const exists = await db.query("select 1 from the_plan.ai_connections where id=$1 and removed_at is null", [value.connectionId]);
    if (!exists.rowCount) throw new AiError("not_found", "Connessione non trovata.", { httpStatus: 404 });
    scope = value.connectionId.toLowerCase();
  }
  await db.query(`insert into the_plan.ai_agent_permissions(environment,permission,connection_scope,granted) values ($1,$2,$3,$4)
    on conflict (environment,permission,connection_scope) do update set granted=excluded.granted,updated_at=now()`,
  [environment, value.permission, scope, value.granted]);
  return listPermissions(db, environment);
}
