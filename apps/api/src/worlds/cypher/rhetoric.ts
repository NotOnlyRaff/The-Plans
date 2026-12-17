import type { CypherFigure, CypherRecord, CypherTechnique } from "@the-plan/contracts/world-cypher";
import { cypherLock, expectedVersion, invalid, notFound, objectValue, type Queryable } from "./common.js";
import { technique, techniques } from "./content.js";
import { illustrations } from "./illustrations.js";
import { createRecord, getRecord, updateRecord } from "./records.js";

/**
 * Sprint 07.12 · the living atlas: reference catalog + personal figures in one list, each with the owner's state, notes
 * and saved examples. Everything personal is a `technique-note` record (no migration), told apart by `details.type`:
 * absent = notes and state of a figure, `esempio` = saved bar or quotation, `figura` = personal figure.
 * A personal figure is addressed as `mia-<record id>`, so it can never collide with a catalog slug.
 */
const personalPrefix = "mia-";
export const figureKey = (recordId: string) => `${personalPrefix}${recordId}`;

type Row = Pick<CypherRecord, "id" | "title" | "body" | "details" | "state" | "technique" | "version" | "updatedAt">;
const textOf = (value: unknown) => (typeof value === "string" ? value : "");

export async function listFigures(db: Queryable): Promise<{ items: CypherFigure[] }> {
  const { rows } = await db.query<Row>(`select id,title,body,details,state,technique,version,updated_at as "updatedAt" from the_plan.cypher_records
    where kind='technique-note' and archived_at is null order by created_at, id`);
  const notes = new Map<string, Row>();
  const examples = new Map<string, CypherFigure["mine"]>();
  for (const row of rows) {
    if (!row.technique) continue;
    if (row.details.type === "esempio") {
      const entry = { id: row.id, version: row.version, body: row.body, author: textOf(row.details.author), context: textOf(row.details.context), updatedAt: row.updatedAt };
      examples.set(row.technique, [...(examples.get(row.technique) ?? []), entry]);
    } else if (!row.details.type) notes.set(row.technique, row);
  }
  const personalPart = (key: string) => {
    const note = notes.get(key);
    return { state: (note?.state ?? "") as CypherFigure["state"], note: note ? { id: note.id, version: note.version, body: note.body } : null, mine: examples.get(key) ?? [] };
  };
  const catalog = techniques.map(({ slug, exercises, ...entry }): CypherFigure => {
    void exercises;
    return { key: slug, source: "catalogo", record: null, ...entry, rapExample: illustrations[slug]?.rap ?? "", poetryExample: illustrations[slug]?.poetry ?? "", ...personalPart(slug) };
  });
  const personal = rows.filter((row) => row.details.type === "figura").map((row): CypherFigure => {
    const key = figureKey(row.id);
    const d = row.details;
    return {
      key, source: "personale", record: { id: row.id, version: row.version }, name: row.title, category: (textOf(d.category) || "rap") as CypherTechnique["category"],
      definition: row.body, howItWorks: textOf(d.howItWorks), purpose: "", examples: [], differences: textOf(d.differences), pitfalls: textOf(d.pitfalls),
      rap: "", poetry: "", sources: [], rapExample: textOf(d.rapExample), poetryExample: textOf(d.poetryExample), ...personalPart(key),
    };
  });
  return { items: [...catalog, ...personal].sort((a, b) => a.name.localeCompare(b.name, "it")) };
}

async function figureName(db: Queryable, key: string) {
  const known = technique(key);
  if (known) return known.name;
  if (!/^mia-[0-9a-f-]{36}$/u.test(key)) notFound("Figura");
  const record = await getRecord(db, key.slice(personalPrefix.length));
  if (record.kind !== "technique-note" || record.details.type !== "figura" || record.archivedAt) notFound("Figura");
  return record.title;
}

/** State and notes live in one record per figure: the lock keeps it one even when two windows write together. */
export async function savePersonal(db: Queryable, key: string, raw: unknown) {
  const body = objectValue(raw);
  const name = await figureName(db, key);
  await db.query("select pg_advisory_xact_lock($1)", [cypherLock]);
  const current = (await db.query<{ id: string; version: number }>(`select id,version from the_plan.cypher_records
    where kind='technique-note' and technique=$1 and archived_at is null and details->>'type' is null order by created_at desc, id desc limit 1`, [key])).rows[0];
  const patch = { ...(body.state === undefined ? {} : { state: body.state }), ...(body.body === undefined ? {} : { body: body.body }) };
  if (!Object.keys(patch).length) invalid("Indica lo stato o gli appunti da salvare.");
  if (!current) return createRecord(db, "technique-note", { title: name, technique: key, ...patch });
  return updateRecord(db, current.id, { expectedVersion: body.expectedVersion === undefined ? current.version : expectedVersion(body), ...patch });
}

export async function addExample(db: Queryable, key: string, raw: unknown) {
  const body = objectValue(raw);
  await figureName(db, key);
  const value = typeof body.body === "string" ? body.body.trim() : "";
  if (!value) invalid("Scrivi la barra o la citazione da salvare.");
  return createRecord(db, "technique-note", {
    title: value.split(/\r?\n/u)[0]!.slice(0, 200), body: value, technique: key, details: { type: "esempio", author: body.author ?? null, context: body.context ?? null },
  });
}
