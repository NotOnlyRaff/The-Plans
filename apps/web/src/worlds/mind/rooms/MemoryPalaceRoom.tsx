import { useState } from "react";
import type { MindDatePrecision, MindEntry, MindEntryDetail } from "@the-plan/contracts/world-mind";
import type { WorldPage } from "@the-plan/contracts/world-registry";
import {
  base,
  DATE_PRECISION_LABELS,
  discreetPreview,
  discreetText,
  formatMindDate,
  KIND_LABELS,
  mindFileDownloadUrl,
  mutate,
  parseTagsInput,
  request,
  toDatetimeLocalValue,
  uploadMindFile,
  useData,
} from "../api";

/**
 * Sprint 07.F · The Memory Palace (Memories & Dream Archive).
 * Explicitly distinguishes exact dates, approximate periods and unknown dates.
 * Zero automatic dream interpretation, zero fabricated memories.
 */
export function MemoryPalaceRoom({
  discreet,
  hidePreviews,
  onMutated,
}: {
  discreet: boolean;
  hidePreviews: boolean;
  onMutated: () => void;
}) {
  const [filterKind, setFilterKind] = useState<"all" | "memory" | "dream">("all");
  const [search, setSearch] = useState("");
  const [reloadKey, setReloadKey] = useState(0);

  const query = new URLSearchParams({ room: "memory", sort: "occurred", limit: "60" });
  if (filterKind !== "all") query.set("kind", filterKind);
  if (search.trim()) query.set("q", search.trim());

  const list = useData<WorldPage<MindEntry>>(`${base}/entries?${query.toString()}&_r=${reloadKey}`);

  const [detail, setDetail] = useState<MindEntryDetail | null>(null);
  const [kind, setKind] = useState<"memory" | "dream">("memory");
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [datePrecision, setDatePrecision] = useState<MindDatePrecision>("approximate");
  const [occurredLocal, setOccurredLocal] = useState("");
  const [dateLabel, setDateLabel] = useState("");
  const [tagsText, setTagsText] = useState("");
  const [inUniverse, setInUniverse] = useState(false);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const startNew = (nextKind: "memory" | "dream" = filterKind === "dream" ? "dream" : "memory") => {
    setDetail(null);
    setKind(nextKind);
    setTitle("");
    setBody("");
    setDatePrecision(nextKind === "dream" ? "exact" : "approximate");
    setOccurredLocal(nextKind === "dream" ? toDatetimeLocalValue(new Date().toISOString()) : "");
    setDateLabel("");
    setTagsText("");
    setInUniverse(false);
    setError(null);
  };

  const openEntry = async (id: string) => {
    try {
      const d = await request<MindEntryDetail>(`${base}/entries/${id}`);
      setDetail(d);
      setKind(d.kind === "dream" ? "dream" : "memory");
      setTitle(d.title);
      setBody(d.body);
      setDatePrecision(d.datePrecision);
      setOccurredLocal(toDatetimeLocalValue(d.occurredAt));
      setDateLabel(d.dateLabel);
      setTagsText(d.tags.join(", "));
      setInUniverse(d.inUniverse);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Impossibile aprire il ricordo.");
    }
  };

  const handleSave = async () => {
    setSaving(true);
    setError(null);
    try {
      const payload = {
        room: "memory" as const,
        kind,
        title,
        body,
        datePrecision,
        occurredAt: datePrecision === "unknown" ? null : (occurredLocal ? new Date(occurredLocal).toISOString() : null),
        dateLabel,
        tags: parseTagsInput(tagsText),
        inUniverse,
      };
      const saved = detail
        ? await mutate<MindEntry>(`${base}/entries/${detail.id}`, { method: "PATCH", body: { ...payload, expectedVersion: detail.version } })
        : await mutate<MindEntry>(`${base}/entries`, { method: "POST", body: payload });
      setReloadKey((k) => k + 1);
      onMutated();
      await openEntry(saved.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Salvataggio non riuscito.");
    } finally {
      setSaving(false);
    }
  };

  const handleUpload = async (file: File | null) => {
    if (!detail || !file) return;
    setUploading(true);
    setError(null);
    try {
      await uploadMindFile(detail.id, file);
      await openEntry(detail.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Caricamento allegato non riuscito.");
    } finally {
      setUploading(false);
    }
  };

  return (
    <section className="mind-stack" aria-label="The Memory Palace">
      <div className="mind-panel">
        <div className="mind-header">
          <div>
            <div className="mind-eyebrow">Linea temporale personale & Archivio sogni</div>
            <h1 className="mind-title">The Memory Palace</h1>
            <p className="mind-subtitle">
              Custodisci ricordi significativi e frammenti di sogni, anche incompleti o con date approssimative e sconosciute. Nessuna interpretazione automatica dei sogni.
            </p>
          </div>
          <div className="mind-row">
            <button type="button" className="mind-btn mind-btn--primary" onClick={() => startNew("memory")}>+ Ricordo</button>
            <button type="button" className="mind-btn" onClick={() => startNew("dream")}>+ Sogno</button>
          </div>
        </div>

        <div className="mind-row" style={{ marginBottom: "0.9rem" }}>
          <input
            className="mind-input"
            style={{ maxWidth: 260 }}
            type="search"
            placeholder="Cerca ricordi, periodi o sogni…"
            aria-label="Cerca nel Memory Palace"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          {([
            ["all", "Tutta la linea temporale"],
            ["memory", "Ricordi"],
            ["dream", "Archivio sogni"],
          ] as const).map(([id, lbl]) => (
            <button key={id} type="button" className={`mind-chip ${filterKind === id ? "mind-chip--on" : ""}`} onClick={() => setFilterKind(id)}>
              {lbl}
            </button>
          ))}
        </div>

        <div className="mind-split">
          <div className="mind-timeline">
            {list.data?.items.length === 0 && (
              <div className="mind-panel--subtle">
                <p className="mind-subtitle" style={{ margin: 0 }}>Nessun ricordo o sogno ancora registrato.</p>
              </div>
            )}
            {list.data?.items.map((item) => (
              <button
                key={item.id}
                type="button"
                className={`mind-item ${detail?.id === item.id ? "mind-item--selected" : ""}`}
                onClick={() => void openEntry(item.id)}
              >
                <div className="mind-item__meta" style={{ justifyContent: "space-between" }}>
                  <span>{formatMindDate(item.occurredAt, item.datePrecision, item.dateLabel)}</span>
                  <span className="mind-badge">{KIND_LABELS[item.kind]} · {DATE_PRECISION_LABELS[item.datePrecision]}</span>
                </div>
                <div className="mind-item__title">{discreetText(item.title || "(Frammento senza titolo)", discreet, "Ricordo riservato")}</div>
                <div className="mind-item__preview">{discreetPreview(item.body, discreet, hidePreviews)}</div>
              </button>
            ))}
          </div>

          <div className="mind-panel--subtle mind-stack">
            {error && <div className="mind-alert" role="alert">{error}</div>}
            <div className="mind-row">
              <label className="mind-label" style={{ minWidth: 140 }}>
                Tipo
                <select className="mind-select" value={kind} onChange={(e) => setKind(e.target.value as "memory" | "dream")}>
                  <option value="memory">Ricordo</option>
                  <option value="dream">Sogno</option>
                </select>
              </label>
              <label className="mind-label" style={{ minWidth: 185 }}>
                Precisione temporale
                <select className="mind-select" value={datePrecision} onChange={(e) => setDatePrecision(e.target.value as MindDatePrecision)}>
                  <option value="exact">Data esatta</option>
                  <option value="approximate">Periodo approssimativo</option>
                  <option value="unknown">Data sconosciuta</option>
                </select>
              </label>
            </div>

            {datePrecision !== "unknown" && (
              <div className="mind-row">
                <label className="mind-label" style={{ flex: 1 }}>
                  {datePrecision === "exact" ? "Data e ora" : "Data indicativa (facoltativa)"}
                  <input className="mind-input" type="datetime-local" value={occurredLocal} onChange={(e) => setOccurredLocal(e.target.value)} />
                </label>
                {datePrecision === "approximate" && (
                  <label className="mind-label" style={{ flex: 1 }}>
                    Periodo descrittivo
                    <input className="mind-input" placeholder="Es. Estate 2021, primi anni di università…" value={dateLabel} onChange={(e) => setDateLabel(e.target.value)} />
                  </label>
                )}
              </div>
            )}

            <label className="mind-label">
              Titolo (facoltativo)
              <input
                className="mind-input"
                placeholder={kind === "dream" ? "Frammento di sogno…" : "Titolo del ricordo…"}
                value={discreet ? "" : title}
                disabled={discreet}
                onChange={(e) => setTitle(e.target.value)}
              />
            </label>

            <label className="mind-label">
              Racconto e contesto (anche incompleto)
              <textarea
                className="mind-textarea"
                rows={7}
                placeholder={discreet ? "Modalità discreta attiva." : "Luoghi, sensazioni, dettagli rimasti…"}
                value={discreet ? "" : body}
                disabled={discreet}
                onChange={(e) => setBody(e.target.value)}
              />
            </label>

            <label className="mind-label">
              Tag
              <input className="mind-input" placeholder="viaggio, infanzia, sogno" value={tagsText} onChange={(e) => setTagsText(e.target.value)} />
            </label>

            <div className="mind-row" style={{ justifyContent: "space-between" }}>
              <label className="mind-row" style={{ fontSize: "0.82rem", cursor: "pointer" }}>
                <input type="checkbox" checked={inUniverse} onChange={(e) => setInUniverse(e.target.checked)} />
                Mostra nel Thought Universe
              </label>
              <button type="button" className="mind-btn mind-btn--primary" disabled={saving} onClick={() => void handleSave()}>
                {saving ? "Salvataggio…" : "Custodisci"}
              </button>
            </div>

            {detail && (
              <div className="mind-stack" style={{ paddingTop: "0.5rem", borderTop: "1px solid var(--world-line)" }}>
                <div className="mind-row" style={{ justifyContent: "space-between" }}>
                  <label className="mind-btn" style={{ cursor: "pointer" }}>
                    {uploading ? "Caricamento…" : "+ Allega immagine o PDF"}
                    <input
                      type="file"
                      accept=".pdf,.png,.jpg,.jpeg,application/pdf,image/png,image/jpeg"
                      style={{ display: "none" }}
                      onChange={(e) => { void handleUpload(e.target.files?.[0] ?? null); e.target.value = ""; }}
                    />
                  </label>
                  <span style={{ fontSize: "0.76rem", color: "var(--world-muted)" }}>{detail.files.length} allegati</span>
                </div>
                {detail.files.map((f) => (
                  <a key={f.id} href={mindFileDownloadUrl(detail.id, f.id)} style={{ fontSize: "0.84rem", color: "var(--world-accent)" }}>
                    {discreetText(f.filename, discreet, "Allegato riservato")}
                  </a>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
