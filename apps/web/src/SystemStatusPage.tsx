import { motion } from "motion/react";
import { useEffect, useState } from "react";
import { readSystemStatus } from "./status";
import type { ServiceStatus, SystemStatus } from "./status";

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

const initialStatus = { api: "checking", database: "checking" } as const;

function StatusRow({ name, status }: { name: string; status: ServiceStatus }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-4 sm:px-5">
      <dt className="font-medium text-slate-100">{name}</dt>
      <dd className={`inline-flex items-center gap-2 text-sm ${statusColors[status]}`}>
        <span aria-hidden="true" className="size-1.5 rounded-full bg-current" />
        {statusLabels[status]}
      </dd>
    </div>
  );
}

export function SystemStatusPage() {
  const [status, setStatus] = useState<SystemStatus>(initialStatus);
  const [requestNumber, setRequestNumber] = useState(0);

  useEffect(() => {
    const request = new AbortController();

    void readSystemStatus(request.signal).then((nextStatus) => {
      if (!request.signal.aborted) {
        setStatus(nextStatus);
      }
    });

    return () => request.abort();
  }, [requestNumber]);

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
          <h2 id="status-heading" className="text-base font-medium text-slate-200">API e database</h2>
          <button
            type="button"
            className="cursor-pointer rounded-md border border-slate-600 px-3 py-1.5 text-sm text-slate-100 hover:bg-slate-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-300 disabled:cursor-wait disabled:opacity-60"
            disabled={status.api === "checking"}
            onClick={() => {
              setStatus(initialStatus);
              setRequestNumber((previous) => previous + 1);
            }}
          >
            Aggiorna
          </button>
        </div>
        <dl aria-live="polite" className="divide-y divide-slate-800 rounded-xl border border-slate-800 bg-slate-900">
          <StatusRow name="API" status={status.api} />
          <StatusRow name="PostgreSQL" status={status.database} />
        </dl>
      </section>
    </motion.main>
  );
}
