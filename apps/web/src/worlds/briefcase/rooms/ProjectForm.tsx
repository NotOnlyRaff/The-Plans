import { useState } from "react";
import type { WorldProject, WorldStatus } from "@the-plan/contracts";
import { leaveEditor, useDraftForm } from "../../../missions/draftGuard";
import { mutateMission } from "../../../missions/missionClient";
import { area, projectStates } from "../config";
import { message } from "./records";

export function ProjectForm({ row: opened, onSave, onCancel }: { row?: WorldProject; onSave: (row: WorldProject) => void; onCancel: () => void }) {
  const [row] = useState(opened);
  const [error, setError] = useState("");
  const draft = useDraftForm(async (form, leaving) => {
    const data = new FormData(form);
    const value = (name: string) => String(data.get(name) ?? "");
    const startDate = value("start") || null;
    const targetDate = value("end") || null;
    if (startDate && targetDate && targetDate < startDate) {
      setError("Il termine viene prima dell’inizio.");
      return false;
    }
    setError("");
    try {
      const saved = await mutateMission<WorldProject>(`${area}/projects${row ? `/${row.id}` : ""}`, row ? "PATCH" : "POST", {
        title: value("title"), description: value("body") || null, status: value("status"), startDate, targetDate,
        ...(row && { expectedUpdatedAt: row.updatedAt }),
      });
      if (!leaving) onSave(saved);
      return true;
    } catch (reason) {
      setError(message(reason, "Salvataggio non riuscito."));
      return false;
    }
  });
  return <form {...draft} className="bc-form" aria-label={row ? "Modifica progetto" : "Nuovo progetto"}>
    <label className="bc-wide">Nome del progetto<input name="title" defaultValue={row?.title} maxLength={160} required data-autofocus /></label>
    <label className="bc-wide">Descrizione<textarea name="body" defaultValue={row?.description ?? ""} rows={4} maxLength={64000} /></label>
    <label className="bc-wide">Stato<select name="status" defaultValue={row?.status ?? "ACTIVE"}>
      {(Object.keys(projectStates) as WorldStatus[]).map((id) => <option key={id} value={id}>{projectStates[id].label}</option>)}</select></label>
    <label>Inizio<input type="date" name="start" defaultValue={row?.startDate ?? ""} /></label>
    <label>Termine indicativo<input type="date" name="end" defaultValue={row?.targetDate ?? ""} /></label>
    {error && <p className="bc-wide" role="alert">{error}</p>}
    <div className="bc-wide bc-form__actions"><button type="submit" className="bc-btn bc-btn--gold">{row ? "Salva" : "Crea progetto"}</button>
      <button type="button" className="bc-btn" onClick={() => void leaveEditor(onCancel)}>Annulla</button></div>
  </form>;
}
