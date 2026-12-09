import { useState, type FormEvent, type ReactNode } from "react";
import type { MusicAudio } from "./engine";

export type LabKind = "pattern" | "progression" | "sample" | "attempt";
export type LabAsset = { id: string; title: string; kind: string; data: Record<string, unknown> };
export type SaveLab = (kind: LabKind, title: string, value: Record<string, unknown>) => Promise<void>;
export type LabAudioAction = (action: Parameters<MusicAudio["action"]>[0]) => Promise<void>;
export interface LabProps {
  engine: MusicAudio;
  play: LabAudioAction;
  assets: LabAsset[];
  onSave?: SaveLab;
}

export function Range({ label, value, min, max, step = 1, unit = "", onChange }: { label: string; value: number; min: number; max: number; step?: number; unit?: string; onChange: (value: number) => void }) {
  const decimals = step >= 1 ? 0 : (String(step).split(".")[1]?.length ?? 0);
  return <label className="break-lab-range"><span>{label}</span>
    <output>{value.toFixed(decimals)}{unit}</output>
    <input type="range" min={min} max={max} step={step} value={value} onChange={(event) => onChange(event.target.valueAsNumber)} />
  </label>;
}

export function AssetControls({ label, kind, assets, onSave, data, onLoad, children }: {
  label: string; kind: LabKind; assets: LabAsset[]; onSave?: SaveLab; data: () => (Record<string, unknown> | Promise<Record<string, unknown>>); onLoad?: (asset: LabAsset) => void; children?: ReactNode;
}) {
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);
  const items = assets.filter((asset) => asset.kind === kind);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!onSave || saving) return;
    const title = String(new FormData(event.currentTarget).get("title") ?? "").trim();
    if (!title) return;
    setSaving(true);
    setMessage("");
    try {
      await onSave(kind, title, await data());
      setMessage("Salvato nell’archivio.");
    } catch (reason) { setMessage(reason instanceof Error ? reason.message : "Impossibile salvare."); }
    finally { setSaving(false); }
  }
  if (!onSave && !items.length) return null;
  return <div className="break-lab-archive">
    {onSave && <form className="break-lab-controls" onSubmit={(event) => void submit(event)}>
      <label>{label}<input name="title" type="text" maxLength={100} required /></label>
      {children}
      <button type="submit" disabled={saving}>{saving ? "Salvataggio…" : "Salva"}</button>
    </form>}
    {message && <p role="status">{message}</p>}
    {onLoad && !!items.length && <label>Riprendi
      <select value="" onChange={(event) => { const asset = items.find((item) => item.id === event.target.value); if (asset) onLoad(asset); }}>
        <option value="">Scegli dall’archivio</option>{items.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}
      </select>
    </label>}
  </div>;
}

export const numberOr = (value: unknown, fallback: number, min: number, max: number) =>
  typeof value === "number" && Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback;
