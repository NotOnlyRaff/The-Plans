import type { BodyStructureDetail } from "@the-plan/contracts/world-body";
import { worldHref } from "../../registry";
import { kindLabel, useBody } from "../api";
import { KneeSchematic, kneeSchematicIds } from "../anatomy/KneeSchematic";

const none = new Set<string>();

/** Medical card of one structure, from `/world/body/anatomy/:id`: the text stays the catalog's. */
export function StructureCard({ id, heading: Heading, onSelect }: { id: string; heading: "h1" | "h2" | "h3"; onSelect: (id: string) => void }) {
  const detail = useBody<BodyStructureDetail>(`/anatomy/${encodeURIComponent(id)}`);
  if (detail.error) return <p className="body-error" role="alert">{detail.error}</p>;
  if (!detail.data) return <p className="body-loading" aria-busy="true">Carico la scheda anatomica…</p>;
  const { structure: s, injuries, ancestors } = detail.data;
  const knee = s.id === "knee" || ancestors.some((a) => a.id === "knee") && (kneeSchematicIds as readonly string[]).includes(s.id);
  const muscular = ["region", "group", "muscle", "head", "portion"].includes(s.kind);
  return (
    <article className="structure" aria-label={s.nameIt}>
      <p className="kicker">{kindLabel[s.kind]}{!muscular && s.meshes.length === 0 ? " · non presente nel modello 3D" : ""}</p>
      <Heading {...(Heading === "h1" ? { id: "page-title", tabIndex: -1 } : {})}>{s.nameIt}</Heading>
      <p className="body-note">{s.nameEn}{s.latin ? ` · ${s.latin}` : ""}{s.synonyms?.length ? ` · ${s.synonyms.join(", ")}` : ""}</p>
      <p>{s.summary}</p>
      {s.caution && <p className="callout">{s.caution}</p>}
      {knee && <KneeSchematic selected={s.id} injured={none} onPick={onSelect} />}
      <dl className="facts">
        {s.origin && <><dt>Origine</dt><dd>{s.origin}</dd></>}
        {s.insertion && <><dt>Inserzione</dt><dd>{s.insertion}</dd></>}
        {s.actions?.length ? <><dt>Azioni</dt><dd><ul>{s.actions.map((a) => <li key={a}>{a}</li>)}</ul></dd></> : null}
        {s.innervation && <><dt>Innervazione</dt><dd>{s.innervation}</dd></>}
        {s.stability && <><dt>Stabilità</dt><dd>{s.stability}</dd></>}
        {s.sport && <><dt>Nello sport</dt><dd>{s.sport}</dd></>}
        {s.deep && <><dt>In più</dt><dd>{s.deep}</dd></>}
        {injuries.length > 0 && <><dt>Nel tuo archivio</dt><dd>{injuries.map((i, n) => <span key={i.id}>{n > 0 && ", "}<a href={worldHref("body", `recupero/${i.id}`)}>{i.title}</a></span>)}</dd></>}
      </dl>
    </article>
  );
}
