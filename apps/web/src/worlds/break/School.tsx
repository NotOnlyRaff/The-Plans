import { useState } from "react";
import type { BreakItem } from "@the-plan/contracts/world-break";
import type { BreakLegacyCatalogWeek } from "@the-plan/contracts/world-break-catalog";
import { addBreak, asText, breakHref, changeBreak, missionMusicHref, useBreakRows, useCatalog } from "./client";
import { overlayLegacyCatalog } from "./legacy-overlay";
import { BreakEditor, BreakHeading } from "./Records";

const fold = (text: string) => text.toLocaleLowerCase("it").normalize("NFD").replace(/\p{Diacritic}/gu, "");

export function School({ moduleId, weekId }: { moduleId: string; weekId: string }) {
  const catalog = useCatalog();
  const legacy = useBreakRows("legacy");
  const userModules = useBreakRows("module");
  const userWeeks = useBreakRows("week", { parentKey: moduleId }, Boolean(moduleId));
  const [query, setQuery] = useState("");
  const [adding, setAdding] = useState<"module" | "week" | "">("");
  if (catalog.error || legacy.error) return <p role="alert">{catalog.error || legacy.error}</p>;
  if (!catalog.data || !legacy.data) return <p role="status">Caricamento del percorso…</p>;
  const original = overlayLegacyCatalog(catalog.data, legacy.data);
  const own = userModules.data ?? [];
  const module = original.modules.find((entry) => entry.id === moduleId) ?? own.find((entry) => entry.id === moduleId);
  const customWeeks = userWeeks.data ?? [];
  const week = module && "weeks" in module ? module.weeks.find((entry) => entry.id === weekId) : undefined;
  const customWeek = customWeeks.find((entry) => entry.id === weekId || entry.data.catalogId === weekId);
  if (week || customWeek) {
    return <SchoolWeek key={weekId} moduleId={moduleId} id={weekId} original={week} custom={customWeek} imported={original.progress} />;
  }
  const phrase = fold(query.trim());
  const matches = (entry: string) => !phrase || fold(entry).includes(phrase);
  const filtered = original.modules.filter((row) => matches(row.title + " " + row.weeks.map((part) =>
    part.title + " " + part.goal + " " + part.tasks.map((task) => task.text).join(" ")).join(" ")));

  return <>
    <BreakHeading title={module?.title ?? "The School"}>
      {module && <a href={breakHref("school")}>Torna al percorso</a>}
      {!module && <p>Il percorso originale unisce cultura, ascolto e tecnica. Le 24 settimane restano una traccia da adattare alla tua pratica.</p>}
    </BreakHeading>
    {!module && <details className="brk-panel"><summary>Metodo e cinque discipline</summary>
      <p>Contesto → teoria → ascolto → tecnica → esercizio creativo → verifica.</p>
      {catalog.data.disciplines.map((entry) => <div key={entry.id}><h3>{entry.title}</h3><p>{entry.description}</p></div>)}
      <a href="#/mondo/academy">Apri editor e ripassi in THE ACADEMY</a>
    </details>}
    <section className="brk-panel">
      <div className="brk-actions">
        <label>{module ? "Cerca una settimana" : "Cerca nel percorso"}<input type="search" value={query} onChange={(e) => setQuery(e.target.value)} /></label>
        <button type="button" disabled={Boolean(adding)} onClick={() => setAdding(module ? "week" : "module")}>{module ? "Aggiungi settimana" : "Aggiungi modulo"}</button>
      </div>
      {adding && <BreakEditor kind={adding} fixedData={module ? { parentKey: module.id } : undefined}
        onClose={() => setAdding("")} onDone={() => setAdding("")} />}
      {userModules.error && <p role="alert">{userModules.error}</p>}{userWeeks.error && <p role="alert">{userWeeks.error}</p>}
      <ul className="brk-list">{module ? <>
        {"weeks" in module && module.weeks.filter((row) => matches(row.title + " " + row.goal)).map((row) => <li key={row.id}>
          <a href={breakHref(`school/${module.id}/${row.id}`)}>{customWeeks.find((part) => part.data.catalogId === row.id)?.title ?? row.title}</a><span>{asText(customWeeks.find((part) => part.data.catalogId === row.id)?.data.objective) || row.goal}</span>
        </li>)}
        {customWeeks.filter((row) => !row.data.catalogId && matches(row.title)).map((row) => <li key={row.id}><a href={breakHref(`school/${module.id}/${row.id}`)}>{row.title}</a><span>Settimana personale</span></li>)}
        {own.some((row) => row.id === module.id) && <li><a href={breakHref("item/" + module.id)}>Modifica il modulo personale</a></li>}
      </> : <>
        {filtered.map((row) => <li key={row.id}><a href={breakHref("school/" + row.id)}>{row.title}</a><span>{row.weeks.length} settimane · Percorso originale</span></li>)}
        {own.filter((row) => matches(row.title)).map((row) => <li key={row.id}><a href={breakHref("school/" + row.id)}>{row.title}</a><span>Modulo personale</span></li>)}
      </>}</ul>
    </section>
  </>;
}

type ImportedProgress = Record<string, { checked?: boolean; note?: string }>;

function SchoolWeek({ moduleId, id, original, custom, imported }: { moduleId: string; id: string; original?: BreakLegacyCatalogWeek; custom?: BreakItem; imported: ImportedProgress }) {
  const activities = useBreakRows("activity", { parentKey: id });
  const archived = useBreakRows("activity", { parentKey: id, archived: "true" });
  const settings = useBreakRows("settings");
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState("");
  const [editingWeek, setEditingWeek] = useState(false);
  const [pending, setPending] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const overlays = new Map((activities.data ?? []).filter((row) => row.data.catalogId).map((row) => [asText(row.data.catalogId), row]));
  const hidden = new Set((archived.data ?? []).map((row) => asText(row.data.catalogId)));
  const fromCatalog = (original?.tasks ?? []).filter((row) => !hidden.has(row.id)).map((row) => ({
    key: row.id, text: row.text, stored: overlays.get(row.id), checked: imported[row.id]?.checked ?? false, note: imported[row.id]?.note ?? "",
  }));
  const items = [...fromCatalog, ...(activities.data ?? []).filter((row) => !row.data.catalogId).map((row) => ({
    key: row.id, text: row.title, stored: row, checked: false, note: "",
  }))].sort((a, b) => Number(a.stored?.data.position ?? 100000) - Number(b.stored?.data.position ?? 100000));
  const working = activities.loading || archived.loading;

  async function toggle(item: typeof items[number], action: "done" | "edit" | "hide") {
    setPending(item.key);
    setError("");
    try {
      let row = item.stored;
      const done = row ? row.state === "Completata" : item.checked;
      if (!row) row = await addBreak("activity", {
        title: item.text.slice(0, 200), body: [item.text.length > 200 ? item.text : "", item.note].filter(Boolean).join("\n\n"),
        state: (action === "done" ? !done : done) ? "Completata" : "Da fare",
        data: { parentKey: id, catalogId: item.key },
      });
      else if (action === "done") row = await changeBreak(row, { state: done ? "Da fare" : "Completata" });
      if (action === "hide") await changeBreak(row, { archived: true });
      if (action === "edit") setEditing(row.id);
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Operazione non riuscita."); }
    finally { setPending(""); }
  }

  async function resume() {
    setError(""); setNotice("");
    try {
      const row = settings.data?.[0];
      const nextActivityKey = `${moduleId}--${id}`;
      if (row) await changeBreak(row, { data: { ...row.data, nextActivityKey } });
      else await addBreak("settings", { title: "Preferenze di THE BREAK", data: { nextActivityKey } });
      setNotice("Settimana salvata come punto di ripresa.");
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Salvataggio non riuscito."); }
  }

  return <>
    <a href={breakHref("school/" + moduleId)}>Torna al modulo</a>
    <BreakHeading title={custom?.title ?? original?.title ?? "Settimana"} />
    <p className="brk-text">{asText(custom?.data.objective) || original?.goal || custom?.body}</p>
    {imported[id]?.note && <details className="brk-panel"><summary>Appunti originali della settimana</summary><p className="brk-text">{imported[id].note}</p></details>}
    <div className="brk-actions">
      <button type="button" onClick={() => void resume()} disabled={!settings.data}>Riprendi da qui</button>
      <a href={breakHref("lab")}>Esercitati in The Lab</a><a href={breakHref("glossary")}>Glossario</a>
      <a href={missionMusicHref()}>Pianifica una pratica</a>
      {(custom || /^w\d+-\d+$/u.test(id)) && <button type="button" onClick={() => setEditingWeek(true)}>Modifica settimana</button>}
    </div>
    {editingWeek && <BreakEditor kind="week" initial={custom} fixedData={{ parentKey: moduleId, ...(original ? { catalogId: id } : {}) }}
      defaults={{ title: original?.title, data: { objective: original?.goal } }} onClose={() => setEditingWeek(false)} onDone={() => setEditingWeek(false)} />}
    {notice && <p role="status">{notice}</p>}
    <section className="brk-panel"><h2>Attività</h2>
      <button type="button" disabled={adding} onClick={() => setAdding(true)}>Aggiungi attività</button>
      {adding && <BreakEditor kind="activity" fixedData={{ parentKey: id }} onClose={() => setAdding(false)} onDone={() => setAdding(false)} />}
      {(error || activities.error || archived.error) && <p role="alert">{error || activities.error || archived.error}</p>}
      {working && <p role="status">Caricamento dei progressi…</p>}
      <ol className="brk-list">{items.map((item) => {
        const done = item.stored ? item.stored.state === "Completata" : item.checked;
        return <li key={item.key}><strong>{item.stored?.title ?? item.text}</strong>
          {item.stored?.body ? <p className="brk-text">{item.stored.body}</p> : item.note && <p className="brk-text">{item.note}</p>}
          <div className="brk-actions">
            <label className="brk-check"><input type="checkbox" checked={done} disabled={working || pending === item.key}
              onChange={() => void toggle(item, "done")} />Completata</label>
            <button type="button" disabled={working || pending === item.key} onClick={() => void toggle(item, "edit")}>Modifica o annota</button>
            <button type="button" disabled={working || pending === item.key} onClick={() => void toggle(item, "hide")}>Archivia</button>
            {item.stored && <a href={breakHref("item/" + item.stored.id)}>Collegamenti</a>}
          </div>
          {item.stored && editing === item.stored.id && <BreakEditor kind="activity" initial={item.stored}
            fixedData={{ parentKey: id }} onClose={() => setEditing("")} onDone={() => setEditing("")} />}
        </li>;
      })}</ol>
      {archived.data && archived.data.length > 0 && <details><summary>Attività archiviate</summary>
        <ul className="brk-list">{archived.data.map((row) => <li key={row.id}><a href={breakHref("item/" + row.id)}>{row.title}</a></li>)}</ul>
      </details>}
    </section>
  </>;
}
