import { z } from "zod";
import type { DB } from "./database";

/**
 * Stock (migration 11): jars in and out, per size (SKU). Jars on hand are
 * the sum of every entry's lines:
 *
 * - batch: jars made (+);
 * - market: jars sold at a market or elsewhere without an order (−);
 * - write-off: jars given away or damaged (−);
 * - count: the jars counted, stored as the difference from what was
 *   expected, so the total then matches the shelf;
 * - order: an order's jars, once it's handed over (−). Kept in step by
 *   syncOrderStock, which writeOrder calls on every order change.
 *
 * Jars set aside (made for orders not handed over yet) and jars still to
 * make come from the orders themselves. Nothing here ever blocks an order.
 */

export type Change = { changedBy: string; reason: string; at: string };

const DATE = /^\d{4}-\d{2}-\d{2}$/;

export const STOCK_KINDS = ["batch", "market", "write-off", "count", "order"] as const;
export type StockKind = (typeof STOCK_KINDS)[number];

export const stockLine = z.strictObject({
  sku: z.string().min(1),
  productSlug: z.string().min(1),
  /** The product and size when recorded. */
  name: z.string().min(1).max(200),
  /** Jars in (+) or out (−); for a count, the difference from what was expected. */
  quantity: z.number().int().min(-99_999).max(99_999),
  /** For a count: the jars counted. */
  counted: z.number().int().nonnegative().nullable(),
});
export type StockLine = z.infer<typeof stockLine>;

export const stockEntry = z.strictObject({
  id: z.string().regex(/^(order-)?[a-f0-9]{16}$/),
  kind: z.enum(STOCK_KINDS),
  date: z.string().regex(DATE),
  lines: z.array(stockLine).min(1).max(50),
  note: z.string().max(300),
  /** For a batch: the recipe version, if given. */
  recipeVersion: z.string().max(60),
  /** For a market sale: where. */
  place: z.strictObject({ marketId: z.string().min(1).nullable(), label: z.string().min(1).max(120) }).nullable(),
  /** For a market sale also added to the sales log. */
  salesEntryId: z.string().nullable(),
  orderId: z.string().nullable(),
});
export type StockEntry = z.infer<typeof stockEntry>;

export const newStockEntryId = () => Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => b.toString(16).padStart(2, "0")).join("");

const parse = (id: string, document: string): StockEntry => {
  const parsed = stockEntry.safeParse(JSON.parse(document));
  if (!parsed.success) throw new Error(`Stock entry "${id}" in the database is invalid: ${z.prettifyError(parsed.error)}`);
  return parsed.data;
};

function put(db: DB, e: StockEntry, at: string) {
  db.prepare(
    `INSERT INTO stock_entries (id, kind, entry_date, order_id, document, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT (id) DO UPDATE SET kind = excluded.kind, entry_date = excluded.entry_date, document = excluded.document, updated_at = excluded.updated_at`,
  ).run(e.id, e.kind, e.date, e.orderId, JSON.stringify(e), at, at);
  db.prepare("DELETE FROM stock_lines WHERE entry_id = ?").run(e.id);
  const line = db.prepare("INSERT INTO stock_lines (entry_id, sku, quantity) VALUES (?, ?, ?)");
  const bySku = new Map<string, number>();
  for (const l of e.lines) bySku.set(l.sku, (bySku.get(l.sku) ?? 0) + l.quantity);
  for (const [sku, quantity] of bySku) line.run(e.id, sku, quantity);
}

const revise = (db: DB, id: string, entry: StockEntry | null, change: Change) =>
  db
    .prepare("INSERT INTO stock_revisions (entry_id, document, changed_at, changed_by, reason) VALUES (?, ?, ?, ?, ?)")
    .run(id, entry && JSON.stringify(entry), change.at, change.changedBy, change.reason);

/** Records an entry made by hand, with a history record. */
export function writeStockEntry(db: DB, input: StockEntry, change: Change): void {
  const e = stockEntry.parse(input);
  if (e.kind === "order") throw new Error("Order entries follow their order.");
  db.transaction(() => {
    put(db, e, change.at);
    revise(db, e.id, e, change);
  })();
}

/** Removes an entry made by hand. Its history is kept. */
export function removeStockEntry(db: DB, id: string, change: Change): void {
  db.transaction(() => {
    const e = readStockEntry(db, id);
    if (!e) throw new Error("That stock entry isn’t there any more.");
    if (e.kind === "order") throw new Error("Order entries follow their order.");
    revise(db, id, null, change);
    db.prepare("DELETE FROM stock_entries WHERE id = ?").run(id);
  })();
}

type OrderLike = {
  id: string;
  stage: string;
  handedOverOn: string | null;
  lines: readonly { sku: string; productSlug: string; name: string; quantity: number }[];
};

/** Keeps an order's stock entry in step: its jars are out once it's handed over. */
export function syncOrderStock(db: DB, o: OrderLike, at: string): void {
  const id = `order-${o.id}`;
  if (o.stage !== "done" || !o.handedOverOn) {
    db.prepare("DELETE FROM stock_entries WHERE id = ?").run(id);
    return;
  }
  put(
    db,
    {
      id,
      kind: "order",
      date: o.handedOverOn,
      lines: o.lines.map((l) => ({ sku: l.sku, productSlug: l.productSlug, name: l.name, quantity: -l.quantity, counted: null })),
      note: "",
      recipeVersion: "",
      place: null,
      salesEntryId: null,
      orderId: o.id,
    },
    at,
  );
}

export function readStockEntry(db: DB, id: string): StockEntry | null {
  const document = db.prepare("SELECT document FROM stock_entries WHERE id = ?").pluck().get(id) as string | undefined;
  return document === undefined ? null : parse(id, document);
}

/** The latest entries, newest first. */
export function readStockEntries(db: DB, opts: { limit?: number; includeOrders?: boolean } = {}): StockEntry[] {
  const rows = db
    .prepare(
      `SELECT id, document FROM stock_entries ${opts.includeOrders ? "" : "WHERE kind <> 'order'"}
       ORDER BY entry_date DESC, created_at DESC LIMIT ?`,
    )
    .all(opts.limit ?? 30) as { id: string; document: string }[];
  return rows.map((r) => parse(r.id, r.document));
}

const toMap = (rows: { sku: string; n: number }[]) => new Map(rows.map((r) => [r.sku, r.n]));

/** Jars on hand per size: everything recorded, including jars set aside for orders. */
export function jarsOnHand(db: DB): Map<string, number> {
  return toMap(db.prepare("SELECT sku, SUM(quantity) AS n FROM stock_lines GROUP BY sku").all() as { sku: string; n: number }[]);
}

const orderJars = (db: DB, stages: string[]) =>
  toMap(
    db
      .prepare(
        `SELECT json_extract(l.value, '$.sku') AS sku, SUM(json_extract(l.value, '$.quantity')) AS n
         FROM orders o, json_each(o.document, '$.lines') l WHERE o.stage IN (${stages.map(() => "?").join(", ")}) GROUP BY 1`,
      )
      .all(...stages) as { sku: string; n: number }[],
  );

/** Jars made for orders that aren't handed over yet. */
export const jarsSetAside = (db: DB) => orderJars(db, ["ready", "out-for-delivery"]);
/** Jars on orders still to make. */
export const jarsToMake = (db: DB) => orderJars(db, ["to-make"]);

/** Whether stock has ever been counted or a batch recorded: until then the numbers mean little. */
export function stockStarted(db: DB): boolean {
  return db.prepare("SELECT 1 FROM stock_entries WHERE kind IN ('count', 'batch') LIMIT 1").get() !== undefined;
}

export type StockRevision = { id: number; entryId: string; removed: boolean; changedAt: string; changedBy: string; reason: string };

/** One entry's history, newest first. */
export function stockHistory(db: DB, id: string): StockRevision[] {
  return (
    db
      .prepare(
        "SELECT id, entry_id AS entryId, document IS NULL AS removed, changed_at AS changedAt, changed_by AS changedBy, reason FROM stock_revisions WHERE entry_id = ? ORDER BY id DESC",
      )
      .all(id) as (Omit<StockRevision, "removed"> & { removed: number })[]
  ).map((r) => ({ ...r, removed: r.removed === 1 }));
}

/** The latest version of an entry, even if it was removed. */
export function lastStockDocument(db: DB, id: string): StockEntry | null {
  const document = db
    .prepare("SELECT document FROM stock_revisions WHERE entry_id = ? AND document IS NOT NULL ORDER BY id DESC LIMIT 1")
    .pluck()
    .get(id) as string | undefined;
  return document === undefined ? null : parse(id, document);
}
