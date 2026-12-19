import type { AgentDataCategory, AgentPermission, AgentPermissionKey, AgentPermissionsResponse } from "@the-plan/contracts/agent";
import type { Pool, PoolClient } from "pg";
import { AiError } from "../errors.js";
import type { AiEnvironment } from "../runtime.js";

type Db = Pick<Pool | PoolClient, "query">;

/** Proprietario locale (unico utente dell'installazione): distinto dall'account AI e dalla connessione. */
export const localOwner = "local-owner";

/** Sprint 05.7 · categorie di dati e consumatori reali (strumenti o Context Engine) che le usano. */
export const dataCategories: AgentPermissionsResponse["categories"] = [
  { id: "missions", label: "Missioni", consumers: ["missions.search", "missions.get", "missions.tree", "briefing e situazioni", "proposte di missione"] },
  { id: "areas", label: "Aree, obiettivi e progetti", consumers: ["areas.overview"] },
  { id: "calendar", label: "Calendario e disponibilità", consumers: ["calendar.range", "planning.availability", "briefing e situazioni", "proposte di pianificazione"] },
  { id: "history", label: "Storico delle modifiche", consumers: ["missions.get (storico)"] },
  { id: "imports", label: "Conversazioni importate", consumers: ["imports.search", "imports.read"] },
  { id: "memory", label: "Memoria personale", consumers: ["Context Engine (solo ricordi confermati e condivisi con la connessione)"] },
  { id: "conversations", label: "Cronologia delle conversazioni", consumers: ["Context Engine (turni recenti della conversazione)"] },
  { id: "strategy", label: "Strategia (visione, obiettivi, relazioni, indicatori, stagioni, revisioni, scenari, dossier, diario)", consumers: ["strategy.*", "Strategic Advisor locale", "Guided Analysis"] },
  { id: "economy", label: "Economia (saldi, flussi, proiezioni e parti economiche di scenari, dossier e stagioni)", consumers: ["strategy.simulate (Economia)", "parti economiche di strategy.*", "savings.*", "proposals.savings"] },
  // Sprint 07 · Personal Worlds. `health` is separate from `body`: injuries, recovery, measurements, clinical documents and every summary derived from them.
  { id: "body", label: "THE BODY: allenamento (schede, sessioni, serie, storico e preferiti; il catalogo anatomico ed esercizi è pubblico)", consumers: ["body.*"] },
  { id: "health", label: "THE BODY: salute (infortuni, interventi, percorsi di recupero, limitazioni, misurazioni, documenti clinici e riepiloghi derivati)", consumers: ["body.recovery.*", "limitazioni nelle proposte di THE BODY"] },
  { id: "academy", label: "THE ACADEMY: studio (riservato, Sprint 07)", consumers: ["academy.*"] },
  { id: "briefcase", label: "THE BRIEFCASE: dati professionali", consumers: ["briefcase.*", "proposals.briefcase"] },
  { id: "break", label: "THE BREAK: percorso, pratica e produzioni musicali", consumers: ["break.*", "proposals.break"] },
  { id: "cypher", label: "THE CYPHER: testi, bozze, idee, lessico personale, diario artistico e metadati delle registrazioni (mai l'audio)", consumers: ["cypher.*", "proposals.cypher"] },
  { id: "mind", label: "THE MIND: solo riflessioni, pensieri e check-in esplicitamente contrassegnati come condivisibili con JARVIS (privati per impostazione predefinita)", consumers: ["mind.*", "proposals.mind", "Reflective Companion"] },
];
const categoryIds = dataCategories.map((category) => category.id);

export const permissionKeys: AgentPermissionKey[] = [
  ...categoryIds.map((id) => `read.${id}` as const), ...categoryIds.map((id) => `share.${id}` as const), "propose.missions", "propose.planning", "propose.strategy", "propose.economy", "propose.body", "propose.academy", "propose.briefcase", "propose.break", "propose.cypher", "propose.mind",
];

export const permissionDescriptions = Object.fromEntries(permissionKeys.map((key) => {
  const [tier, id] = key.split(".") as [string, string];
  const label = dataCategories.find((category) => category.id === id)?.label.toLowerCase();
  if (tier === "read") return [key, `Consultare localmente: ${label}. Nessun invio al modello.`];
  if (tier === "share") return [key, `Inviare alla connessione AI selezionata i dati consultati: ${label}. Richiede anche la consultazione locale.`];
  if (id === "economy") return [key, "Preparare versamenti, prelievi e correzioni di un risparmio già avvenuti, e la cifra obiettivo di una missione, da confermare nella chat. Mai pagamenti, entrate o spese."];
  if (id === "body") return [key, "Preparare proposte per THE BODY: schede, sessioni pianificate e loro collocazione nel calendario (nessuna scrittura senza la tua conferma, nessuna indicazione clinica)."];
  if (id === "break") return [key, "Preparare missioni di pratica musicale e sessioni di THE BREAK da confermare."];
  if (id === "briefcase") return [key, "Preparare missioni di THE BRIEFCASE da confermare esplicitamente."];
  if (id === "cypher") return [key, "Preparare proposte per THE CYPHER (idee, esercizi, annotazioni come ipotesi, missioni): nessun testo riscritto, nessuna scrittura senza la tua conferma."];
  if (id === "mind") return [key, "Preparare proposte per THE MIND (pensieri, collegamenti o missioni esplicite nell'area Lavoro Mentale): nessuna scrittura senza la tua conferma, nessuna diagnosi."];
  if (id === "academy") return [key, "Preparare proposte per THE ACADEMY (nessuna scrittura senza la tua conferma)."];
  return [key, id === "missions"
    ? "Preparare proposte di creazione o modifica di missioni (nessuna scrittura senza la tua conferma)."
    : id === "strategy"
      ? "Preparare proposte strategiche: obiettivi, relazioni, indicatori, stagioni, revisioni, flussi economici previsti (nessuna scrittura senza la tua conferma)."
      : "Preparare proposte di pianificazione con lo Smart Planning (nessuna scrittura senza la tua conferma)."];
})) as Record<AgentPermissionKey, string>;

/** `share.<cat>` è effettivo solo insieme a `read.<cat>`: condividere implica aver potuto consultare. */
export function canShare(permissions: Set<AgentPermissionKey>, category: AgentDataCategory) {
  return permissions.has(`read.${category}`) && permissions.has(`share.${category}`);
}

/**
 * Personale e collaudo live (provider reali): nulla esce dal computer senza un consenso esplicito.
 * Demo e test: dati fittizi e solo simulatore.
 */
export function defaultPermissions(environment: AiEnvironment): Record<AgentPermissionKey, boolean> {
  const value = environment === "demo" || environment === "test";
  return Object.fromEntries(permissionKeys.map((key) => [key, value])) as Record<AgentPermissionKey, boolean>;
}

interface Row { permission: AgentPermissionKey; connection_scope: string; granted: boolean; updated_at: Date }

export async function listPermissions(db: Db, environment: AiEnvironment): Promise<AgentPermissionsResponse> {
  const { rows } = await db.query<Row>("select permission,connection_scope,granted,updated_at from the_plan.ai_agent_permissions where environment=$1 order by permission,connection_scope", [environment]);
  return {
    environment,
    defaults: defaultPermissions(environment),
    descriptions: permissionDescriptions,
    categories: dataCategories,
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
