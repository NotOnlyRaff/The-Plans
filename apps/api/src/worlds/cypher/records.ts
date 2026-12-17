import type { CypherRecord, CypherRecordKind, CypherText } from "@the-plan/contracts/world-cypher";
import type { WorldPage } from "@the-plan/contracts/world-registry";
import { createFlashcard } from "../academy/review.js";
import {
  assertRapProject, conflict, expectedVersion, invalid, notFound, objectValue, optionalId, page, text, uuidValue, type Queryable,
} from "./common.js";
import { getText, saveText } from "./texts.js";

/**
 * Sprint 07 · THE CYPHER records: Idea Bank, Personal Dictionary, collections, journal, atlas, analyses, identity,
 * project profiles, exercise attempts, learning path and technique notes. One versioned table with a closed set of
 * detail keys per kind (unknown keys are refused), so nothing ad hoc ends up in PostgreSQL.
 */
export const recordKinds = ["idea", "lexeme", "collection", "journal", "artist", "work", "analysis", "identity", "project-profile", "exercise-attempt", "path-step", "technique-note"] as const satisfies readonly CypherRecordKind[];

type FieldType = "text" | "long" | "list" | "url" | "bool" | readonly string[];
const ideaTypes = ["frase", "verso", "quartina", "rima", "punchline", "metafora", "immagine", "concetto", "titolo", "tema", "frammento"] as const;
const spec: Record<CypherRecordKind, Record<string, FieldType>> = {
  idea: { type: ideaTypes },
  lexeme: {
    meaning: "long", pronunciation: "text", stressForm: "text", pos: ["nome", "verbo", "aggettivo", "avverbio", "espressione", "altro"], register: "text",
    etymology: "long", synonyms: "list", antonyms: "list", examples: "long", expressions: "long", source: "text",
    definitionKind: ["documentata", "personale"], learning: ["nuova", "in studio", "acquisita"], field: "text",
  },
  collection: { type: ["parole ricercate", "parole evocative", "slang", "termini filosofici", "espressioni", "immagini poetiche", "vocabolario tematico", "famiglia di rime", "parole straniere", "neologismi", "altro"], words: "list", rhymeKey: "text" },
  journal: { type: ["idea", "osservazione", "esperienza", "immagine", "concetto", "sogno", "ispirazione", "frase", "analisi", "dubbio", "esperimento", "errore", "progresso", "considerazione"], date: "text" },
  artist: { role: "text", period: "text", movement: "text", techniques: "list", influences: "list", themes: "list", links: "list" },
  work: { author: "text", year: "text", type: ["libro", "poesia", "saggio", "intervista", "documentario", "corso", "archivio", "articolo", "album", "brano", "altro"], url: "url", license: ["pubblico dominio", "licenza aperta", "autorizzato", "uso personale", "solo riferimento"], context: "long" },
  analysis: {
    author: "text", source: "text", context: "long", theme: "text", structure: "long", rhymes: "long", metre: "long", figures: "long", register: "text",
    imagery: "long", storytelling: "long", interpretations: "long", excerpt: "long", textOrigin: ["originale", "autorizzato", "inserito dall'utente", "pubblico dominio"],
  },
  identity: {
    artistName: "text", vision: "long", values: "long", themes: "list", influences: "list", styles: "list", imagery: "long", language: "long",
    goals: "long", direction: "long", experiments: "long", evolution: "long",
  },
  "project-profile": { type: ["singolo", "EP", "album", "mixtape", "raccolta", "concept project", "progetto sperimentale", "performance"], direction: "long", beats: "list" },
  "exercise-attempt": { prompt: "long", open: "bool", exercise: "text", selfNote: "long", outcome: ["da rivedere", "corretto", "da riprovare", "aperto"] },
  "path-step": { note: "long" },
  // Sprint 07.12: no type = notes and state of a figure; see rhetoric.ts
  "technique-note": {
    type: ["esempio", "figura"], author: "text", context: "text",
    category: ["significato", "struttura", "suono", "narrativa", "metrica", "rap", "stile"],
    howItWorks: "long", differences: "long", pitfalls: "long", rapExample: "long", poetryExample: "long",
  },
};
const figureStates = ["", "approfondire", "arsenale"];
const pathStates = ["", "da iniziare", "in corso", "completato", "saltato"];

function parseDetails(kind: CypherRecordKind, value: unknown) {
  const raw = objectValue(value ?? {});
  const fields = spec[kind];
  const out: CypherRecord["details"] = {};
  for (const [key, v] of Object.entries(raw)) {
    const type = fields[key];
    if (!type) invalid(`Campo non previsto per questa scheda: ${key}.`);
    if (v === null || v === "") { out[key] = null; continue; }
    if (Array.isArray(type)) { if (!type.includes(v as string)) invalid(`Valore non valido per ${key}.`); out[key] = v as string; }
    else if (type === "list") {
      if (!Array.isArray(v) || v.length > 500) invalid(`Elenco non valido per ${key}.`);
      out[key] = [...new Set(v.map((e) => text(e, key, 200)).filter(Boolean))];
    } else if (type === "bool") { if (typeof v !== "boolean") invalid(`Valore non valido per ${key}.`); out[key] = v; }
    else if (type === "url") {
      const url = text(v, key, 500);
      try {
        const parsed = new URL(url);
        if (!["http:", "https:"].includes(parsed.protocol) || parsed.username || parsed.password) throw new Error("scheme");
      } catch { invalid("Usa un indirizzo http(s) senza credenziali."); }
      out[key] = url;
    } else out[key] = text(v, key, type === "long" ? 8000 : 300);
  }
  return out;
}

const columns = `r.id,r.kind,r.title,r.body,r.details,r.tags,r.state,r.text_id as "textId",r.project_id as "projectId",r.take_id as "takeId",r.session_id as "sessionId",
  r.record_id as "recordId",r.flashcard_id as "flashcardId",r.resource_id as "resourceId",r.technique,r.portfolio,r.origin,r.version,r.archived_at as "archivedAt",
  r.created_at as "createdAt",r.updated_at as "updatedAt"`;

interface Draft {
  title: string; body: string; details: CypherRecord["details"]; tags: string[]; state: string; textId: string | null; projectId: string | null;
  takeId: string | null; sessionId: string | null; recordId: string | null; resourceId: string | null; technique: string | null; portfolio: boolean;
}

function parseDraft(kind: CypherRecordKind, raw: Record<string, unknown>, base?: CypherRecord): Draft {
  const pick = <K extends keyof Draft>(key: K, parse: (v: unknown) => Draft[K], fallback: Draft[K]) => (raw[key] === undefined ? (base ? base[key as keyof CypherRecord] as Draft[K] : fallback) : parse(raw[key]));
  const title = pick("title", (v) => text(v, "titolo", 200), "");
  if (!title.trim()) invalid("Il titolo è obbligatorio.");
  const tags = pick("tags", (v) => {
    if (!Array.isArray(v) || v.length > 30) invalid("Al massimo 30 etichette.");
    return [...new Set(v.map((t) => text(t, "etichetta", 40).toLocaleLowerCase("it-IT")).filter(Boolean))];
  }, []);
  const state = pick("state", (v) => text(v, "stato", 40), "");
  if (kind === "path-step" && !pathStates.includes(state)) invalid("Stato del percorso non valido.");
  if (kind === "technique-note" && raw.state !== undefined && !figureStates.includes(state)) invalid("Stato della figura non valido.");
  return {
    title, tags, state,
    body: pick("body", (v) => text(v, "testo", 20000), ""),
    details: raw.details === undefined ? (base?.details ?? {}) : { ...(base?.details ?? {}), ...parseDetails(kind, raw.details) },
    textId: pick("textId", optionalId, null), projectId: pick("projectId", optionalId, null), takeId: pick("takeId", optionalId, null),
    sessionId: pick("sessionId", optionalId, null), recordId: pick("recordId", optionalId, null), resourceId: pick("resourceId", optionalId, null),
    technique: pick("technique", (v) => (v === null ? null : text(v, "tecnica", 80) || null), null),
    portfolio: pick("portfolio", (v) => { if (typeof v !== "boolean") invalid("Valore non valido per portfolio."); return v; }, false),
  };
}

async function checkLinks(db: Queryable, kind: CypherRecordKind, draft: Draft, id?: string) {
  if (draft.textId) await getText(db, draft.textId);
  await assertRapProject(db, draft.projectId);
  if (kind === "project-profile" && !draft.projectId) invalid("Il profilo artistico appartiene a un progetto.");
  const exists = async (table: string, value: string | null, what: string) => {
    if (value && !(await db.query(`select 1 from the_plan.${table} where id=$1`, [value])).rowCount) invalid(`${what} non trovato.`);
  };
  await exists("cypher_takes", draft.takeId, "Registrazione");
  await exists("cypher_sessions", draft.sessionId, "Sessione");
  await exists("resources", draft.resourceId, "Risorsa");
  if (draft.recordId) {
    if (draft.recordId === id) invalid("Una scheda non può collegarsi a sé stessa.");
    await exists("cypher_records", draft.recordId, "Scheda collegata");
  }
}

export async function listRecords(db: Queryable, kind: CypherRecordKind, query: Record<string, string | undefined>): Promise<WorldPage<CypherRecord>> {
  const { limit, offset } = page(query, 200);
  const values: unknown[] = [kind, query.archived === "true"];
  const where = ["r.kind = $1", "(r.archived_at is not null) = $2"];
  if (query.q) {
    const i = values.push(query.q.slice(0, 120));
    where.push(`(to_tsvector('simple', r.title || ' ' || r.body || ' ' || r.details::text) @@ plainto_tsquery('simple', $${i}) or strpos(lower(r.title || ' ' || r.body), lower($${i})) > 0)`);
  }
  for (const [param, column] of [["textId", "text_id"], ["projectId", "project_id"], ["recordId", "record_id"], ["takeId", "take_id"], ["sessionId", "session_id"]] as const) {
    if (query[param]) where.push(`r.${column} = $${values.push(uuidValue(query[param]))}`);
  }
  if (query.technique) where.push(`r.technique = $${values.push(query.technique.slice(0, 80))}`);
  if (query.tag) where.push(`$${values.push(query.tag.toLocaleLowerCase("it-IT"))} = any(r.tags)`);
  if (query.state) where.push(`r.state = $${values.push(query.state)}`);
  if (query.type) where.push(`r.details->>'type' = $${values.push(query.type)}`);
  if (query.portfolio === "true") where.push("r.portfolio");
  const order = kind === "lexeme" ? "lower(r.title), r.id" : "r.updated_at desc, r.id";
  const { rows } = await db.query<CypherRecord & { total: string }>(`select ${columns}, count(*) over () as total from the_plan.cypher_records r
    where ${where.join(" and ")} order by ${order} limit ${limit} offset ${offset}`, values);
  const items = rows.map(({ total, ...row }) => { void total; return row as CypherRecord; });
  if (kind === "idea" && items.length) {
    const used = await db.query<{ record_id: string; text_id: string; title: string; line_id: string }>(`select l.record_id,l.text_id,t.title,l.line_id from the_plan.cypher_links l
      join the_plan.cypher_texts t on t.id=l.text_id where l.record_id = any($1::uuid[])`, [items.map((i) => i.id)]);
    for (const item of items) item.usedIn = used.rows.filter((u) => u.record_id === item.id).map((u) => ({ textId: u.text_id, title: u.title, lineId: u.line_id }));
  }
  return { items, total: rows[0] ? Number(rows[0].total) : 0, limit, offset };
}

export async function getRecord(db: Queryable, id: string, lock = false): Promise<CypherRecord> {
  const row = (await db.query<CypherRecord>(`select ${columns} from the_plan.cypher_records r where r.id=$1${lock ? " for update" : ""}`, [uuidValue(id)])).rows[0];
  if (!row) notFound("Scheda");
  if (row.kind === "idea") {
    row.usedIn = (await db.query<{ textId: string; title: string; lineId: string }>(`select l.text_id as "textId",t.title,l.line_id as "lineId" from the_plan.cypher_links l
      join the_plan.cypher_texts t on t.id=l.text_id where l.record_id=$1`, [row.id])).rows;
  }
  return row;
}

export async function createRecord(db: Queryable, kind: CypherRecordKind, raw: unknown, origin: CypherRecord["origin"] = "user", provenance?: { source: string; externalId: string }) {
  if (!recordKinds.includes(kind)) notFound("Tipo di scheda");
  const draft = parseDraft(kind, objectValue(raw));
  await checkLinks(db, kind, draft);
  if (kind === "identity" && (await db.query("select 1 from the_plan.cypher_records where kind='identity'")).rowCount) invalid("L’identità artistica esiste già: modificala.");
  const { rows } = await db.query<{ id: string }>(`insert into the_plan.cypher_records (kind,title,body,details,tags,state,text_id,project_id,take_id,session_id,record_id,resource_id,technique,portfolio,origin,source,external_id)
    values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17) returning id`,
  [kind, draft.title, draft.body, JSON.stringify(draft.details), draft.tags, draft.state, draft.textId, draft.projectId, draft.takeId, draft.sessionId,
    draft.recordId, draft.resourceId, draft.technique, draft.portfolio, origin, provenance?.source ?? null, provenance?.externalId ?? null]);
  return getRecord(db, rows[0]!.id);
}

export async function updateRecord(db: Queryable, id: string, raw: unknown) {
  const body = objectValue(raw);
  const current = await getRecord(db, id, true);
  if (current.version !== expectedVersion(body)) conflict("La scheda è stata modificata altrove. La tua bozza è ancora aperta.", current);
  const draft = parseDraft(current.kind, body, current);
  if (current.kind === "project-profile" && draft.projectId !== current.projectId) invalid("Il progetto di un profilo non può cambiare.");
  await checkLinks(db, current.kind, draft, id);
  await db.query("insert into the_plan.cypher_record_revisions (record_id,version,snapshot) values ($1,$2,$3)", [id, current.version, JSON.stringify(current)]);
  await db.query(`update the_plan.cypher_records set title=$2,body=$3,details=$4,tags=$5,state=$6,text_id=$7,project_id=$8,take_id=$9,session_id=$10,record_id=$11,
    resource_id=$12,technique=$13,portfolio=$14,archived_at=case when $15::boolean is null then archived_at when $15 then coalesce(archived_at,now()) else null end,
    version=version+1,updated_at=now() where id=$1`,
  [id, draft.title, draft.body, JSON.stringify(draft.details), draft.tags, draft.state, draft.textId, draft.projectId, draft.takeId, draft.sessionId, draft.recordId,
    draft.resourceId, draft.technique, draft.portfolio, typeof body.archived === "boolean" ? body.archived : null]);
  return getRecord(db, id);
}

export async function recordHistory(db: Queryable, id: string) {
  await getRecord(db, id);
  return (await db.query(`select version,snapshot,saved_at as "savedAt" from the_plan.cypher_record_revisions where record_id=$1 order by version desc limit 50`, [id])).rows;
}

/**
 * Idea Bank → testo: la riga entra nella sezione scelta e l'idea resta una sola scheda, con il collegamento al testo.
 * Un secondo inserimento nello stesso testo richiede `again: true`, così nessuna duplicazione avviene per errore.
 */
export async function insertIdea(db: Queryable, ideaId: string, raw: unknown) {
  const body = objectValue(raw);
  const idea = await getRecord(db, ideaId, true);
  if (idea.kind !== "idea" || idea.archivedAt) notFound("Idea attiva");
  const textId = uuidValue(body.textId);
  const target: CypherText = await getText(db, textId, true);
  const already = (await db.query("select 1 from the_plan.cypher_links where record_id=$1 and text_id=$2 and relation='inserita'", [ideaId, textId])).rowCount;
  if (already && body.again !== true) conflict("L’idea è già stata inserita in questo testo.", { usedIn: idea.usedIn });
  const sectionId = typeof body.sectionId === "string" ? body.sectionId : target.sections[0]?.id;
  const sections = target.sections.map((s) => ({ ...s, lines: [...s.lines] }));
  let section = sections.find((s) => s.id === sectionId);
  if (!section) { section = { id: `s${sections.length + 1}`, kind: "strofa", label: "", lines: [], note: "" }; sections.push(section); }
  const lines = (idea.body || idea.title).split(/\r?\n/u).map((l) => l.slice(0, 500)).filter((l) => l.trim());
  const at = typeof body.line === "number" && Number.isInteger(body.line) && body.line >= 0 && body.line <= section.lines.length ? body.line : section.lines.length;
  // una riga vuota finale viene riempita invece di lasciare un buco
  if (at === section.lines.length && section.lines.length && !section.lines.at(-1)!.trim()) section.lines.splice(-1, 1, ...lines);
  else section.lines.splice(at, 0, ...lines);
  const lineId = `${section.id}:${Math.min(at, section.lines.length - lines.length)}`;
  const saved = await saveText(db, textId, { expectedVersion: typeof body.expectedVersion === "number" ? body.expectedVersion : target.version, patch: { sections } });
  await db.query(`insert into the_plan.cypher_links (record_id,text_id,line_id,relation) values ($1,$2,$3,'inserita')
    on conflict (record_id,text_id,relation) do update set line_id=excluded.line_id`, [ideaId, textId, lineId]);
  await db.query("update the_plan.cypher_records set state='usata', version=version+1, updated_at=now() where id=$1", [ideaId]);
  return { text: saved, idea: await getRecord(db, ideaId) };
}

/** Lessico → THE ACADEMY: la flashcard è una flashcard di THE ACADEMY (nessun secondo motore di ripasso). */
export async function lexemeFlashcard(db: Queryable, id: string, raw: unknown) {
  const body = objectValue(raw);
  const entry = await getRecord(db, id, true);
  if (entry.kind !== "lexeme") notFound("Voce del lessico");
  if (entry.flashcardId) return { flashcardId: entry.flashcardId, created: false };
  const subjectId = uuidValue(body.subjectId);
  const meaning = typeof entry.details.meaning === "string" ? entry.details.meaning : entry.body;
  if (!meaning.trim()) invalid("Aggiungi un significato prima di creare la flashcard.");
  const back = [meaning, entry.details.examples ? `Esempi: ${entry.details.examples as string}` : ""].filter(Boolean).join("\n\n").slice(0, 4000);
  const flashcardId = await createFlashcard(db, { subjectId, front: entry.title, back, source: "THE CYPHER · Lessico", notes: "" });
  await db.query("update the_plan.cypher_records set flashcard_id=$2, details=details || '{\"learning\":\"in studio\"}'::jsonb, version=version+1, updated_at=now() where id=$1", [id, flashcardId]);
  return { flashcardId, created: true };
}
