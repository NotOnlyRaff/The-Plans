import type {
  MindEntry,
  MindEntryDetail,
  MindExternalTargets,
  MindFile,
  MindGroup,
  MindLink,
  MindOverview,
  MindRoom,
} from "@the-plan/contracts/world-mind";
import type { WorldPage } from "@the-plan/contracts/world-registry";
import {
  cleanDetails,
  cleanTags,
  conflict,
  expectedVersion,
  invalid,
  MIND_DATE_PRECISIONS,
  MIND_ROOMS,
  MIND_SOURCE_KINDS,
  notFound,
  objectValue,
  oneOf,
  optionalCoordinate,
  optionalIsoTimestamp,
  page,
  text,
  uuidValue,
  validateRoomKind,
  type Queryable,
} from "./common.js";
import { getVaultSummary } from "./vault.js";

/**
 * Sprint 07.F · Inner Journal Engine.
 * Single canonical persistence layer shared across Journal, Mirror, Thought Universe, Philosophy Room,
 * Memory Palace, Connection Room and optional Quiet Room contemplative notes. No duplicate storage.
 */
export const ENTRY_COLUMNS = `id, room, kind, title, body, tags, occurred_at as "occurredAt", date_precision as "datePrecision",
  date_label as "dateLabel", source_kind as "sourceKind", source_attribution as "sourceAttribution", person_label as "personLabel",
  favorite, in_universe as "inUniverse", universe_x as "universeX", universe_y as "universeY",
  private_only as "privateOnly", share_with_jarvis as "shareWithJarvis", details, origin, version,
  archived_at as "archivedAt", created_at as "createdAt", updated_at as "updatedAt"`;

export async function listEntries(db: Queryable, query: Record<string, string | undefined>): Promise<WorldPage<MindEntry>> {
  const { limit, offset } = page(query, 100);
  const values: unknown[] = [];
  const where = ["e.deleted_at is null"];

  const archived = query.archived === "true";
  where.push(`(e.archived_at is not null) = $${values.push(archived)}`);

  if (query.room) {
    const room = oneOf(query.room, MIND_ROOMS, "room");
    where.push(`e.room = $${values.push(room)}`);
  }
  if (query.kind) {
    where.push(`e.kind = $${values.push(text(query.kind, "kind", 40))}`);
  }
  if (query.favorite === "true") where.push("e.favorite = true");
  if (query.inUniverse === "true") where.push("e.in_universe = true");
  if (query.shared === "true") where.push("e.share_with_jarvis = true");
  if (query.tag) {
    where.push(`$${values.push(text(query.tag, "tag", 40))} = any(e.tags)`);
  }
  if (query.from) {
    const fromIso = optionalIsoTimestamp(query.from, "from");
    if (fromIso) where.push(`coalesce(e.occurred_at, e.created_at) >= $${values.push(fromIso)}::timestamptz`);
  }
  if (query.to) {
    const toIso = optionalIsoTimestamp(query.to, "to");
    if (toIso) where.push(`coalesce(e.occurred_at, e.created_at) <= $${values.push(toIso)}::timestamptz`);
  }
  if (query.q && query.q.trim()) {
    const q = query.q.trim().slice(0, 120);
    const qParam = `$${values.push(q)}`;
    const likeParam = `$${values.push(`%${q}%`)}`;
    where.push(`(to_tsvector('simple', e.title || ' ' || e.body || ' ' || e.source_attribution || ' ' || e.person_label || ' ' || e.date_label) @@ plainto_tsquery('simple', ${qParam})
      or e.title ilike ${likeParam} or e.body ilike ${likeParam} or e.person_label ilike ${likeParam} or e.source_attribution ilike ${likeParam} or exists (select 1 from unnest(e.tags) t where t ilike ${likeParam}))`);
  }

  const whereSql = where.join(" and ");
  const totalRes = await db.query<{ total: string }>(`select count(*) as total from the_plan.mind_entries e where ${whereSql}`, values);
  const total = Number(totalRes.rows[0]?.total ?? 0);

  const listValues = [...values, limit, offset];
  const orderSql = query.sort === "occurred"
    ? "coalesce(e.occurred_at, e.created_at) desc, e.updated_at desc"
    : "e.favorite desc, e.updated_at desc, e.created_at desc";

  const { rows } = await db.query<MindEntry>(
    `select e.id, e.room, e.kind, e.title, e.body, e.tags, e.occurred_at as "occurredAt", e.date_precision as "datePrecision",
      e.date_label as "dateLabel", e.source_kind as "sourceKind", e.source_attribution as "sourceAttribution", e.person_label as "personLabel",
      e.favorite, e.in_universe as "inUniverse", e.universe_x as "universeX", e.universe_y as "universeY",
      e.private_only as "privateOnly", e.share_with_jarvis as "shareWithJarvis", e.details, e.origin, e.version,
      e.archived_at as "archivedAt", e.created_at as "createdAt", e.updated_at as "updatedAt",
      (select count(*)::int from the_plan.mind_links l where l.source_entry_id = e.id or l.target_entry_id = e.id) as "linkCount",
      (select count(*)::int from the_plan.mind_files f where f.entry_id = e.id) as "fileCount"
     from the_plan.mind_entries e
     where ${whereSql}
     order by ${orderSql}
     limit $${values.length + 1} offset $${values.length + 2}`,
    listValues,
  );

  return { items: rows, total, limit, offset };
}

export async function getEntry(db: Queryable, id: string, lock = false): Promise<MindEntry> {
  const { rows } = await db.query<MindEntry>(
    `select ${ENTRY_COLUMNS} from the_plan.mind_entries where id=$1 and deleted_at is null${lock ? " for update" : ""}`,
    [uuidValue(id)],
  );
  if (!rows[0]) notFound("Annotazione");
  return rows[0];
}

export async function getEntryDetail(db: Queryable, id: string): Promise<MindEntryDetail> {
  const entry = await getEntry(db, id);
  const [linksRes, backlinksRes, groupsRes, filesRes] = await Promise.all([
    db.query<MindLink>(
      `select l.id, l.source_entry_id as "sourceEntryId", l.target_entry_id as "targetEntryId",
        l.target_kind as "targetKind", l.target_external_id as "targetExternalId", l.relation, l.note, l.created_at as "createdAt",
        case
          when l.target_kind = 'entry' then coalesce(nullif(te.title, ''), left(te.body, 60), 'Senza titolo')
          when l.target_kind = 'task' then coalesce(tk.title, 'Missione collegata')
          when l.target_kind = 'decision' then coalesce(sr.title, 'Decisione strategica')
          when l.target_kind = 'goal' then coalesce(gl.title, 'Obiettivo strategico')
          else ''
        end as "targetLabel",
        te.room as "targetRoom"
       from the_plan.mind_links l
       left join the_plan.mind_entries te on te.id = l.target_entry_id and te.deleted_at is null
       left join the_plan.tasks tk on l.target_kind = 'task' and tk.id = l.target_external_id and tk.deleted_at is null
       left join the_plan.strategic_records sr on l.target_kind = 'decision' and sr.id = l.target_external_id
       left join the_plan.goals gl on l.target_kind = 'goal' and gl.id = l.target_external_id
       where l.source_entry_id = $1
       order by l.created_at desc`,
      [entry.id],
    ),
    db.query<MindLink>(
      `select l.id, l.source_entry_id as "sourceEntryId", l.target_entry_id as "targetEntryId",
        l.target_kind as "targetKind", l.target_external_id as "targetExternalId", l.relation, l.note, l.created_at as "createdAt",
        coalesce(nullif(se.title, ''), left(se.body, 60), 'Senza titolo') as "targetLabel",
        se.room as "targetRoom"
       from the_plan.mind_links l
       join the_plan.mind_entries se on se.id = l.source_entry_id and se.deleted_at is null
       where l.target_entry_id = $1
       order by l.created_at desc`,
      [entry.id],
    ),
    db.query<Pick<MindGroup, "id" | "kind" | "name" | "color">>(
      `select g.id, g.kind, g.name, g.color
       from the_plan.mind_group_items gi
       join the_plan.mind_groups g on g.id = gi.group_id and g.archived_at is null
       where gi.entry_id = $1
       order by g.name asc`,
      [entry.id],
    ),
    db.query<MindFile>(
      `select id, entry_id as "entryId", filename, mime, size, created_at as "createdAt"
       from the_plan.mind_files
       where entry_id = $1
       order by created_at desc`,
      [entry.id],
    ),
  ]);

  return {
    ...entry,
    links: linksRes.rows,
    backlinks: backlinksRes.rows,
    groups: groupsRes.rows,
    files: filesRes.rows,
  };
}

export async function createEntry(db: Queryable, raw: unknown, origin: "user" | "demo" | "agent" = "user"): Promise<MindEntry> {
  const body = objectValue(raw);
  const room = oneOf(body.room, MIND_ROOMS, "room");
  const kind = validateRoomKind(room, body.kind);
  const title = text(body.title, "titolo", 200);
  const content = text(body.body, "contenuto", 40_000);
  if (!title.trim() && !content.trim()) {
    invalid("Scrivi almeno un titolo o una riflessione prima di salvare.");
  }
  const tags = cleanTags(body.tags);
  const datePrecision = oneOf(body.datePrecision, MIND_DATE_PRECISIONS, "precisione data", "exact");
  const occurredAt = datePrecision === "unknown"
    ? null
    : (optionalIsoTimestamp(body.occurredAt, "data") ?? (room === "journal" ? new Date().toISOString() : null));
  const dateLabel = text(body.dateLabel, "etichetta periodo", 120);
  const sourceKind = oneOf(body.sourceKind, MIND_SOURCE_KINDS, "tipo fonte", "original");
  const sourceAttribution = text(body.sourceAttribution, "fonte", 240);
  const personLabel = text(body.personLabel, "persona o pseudonimo", 120);
  const favorite = body.favorite === true;
  const inUniverse = typeof body.inUniverse === "boolean" ? body.inUniverse : room === "thought";
  const universeX = optionalCoordinate(body.universeX, "coordinata X");
  const universeY = optionalCoordinate(body.universeY, "coordinata Y");
  // Privacy by default: private_only = true, share_with_jarvis = false unless explicitly set by the user.
  const shareWithJarvis = origin === "agent" ? false : body.shareWithJarvis === true;
  const privateOnly = typeof body.privateOnly === "boolean" ? body.privateOnly : !shareWithJarvis;
  const details = cleanDetails(body.details);

  const { rows } = await db.query<MindEntry>(
    `insert into the_plan.mind_entries
      (room, kind, title, body, tags, occurred_at, date_precision, date_label, source_kind, source_attribution,
       person_label, favorite, in_universe, universe_x, universe_y, private_only, share_with_jarvis, details, origin)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19)
     returning ${ENTRY_COLUMNS}`,
    [
      room, kind, title, content, tags, occurredAt, datePrecision, dateLabel, sourceKind, sourceAttribution,
      personLabel, favorite, inUniverse, universeX, universeY, privateOnly, shareWithJarvis, JSON.stringify(details), origin,
    ],
  );
  return rows[0]!;
}

export async function updateEntry(db: Queryable, id: string, raw: unknown): Promise<MindEntry> {
  const body = objectValue(raw);
  const current = await getEntry(db, id, true);
  if (current.version !== expectedVersion(body)) {
    conflict("Questa annotazione è stata modificata altrove. La tua bozza è ancora qui per il confronto.", current);
  }

  const room = body.room === undefined ? current.room : oneOf(body.room, MIND_ROOMS, "room");
  const kind = body.kind === undefined ? (room === current.room ? current.kind : validateRoomKind(room, undefined)) : validateRoomKind(room, body.kind);
  const title = body.title === undefined ? current.title : text(body.title, "titolo", 200);
  const content = body.body === undefined ? current.body : text(body.body, "contenuto", 40_000);
  if (!title.trim() && !content.trim()) {
    invalid("L'annotazione non può restare completamente vuota.");
  }
  const tags = body.tags === undefined ? current.tags : cleanTags(body.tags);
  const datePrecision = body.datePrecision === undefined ? current.datePrecision : oneOf(body.datePrecision, MIND_DATE_PRECISIONS, "precisione data");
  const occurredAt = datePrecision === "unknown"
    ? null
    : (body.occurredAt === undefined ? current.occurredAt : optionalIsoTimestamp(body.occurredAt, "data"));
  const dateLabel = body.dateLabel === undefined ? current.dateLabel : text(body.dateLabel, "etichetta periodo", 120);
  const sourceKind = body.sourceKind === undefined ? current.sourceKind : oneOf(body.sourceKind, MIND_SOURCE_KINDS, "tipo fonte");
  const sourceAttribution = body.sourceAttribution === undefined ? current.sourceAttribution : text(body.sourceAttribution, "fonte", 240);
  const personLabel = body.personLabel === undefined ? current.personLabel : text(body.personLabel, "persona o pseudonimo", 120);
  const favorite = body.favorite === undefined ? current.favorite : body.favorite === true;
  const inUniverse = body.inUniverse === undefined ? current.inUniverse : body.inUniverse === true;
  const universeX = body.universeX === undefined ? current.universeX : optionalCoordinate(body.universeX, "coordinata X");
  const universeY = body.universeY === undefined ? current.universeY : optionalCoordinate(body.universeY, "coordinata Y");
  const shareWithJarvis = body.shareWithJarvis === undefined ? current.shareWithJarvis : body.shareWithJarvis === true;
  const privateOnly = body.privateOnly === undefined ? (body.shareWithJarvis !== undefined ? !shareWithJarvis : current.privateOnly) : body.privateOnly === true;
  const details = body.details === undefined ? current.details : cleanDetails(body.details);
  const archivedFlag = typeof body.archived === "boolean" ? body.archived : null;

  const { rows } = await db.query<MindEntry>(
    `update the_plan.mind_entries
     set room=$2, kind=$3, title=$4, body=$5, tags=$6, occurred_at=$7, date_precision=$8, date_label=$9,
         source_kind=$10, source_attribution=$11, person_label=$12, favorite=$13, in_universe=$14,
         universe_x=$15, universe_y=$16, private_only=$17, share_with_jarvis=$18, details=$19,
         archived_at = case when $20::boolean is null then archived_at when $20 then coalesce(archived_at, now()) else null end,
         version = version + 1, updated_at = now()
     where id = $1
     returning ${ENTRY_COLUMNS}`,
    [
      id, room, kind, title, content, tags, occurredAt, datePrecision, dateLabel,
      sourceKind, sourceAttribution, personLabel, favorite, inUniverse,
      universeX, universeY, privateOnly, shareWithJarvis, JSON.stringify(details), archivedFlag,
    ],
  );
  return rows[0]!;
}

/**
 * Controlled deletion: requires the entry to be archived first (two-step safeguard against accidental loss),
 * unless `archiveFirst` is used. Permanent removal requires `confirm: true` on an already archived entry.
 */
export async function deleteEntry(db: Queryable, id: string, raw: unknown): Promise<{ deleted: true; storageKeys: string[] }> {
  const body = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const current = await getEntry(db, id, true);
  if (!current.archivedAt) {
    invalid("Archivia prima l'annotazione per proteggerla da eliminazioni accidentali, poi confermane la rimozione definitiva.");
  }
  if (body.confirm !== true) {
    invalid("Conferma esplicitamente l'eliminazione definitiva (confirm: true).");
  }
  const files = await db.query<{ storageKey: string }>(
    `select storage_key as "storageKey" from the_plan.mind_files where entry_id = $1`,
    [id],
  );
  await db.query("delete from the_plan.mind_entries where id = $1", [id]);
  return { deleted: true, storageKeys: files.rows.map((r) => r.storageKey) };
}

export async function listExternalTargets(db: Queryable): Promise<MindExternalTargets> {
  const [tasksRes, decisionsRes, goalsRes] = await Promise.all([
    db.query<{ id: string; title: string; status: string; areaId: string }>(
      `select t.id, t.title, t.status, coalesce(t.area_id, 'lavoro-mentale') as "areaId"
       from the_plan.tasks t
       where t.deleted_at is null and t.status not in ('CANCELLED')
       order by (t.area_id = 'lavoro-mentale') desc, t.updated_at desc
       limit 40`,
    ),
    db.query<{ id: string; title: string; status: string }>(
      `select id, title, status
       from the_plan.strategic_records
       where kind = 'decision' and status <> 'archived'
       order by updated_at desc
       limit 30`,
    ),
    db.query<{ id: string; title: string; status: string }>(
      `select id, title, status
       from the_plan.goals
       where archived_at is null
       order by updated_at desc
       limit 30`,
    ),
  ]);
  return {
    tasks: tasksRes.rows,
    decisions: decisionsRes.rows,
    goals: goalsRes.rows,
  };
}

export async function getOverview(db: Queryable): Promise<MindOverview> {
  const [countsRes, universeRes, checkinCountRes, latestCheckinRes, recentRes, vault] = await Promise.all([
    db.query<{ room: MindRoom; n: string }>(
      `select room, count(*)::text as n from the_plan.mind_entries where deleted_at is null and archived_at is null group by room`,
    ),
    db.query<{ n: string }>(
      `select count(*)::text as n from the_plan.mind_entries where deleted_at is null and archived_at is null and in_universe = true`,
    ),
    db.query<{ n: string }>(`select count(*)::text as n from the_plan.mind_checkins`),
    db.query(
      `select c.id, c.recorded_at as "recordedAt", c.emotions, c.energy, c.stress, c.sleep_quality as "sleepQuality",
        c.focus, c.rest, c.mental_load as "mentalLoad", c.motivation, c.context_note as "contextNote",
        c.entry_id as "entryId", e.title as "entryTitle", c.share_with_jarvis as "shareWithJarvis",
        c.version, c.created_at as "createdAt", c.updated_at as "updatedAt"
       from the_plan.mind_checkins c
       left join the_plan.mind_entries e on e.id = c.entry_id and e.deleted_at is null
       order by c.recorded_at desc
       limit 1`,
    ),
    db.query<MindOverview["recentEntries"][number]>(
      `select id, room, kind, title, occurred_at as "occurredAt", updated_at as "updatedAt", favorite,
        share_with_jarvis as "shareWithJarvis", tags
       from the_plan.mind_entries
       where deleted_at is null and archived_at is null
       order by updated_at desc
       limit 8`,
    ),
    getVaultSummary(db),
  ]);

  const countsByRoom: Record<MindRoom, number> = {
    journal: 0,
    mirror: 0,
    thought: 0,
    philosophy: 0,
    memory: 0,
    connection: 0,
    quiet: 0,
  };
  for (const row of countsRes.rows) {
    countsByRoom[row.room] = Number(row.n);
  }

  return {
    countsByRoom,
    universeStars: Number(universeRes.rows[0]?.n ?? 0),
    checkinCount: Number(checkinCountRes.rows[0]?.n ?? 0),
    latestCheckin: (latestCheckinRes.rows[0] as MindOverview["latestCheckin"]) ?? null,
    recentEntries: recentRes.rows,
    vault,
  };
}
