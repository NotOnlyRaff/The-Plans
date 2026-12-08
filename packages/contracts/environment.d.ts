/**
 * Sprint 05.8 · identità dell'ambiente: una sola fonte canonica (backend, all'avvio), letta da interfaccia, log e runtime AI.
 * - personal: il database del proprietario; provider reali selezionabili a mano, permessi prudenti (tutto spento).
 * - demo: Demo Universe (ThePlanDemo con marcatore); solo simulatore, vault disattivato.
 * - test: database usa e getta `audit`/`audit_*`; solo simulatore, vault mai su disco personale.
 * - live: database isolato per il collaudo reale autorizzato (marcatore dedicato); provider reali, vault e allegati separati,
 *   permessi prudenti come nel personale. Non è il database personale.
 * L'ambiente dei dati è distinto dal tipo di provider: "live" usa provider reali su dati di prova.
 */
export type DataEnvironment = "personal" | "demo" | "test" | "live";

export type ReadinessState =
  | "ready"
  | "initializing"
  | "unreachable"
  | "auth_failed"
  | "database_missing"
  | "migrations_required"
  | "schema_incompatible"
  | "env_mismatch";

export interface EnvironmentResponse {
  mode: DataEnvironment;
  /** Etichetta da mostrare nell'interfaccia. */
  label: string;
  /** Nome del database collegato (mai l'indirizzo o le credenziali). */
  database: string | null;
  /** Stato diagnostico del database al momento della verifica. */
  databaseState?: ReadinessState;
  ai: {
    /** Provider effettivamente registrati in questo ambiente. */
    providers: string[];
    /** true solo se esiste almeno un provider reale (OpenAI). */
    realProviders: boolean;
    vault: "dpapi" | "disabled" | "memory";
  };
  /** Allegati: cartella predefinita del personale oppure cartella dedicata all'ambiente. */
  storage: "default" | "dedicated";
}
