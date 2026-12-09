import { useEffect, useState, useSyncExternalStore } from "react";
import { breakHref } from "../client";
import { Analyzer, EffectsLab, MidiLab, SynthLab } from "./Dsp";
import { Ear } from "./Ear";
import { Harmony, Piano } from "./Harmony";
import { Range, type LabAsset, type LabAudioAction, type SaveLab } from "./labShared";
import { initialVolume, MusicAudio } from "./engine";
import { Rhythm } from "./Rhythm";
import { Sample, type UploadSample } from "./Sample";
import "./lab.css";

const workspaces = [
  ["rhythm", "Ritmo e metronomo", Rhythm], ["piano", "Pianoforte", Piano], ["harmony", "Armonia", Harmony],
  ["ear", "Ear training", Ear], ["sampling", "Campionamento", Sample], ["synth", "Sintetizzatore", SynthLab],
  ["effects", "Effetti", EffectsLab], ["analyzer", "Analizzatore", Analyzer], ["midi", "MIDI", MidiLab],
] as const;

export default function BreakLab({ initial, assets = [], onSave, onUploadSample, assetUrl }: {
  initial?: string;
  assets?: LabAsset[];
  onSave?: SaveLab;
  onUploadSample?: UploadSample;
  assetUrl?: (id: string) => string;
}) {
  const [engine] = useState(() => new MusicAudio());
  const state = useSyncExternalStore(engine.subscribe, engine.status);
  const [volume, setVolume] = useState(initialVolume);
  const [muted, setMuted] = useState(false);
  const [error, setError] = useState("");
  const active = workspaces.find(([id]) => id === initial) ?? workspaces[0];
  const [id, title, View] = active;

  useEffect(() => {
    const halt = () => { if (document.hidden) engine.stop(); };
    document.addEventListener("visibilitychange", halt);
    return () => {
      document.removeEventListener("visibilitychange", halt);
      engine.close();
    };
  }, [engine]);

  const play: LabAudioAction = async (action) => {
    setError("");
    try { await engine.action(action); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "Impossibile iniziare l’ascolto."); }
  };

  function updateOutput(next: number, mute: boolean) {
    setVolume(next);
    setMuted(mute);
    engine.setOutput(next, mute);
  }

  return <section className="break-lab" aria-label="Laboratori musicali">
    <nav className="brk-tabs" aria-label="Scegli laboratorio">{workspaces.map(([key, label]) => (
      <a key={key} href={breakHref("lab/" + key)} aria-current={key === id ? "page" : undefined}>{label}</a>
    ))}</nav>
    <div className="break-lab-card break-lab-output">
      <div><h2>{title}</h2><p>{state === "running" ? "Motore audio attivo" : "L’audio parte quando inizi a suonare o ad ascoltare."}</p></div>
      <Range label="Volume del laboratorio" value={Math.round(volume * 100)} min={0} max={70} unit="%" onChange={(value) => updateOutput(value / 100, muted)} />
      <button type="button" onClick={() => updateOutput(volume, !muted)} aria-pressed={muted}>{muted ? "Riattiva audio" : "Disattiva audio"}</button>
      <button type="button" onClick={() => engine.stop()}>Ferma tutto</button>
    </div>
    {error && <p role="alert">{error}</p>}
    <View engine={engine} play={play} assets={assets} onSave={onSave} onUploadSample={onUploadSample} assetUrl={assetUrl} />
  </section>;
}
