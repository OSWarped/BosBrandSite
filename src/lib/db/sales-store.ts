import { randomBytes } from "node:crypto";
import { z } from "zod";
import type { DB } from "./database";

/**
 * The sales log (migration 7): sales made away from the website, such as
 * farmers markets and private orders, as totals with no customer details.
 * They count toward the cottage food annual sales limit (see
 * src/lib/commerce/revenue.ts). Every change is recorded in the append-only
 * sales_revisions table.
 */

export type Change = { changedBy: string; reason: string; at: string };

const DATE = /^\d{4}-\d{2}-\d{2}$/;

export const salesEntry = z.strictObject({
  id: z.string().regex(/^[a-z0-9]{6,32}$/),
  date: z.string().regex(DATE),
  amountCents: z.number().int().positive(),
  /** The market it was made at, if any. */
  marketId: z.string().min(1).nullable(),
  /** The market's name when it was entered, or a short description ("Private order"). */
  place: z.string().trim().min(1).max(120),
  note: z.string().max(300),
});
export type SalesEntry = z.infer<typeof salesEntry>;

type Row = { id: string; date: string; amountCents: number; marketId: string | null; place: string; note: string };
const COLUMNS = "id, sale_date AS date, amount_cents AS amountCents, market_id AS marketId, place, note";

export const newSalesEntryId = () => randomBytes(8).toString("hex");

/** A year's entries (Texas dates), newest first. */
export function readSalesEntries(db: DB, year: number): SalesEntry[] {
  return (
    db
      .prepare(`SELECT ${COLUMNS} FROM sales_entries WHERE sale_date BETWEEN ? AND ? ORDER BY sale_date DESC, updated_at DESC`)
      .all(`${year}-01-01`, `${year}-12-31`) as Row[]
  ).map((r) => salesEntry.parse(r));
}

export function readSalesEntry(db: DB, id: string): SalesEntry | null {
  const row = db.prepare(`SELECT ${COLUMNS} FROM sales_entries WHERE id = ?`).get(id) as Row | undefined;
  return row ? salesEntry.parse(row) : null;
}

/** The year's logged total, in cents. */
export function salesLogCents(db: DB, year: number): number {
  return db
    .prepare("SELECT COALESCE(SUM(amount_cents), 0) FROM sales_entries WHERE sale_date BETWEEN ? AND ?")
    .pluck()
    .get(`${year}-01-01`, `${year}-12-31`) as number;
}

/** Years with entries, newest first. */
export function salesYears(db: DB): number[] {
  return (db.prepare("SELECT DISTINCT substr(sale_date, 1, 4) FROM sales_entries ORDER BY 1 DESC").pluck().all() as string[]).map(Number);
}

const revise = (db: DB, id: string, entry: SalesEntry | null, change: Change) =>
  db
    .prepare("INSERT INTO sales_revisions (entry_id, document, changed_at, changed_by, reason) VALUES (?, ?, ?, ?, ?)")
    .run(id, entry && JSON.stringify(entry), change.at, change.changedBy, change.reason);

/** Adds or replaces an entry, with a history record. */
export function writeSalesEntry(db: DB, input: SalesEntry, change: Change): void {
  const e = salesEntry.parse(input);
  db.transaction(() => {
    db.prepare(
      `INSERT INTO sales_entries (id, sale_date, amount_cents, market_id, place, note, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (id) DO UPDATE SET sale_date = excluded.sale_date, amount_cents = excluded.amount_cents,
         market_id = excluded.market_id, place = excluded.place, note = excluded.note, updated_at = excluded.updated_at`,
    ).run(e.id, e.date, e.amountCents, e.marketId, e.place, e.note, change.at);
    revise(db, e.id, e, change);
  })();
}

/** Removes an entry. Its history is kept. */
export function removeSalesEntry(db: DB, id: string, change: Change): void {
  db.transaction(() => {
    if (!readSalesEntry(db, id)) throw new Error("That sale isn’t in the log.");
    revise(db, id, null, change);
    db.prepare("DELETE FROM sales_entries WHERE id = ?").run(id);
  })();
}

export type SalesRevision = {
  id: number;
  entryId: string;
  /** The entry as saved; for a removal, as it was when removed. */
  entry: SalesEntry | null;
  removed: boolean;
  changedAt: string;
  changedBy: string;
  reason: string;
};

const HISTORY = `SELECT r.id, r.entry_id AS entryId, r.document IS NULL AS removed, r.changed_at AS changedAt, r.changed_by AS changedBy, r.reason,
  COALESCE(r.document, (SELECT p.document FROM sales_revisions p
    WHERE p.entry_id = r.entry_id AND p.id < r.id AND p.document IS NOT NULL ORDER BY p.id DESC LIMIT 1)) AS document
  FROM sales_revisions r`;

/** History, newest first: one entry's, or the whole log's. */
export function salesHistory(db: DB, opts: { entryId?: string; limit?: number } = {}): SalesRevision[] {
  const rows = (
    opts.entryId
      ? db.prepare(`${HISTORY} WHERE r.entry_id = ? ORDER BY r.id DESC LIMIT ?`).all(opts.entryId, opts.limit ?? 50)
      : db.prepare(`${HISTORY} ORDER BY r.id DESC LIMIT ?`).all(opts.limit ?? 20)
  ) as (Omit<SalesRevision, "entry" | "removed"> & { document: string | null; removed: number })[];
  return rows.map(({ document, removed, ...r }) => ({
    ...r,
    removed: removed === 1,
    entry: document === null ? null : salesEntry.parse(JSON.parse(document)),
  }));
}
