import { useEffect, useRef } from "react";
import { audioUrl, useBreakRows } from "../../break/client";

const prefix = "break:";

/** A stable reference to a BREAK version. The version and file remain owned by BREAK. */
export function BreakBeat({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const versions = useBreakRows("version");
  const player = useRef<HTMLAudioElement>(null);
  const id = value.startsWith(prefix) ? value.slice(prefix.length) : "";
  const selected = versions.data?.find((row) => row.id === id && !row.archivedAt);
  const audioId = selected?.data.audioId;
  const playable = typeof audioId === "string" && audioId.length > 0;

  useEffect(() => {
    const audio = player.current;
    return () => { audio?.pause(); if (audio) audio.removeAttribute("src"); };
  }, [audioId]);

  return <div className="cy-form">
    <label>Versione di THE BREAK
      <select value={selected ? id : ""} onChange={(event) => onChange(event.target.value ? prefix + event.target.value : "") }>
        <option value="">Nessuna versione collegata</option>
        {versions.data?.filter((row) => !row.archivedAt).map((row) =>
          <option key={row.id} value={row.id}>{row.title}{typeof row.data.audioId === "string" ? " · audio" : " · riferimento"}</option>)}
      </select>
    </label>
    {versions.error && <p className="cy-note">Catalogo BREAK non disponibile. Il riferimento testuale resta utilizzabile.</p>}
    {id && !selected && !versions.loading && !versions.error && <p className="cy-note">Versione collegata non disponibile.</p>}
    {selected && <p className="cy-note">{selected.title}{playable ? " · file audio disponibile" : " · nessun file audio collegato"}</p>}
    {playable && <audio key={audioId} ref={player} controls preload="none" src={audioUrl(audioId)} aria-label={`Ascolta ${selected?.title ?? "la strumentale"}`} />}
  </div>;
}
