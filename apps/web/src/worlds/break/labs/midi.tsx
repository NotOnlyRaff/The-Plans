import { useEffect, useRef, useState } from "react";
import { parseMidi, type MidiEvent } from "./music";
import type { LabAudioAction } from "./labShared";

type Port = { id: string; label: string };
export function MidiInput({ play, onEvent, release }: { play: LabAudioAction; onEvent: (event: MidiEvent) => void; release: () => void }) {
  const [access, setAccess] = useState<MIDIAccess>();
  const [devices, setDevices] = useState<Port[]>([]);
  const [inputId, setInputId] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const releaseRef = useRef(release);
  const eventRef = useRef(onEvent);
  const epoch = useRef(0);

  useEffect(() => {
    eventRef.current = onEvent;
    releaseRef.current = release;
  }, [onEvent, release]);

  async function connect() {
    if (!navigator.requestMIDIAccess) return;
    const current = ++epoch.current;
    setBusy(true);
    setMessage("");
    void play(() => undefined);
    try {
      const session = await navigator.requestMIDIAccess({ sysex: false });
      if (current !== epoch.current) return;
      const inputs = ports(session);
      setDevices(inputs);
      setInputId(inputs[0]?.id ?? "");
      setAccess(session);
    } catch {
      if (current === epoch.current) setMessage("Accesso MIDI non concesso o dispositivo non disponibile.");
    } finally { if (current === epoch.current) setBusy(false); }
  }

  useEffect(() => () => { epoch.current++; }, []);

  useEffect(() => {
    if (!access) return;
    const change = () => {
      const next = ports(access);
      setDevices(next);
      setInputId((id) => next.some((device) => device.id === id) ? id : next[0]?.id ?? "");
      releaseRef.current();
    };
    access.addEventListener("statechange", change);
    return () => access.removeEventListener("statechange", change);
  }, [access]);

  useEffect(() => {
    const input = access?.inputs.get(inputId);
    if (!input) return;
    const listener = (raw: MIDIMessageEvent) => {
      const message = parseMidi(raw.data);
      if (message) eventRef.current(message);
    };
    input.addEventListener("midimessage", listener);
    return () => {
      input.removeEventListener("midimessage", listener);
      releaseRef.current();
    };
  }, [access, inputId]);

  function stop() {
    epoch.current++;
    setBusy(false);
    setAccess(undefined);
    setDevices([]);
    setInputId("");
    release();
  }

  return <div className="break-lab-controls">
    {typeof navigator.requestMIDIAccess !== "function" ? <p>Web MIDI non è disponibile qui. Puoi usare la tastiera, il mouse o il tocco.</p>
      : access ? <>
        <label>Ingresso MIDI<select value={inputId} disabled={!devices.length} onChange={(event) => setInputId(event.target.value)}>
          {!devices.length && <option value="">Nessun dispositivo rilevato</option>}
          {devices.map((device) => <option key={device.id} value={device.id}>{device.label}</option>)}
        </select></label>
        <button type="button" onClick={stop}>Disconnetti MIDI</button>
      </> : <button type="button" disabled={busy} onClick={() => void connect()}>{busy ? "Richiesta in corso…" : "Abilita ingresso MIDI"}</button>}
    {message && <p role="alert">{message}</p>}
  </div>;
}

function ports(access: MIDIAccess) {
  return [...access.inputs.values()].filter((input) => input.state === "connected").map((input) => ({ id: input.id, label: input.name ?? "Dispositivo MIDI" }));
}
