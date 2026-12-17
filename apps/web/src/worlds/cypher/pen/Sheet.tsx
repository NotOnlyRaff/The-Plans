import { useState } from "react";
import type { CypherSection } from "@the-plan/contracts/world-cypher";
import type { EditorApi } from "./Editor";
import { addSection, sectionName } from "./notebook";

/**
 * The page: title, verses, nothing else. The names of the sections appear only when there is more than one (or when the
 * owner gave one); their tools live in «Sezioni e struttura».
 */
export function Sheet({ api, marked, target }: { api: EditorApi; /** Verses with a comment, shown only while the comments are open. */ marked: ReadonlySet<string>; target: string | null }) {
  const { draft, readOnly } = api;
  const { sections } = draft;
  const blank = sections.every((section) => section.lines.every((line) => !line.trim()));
  const [fresh, setFresh] = useState("");
  const change = (id: string, patch: Partial<CypherSection>) => api.setSections(sections.map((section) => (section.id === id ? { ...section, ...patch } : section)));
  function add() {
    const next = addSection(sections);
    setFresh(next.at(-1)!.id);
    api.setSections(next);
  }
  return <div className="cy-sheet cy-paper">
    <div className="cy-grow-field cy-sheet__title">
      <div aria-hidden="true">{draft.title || " "}</div>
      <textarea aria-label="Titolo" rows={1} value={draft.title} maxLength={160} readOnly={readOnly} placeholder="Titolo" spellCheck={false}
        onChange={(event) => api.update({ title: event.target.value.replace(/\r?\n/gu, " ") })} onFocus={(event) => { if (event.target.value === "Senza titolo") event.target.select(); }}
        onBlur={() => { if (!draft.title.trim()) api.update({ title: api.text.title }); }}
        onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); document.querySelector<HTMLTextAreaElement>(".cy-sheet__lines textarea")?.focus(); } }} />
    </div>
    {sections.map((section, index) => <section key={section.id} className="cy-sheet__section" aria-label={sectionName(sections, section.id)}>
      {(sections.length > 1 || section.label.trim()) && <h2>{sectionName(sections, section.id)}</h2>}
      <Lines section={section} label={`Versi di ${sectionName(sections, section.id)}`} readOnly={readOnly} autoFocus={(blank && index === 0 && !readOnly) || section.id === fresh} placeholder={blank && index === 0}
        marked={marked} target={target} onChange={(lines) => change(section.id, { lines })} onCaret={(line) => api.setCaret({ sectionId: section.id, line })} />
    </section>)}
    {!readOnly && <button type="button" className="cy-sheet__add" onClick={add}>+ Sezione</button>}
  </div>;
}

/**
 * One field per section. The copy underneath wraps exactly like the field: it gives the height (no inner scrollbar on any
 * browser) and the place of every verse, for the marks of the comments and for «go to the verse».
 */
function Lines({ section, onChange, onCaret, label, readOnly, autoFocus, placeholder, marked, target }: {
  section: CypherSection; onChange: (lines: string[]) => void; onCaret: (line: number) => void; label: string; readOnly: boolean; autoFocus: boolean; placeholder: boolean;
  marked: ReadonlySet<string>; target: string | null;
}) {
  return <div className="cy-grow-field cy-sheet__lines">
    <div aria-hidden="true">{section.lines.map((line, index) => {
      const id = `${section.id}:${index}`;
      return <p key={index} data-line={id} data-marked={marked.has(id) || undefined} data-target={target === id || undefined}>{line || "​"}</p>;
    })}</div>
    <textarea data-section={section.id} aria-label={label} spellCheck lang="it" value={section.lines.join("\n")} readOnly={readOnly} autoFocus={autoFocus} placeholder={placeholder ? "Scrivi il primo verso…" : undefined}
      onSelect={(event) => { const { value, selectionStart } = event.currentTarget; onCaret(value.slice(0, selectionStart).split("\n").length - 1); }}
      onChange={(event) => onChange(event.target.value.split("\n").map((line) => line.slice(0, 500)))} />
  </div>;
}

/** Puts the cursor on a verse of the page and brings it into view. */
export function goToLine(lineId: string) {
  const cut = lineId.lastIndexOf(":");
  const field = document.querySelector<HTMLTextAreaElement>(`textarea[data-section="${lineId.slice(0, cut)}"]`);
  if (!field) return;
  const lines = field.value.split("\n");
  const index = Number(lineId.slice(cut + 1));
  const start = lines.slice(0, index).reduce((total, line) => total + line.length + 1, 0);
  field.focus({ preventScroll: true });
  field.setSelectionRange(start, start + (lines[index]?.length ?? 0));
  const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  document.querySelector(`[data-line="${lineId}"]`)?.scrollIntoView({ block: window.innerWidth <= 1000 ? "start" : "center", behavior: calm ? "auto" : "smooth" });
}
