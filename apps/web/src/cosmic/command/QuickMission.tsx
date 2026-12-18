import { useRef, useState } from "react";
import { Plus, SlidersHorizontal } from "lucide-react";
import { sectors } from "../sectors";
import { mutateMission } from "../../missions/missionClient";

export function QuickMission({ scope }: { scope: string }) {
  const [selection, select] = useState<{scope: string; area: string}>();
  const area = selection?.scope === scope ? selection.area : scope === "none" || scope === "all" ? "" : scope;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const pending = useRef(false);
  return <form className="cc-quick" onSubmit={async event => {
    event.preventDefault();
    const input = event.currentTarget.elements.namedItem("title") as HTMLInputElement;
    const title = input.value.trim();
    if (pending.current || !title) return;
    pending.current = true;
    setBusy(true);
    setError("");
    try {
      await mutateMission("/tasks", "POST", { title, areaId: area || null });
      input.value = "";
      input.focus();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Creazione non riuscita");
    } finally { pending.current = false; setBusy(false); }
  }}>
    <input required name="title" readOnly={busy} maxLength={200} aria-label="Nuova missione" placeholder="Nuova missione" />
    <select aria-label="Mondo della nuova missione" value={area} onChange={event => select({ scope, area: event.target.value })} disabled={busy}>
      <option value="">Senza area</option>{sectors.map(s => <option key={s.id} value={s.id}>{s.title}</option>)}
    </select>
    <button type="submit" disabled={busy} aria-label="Crea missione"><Plus size={18}/>{busy ? "Attendi" : "Crea"}</button>
    <a href={"#/mission/new" + (area ? "?area=" + area : "")} aria-label="Nuova missione con dettagli" title="Crea con dettagli"><SlidersHorizontal size={17}/></a>
    {error && <p role="alert">{error}</p>}
  </form>;
}
