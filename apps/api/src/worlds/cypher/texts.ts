import { randomUUID } from "node:crypto";
import type { CypherAnnotation, CypherRevision, CypherSection, CypherText, CypherTextSummary } from "@the-plan/contracts/world-cypher";
import type { WorldPage } from "@the-plan/contracts/world-registry";
import {
  assertRapProject, conflict, expectedVersion, invalid, notFound, objectValue, optionalId, page, text, uuidValue, type Queryable,
} from "./common.js";
import { followAnchors, lineAt } from "./anchors.js";

/**
 * Sprint 07 · THE PEN: artistic texts. The whole structure (sections and lines) is one versioned document, so reordering,
 * moving lines and duplicating sections are atomic. History is append-only: automatic checkpoints (at most one every
 * ten minutes, holding the previous state), named snapshots (the saved state) and a backup before every restore.
 */
const forms = ["rap", "poesia", "spoken-word", "monologo", "canzone", "libero"] as const;
const sectionKinds = ["strofa", "ritornello", "intro", "outro", "bridge", "barre", "verso-libero", "monologo", "altro"] as const;
const CHECKPOINT_MINUTES = 10;
const columns = `id,title,form,concept,theme,genre,mood,point_of_view as "pointOfView",bpm,beat_ref as "beatRef",project_id as "projectId",sections,notes,overrides,origin,version,
  archived_at as "archivedAt",created_at as "createdAt",updated_at as "updatedAt"`;

export function parseSections(value: unknown): CypherSection[] {
  if (!Array.isArray(value) || value.length > 200) invalid("Struttura non valida (massimo 200 sezioni).");
  let lines = 0;
  let chars = 0;
  const ids = new Set<string>();
  const sections = value.map((raw): CypherSection => {
    const s = objectValue(raw);
    const id = typeof s.id === "string" && /^[a-z0-9-]{1,40}$/u.test(s.id) ? s.id : randomUUID().slice(0, 8);
    if (ids.has(id)) invalid("Due sezioni hanno lo stesso identificativo.");
    ids.add(id);
    const kind = sectionKinds.includes(s.kind as typeof sectionKinds[number]) ? s.kind as CypherSection["kind"] : "strofa";
    if (!Array.isArray(s.lines) || s.lines.length > 400) invalid("Una sezione può contenere al massimo 400 righe.");
    const body = s.lines.map((line) => {
      if (typeof line !== "string" || line.length > 500 || line.includes("\0")) invalid("Ogni riga può contenere al massimo 500 caratteri.");
      chars += line.length;
      return line.replace(/\r?\n/gu, " ");
    });
    lines += body.length;
    return { id, kind, label: text(s.label, "nome della sezione", 80), lines: body, note: text(s.note, "nota della sezione", 2000) };
  });
  if (lines > 3000 || chars > 300_000) invalid("Il testo supera i limiti di un singolo documento (3.000 righe, 300.000 caratteri).");
  return sections;
}

function parseOverrides(value: unknown) {
  const raw = objectValue(value ?? {});
  const out: CypherText["overrides"] = {};
  if (raw.stress !== undefined) {
    const entries = Object.entries(objectValue(raw.stress));
    if (entries.length > 500) invalid("Troppe correzioni di accento.");
    out.stress = Object.fromEntries(entries.map(([k, v]) => {
      if (!/^[\p{L}']{1,40}$/u.test(k) || typeof v !== "string" || !/^[\p{L}']{1,40}$/u.test(v)) invalid("Correzione di accento non valida.");
      return [k.toLocaleLowerCase("it-IT"), v.toLocaleLowerCase("it-IT")];
    }));
  }
  if (raw.lineSyllables !== undefined) {
    const entries = Object.entries(objectValue(raw.lineSyllables));
    if (entries.length > 3000) invalid("Troppe correzioni di sillabe.");
    out.lineSyllables = Object.fromEntries(entries.map(([k, v]) => {
      if (k.length > 60 || typeof v !== "number" || !Number.isInteger(v) || v < 0 || v > 80) invalid("Numero di sillabe interpretate non valido.");
      return [k, v];
    }));
  }
  if (raw.families !== undefined) {
    const entries = Object.entries(objectValue(raw.families));
    if (entries.length > 1000) invalid("Troppe correzioni di famiglie di rima.");
    out.families = Object.fromEntries(entries.map(([k, v]) => {
      if (!/^[\p{L}']{1,40}$/u.test(k) || (v !== null && (typeof v !== "string" || v.length > 40))) invalid("Famiglia di rima non valida.");
      return [k.toLocaleLowerCase("it-IT"), v === null ? null : v.trim()];
    }));
  }
  return out;
}

const editable = {
  title: (v: unknown) => { const t = text(v, "titolo", 160); if (!t) invalid("Il titolo non può essere vuoto."); return t; },
  form: (v: unknown) => { if (!forms.includes(v as typeof forms[number])) invalid("Forma non valida."); return v; },
  concept: (v: unknown) => text(v, "concetto", 2000),
  theme: (v: unknown) => text(v, "tema", 200),
  genre: (v: unknown) => text(v, "genere", 120),
  mood: (v: unknown) => text(v, "atmosfera", 120),
  pointOfView: (v: unknown) => text(v, "punto di vista", 120),
  bpm: (v: unknown) => { if (v === null) return null; if (typeof v !== "number" || !Number.isInteger(v) || v < 20 || v > 300) invalid("BPM fra 20 e 300."); return v; },
  beatRef: (v: unknown) => text(v, "strumentale", 300),
  projectId: (v: unknown) => optionalId(v),
  sections: parseSections,
  notes: (v: unknown) => text(v, "annotazioni", 20000),
  overrides: parseOverrides,
} as const;
const dbColumn: Record<keyof typeof editable, string> = {
  title: "title", form: "form", concept: "concept", theme: "theme", genre: "genre", mood: "mood", pointOfView: "point_of_view", bpm: "bpm",
  beatRef: "beat_ref", projectId: "project_id", sections: "sections", notes: "notes", overrides: "overrides",
};

function parsePatch(raw: unknown) {
  const body = objectValue(raw);
  const patch: Partial<Record<keyof typeof editable, unknown>> = {};
  for (const [key, value] of Object.entries(body)) {
    if (!(key in editable)) invalid(`Campo non modificabile: ${key}.`);
    patch[key as keyof typeof editable] = editable[key as keyof typeof editable](value);
  }
  return patch;
}

export async function listTexts(db: Queryable, query: Record<string, string | undefined>): Promise<WorldPage<CypherTextSummary>> {
  const { limit, offset } = page(query);
  const values: unknown[] = [query.archived === "true"];
  const where = ["(archived_at is not null) = $1"];
  if (query.q) {
    // ogni parola (anche parziale) deve comparire in titolo, tema, concetto o versi: mai nelle chiavi del documento
    for (const word of query.q.slice(0, 120).split(/\s+/u).filter(Boolean)) {
      where.push(`strpos(lower(concat_ws(' ', title, theme, concept, (select string_agg(l, ' ') from jsonb_array_elements(sections) s, jsonb_array_elements_text(s->'lines') l))), lower($${values.push(word)})) > 0`);
    }
  }
  if (query.projectId) where.push(`project_id = $${values.push(uuidValue(query.projectId))}`);
  if (query.form && forms.includes(query.form as typeof forms[number])) where.push(`form = $${values.push(query.form)}`);
  const { rows } = await db.query<CypherTextSummary & { total: string }>(
    `select id,title,form,theme,project_id as "projectId",version,archived_at as "archivedAt",updated_at as "updatedAt",
      (select count(*) from jsonb_array_elements(sections) s, jsonb_array_elements_text(s->'lines') l where btrim(l) <> '')::int as lines,
      coalesce((select string_agg(v.l, E'\\n' order by v.si, v.li) from (select l, si, li from jsonb_array_elements(sections) with ordinality s(doc, si),
        jsonb_array_elements_text(s.doc->'lines') with ordinality x(l, li) where btrim(l) <> '' order by si, li limit 2) v), '') as excerpt,
      count(*) over () as total
     from the_plan.cypher_texts where ${where.join(" and ")} order by updated_at desc, id limit ${limit} offset ${offset}`, values);
  return { items: rows.map(({ total, ...row }) => { void total; return row; }), total: rows[0] ? Number(rows[0].total) : 0, limit, offset };
}

export async function getText(db: Queryable, id: string, lock = false): Promise<CypherText> {
  const row = (await db.query<CypherText>(`select ${columns} from the_plan.cypher_texts where id=$1${lock ? " for update" : ""}`, [uuidValue(id)])).rows[0];
  if (!row) notFound("Testo");
  return row;
}

/** Per iniziare basta aprire una pagina: tutti i campi sono facoltativi, il titolo ha un valore predefinito. */
export async function createText(db: Queryable, raw: unknown, origin: "user" | "import" | "demo" | "agent" = "user", provenance?: { source: string; externalId: string }) {
  const patch = parsePatch(raw ?? {});
  await assertRapProject(db, (patch.projectId as string | null) ?? null);
  const sections = (patch.sections as CypherSection[] | undefined) ?? [{ id: "s1", kind: "strofa", label: "", lines: [""], note: "" }];
  const values = { ...patch, title: patch.title ?? "Senza titolo", sections };
  const keys = Object.keys(values) as (keyof typeof editable)[];
  const params = keys.map((k) => (k === "sections" || k === "overrides" ? JSON.stringify(values[k]) : values[k]));
  const { rows } = await db.query<CypherText>(
    `insert into the_plan.cypher_texts (${keys.map((k) => dbColumn[k]).join(",")},origin,source,external_id)
     values (${keys.map((_, i) => `$${i + 1}`).join(",")},$${keys.length + 1},$${keys.length + 2},$${keys.length + 3}) returning ${columns}`,
    [...params, origin, provenance?.source ?? null, provenance?.externalId ?? null]);
  return rows[0]!;
}

function snapshotOf(text: CypherText) {
  const { id, origin, createdAt, archivedAt, ...rest } = text;
  void id; void origin; void createdAt; void archivedAt;
  return rest;
}

async function addRevision(db: Queryable, text: CypherText, reason: CypherRevision["reason"], note = "") {
  await db.query(`insert into the_plan.cypher_text_revisions (text_id,version,reason,note,snapshot) values ($1,$2,$3,$4,$5)
    on conflict (text_id,version,reason) do nothing`, [text.id, text.version, reason, note.slice(0, 300), JSON.stringify(snapshotOf(text))]);
}

export async function saveText(db: Queryable, id: string, raw: unknown) {
  const body = objectValue(raw);
  const expected = expectedVersion(body);
  const patch = parsePatch(body.patch ?? {});
  const current = await getText(db, id, true);
  if (current.archivedAt && Object.keys(patch).length) invalid("Ripristina il testo dall’archivio prima di modificarlo.");
  if (current.version !== expected) conflict("Il testo è stato salvato altrove. La tua bozza resta aperta: confrontala prima di salvare.", current);
  if (patch.projectId !== undefined) await assertRapProject(db, patch.projectId as string | null);
  const recent = (await db.query("select 1 from the_plan.cypher_text_revisions where text_id=$1 and saved_at > now() - make_interval(mins => $2)", [id, CHECKPOINT_MINUTES])).rowCount;
  if ((!recent || body.preserve === true) && Object.keys(patch).length) await addRevision(db, current, "checkpoint");
  const keys = Object.keys(patch) as (keyof typeof editable)[];
  let next = current;
  if (keys.length) {
    const sets = keys.map((k, i) => `${dbColumn[k]}=$${i + 2}`);
    const { rows } = await db.query<CypherText>(`update the_plan.cypher_texts set ${sets.join(",")},version=version+1,updated_at=now() where id=$1 returning ${columns}`,
      [id, ...keys.map((k) => (k === "sections" || k === "overrides" ? JSON.stringify(patch[k]) : patch[k]))]);
    next = rows[0]!;
    if (patch.sections) await followComments(db, id, current.sections, next.sections);
  }
  const snapshot = body.snapshot ? objectValue(body.snapshot) : null;
  if (snapshot) await addRevision(db, next, "snapshot", text(snapshot.note, "nota della versione", 300));
  return next;
}

export async function setArchived(db: Queryable, id: string, raw: unknown) {
  const body = objectValue(raw);
  const current = await getText(db, id, true);
  if (current.version !== expectedVersion(body)) conflict("Il testo è cambiato.", current);
  const { rows } = await db.query<CypherText>(`update the_plan.cypher_texts set archived_at=case when $2 then coalesce(archived_at, now()) else null end,
    version=version+1, updated_at=now() where id=$1 returning ${columns}`, [id, body.archived !== false]);
  return rows[0]!;
}

/**
 * Removes a text for good, with what exists only for it: comments, history, flows and the record of where a bar was used.
 * Bars, recordings and sessions are works of their own: they stay, no longer tied to the text.
 */
export async function deleteText(db: Queryable, id: string, raw: unknown) {
  const current = await getText(db, id, true);
  if (current.version !== expectedVersion(objectValue(raw))) conflict("Il testo è cambiato.", current);
  for (const table of ["cypher_records", "cypher_sessions", "cypher_takes"]) await db.query(`update the_plan.${table} set text_id=null where text_id=$1`, [id]);
  for (const table of ["cypher_links", "cypher_flows", "cypher_annotations", "cypher_text_revisions"]) await db.query(`delete from the_plan.${table} where text_id=$1`, [id]);
  await db.query("delete from the_plan.cypher_texts where id=$1", [id]);
  return { id };
}

export async function duplicateText(db: Queryable, id: string) {
  const source = await getText(db, id);
  return createText(db, {
    title: `${source.title} (copia)`.slice(0, 160), form: source.form, concept: source.concept, theme: source.theme, genre: source.genre, mood: source.mood,
    pointOfView: source.pointOfView, bpm: source.bpm, beatRef: source.beatRef, projectId: source.projectId, sections: source.sections, notes: source.notes, overrides: source.overrides,
  });
}

export async function listRevisions(db: Queryable, id: string): Promise<CypherRevision[]> {
  await getText(db, id);
  return (await db.query<CypherRevision>(`select id,version,reason,note,saved_at as "savedAt" from the_plan.cypher_text_revisions where text_id=$1 order by saved_at desc, version desc limit 200`, [id])).rows;
}

export async function getRevision(db: Queryable, id: string, revisionId: string): Promise<CypherRevision> {
  const row = (await db.query<CypherRevision>(`select id,version,reason,note,saved_at as "savedAt",snapshot from the_plan.cypher_text_revisions where text_id=$1 and id=$2`, [uuidValue(id), uuidValue(revisionId)])).rows[0];
  if (!row) notFound("Versione");
  return row;
}

/** Ripristino esplicito: la versione corrente viene conservata (motivo `restore`) prima di riportare il contenuto. */
export async function restoreRevision(db: Queryable, id: string, revisionId: string, raw: unknown) {
  const body = objectValue(raw);
  const current = await getText(db, id, true);
  if (current.version !== expectedVersion(body)) conflict("Il testo è cambiato prima del ripristino.", current);
  const revision = await getRevision(db, id, revisionId);
  const snap = revision.snapshot as unknown as Partial<CypherText>;
  await addRevision(db, current, "restore", `Prima del ripristino della versione ${revision.version}`);
  const { rows } = await db.query<CypherText>(`update the_plan.cypher_texts set title=$2,sections=$3,notes=$4,concept=$5,theme=$6,overrides=$7,version=version+1,updated_at=now()
    where id=$1 returning ${columns}`, [id, snap.title ?? current.title, JSON.stringify(parseSections(snap.sections ?? current.sections)), snap.notes ?? "",
    snap.concept ?? "", snap.theme ?? "", JSON.stringify(snap.overrides ?? {})]);
  await followComments(db, id, current.sections, rows[0]!.sections);
  return rows[0]!;
}

// ── Annotations: personal comments (`nota`, on the page or on a verse) and the figures of the analysis and of JARVIS ──
const annotationKinds = ["nota", "figura", "rima", "accento", "flow", "revisione"] as const;
const annColumns = `id,text_id as "textId",anchor,line_id as "lineId",quote,kind,label,body,status,origin,version,created_at as "createdAt",updated_at as "updatedAt"`;
type StoredAnnotation = Omit<CypherAnnotation, "currentLine"> & { lastLine: string | null };

/** A comment is shown on a verse only while that verse is really there; comments written before `last_line` use the quotation. */
function located({ lastLine, ...row }: StoredAnnotation, sections: CypherSection[]): CypherAnnotation {
  if (row.kind !== "nota" || row.anchor !== "line") return { ...row, currentLine: null };
  const now = lineAt(sections, row.lineId);
  return now && now === (lastLine ?? row.quote).trim() ? { ...row, currentLine: now } : { ...row, anchor: "lost", lineId: null, currentLine: null };
}

/** After every save of the verses, in the same transaction. Versions stay put: a comment being edited is not a conflict. */
async function followComments(db: Queryable, textId: string, before: CypherSection[], after: CypherSection[]) {
  const { rows } = await db.query<{ id: string; lineId: string | null; lastLine: string }>(`select id,line_id as "lineId",coalesce(last_line,quote) as "lastLine"
    from the_plan.cypher_annotations where text_id=$1 and kind='nota' and anchor<>'page' order by id for update`, [textId]);
  const next = rows.length ? followAnchors(before, after, rows) : [];
  for (const [index, row] of rows.entries()) {
    const { lineId, lastLine } = next[index]!;
    if (lineId !== row.lineId || lastLine !== row.lastLine) {
      await db.query("update the_plan.cypher_annotations set line_id=$2,last_line=$3,anchor=$4 where id=$1", [row.id, lineId, lastLine, lineId ? "line" : "lost"]);
    }
  }
}

export async function listAnnotations(db: Queryable, textId: string): Promise<CypherAnnotation[]> {
  const { sections } = await getText(db, textId);
  const { rows } = await db.query<StoredAnnotation>(`select ${annColumns},last_line as "lastLine" from the_plan.cypher_annotations where text_id=$1 and archived_at is null order by created_at,id`, [textId]);
  return rows.map((row) => located(row, sections));
}

/** A `nota` without `lineId` is a comment on the whole page; on a verse, the quotation sent must be the verse stored there. */
export async function createAnnotation(db: Queryable, textId: string, raw: unknown, origin: "user" | "analysis" | "agent" = "user") {
  const b = objectValue(raw);
  const target = await getText(db, textId, true);
  const kind = annotationKinds.includes(b.kind as typeof annotationKinds[number]) ? b.kind : invalid("Tipo di annotazione non valido.");
  const status = b.status === "hypothesis" || b.status === "rejected" ? b.status : "accepted";
  const lineId = text(b.lineId, "riga", 60) || null;
  const body = text(b.body, "annotazione", 4000);
  let quote = text(b.quote, "citazione", 500);
  if (kind === "nota") {
    if (target.archivedAt) invalid("Ripristina il testo dall’archivio prima di commentarlo.");
    if (!body) invalid("Scrivi il commento.");
    const line = lineAt(target.sections, lineId);
    if (lineId && (!line || line !== quote)) conflict("Il verso è cambiato: sceglilo di nuovo. Il commento è ancora qui.", target);
    quote = line ?? "";
  } else if (!lineId) invalid("Indica la riga annotata.");
  const { rows } = await db.query<StoredAnnotation>(`insert into the_plan.cypher_annotations (text_id,anchor,line_id,quote,last_line,kind,label,body,status,origin)
    values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) returning ${annColumns},last_line as "lastLine"`,
  [textId, lineId ? "line" : "page", lineId, quote, kind === "nota" && lineId ? quote : null, kind, text(b.label, "etichetta", 120), body, status, origin]);
  return located(rows[0]!, target.sections);
}

/** `archived: true` removes an annotation from view without deleting it; `archived: false` brings it back. */
export async function updateAnnotation(db: Queryable, id: string, raw: unknown) {
  const b = objectValue(raw);
  const current = (await db.query<StoredAnnotation & { archivedAt: string | null }>(`select ${annColumns},last_line as "lastLine",archived_at as "archivedAt" from the_plan.cypher_annotations where id=$1 for update`, [uuidValue(id)])).rows[0];
  if (!current || (current.archivedAt && b.archived !== false)) notFound("Annotazione");
  if (current.version !== expectedVersion(b)) conflict("Il commento è cambiato.", current);
  const status = b.status === undefined ? current.status : (["accepted", "hypothesis", "rejected"].includes(b.status as string) ? b.status : invalid("Stato non valido."));
  const body = b.body === undefined ? current.body : text(b.body, "annotazione", 4000);
  if (current.kind === "nota" && b.body !== undefined && !body) invalid("Un commento vuoto non si salva: se non serve più, rimuovilo.");
  const { rows } = await db.query<StoredAnnotation>(`update the_plan.cypher_annotations set label=$2,body=$3,status=$4,archived_at=case when $5 then now() else null end,
    version=version+1,updated_at=now() where id=$1 returning ${annColumns},last_line as "lastLine"`,
  [id, b.label === undefined ? current.label : text(b.label, "etichetta", 120), body, status, b.archived === true]);
  return located(rows[0]!, (await getText(db, current.textId)).sections);
}
