import { useState } from "react";
import type { BodyExercise } from "@the-plan/contracts/world-body";
import { RequestError } from "../../../missions/missionClient";
import { worldHref } from "../../registry";
import { bodySend, equipmentLabel, levelLabel, patternLabel, purposeLabel } from "../api";
import { forgetSecondary } from "../hooks";
import { muscleGroup } from "../muscleGroups";
import { GroupSelector, Segmented, TogglePills } from "./GroupSelector";

const lateralityLabel = { bilateral: "Bilaterale", unilateral: "Unilaterale", alternating: "Alternato" };

/** Page `esercizi/nuovo`; the group open in the list arrives already chosen. */
export function NewExercise({ group, onSaved }: { group: string | null; onSaved: (id: string) => void }) {
  return (
    <div className="narrow">
      <header className="body-head"><div><a className="back" href={worldHref("body", "esercizi")}>← Esercizi</a><h1 id="page-title" tabIndex={-1}>Nuovo esercizio</h1></div></header>
      <ExerciseForm startGroup={group} onSaved={onSaved} />
    </div>
  );
}

/** Personal exercise: created or edited; the catalog itself is read-only. */
export function ExerciseForm({ initial, startGroup = null, onSaved, onCancel }: { initial?: BodyExercise; startGroup?: string | null; onSaved: (id: string) => void; onCancel?: () => void }) {
  const start = muscleGroup(startGroup)?.structure;
  const [form, setForm] = useState({
    nameIt: initial?.nameIt ?? "", pattern: initial?.pattern ?? "unclassified", level: initial?.level ?? "base", laterality: initial?.laterality ?? "bilateral",
    primary: initial?.primary ?? (start ? [start] : []), secondary: initial?.secondary ?? ([] as string[]), equipment: initial?.equipment ?? ([] as string[]), purposes: initial?.purposes ?? ([] as string[]),
    summary: initial?.summary ?? "", setup: initial?.setup ?? "", execution: (initial?.execution ?? []).join("\n"),
  });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const patch = (change: Partial<typeof form>) => setForm((old) => ({ ...old, ...change }));
  const submit = async () => {
    setBusy(true); setError(null);
    // What this form does not show is sent back as it was: the API replaces the whole exercise.
    const kept = initial ? { nameEn: initial.nameEn, aliases: initial.aliases, stabilizers: initial.stabilizers, movements: initial.movements, version: initial.version } : {};
    const body = { ...kept, ...form, execution: form.execution.split("\n").map((line) => line.trim()).filter(Boolean) };
    try {
      const saved = initial ? await bodySend<BodyExercise>(`/exercises/${initial.id}`, "PUT", body) : await bodySend<{ id: string }>("/exercises", "POST", body);
      forgetSecondary();
      onSaved(saved.id);
    } catch (e) { setError(e instanceof RequestError ? e.message : "Salvataggio non riuscito."); } finally { setBusy(false); }
  };
  return (
    <form className="body-form" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
      <label>Nome<input required maxLength={160} value={form.nameIt} onChange={(e) => patch({ nameIt: e.target.value })} /></label>
      <GroupSelector legend="Muscoli principali" hint="Almeno uno. Il primo scelto decide in quale gruppo compare l’esercizio." value={form.primary} onChange={(primary) => patch({ primary })} />
      <details className="drawer" open={initial ? initial.secondary.length > 0 : undefined}>
        <summary>Muscoli secondari</summary>
        <GroupSelector legend="Muscoli secondari" value={form.secondary} onChange={(secondary) => patch({ secondary })} />
      </details>
      <TogglePills legend="Attrezzatura" options={equipmentLabel} value={form.equipment} onChange={(equipment) => patch({ equipment })} />
      <div className="row">
        <Segmented legend="Livello" options={levelLabel} value={form.level} onChange={(level) => patch({ level: level as typeof form.level })} />
        <Segmented legend="Lateralità" options={lateralityLabel} value={form.laterality} onChange={(laterality) => patch({ laterality: laterality as typeof form.laterality })} />
        <label>Schema di movimento<select value={form.pattern} onChange={(e) => patch({ pattern: e.target.value })}>{Object.entries(patternLabel).map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select></label>
      </div>
      <TogglePills legend="Finalità" options={purposeLabel} value={form.purposes} onChange={(purposes) => patch({ purposes })} />
      <label>Descrizione<textarea rows={2} maxLength={1000} value={form.summary} onChange={(e) => patch({ summary: e.target.value })} /></label>
      <label>Posizione di partenza<textarea rows={2} maxLength={1000} value={form.setup} onChange={(e) => patch({ setup: e.target.value })} /></label>
      <label>Esecuzione, un passaggio per riga<textarea rows={4} value={form.execution} onChange={(e) => patch({ execution: e.target.value })} /></label>
      {error && <p className="body-error" role="alert">{error}</p>}
      <div className="actions">
        <button className="primary" disabled={busy || !form.nameIt.trim() || form.primary.length === 0}>{initial ? "Salva modifiche" : "Crea esercizio"}</button>
        {onCancel && <button type="button" onClick={onCancel}>Annulla</button>}
      </div>
    </form>
  );
}
