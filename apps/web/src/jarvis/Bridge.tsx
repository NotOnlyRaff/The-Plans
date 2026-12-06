import { useCallback, useEffect, useState, type FormEvent } from "react";
import type { ImportItemDetail, ImportLimits, ImportPreview, ImportRecord } from "@the-plan/contracts/bridge";
import type { AgentPermissionKey } from "@the-plan/contracts/agent";
import { aiRequest } from "./aiClient";
import { useMissingPermissions } from "./permissionsClient";

const errorText = (error: unknown) => error instanceof Error ? error.message : "Operazione non riuscita.";
const size = (bytes: number) => bytes < 1024 ? `${bytes} B` : bytes < 1024 * 1024 ? `${(bytes / 1024).toFixed(1)} kB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`;
const date = (value: string | null) => value ? new Date(value).toLocaleString("it-IT", { dateStyle: "medium", timeStyle: "short" }) : "data non indicata dalla fonte";
const itemStatus = { preview: "In anteprima", imported: "Importata", skipped: "Esclusa", duplicate: "Duplicato" } as const;
const recordStatus = { preview: "Anteprima da confermare", imported: "Importato", discarded: "Rimosso" } as const;
const kindLabel = { text: "Testo incollato", markdown: "Markdown", "chatgpt-export-json": "Esportazione ChatGPT (conversations.json)", "chatgpt-export-zip": "Esportazione ChatGPT (.zip)" } as const;
/** Permessi necessari per trasformare un import in proposta: lettura e condivisione degli import, proposte di missione. */
const conversionPermissions: AgentPermissionKey[] = ["read.imports", "share.imports", "propose.missions"];
const permissionText: Partial<Record<AgentPermissionKey, string>> = {
  "read.imports": "consultazione locale delle conversazioni importate",
  "share.imports": "condivisione delle conversazioni importate con il modello",
  "propose.missions": "preparazione di proposte di missione",
};

type Source = "paste" | "file" | "archive";

function toBase64(buffer: ArrayBuffer) {
  const bytes = new Uint8Array(buffer);
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

/**
 * Sprint 05.8 · ChatGPT Bridge: importazione manuale e da esportazione ufficiale, con anteprima e scelta.
 * Nessuna chiamata AI durante l'import; nessun accesso a cookie, scraping o endpoint privati. Trasformare un import in
 * attività è un passo separato: richiede permessi espliciti e produce una proposta che resta da confermare.
 */
export function Bridge({ connectionId, simulated, onAskJarvis, onOpenPermissions }: {
  connectionId: string | null;
  /** Demo/test: il simulatore riceve un comando etichettato, non una richiesta reale. */
  simulated: boolean;
  onAskJarvis: (content: string, title: string) => void;
  onOpenPermissions: () => void;
}) {
  const [source, setSource] = useState<Source>("paste");
  const [title, setTitle] = useState("");
  const [origin, setOrigin] = useState("");
  const [text, setText] = useState("");
  const [markdown, setMarkdown] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [limits, setLimits] = useState<ImportLimits>();
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [records, setRecords] = useState<ImportRecord[]>([]);
  const [opened, setOpened] = useState<ImportPreview | null>(null);
  const [detail, setDetail] = useState<ImportItemDetail | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [message, setMessage] = useState<string>();
  const permissions = useMissingPermissions(conversionPermissions, connectionId);

  const refresh = useCallback(() => aiRequest<ImportRecord[]>("/ai/imports").then(setRecords, (reason) => setError(errorText(reason))), []);
  useEffect(() => { void refresh(); aiRequest<ImportLimits>("/ai/imports/limits").then(setLimits, () => undefined); }, [refresh]);

  async function run(action: () => Promise<void>) {
    setBusy(true); setError(undefined); setMessage(undefined);
    try { await action(); } catch (reason) { setError(errorText(reason)); } finally { setBusy(false); }
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    void run(async () => {
      let body: object;
      if (source === "paste") body = { kind: markdown ? "markdown" : "text", text, ...(title.trim() ? { title: title.trim() } : {}), ...(origin.trim() ? { origin: origin.trim() } : {}) };
      else if (!file) throw new Error("Scegli un file.");
      else if (limits && file.size > limits.maxUploadBytes) throw new Error(`File oltre il limite di ${size(limits.maxUploadBytes)}.`);
      else if (source === "file") body = { kind: /\.(md|markdown)$/iu.test(file.name) ? "markdown" : "text", text: await file.text(), title: title.trim() || file.name, ...(origin.trim() ? { origin: origin.trim() } : {}) };
      else body = { kind: "chatgpt-export", filename: file.name, dataBase64: toBase64(await file.arrayBuffer()) };
      const next = await aiRequest<ImportPreview>("/ai/imports", { method: "POST", body: JSON.stringify(body) });
      setPreview(next);
      setSelected(new Set(next.items.length === 1 && next.items[0]!.status === "preview" ? [next.items[0]!.id] : []));
      void refresh();
    });
  }

  const confirm = () => void run(async () => {
    if (!preview) return;
    const done = await aiRequest<ImportPreview>(`/ai/imports/${preview.id}/confirm`, { method: "POST", body: JSON.stringify({ itemIds: [...selected] }) });
    setPreview(null); setOpened(done); setText(""); setFile(null);
    setMessage(`Importate ${done.importedCount} su ${done.itemCount} ${done.itemCount === 1 ? "conversazione" : "conversazioni"}. Nessuna attività o memoria è stata creata.`);
    await refresh();
  });
  const discard = (id: string) => void run(async () => {
    if (!window.confirm("Rimuovere questa importazione? Le conversazioni importate non saranno più consultabili da JARVIS; il file originale sul tuo computer non viene toccato.")) return;
    await aiRequest(`/ai/imports/${id}`, { method: "DELETE" });
    if (preview?.id === id) setPreview(null);
    if (opened?.id === id) setOpened(null);
    setMessage("Importazione rimossa."); await refresh();
  });
  const open = (id: string) => void run(async () => { setOpened(await aiRequest<ImportPreview>(`/ai/imports/${id}`)); setDetail(null); });
  const read = (id: string) => void run(async () => setDetail(await aiRequest<ImportItemDetail>(`/ai/import-items/${id}`)));

  function ask(itemId: string, itemTitle: string) {
    const content = simulated
      ? `#mock:import ${itemId} ${itemTitle}`
      : `Analizza la conversazione importata «${itemTitle}» (id ${itemId}) e preparami una proposta di missioni con eventuali sottotask e passi di studio. Non creare nulla senza la mia conferma.`;
    onAskJarvis(content, `Proposta da «${itemTitle}»`.slice(0, 160));
  }

  const toggle = (id: string) => setSelected((current) => { const next = new Set(current); if (next.has(id)) next.delete(id); else next.add(id); return next; });
  const view = preview ?? opened;

  return (
    <div className="jv-ai__panel jv-bridge">
      <p className="jv-ai__detail">
        ChatGPT Bridge: porta qui conversazioni che hai già, incollandole o caricando l'esportazione ufficiale dei dati di ChatGPT.
        L'importazione resta su questo computer e non usa l'AI: nulla viene inviato al modello e non vengono create missioni o memorie.
      </p>
      {error && <p role="alert" className="jv-ai__alert">{error}</p>}
      {message && <p role="status" className="jv-ai__detail">{message}</p>}

      {!preview && (
        <form className="jv-ai__box" onSubmit={submit}>
          <h3>Nuova importazione</h3>
          <div className="jv-ai__modes" role="radiogroup" aria-label="Origine del contenuto">
            {([["paste", "Testo incollato"], ["file", "File .txt o .md"], ["archive", "Esportazione ChatGPT"]] as const).map(([id, label]) => (
              <button key={id} type="button" role="radio" aria-checked={source === id} aria-pressed={source === id} onClick={() => { setSource(id); setFile(null); }}>{label}</button>
            ))}
          </div>
          {source !== "archive" && <label>Titolo (facoltativo)<input value={title} maxLength={160} onChange={(event) => setTitle(event.target.value)} /></label>}
          {source !== "archive" && <label>Provenienza (facoltativa)<input value={origin} maxLength={120} placeholder="Es. ChatGPT, conversazione sul piano di studio" onChange={(event) => setOrigin(event.target.value)} /></label>}
          {source === "paste" && <>
            <label>Conversazione<textarea value={text} rows={6} onChange={(event) => setText(event.target.value)} placeholder={"Utente: …\nAssistente: …"} /></label>
            <label className="jv-ai__check"><input type="checkbox" checked={markdown} onChange={(event) => setMarkdown(event.target.checked)} /> Il testo è in Markdown</label>
          </>}
          {source !== "paste" && (
            <label>{source === "file" ? "File di testo o Markdown" : "conversations.json oppure l'archivio .zip scaricato da ChatGPT (Impostazioni › Controlli dati › Esporta)"}
              <input type="file" accept={source === "file" ? ".txt,.md,.markdown,text/plain,text/markdown" : ".json,.zip,application/json,application/zip"} onChange={(event) => setFile(event.target.files?.[0] ?? null)} />
            </label>
          )}
          {limits && <p className="jv-ai__detail">Limiti: file fino a {size(limits.maxUploadBytes)}, al massimo {limits.maxConversations} conversazioni per archivio.</p>}
          <button type="submit" disabled={busy || (source === "paste" ? !text.trim() : !file)}>Mostra l'anteprima</button>
        </form>
      )}

      {view && (
        <section className="jv-ai__box" aria-label={preview ? "Anteprima dell'importazione" : "Importazione"}>
          <h3>{view.title} <small>· {recordStatus[view.status]}</small></h3>
          <p className="jv-ai__detail">
            {kindLabel[view.kind]} · provenienza: {view.origin || "non indicata"}{view.filename ? ` · file ${view.filename}` : ""} · {size(view.sizeBytes)} ·
            {" "}{view.itemCount} {view.itemCount === 1 ? "conversazione" : "conversazioni"} · caricato il {date(view.createdAt)}
          </p>
          {view.warnings.map((warning) => <p key={warning} className="jv-ai__warning">{warning}</p>)}
          {preview && view.items.length > 1 && (
            <div className="jv-ai__actions">
              <button type="button" onClick={() => setSelected(new Set(view.items.filter((item) => item.status === "preview").map((item) => item.id)))}>Seleziona tutte</button>
              <button type="button" onClick={() => setSelected(new Set())}>Nessuna</button>
            </div>
          )}
          <ul className="jv-bridge__items">
            {view.items.map((item) => (
              <li key={item.id} data-status={item.status}>
                {preview
                  ? <label className="jv-ai__check"><input type="checkbox" disabled={item.status !== "preview"} checked={selected.has(item.id)} onChange={() => toggle(item.id)} /> <strong>{item.title}</strong></label>
                  : <strong>{item.title}</strong>}
                <small>{itemStatus[item.status]}{item.duplicateOf ? " (già importata in precedenza)" : ""} · {item.messageCount} {item.messageCount === 1 ? "messaggio" : "messaggi"} · {item.chars.toLocaleString("it-IT")} caratteri · {date(item.createdAt)}</small>
                {item.warnings.map((warning) => <small key={warning} className="jv-ai__warning">{warning}</small>)}
                <div className="jv-ai__actions">
                  <button type="button" onClick={() => read(item.id)} disabled={busy}>Leggi il contenuto</button>
                  {!preview && item.status === "imported" && <button type="button" onClick={() => ask(item.id, item.title)} disabled={busy || !connectionId || Boolean(permissions?.missing.length)}>Chiedi a JARVIS una proposta</button>}
                </div>
              </li>
            ))}
          </ul>
          {preview
            ? <div className="jv-ai__actions">
                <button type="button" onClick={confirm} disabled={busy || !selected.size}>Importa le selezionate ({selected.size})</button>
                <button type="button" onClick={() => discard(view.id)} disabled={busy}>Scarta</button>
              </div>
            : <ConversionSteps missing={permissions?.missing ?? null} connected={Boolean(connectionId)} simulated={simulated} onOpenPermissions={onOpenPermissions} />}
        </section>
      )}

      {detail && (
        <section className="jv-ai__box" aria-label="Contenuto importato">
          <h3>{detail.title} <small>· contenuto originale, fonte non fidata</small></h3>
          <ol className="jv-bridge__messages">
            {detail.messages.slice(0, 200).map((item, index) => (
              <li key={index} data-role={item.role}><small>{{ user: "Utente", assistant: "Assistente", other: "Altro" }[item.role]}{item.createdAt ? ` · ${date(item.createdAt)}` : ""}</small><p>{item.text}</p></li>
            ))}
          </ol>
          {detail.messages.length > 200 && <p className="jv-ai__detail">Mostrati i primi 200 messaggi su {detail.messages.length}.</p>}
          <button type="button" onClick={() => setDetail(null)}>Chiudi</button>
        </section>
      )}

      <section className="jv-ai__box" aria-label="Importazioni precedenti">
        <h3>Importazioni</h3>
        {!records.length && <p className="jv-ai__detail">Nessuna importazione.</p>}
        <ul className="jv-bridge__records">
          {records.filter((record) => record.status !== "discarded").map((record) => (
            <li key={record.id}>
              <span><strong>{record.title}</strong> <small>· {recordStatus[record.status]} · {record.importedCount}/{record.itemCount} · {date(record.importedAt ?? record.createdAt)}</small></span>
              <span className="jv-ai__actions">
                <button type="button" onClick={() => record.status === "preview" ? void run(async () => { const next = await aiRequest<ImportPreview>(`/ai/imports/${record.id}`); setPreview(next); setSelected(new Set()); }) : open(record.id)} aria-label={`Apri ${record.title}`}>Apri</button>
                <button type="button" onClick={() => discard(record.id)} aria-label={`Rimuovi ${record.title}`}>Rimuovi</button>
              </span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

/** I passi della conversione, con il motivo esplicito quando un'autorizzazione manca. */
function ConversionSteps({ missing, connected, simulated, onOpenPermissions }: { missing: AgentPermissionKey[] | null; connected: boolean; simulated: boolean; onOpenPermissions: () => void }) {
  return (
    <details className="jv-bridge__steps" open={Boolean(missing?.length) || !connected}>
      <summary>Trasformare una conversazione in attività</summary>
      <ol>
        <li>Importazione: fatta, solo in locale.</li>
        <li>Autorizzazione: {missing === null ? "verifica non disponibile." : missing.length
          ? <>{missing.length === 1 ? "manca" : "mancano"} {missing.map((key) => permissionText[key] ?? key).join(", ")}. <button type="button" className="jv-ai__link" onClick={onOpenPermissions}>Apri Autorizzazioni</button></>
          : "concessa per la connessione attiva."}</li>
        <li>Analisi: JARVIS legge gli estratti pertinenti {simulated ? "(qui il simulatore, nessuna AI reale)" : "e li invia alla connessione attiva"}{connected ? "." : ": serve una connessione attiva."}</li>
        <li>Proposta e anteprima: compaiono nella Chat, nulla è ancora creato.</li>
        <li>Approvazione e applicazione: solo premendo «Conferma» sulla proposta.</li>
      </ol>
    </details>
  );
}
