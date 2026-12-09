import { motion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { readSystemDiagnostics, type ServiceStatus, type SystemDiagnostics } from "./status";

const statusLabels: Record<ServiceStatus, string> = {
  checking: "In verifica",
  available: "Operativo",
  unavailable: "Non disponibile",
  unknown: "Non verificato",
};

const statusColors: Record<ServiceStatus, string> = {
  checking: "text-slate-400",
  available: "text-emerald-300",
  unavailable: "text-rose-300",
  unknown: "text-slate-400",
};

const databaseDetailLabels: Record<SystemDiagnostics["databaseState"], string> = {
  checking: "Verifica in corso…",
  ready: "Operativo e schema compatibile",
  initializing: "Inizializzazione in corso…",
  unreachable: "Servizio PostgreSQL non raggiungibile",
  auth_failed: "Autenticazione PostgreSQL non riuscita",
  database_missing: "Database non trovato",
  migrations_required: "Migrazioni schema richieste",
  schema_incompatible: "Schema incompatibile con l'applicazione",
  env_mismatch: "Ambiente database incoerente",
  unknown: "Non verificabile finché l'API è ferma",
};

const initialDiagnostics: SystemDiagnostics = {
  api: "checking",
  database: "checking",
  databaseState: "checking",
};

function StatusRow({ name, status, detail }: { name: string; status: ServiceStatus; detail?: string }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-4 sm:px-5">
      <div>
        <dt className="font-medium text-slate-100">{name}</dt>
        {detail && <p className="mt-0.5 text-xs text-slate-400">{detail}</p>}
      </div>
      <dd className={`inline-flex items-center gap-2 text-sm ${statusColors[status]}`}>
        <span aria-hidden="true" className="size-1.5 rounded-full bg-current" />
        {statusLabels[status]}
      </dd>
    </div>
  );
}

function guidanceFor(diag: SystemDiagnostics): string | null {
  if (diag.api === "unavailable") {
    return "Avvia i servizi dal terminale del repository (pnpm dev per personale, pnpm demo:start per la demo) oppure esegui pnpm doctor.";
  }
  switch (diag.databaseState) {
    case "unreachable":
      return "Verifica che Docker Desktop (container Linux) o PostgreSQL locale siano avviati; la pagina riprova automaticamente ogni pochi secondi.";
    case "auth_failed":
      return "Controlla utente e password configurati nel file .env locale (o in DATABASE_URL) senza esporli nella UI.";
    case "database_missing":
      return "Il database configurato non esiste ancora: verifica il nome in .env o avvia l'istanza Compose del progetto.";
    case "migrations_required":
      return `Sono presenti ${diag.pendingMigrations ?? "alcune"} migrazioni pendenti. Esegui pnpm db:migrate (previo backup per il database personale).`;
    case "schema_incompatible":
    case "env_mismatch":
      return "Lo schema o il marcatore dell'ambiente non corrispondono alla versione corrente del codice. Esegui pnpm doctor per i dettagli.";
    default:
      return null;
  }
}

export function SystemStatusPage() {
  const [diag, setDiag] = useState<SystemDiagnostics>(initialDiagnostics);
  const [requestNumber, setRequestNumber] = useState(0);
  const [recoveredNotice, setRecoveredNotice] = useState(false);
  const wasDegraded = useRef(false);

  useEffect(() => {
    const request = new AbortController();
    let timer: number | undefined;

    async function refresh() {
      const next = await readSystemDiagnostics(request.signal);
      if (request.signal.aborted) return;

      const degraded = next.api !== "available" || next.database !== "available";
      if (wasDegraded.current && !degraded) {
        setRecoveredNotice(true);
      } else if (degraded) {
        setRecoveredNotice(false);
      }
      wasDegraded.current = degraded;
      setDiag(next);

      // Auto-retry cleanly while API or PostgreSQL is transiently unavailable.
      const autoRetry =
        next.api === "unavailable" ||
        next.databaseState === "unreachable" ||
        next.databaseState === "initializing";
      if (autoRetry && !request.signal.aborted) {
        timer = window.setTimeout(() => void refresh(), 4_000);
      }
    }

    void refresh();

    return () => {
      request.abort();
      if (timer !== undefined) window.clearTimeout(timer);
    };
  }, [requestNumber]);

  const hint = guidanceFor(diag);
  const degraded = diag.api !== "available" || diag.database !== "available";

  return (
    <motion.main
      initial={{ y: 8 }}
      animate={{ y: 0 }}
      transition={{ duration: 0.25 }}
      className="mx-auto flex w-full max-w-xl flex-col justify-center px-6 py-16"
    >
      <a href="#/" className="mb-6 self-start text-sm text-sky-200 hover:text-white">← Torna al Command Center</a>
      <h1 id="page-title" tabIndex={-1} className="text-4xl font-semibold tracking-tight text-white sm:text-5xl">Stato dei servizi</h1>
      <section aria-labelledby="status-heading" className="mt-10">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <h2 id="status-heading" className="text-base font-medium text-slate-200">API, ambiente e PostgreSQL</h2>
          <button
            type="button"
            className="cursor-pointer rounded-md border border-slate-600 px-3 py-1.5 text-sm text-slate-100 hover:bg-slate-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-300 disabled:cursor-wait disabled:opacity-60"
            disabled={diag.api === "checking"}
            onClick={() => {
              setRecoveredNotice(false);
              setDiag(initialDiagnostics);
              setRequestNumber((previous) => previous + 1);
            }}
          >
            Aggiorna
          </button>
        </div>
        <dl aria-live="polite" className="divide-y divide-slate-800 rounded-xl border border-slate-800 bg-slate-900">
          <StatusRow name="API locale" status={diag.api} detail={diag.environmentLabel} />
          <StatusRow
            name={diag.databaseName ? `PostgreSQL (${diag.databaseName})` : "PostgreSQL"}
            status={diag.database}
            detail={databaseDetailLabels[diag.databaseState]}
          />
        </dl>

        {recoveredNotice && !degraded && (
          <p role="status" className="mt-4 rounded-lg border border-emerald-700/60 bg-emerald-950/50 px-4 py-3 text-sm text-emerald-200">
            Connessione ripristinata: tutti i servizi risultano operativi.
          </p>
        )}

        {degraded && diag.api !== "checking" && (
          <div role="alert" className="mt-4 space-y-1.5 rounded-lg border border-amber-700/60 bg-amber-950/40 px-4 py-3 text-sm text-amber-100">
            {diag.message && <p className="font-medium">{diag.message}</p>}
            {hint && <p className="text-amber-200/90">{hint}</p>}
          </div>
        )}
      </section>
    </motion.main>
  );
}
