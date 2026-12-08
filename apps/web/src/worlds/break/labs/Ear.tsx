import { useState } from "react";
import { defaultSynth } from "./engine";
import { buildExercise, earCategories, type EarCategory } from "./earModel";
import type { LabProps } from "./labShared";

type Answer = { category: EarCategory; level: "base" | "avanzato"; correct: boolean; answer: string; expected: string };
export function Ear({ engine, play, assets, onSave }: LabProps) {
  const [category, setCategory] = useState<EarCategory>("interval");
  const [level, setLevel] = useState<Answer["level"]>("base");
  const [seed, setSeed] = useState(2);
  const [heard, setHeard] = useState(false);
  const [answer, setAnswer] = useState<Answer>();
  const [history, setHistory] = useState<Answer[]>([]);
  const [message, setMessage] = useState("");
  const [saved, setSaved] = useState(false);
  const exercise = buildExercise(category, level, seed);

  function reset() {
    engine.stop();
    setSeed(Math.floor(Math.random() * 100000));
    setHeard(false);
    setAnswer(undefined);
    setMessage("");
    setSaved(false);
  }

  function listen() {
    engine.stop();
    void play((context) => {
      const start = context.currentTime + 0.05;
      for (const event of exercise.events) {
        engine.note(event.note, { at: start + event.time, duration: event.duration,
          velocity: event.velocity ?? 0.75, synth: { ...defaultSynth, shape: event.shape ?? "triangle" } });
      }
      setHeard(true);
    });
  }

  function check(selection: string) {
    if (!heard || answer) return;
    const result = { category, level, answer: selection, expected: exercise.answer, correct: selection === exercise.answer };
    setAnswer(result);
    setHistory((previous) => [result, ...previous].slice(0, 20));
  }

  async function save(result: Answer) {
    if (!onSave || saved) return;
    setSaved(true);
    try {
      await onSave("attempt", `Esercizio · ${earCategories[category]}`, result);
      setMessage("Tentativo salvato.");
    } catch (reason) { setSaved(false); setMessage(reason instanceof Error ? reason.message : "Impossibile salvare il tentativo."); }
  }

  return <section className="break-lab-card">
    <h3>Allenamento dell’orecchio</h3>
    <div className="break-lab-controls">
      <label>Esercizio<select value={category} onChange={(event) => { setCategory(event.target.value as EarCategory); reset(); }}>
        {Object.entries(earCategories).map(([id, name]) => <option value={id} key={id}>{name}</option>)}
      </select></label>
      <label>Livello<select value={level} onChange={(event) => { setLevel(event.target.value as Answer["level"]); reset(); }}>
        <option value="base">Base</option><option value="avanzato">Avanzato</option>
      </select></label>
      <button type="button" onClick={listen}>{heard ? "Riascolta esempio" : "Ascolta esempio"}</button>
      <button type="button" onClick={reset}>Nuovo esempio</button>
    </div>
    <p>{category === "pitch" ? "Confronta la seconda nota con il riferimento." :
      category === "meter" ? "Ascolta ogni quante pulsazioni torna l’accento." :
        category === "rhythm" || category === "pattern" ? "Il suono acuto indica gli attacchi, quello grave la pulsazione." : "Ascolta l’esempio e scegli la descrizione."}</p>
    <div className="break-lab-controls">{exercise.options.map((choice) => <button key={choice} type="button" disabled={!heard || !!answer} onClick={() => check(choice)}>{choice}</button>)}</div>
    {answer && <div>
      <p role="status"><strong>{answer.correct ? "Risposta corretta" : `Risposta attesa: ${answer.expected}`}</strong> · {exercise.explanation}</p>
      {onSave && <button type="button" disabled={saved} onClick={() => void save(answer)}>Salva tentativo</button>}
      {message && <p role="status">{message}</p>}
    </div>}
    {(!!history.length || assets.some((asset) => asset.kind === "attempt")) && <details>
      <summary>Storico e ripasso</summary>
      {!!history.length && <><h4>In questa sessione</h4><ol>{history.map((item, index) => <li key={index}>
        {earCategories[item.category]} · {item.level} · {item.correct ? "Corretto" : `${item.answer}; atteso ${item.expected}`}
      </li>)}</ol></>}
      {assets.some((asset) => asset.kind === "attempt") && <><h4>Archivio</h4><ol>{assets.filter((asset) => asset.kind === "attempt").slice(0, 20).map((asset) => <li key={asset.id}>
        {asset.title} · {asset.data.correct ? "Corretto" : "Da ripassare"} · {String(asset.data.expected ?? "")}
        {" "}<button type="button" onClick={() => {
          const value = asset.data.category;
          if (typeof value !== "string" || !Object.hasOwn(earCategories, value)) return;
          setCategory(value as EarCategory); setLevel(asset.data.level === "avanzato" ? "avanzato" : "base"); reset();
        }}>Ripassa</button>
      </li>)}</ol></>}
    </details>}
  </section>;
}
