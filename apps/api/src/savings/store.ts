import type { PoolClient } from "pg";
import type { SavingsContribution, SavingsCorrection, SavingsGlance, SavingsHistory, SavingsKind, SavingsMission, SavingsOverview, SavingsSource } from "../../../../packages/contracts/strategy/savings.js";
import { positionColumns } from "../economic/store.js";
import { maxCents } from "../economic/validation.js";
import type { Queryable } from "../mission/db.js";
import { romeDate } from "../mission/recurrence.js";
import { invalid, StrategicError } from "../strategic/validation.js";
import { glance, summarize, type SavingsRow } from "./math.js";

/**
 * Sprint 09.5.B · missioni di risparmio su una posizione economica canonica.
 * Il saldo resta in economic_positions.cents (lo legge anche il Centro Economico); il registro dei versamenti lo spiega e i
 * trigger della 0033 verificano alla chiusura della transazione che i due coincidano.
 */
export class SavingsError extends StrategicError {
  constructor(status: number, message: string, readonly details: Record<string, unknown> = {}) { super(status, message); }
}

/** Lo stesso blocco delle scritture economiche: saldo, quote di un'entrata e correzioni si decidono uno alla volta. */
const economicLock = 84782706;
const lockSavings = (db: Queryable) => db.query("select pg_advisory_xact_lock($1)", [economicLock]);

const rowColumns = `p.id,p.title,p.version,p.task_id as "taskId",p.opening_cents::float8 as "openingCents",p.cents::float8,
  p.target_cents::float8 as "targetCents",p.due::text,coalesce(t.due_on,(t.due_at at time zone 'Europe/Rome')::date)::text as "missionDue",
  t.title as "missionTitle",t.status as "missionStatus",t.area_id as "missionArea"`;
const rowSource = "from the_plan.economic_positions p left join the_plan.tasks t on t.id=p.task_id and t.deleted_at is null";
type MissionRow = SavingsRow & { missionTitle: string | null; missionStatus: NonNullable<SavingsMission["mission"]>["status"] | null; missionArea: string | null };

const today = () => romeDate(new Date());
const asMission = (row: MissionRow, day: string): SavingsMission => ({
  ...summarize(row, day),
  mission: row.taskId && row.missionTitle !== null ? { id: row.taskId, title: row.missionTitle, status: row.missionStatus!, areaId: row.missionArea } : null,
});

async function positionRow(db: Queryable, id: string) {
  const { rows } = await db.query<MissionRow>(`select ${rowColumns} ${rowSource} where p.id=$1 and p.kind='savings'`, [id]);
  if (!rows[0]) throw new SavingsError(404, "Risparmio non disponibile.");
  return rows[0];
}

export async function readSavings(db: Queryable, positionId: string): Promise<SavingsMission> {
  return asMission(await positionRow(db, positionId), today());
}

export async function missionSavings(db: Queryable, taskId: string): Promise<SavingsMission | null> {
  const { rows } = await db.query<MissionRow>(`select ${rowColumns} ${rowSource} where p.task_id=$1`, [taskId]);
  return rows[0] ? asMission(rows[0], today()) : null;
}

export async function savingsOverview(db: Queryable): Promise<SavingsOverview> {
  const day = today();
  const { rows } = await db.query<MissionRow>(`select ${rowColumns} ${rowSource} where p.kind='savings' order by lower(coalesce(t.title,p.title)),p.id limit 500`);
  const all = rows.map((row) => asMission(row, day));
  const items = all.filter((item) => item.mission);
  return {
    today: day, items, unlinked: all.filter((item) => !item.mission),
    savedCents: items.reduce((sum, item) => sum + item.savedCents, 0),
    earmarkedCents: rows.some((row) => row.cents === null) ? null : rows.reduce((sum, row) => sum + row.cents!, 0),
  };
}

/** Cifra raccolta per le missioni in primo piano: una sola lettura, indipendente dal numero di missioni. */
export async function savingsGlances(db: Queryable, taskIds: readonly string[]): Promise<Map<string, SavingsGlance>> {
  if (!taskIds.length) return new Map();
  const { rows } = await db.query<{ taskId: string; cents: number; targetCents: number }>(`select task_id as "taskId",coalesce(cents,0)::float8 as cents,target_cents::float8 as "targetCents"
    from the_plan.economic_positions where task_id=any($1::uuid[]) and target_cents>0`, [taskIds]);
  return new Map(rows.map((row) => [row.taskId, glance(row.cents, row.targetCents)]));
}

async function locked(db: Queryable, positionId: string, version: number) {
  await lockSavings(db);
  await db.query("select 1 from the_plan.economic_positions where id=$1 for update", [positionId]);
  const row = await positionRow(db, positionId);
  if (row.version !== version) {
    throw new SavingsError(409, "Il risparmio è cambiato nel frattempo. Controlla il saldo aggiornato e riprova.", { code: "VERSION", current: asMission(row, today()) });
  }
  return row;
}

type PositionChange = Partial<{ cents: number; opening_cents: number; target_cents: number; due: string | null; task_id: string | null }>;
const snapshot = (db: Queryable, saved: { id: string; version: number }) => db.query(
  "insert into the_plan.economic_revisions(entity,record_id,version,snapshot) values('positions',$1,$2,$3)", [saved.id, saved.version, JSON.stringify(saved)]);

/** Ogni scrittura aumenta la versione e lascia un'istantanea in economic_revisions, come le altre modifiche economiche. */
async function savePosition(db: Queryable, id: string, change: PositionChange) {
  const sets = [...Object.keys(change).map((key, index) => `${key}=$${index + 2}`), "version=version+1"].join(",");
  const { rows } = await db.query<{ id: string; version: number }>(`update the_plan.economic_positions set ${sets} where id=$1 returning ${positionColumns}`, [id, ...Object.values(change)]);
  await snapshot(db, rows[0]!);
}

async function linkableMission(db: Queryable, taskId: string) {
  const { rows } = await db.query<{ title: string; status: string }>("select title,status from the_plan.tasks where id=$1 and deleted_at is null for share", [taskId]);
  if (!rows[0]) throw new SavingsError(404, "La missione non è disponibile.");
  if (rows[0].status === "CANCELLED") throw new SavingsError(409, "Una missione annullata non può avere un obiettivo economico.");
  if ((await db.query("select 1 from the_plan.economic_positions where task_id=$1", [taskId])).rowCount) throw new SavingsError(409, "La missione ha già un obiettivo economico.");
  return rows[0];
}

export interface NewSavings { targetCents: number; due: string | null; openingCents: number }
/** Nuova posizione di risparmio per la missione: compare subito anche nel Centro Economico. */
export async function createMissionSavings(db: PoolClient, taskId: string, input: NewSavings) {
  await lockSavings(db);
  const mission = await linkableMission(db, taskId);
  const { rows } = await db.query<{ id: string; version: number }>(`insert into the_plan.economic_positions(title,kind,cents,opening_cents,target_cents,due,date_precision,task_id)
    values($1,'savings',$2,$2,$3,$4,'exact',$5) returning ${positionColumns}`, [mission.title.slice(0, 160), input.openingCents, input.targetCents, input.due, taskId]);
  await snapshot(db, rows[0]!);
  return readSavings(db, rows[0]!.id);
}

/** Dal primo collegamento o versamento il valore già presente diventa il saldo iniziale del registro. */
const ledgerStart = (row: SavingsRow): PositionChange => row.openingCents === null ? { opening_cents: row.cents ?? 0, cents: row.cents ?? 0 } : {};

export async function linkMissionSavings(db: PoolClient, taskId: string, input: { positionId: string; version: number; targetCents?: number }) {
  await lockSavings(db);
  await linkableMission(db, taskId);
  const row = await locked(db, input.positionId, input.version);
  if (row.taskId) throw new SavingsError(409, "Questo risparmio è già collegato a un’altra missione.");
  const target = input.targetCents ?? row.targetCents;
  if (!target) invalid("Indica la cifra obiettivo della missione.");
  await savePosition(db, row.id, { task_id: taskId, target_cents: target, ...ledgerStart(row) });
  return readSavings(db, row.id);
}

export async function updateSavings(db: PoolClient, positionId: string, version: number, change: { targetCents?: number; due?: string | null }) {
  const row = await locked(db, positionId, version);
  await savePosition(db, row.id, { ...(change.targetCents === undefined ? {} : { target_cents: change.targetCents }), ...(change.due === undefined ? {} : { due: change.due }) });
  return readSavings(db, positionId);
}

export async function unlinkSavings(db: PoolClient, positionId: string, version: number) {
  const row = await locked(db, positionId, version);
  if (!row.taskId) throw new SavingsError(409, "Il risparmio non è collegato a una missione.");
  await savePosition(db, row.id, { task_id: null });
  return readSavings(db, positionId);
}

const signed = (kind: SavingsKind, cents: number) => kind === "deposit" ? cents : -cents;
function nextBalance(row: SavingsRow, delta: number) {
  const balance = (row.cents ?? 0) + delta;
  if (balance < 0) throw new SavingsError(409, "L’importo supera quanto è stato messo da parte: il risparmio non può andare sotto zero.", { code: "OVERDRAW", savedCents: row.cents ?? 0 });
  if (balance > maxCents) invalid("Importo o numero fuori intervallo.");
  return balance;
}
function pastDay(day: string) {
  if (day > today()) invalid("Registra solo versamenti già avvenuti: la data non può essere futura.");
  return day;
}

/** La quota si somma su tutti i risparmi: un'entrata non può finanziare più del suo importo. */
async function checkSource(db: Queryable, entryId: string, cents: number) {
  const { rows } = await db.query<{ kind: string; state: string; cents: number; day: string; bound: number }>(`select kind,state,cents::float8,day::text,
    (select coalesce(sum(c.cents),0)::float8 from the_plan.savings_contributions c where c.source_entry_id=e.id and c.state='active') as bound
    from the_plan.economic_entries e where id=$1 for update of e`, [entryId]);
  const entry = rows[0];
  if (!entry) throw new SavingsError(404, "Il movimento collegato non è disponibile.");
  if (entry.kind !== "income" || entry.state !== "actual") invalid("Si può collegare solo un’entrata già ricevuta.");
  if (entry.bound + cents > entry.cents) {
    throw new SavingsError(409, "La cifra supera la parte ancora disponibile di questa entrata.", { code: "SOURCE", remainingCents: entry.cents - entry.bound });
  }
  return entry;
}

export interface NewContribution { kind: SavingsKind; cents: number; day: string | null; note: string; sourceEntryId: string | null }
export async function contribute(db: PoolClient, positionId: string, version: number, input: NewContribution) {
  const row = await locked(db, positionId, version);
  if (input.sourceEntryId && input.kind !== "deposit") invalid("Solo un versamento può venire da un’entrata registrata.");
  const balance = nextBalance(row, signed(input.kind, input.cents));
  const source = input.sourceEntryId ? await checkSource(db, input.sourceEntryId, input.cents) : null;
  const day = pastDay(input.day ?? source?.day ?? today());
  await savePosition(db, row.id, { ...ledgerStart(row), cents: balance });
  const { rows } = await db.query<{ id: string }>(`insert into the_plan.savings_contributions(position_id,kind,cents,day,note,source_entry_id)
    values($1,$2,$3,$4,$5,$6) returning id`, [row.id, input.kind, input.cents, day, input.note, input.sourceEntryId]);
  return { id: rows[0]!.id, savings: await readSavings(db, row.id) };
}

interface StoredContribution { id: string; positionId: string; kind: SavingsKind; cents: number; day: string; note: string; sourceEntryId: string | null; state: string }
export async function readContribution(db: Queryable, id: string): Promise<StoredContribution> {
  const { rows } = await db.query<StoredContribution>(`select id,position_id as "positionId",kind,cents::float8,day::text,note,source_entry_id as "sourceEntryId",state
    from the_plan.savings_contributions where id=$1`, [id]);
  if (!rows[0]) throw new SavingsError(404, "Il versamento non è disponibile.");
  return rows[0];
}
async function activeContribution(db: Queryable, id: string, version: number) {
  const { positionId } = await readContribution(db, id);
  const position = await locked(db, positionId, version);
  const stored = await readContribution(db, id);
  if (stored.state !== "active") throw new SavingsError(409, "Questa riga è già stata corretta o stornata.", { current: asMission(position, today()) });
  return { position, stored };
}
const voidContribution = (db: Queryable, id: string, state: "corrected" | "reversed") => db.query(
  "update the_plan.savings_contributions set state=$2,voided_at=now(),version=version+1 where id=$1", [id, state]);

/** Correzione: la riga precedente resta nel registro («corrected») e quella nuova la sostituisce con replaces_id. */
export async function correctContribution(db: PoolClient, id: string, version: number, change: { cents?: number; day?: string; note?: string }) {
  const { position, stored } = await activeContribution(db, id, version);
  const next = { cents: change.cents ?? stored.cents, day: change.day ?? stored.day, note: change.note ?? stored.note };
  if (next.cents === stored.cents && next.day === stored.day && next.note === stored.note) invalid("La correzione non cambia nulla.");
  pastDay(next.day);
  const balance = nextBalance(position, signed(stored.kind, next.cents) - signed(stored.kind, stored.cents));
  await voidContribution(db, id, "corrected");
  if (stored.sourceEntryId) await checkSource(db, stored.sourceEntryId, next.cents);
  await savePosition(db, position.id, { cents: balance });
  const { rows } = await db.query<{ id: string }>(`insert into the_plan.savings_contributions(position_id,kind,cents,day,note,source_entry_id,replaces_id)
    values($1,$2,$3,$4,$5,$6,$7) returning id`, [position.id, stored.kind, next.cents, next.day, next.note, stored.sourceEntryId, id]);
  return { id: rows[0]!.id, savings: await readSavings(db, position.id) };
}

/** Storno: la riga resta visibile nello storico e smette di contare. */
export async function reverseContribution(db: PoolClient, id: string, version: number) {
  const { position, stored } = await activeContribution(db, id, version);
  const balance = nextBalance(position, -signed(stored.kind, stored.cents));
  await voidContribution(db, id, "reversed");
  await savePosition(db, position.id, { cents: balance });
  return { id, savings: await readSavings(db, position.id) };
}

type HistoryRow = { id: string; kind: SavingsKind; cents: number; day: string; note: string; state: "active" | "reversed"; createdAt: Date; voidedAt: Date | null;
  entryId: string | null; entryTitle: string | null; entryDay: string | null; entryCents: number | null; total: number };
type ChainRow = { head: string; cents: number; day: string; note: string; createdAt: Date };
export async function savingsHistory(db: Queryable, positionId: string, limit: number, offset: number): Promise<SavingsHistory> {
  const savings = await readSavings(db, positionId);
  const { rows } = await db.query<HistoryRow>(`select c.id,c.kind,c.cents::float8,c.day::text,c.note,c.state,c.created_at as "createdAt",c.voided_at as "voidedAt",
      e.id as "entryId",e.title as "entryTitle",e.day::text as "entryDay",e.cents::float8 as "entryCents"
    from the_plan.savings_contributions c left join the_plan.economic_entries e on e.id=c.source_entry_id
    where c.position_id=$1 and c.state<>'corrected' order by c.day desc,c.created_at desc,c.id limit $2 offset $3`, [positionId, limit + 1, offset]);
  const page = rows.slice(0, limit);
  const counted = await db.query<{ n: number }>("select count(*)::int as n from the_plan.savings_contributions where position_id=$1 and state<>'corrected'", [positionId]);
  const chains = new Map<string, ChainRow[]>();
  for (const row of (await db.query<ChainRow>(`with recursive chain as (
      select id as head,0 as depth,id,replaces_id,cents,day,note,created_at from the_plan.savings_contributions where id=any($1::uuid[]) and replaces_id is not null
      union all select chain.head,chain.depth+1,c.id,c.replaces_id,c.cents,c.day,c.note,c.created_at from chain join the_plan.savings_contributions c on c.id=chain.replaces_id
    ) select head,cents::float8,day::text,note,created_at as "createdAt" from chain order by head,depth desc`, [page.map((row) => row.id)])).rows) {
    chains.set(row.head, [...(chains.get(row.head) ?? []), row]);
  }
  const items = page.map((row): SavingsContribution => {
    const chain = chains.get(row.id) ?? [];
    const corrections = chain.slice(1).map((next, index): SavingsCorrection => {
      const previous = chain[index]!;
      return { at: next.createdAt.toISOString(), fromCents: previous.cents, toCents: next.cents, fromDay: previous.day, toDay: next.day, fromNote: previous.note, toNote: next.note };
    });
    return {
      id: row.id, kind: row.kind, cents: row.cents, day: row.day, note: row.note, state: row.state,
      createdAt: (chain[0]?.createdAt ?? row.createdAt).toISOString(), reversedAt: row.voidedAt?.toISOString() ?? null,
      source: row.entryId ? { entryId: row.entryId, title: row.entryTitle!, day: row.entryDay!, cents: row.entryCents! } : null, corrections,
    };
  });
  return { savings, items, total: counted.rows[0]!.n, hasMore: rows.length > limit };
}

/** Entrate effettive con una parte ancora libera, dalla più recente. */
export async function savingsSources(db: Queryable, q: string, limit = 30): Promise<SavingsSource[]> {
  return (await db.query<SavingsSource>(`select * from (select e.id as "entryId",e.title,e.day::text,e.cents::float8,
      (e.cents-coalesce((select sum(c.cents) from the_plan.savings_contributions c where c.source_entry_id=e.id and c.state='active'),0))::float8 as "remainingCents"
    from the_plan.economic_entries e where e.kind='income' and e.state='actual' and ($1='' or strpos(lower(e.title),lower($1))>0)) s
    where "remainingCents">0 order by day desc,"entryId" limit $2`, [q, limit])).rows;
}
