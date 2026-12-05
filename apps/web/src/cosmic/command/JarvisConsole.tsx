import { useState, type FormEvent, type RefObject } from "react";
import { resolveLocalCommand, type CommandAction } from "./localCommands";

export function JarvisConsole({ inputRef, onAction }: {
  inputRef: RefObject<HTMLInputElement | null>;
  onAction: (action: CommandAction) => void;
}) {
  const [input, setInput] = useState("");
  const [message, setMessage] = useState("Digita “help” per i comandi locali.");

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
        <p className="cc-console__state"><i aria-hidden="true" /> Console locale attiva · AI non collegata</p>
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
