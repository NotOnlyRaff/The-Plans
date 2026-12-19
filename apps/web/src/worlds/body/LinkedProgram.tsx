import type { BodyProgramSummary } from "@the-plan/contracts/world-body";
import { worldHref } from "../registry";
import { useBody } from "./api";

/**
 * Sprint 09.5.A · nel Dossier di una missione di Allenamento Fisico: la scheda di THE BODY collegata, con il percorso per
 * aprirla. Le sedute della missione hanno il loro progresso; la scheda resta la fonte degli esercizi e delle prescrizioni.
 * Nessuna richiesta per le missioni degli altri mondi.
 */
export function LinkedBodyProgram({ taskId, areaId }: { taskId: string; areaId: string | null }) {
  const linked = useBody<{ items: BodyProgramSummary[] }>(areaId === "allenamento-fisico" ? `/programs?taskId=${encodeURIComponent(taskId)}&archived=true` : null);
  const items = linked.data?.items ?? [];
  if (!items.length) return null;
  return <p className="linked-program" role="note">
    <span>Scheda THE BODY</span>
    {items.map((program) => <a key={program.id} href={worldHref("body", `schede/${program.id}`)}>«{program.title}» · apri in THE BODY</a>)}
  </p>;
}
