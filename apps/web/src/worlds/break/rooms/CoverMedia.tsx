import { useState } from "react";
import { coverUrl, uploadBreakCover } from "../api";
import { monogramFromTitle } from "../libraryModel";

export function BookCoverArt({ src, title, author }: { src?: string; title: string; author?: string }) {
  const [failed, setFailed] = useState(false);
  const [lastSrc, setLastSrc] = useState(src);
  if (src !== lastSrc) {
    setLastSrc(src);
    setFailed(false);
  }

  if (src && !failed) {
    return (
      <div className="brk-cover brk-cover--book">
        <img src={src} alt={`Copertina di ${title}`} loading="lazy" onError={() => setFailed(true)} />
      </div>
    );
  }

  return (
    <div className="brk-cover brk-cover--book brk-cover--cloth" aria-hidden="true">
      <div className="brk-cloth__spine" />
      <div className="brk-cloth__frame">
        <span className="brk-cloth__monogram">{monogramFromTitle(title)}</span>
        <strong className="brk-cloth__title">{title}</strong>
        {author && <span className="brk-cloth__author">{author}</span>}
      </div>
    </div>
  );
}

export function VinylSleeveArt({ src, title, artist, type }: { src?: string; title: string; artist?: string; type: "album" | "track" }) {
  const [failed, setFailed] = useState(false);
  const [lastSrc, setLastSrc] = useState(src);
  if (src !== lastSrc) {
    setLastSrc(src);
    setFailed(false);
  }

  if (src && !failed) {
    return (
      <div className="brk-cover brk-cover--sleeve">
        <img src={src} alt={`Copertina di ${title}`} loading="lazy" onError={() => setFailed(true)} />
      </div>
    );
  }

  return (
    <div className="brk-cover brk-cover--sleeve brk-cover--vinyl-fallback" aria-hidden="true">
      <div className="brk-vinyl-disc" />
      <div className="brk-vinyl-meta">
        <span className="brk-vinyl-tag">{type === "album" ? "LP · ALBUM" : "45 · BRANO"}</span>
        <strong className="brk-vinyl-title">{title}</strong>
        {artist && <span className="brk-vinyl-artist">{artist}</span>}
      </div>
    </div>
  );
}

export function CoverPickerField({
  aspect,
  titlePreview,
  subtitlePreview,
  type = "album",
  coverId,
  coverUrlValue,
  onChange,
}: {
  aspect: "book" | "sleeve";
  titlePreview: string;
  subtitlePreview?: string;
  type?: "album" | "track";
  coverId: string;
  coverUrlValue: string;
  onChange: (next: { coverId: string; coverUrl: string }) => void;
}) {
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");
  const previewSrc = coverId ? coverUrl(coverId) : coverUrlValue;

  async function handleFile(file?: File) {
    if (!file) return;
    setError("");
    if (file.size > 8 * 1024 * 1024) {
      setError("Scegli un'immagine fino a 8 MiB (PNG, JPEG o WebP).");
      return;
    }
    setUploading(true);
    try {
      const uploaded = await uploadBreakCover(file);
      onChange({ coverId: uploaded.id, coverUrl: "" });
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Caricamento immagine non riuscito.");
    } finally {
      setUploading(false);
    }
  }

  return (
    <div className="brk-cover-picker">
      <div className="brk-cover-picker__preview" data-aspect={aspect}>
        {aspect === "book" ? (
          <BookCoverArt src={previewSrc} title={titlePreview || "Nuovo libro"} author={subtitlePreview} />
        ) : (
          <VinylSleeveArt src={previewSrc} title={titlePreview || "Nuovo ascolto"} artist={subtitlePreview} type={type} />
        )}
      </div>

      <div className="brk-cover-picker__controls">
        <label className="brk-field">
          <span>URL immagine copertina</span>
          <input
            type="url"
            placeholder="https://…"
            value={coverUrlValue}
            onChange={(event) => onChange({ coverId: "", coverUrl: event.target.value })}
          />
        </label>

        <div className="brk-cover-picker__actions">
          <label className="brk-btn brk-btn--ghost brk-file-btn">
            <span>{uploading ? "Caricamento…" : "Carica file locale"}</span>
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp"
              disabled={uploading}
              onChange={(event) => {
                void handleFile(event.target.files?.[0]);
                event.target.value = "";
              }}
            />
          </label>
          {(coverId || coverUrlValue) && (
            <button
              type="button"
              className="brk-btn brk-btn--text"
              onClick={() => onChange({ coverId: "", coverUrl: "" })}
            >
              Rimuovi copertina
            </button>
          )}
        </div>
        {coverId && <p className="brk-hint">Immagine salvata localmente negli allegati di THE PLAN.</p>}
        {error && <p className="brk-error" role="alert">{error}</p>}
      </div>
    </div>
  );
}
