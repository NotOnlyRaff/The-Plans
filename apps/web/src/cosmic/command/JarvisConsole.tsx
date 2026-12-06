import { useEffect, useState, type FormEvent, type RefObject } from "react";
import type { AiStatusResponse } from "@the-plan/contracts";
import { aiChangeEvent, panelStatus } from "../../jarvis/aiClient";
import { resolveLocalCommand, type CommandAction } from "./localCommands";

export function JarvisConsole({ inputRef, onAction }: {
  inputRef: RefObject<HTMLInputElement | null>;
  onAction: (action: CommandAction) => void;
}) {
  const [input, setInput] = useState("");
  const [message, setMessage] = useState("Digita “help” per i comandi locali.");
  const aiState = useAiSummary();

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const action = resolveLocalCommand(input);
    setMessage(action.message);
    setInput("");
    if (action.kind !== "message") onAction(action);
  }

  return (
    <section className="cc-console" aria-label="Console Jarvis locale">
      <div className="cc-console__ring cc-console__ring--outer" aria-hidden="true" />
      <div className="cc-console__ring cc-console__ring--inner" aria-hidden="true" />
      <div className="cc-console__ticks" aria-hidden="true" />
      <div className="cc-console__body">
        <div className="cc-console__glyph" aria-hidden="true"><span /><span /><span /></div>
        <p className="cc-console__eyebrow">INTERFACCIA DI COMANDO · LOCALE</p>
        <h2>JARVIS</h2>
        <p className="cc-console__state"><i aria-hidden="true" /> Console locale attiva · {aiState}</p>
        <p className="cc-console__response" role="status" tabIndex={0}>{message}</p>
        <form className="cc-console__form" onSubmit={submit}>
          <label className="sr-only" htmlFor="jarvis-command">Comando locale</label>
          <span aria-hidden="true">›</span>
          <input id="jarvis-command" ref={inputRef} value={input} onChange={(event) => setInput(event.target.value)} placeholder="Comando locale" autoComplete="off" />
          <button type="submit" aria-label="Esegui comando">↵</button>
        </form>
      </div>
    </section>
  );
}

/** Sprint 05.1 · stato sintetico di JARVIS AI; se l'API AI non risponde la console locale resta pienamente utilizzabile. */
function useAiSummary() {
  const [summary, setSummary] = useState("AI non collegata");
  useEffect(() => {
    let live = true;
    const load = () => fetch("/api/ai/status").then((response) => response.ok ? response.json() as Promise<AiStatusResponse> : null).then((status) => {
      if (!live || !status) return;
      const active = status.connections.find((connection) => connection.active);
      setSummary(active ? `AI: ${panelStatus(active, false).label.toLowerCase()}` : "AI non collegata");
    }, () => undefined);
    void load();
    window.addEventListener(aiChangeEvent, load);
    return () => { live = false; window.removeEventListener(aiChangeEvent, load); };
  }, []);
  return summary;
}
