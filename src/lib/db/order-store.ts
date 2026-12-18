import { z } from "zod";
import type { DB } from "./database";
import { syncOrderStock } from "./stock-store";

/**
 * Orders (migration 10), taken by hand in /admin/orders. The order document
 * holds no contact details: phone, email and delivery address are kept in
 * order_contacts, apart from the append-only order_revisions history, so
 * they can be removed for good 90 days after the order is closed.
 *
 * Built to grow: `channel` says where an order came from and `customer.kind`
 * who it is for. Today only hand-taken orders ("direct") for people exist;
 * website orders and registered cottage food vendors (businesses) can be
 * added to these lists later without changing the tables. Each line keeps
 * its own unit price, so other price lists fit too.
 */

export type Change = { changedBy: string; reason: string; at: string };

const DATE = /^\d{4}-\d{2}-\d{2}$/;

export const ORDER_STAGES = ["to-make", "ready", "out-for-delivery", "done", "cancelled"] as const;
export type OrderStage = (typeof ORDER_STAGES)[number];
export const PAYMENT_METHODS = ["cash", "card", "venmo", "other"] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export const orderLine = z.strictObject({
  sku: z.string().min(1),
  productSlug: z.string().min(1),
  /** The product and size when the order was taken, e.g. "The Original, 4 oz (113 g)". */
  name: z.string().min(1).max(200),
  quantity: z.number().int().min(1).max(999),
  /** The confirmed price each when the order was taken; null if it wasn't confirmed. */
  unitCents: z.number().int().nonnegative().nullable(),
});
export type OrderLine = z.infer<typeof orderLine>;

const pickup = z.strictObject({
  method: z.literal("pickup"),
  where: z.strictObject({
    kind: z.enum(["place", "market", "other"]),
    /** The pickup place or market, if one was chosen. */
    id: z.string().min(1).nullable(),
    /** Its name when the order was taken, or a few words ("At the house"). */
    label: z.string().trim().min(1).max(120),
  }),
});
/** The address is in order_contacts. */
const delivery = z.strictObject({ method: z.literal("delivery") });

export const order = z.strictObject({
  id: z.string().regex(/^[a-f0-9]{16}$/),
  /** Shown to people as #1001, #1002… */
  number: z.number().int().positive(),
  channel: z.enum(["direct"]),
  customer: z.strictObject({ kind: z.enum(["person"]), name: z.string().trim().min(1).max(120) }),
  lines: z.array(orderLine).min(1).max(20),
  /** What the customer pays, before any sales tax. */
  amountCents: z.number().int().nonnegative(),
  handover: z.discriminatedUnion("method", [pickup, delivery]),
  /** The day it's to be picked up or delivered. */
  dueDate: z.string().regex(DATE),
  stage: z.enum(ORDER_STAGES),
  /** Paid when paidOn is set. */
  payment: z.strictObject({ method: z.enum(PAYMENT_METHODS).nullable(), paidOn: z.string().regex(DATE).nullable() }),
  handedOverOn: z.string().regex(DATE).nullable(),
  /** When it was finished or cancelled (ISO time): contact details go 90 days later. */
  closedAt: z.string().nullable(),
  contactRemoved: z.boolean(),
  note: z.string().max(300),
});
export type Order = z.infer<typeof order>;

export type Contact = { phone: string; email: string; address: string };
export const NO_CONTACT: Contact = { phone: "", email: "", address: "" };

export const newOrderId = () => Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => b.toString(16).padStart(2, "0")).join("");

export function nextOrderNumber(db: DB): number {
  return (db.prepare("SELECT COALESCE(MAX(number), 1000) + 1 FROM orders").pluck().get() as number);
}

const parse = (id: string, document: string): Order => {
  const parsed = order.safeParse(JSON.parse(document));
  if (!parsed.success) throw new Error(`Order "${id}" in the database is invalid: ${z.prettifyError(parsed.error)}`);
  return parsed.data;
};

/**
 * The Texas date an order counts toward the yearly sales total: when it was
 * paid or handed over, whichever came first, so the total errs on the high
 * side. Null while it is neither, and for cancelled orders.
 */
export function salesDate(o: Order): string | null {
  if (o.stage === "cancelled") return null;
  const dates = [o.payment.paidOn, o.handedOverOn].filter((d): d is string => d !== null).sort();
  return dates[0] ?? null;
}

export function readOrder(db: DB, id: string): Order | null {
  const document = db.prepare("SELECT document FROM orders WHERE id = ?").pluck().get(id) as string | undefined;
  return document === undefined ? null : parse(id, document);
}

export function readOrderByNumber(db: DB, number: number): Order | null {
  const row = db.prepare("SELECT id, document FROM orders WHERE number = ?").get(number) as { id: string; document: string } | undefined;
  return row ? parse(row.id, row.document) : null;
}

/** Orders at these stages, soonest due first (most recently closed first for done and cancelled). */
export function readOrders(db: DB, stages: readonly OrderStage[], limit = 200): Order[] {
  const closed = stages.every((s) => s === "done" || s === "cancelled");
  const rows = db
    .prepare(
      `SELECT id, document FROM orders WHERE stage IN (${stages.map(() => "?").join(", ")})
       ORDER BY ${closed ? "closed_at DESC, number DESC" : "due_date, number"} LIMIT ?`,
    )
    .all(...stages, limit) as { id: string; document: string }[];
  return rows.map((r) => parse(r.id, r.document));
}

/** How many orders are at each stage. */
export function stageCounts(db: DB): Record<OrderStage, number> {
  const counts = Object.fromEntries(ORDER_STAGES.map((s) => [s, 0])) as Record<OrderStage, number>;
  for (const row of db.prepare("SELECT stage, COUNT(*) AS n FROM orders GROUP BY stage").all() as { stage: OrderStage; n: number }[])
    counts[row.stage] = row.n;
  return counts;
}

export function readContact(db: DB, id: string): Contact {
  return (db.prepare("SELECT phone, email, address FROM order_contacts WHERE order_id = ?").get(id) as Contact | undefined) ?? NO_CONTACT;
}

/**
 * Adds or replaces an order, with a history record, and returns the
 * revision's id. `contact` replaces the contact details; leave it out to keep
 * them as they are.
 */
export function writeOrder(db: DB, input: Order, change: Change, contact?: Contact): number {
  const o = order.parse(input);
  return db.transaction(() => {
    db.prepare(
      `INSERT INTO orders (id, number, stage, due_date, amount_cents, sales_date, closed_at, document, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (id) DO UPDATE SET stage = excluded.stage, due_date = excluded.due_date, amount_cents = excluded.amount_cents,
         sales_date = excluded.sales_date, closed_at = excluded.closed_at, document = excluded.document, updated_at = excluded.updated_at`,
    ).run(o.id, o.number, o.stage, o.dueDate, o.amountCents, salesDate(o), o.closedAt, JSON.stringify(o), change.at, change.at);
    if (contact) {
      const empty = !contact.phone && !contact.email && !contact.address;
      if (empty || o.contactRemoved) db.prepare("DELETE FROM order_contacts WHERE order_id = ?").run(o.id);
      else
        db.prepare(
          `INSERT INTO order_contacts (order_id, phone, email, address) VALUES (?, ?, ?, ?)
           ON CONFLICT (order_id) DO UPDATE SET phone = excluded.phone, email = excluded.email, address = excluded.address`,
        ).run(o.id, contact.phone, contact.email, contact.address);
    }
    // A handed-over order's jars are out of stock (migration 11).
    syncOrderStock(db, o, change.at);
    return Number(
      db
        .prepare("INSERT INTO order_revisions (order_id, document, changed_at, changed_by, reason) VALUES (?, ?, ?, ?, ?)")
        .run(o.id, JSON.stringify(o), change.at, change.changedBy, change.reason).lastInsertRowid,
    );
  })();
}

export type OrderRevision = { id: number; order: Order; changedAt: string; changedBy: string; reason: string };

/** An order's history, newest first. */
export function orderHistory(db: DB, id: string, limit = 50): OrderRevision[] {
  const rows = db
    .prepare(
      "SELECT id, document, changed_at AS changedAt, changed_by AS changedBy, reason FROM order_revisions WHERE order_id = ? ORDER BY id DESC LIMIT ?",
    )
    .all(id, limit) as { id: number; document: string; changedAt: string; changedBy: string; reason: string }[];
  return rows.map(({ document, ...r }) => ({ ...r, order: parse(id, document) }));
}

/** The year's order sales, in cents (see salesDate). */
export function ordersSalesCents(db: DB, year: number): number {
  return db
    .prepare("SELECT COALESCE(SUM(amount_cents), 0) FROM orders WHERE sales_date BETWEEN ? AND ?")
    .pluck()
    .get(`${year}-01-01`, `${year}-12-31`) as number;
}

export type OrderSale = { number: number; date: string; amountCents: number };

/** The year's orders that count toward sales, oldest first. */
export function orderSales(db: DB, year: number): OrderSale[] {
  return db
    .prepare(
      "SELECT number, sales_date AS date, amount_cents AS amountCents FROM orders WHERE sales_date BETWEEN ? AND ? ORDER BY sales_date, number",
    )
    .all(`${year}-01-01`, `${year}-12-31`) as OrderSale[];
}

/** Years with order sales, newest first. */
export function orderSalesYears(db: DB): number[] {
  return (
    db.prepare("SELECT DISTINCT substr(sales_date, 1, 4) FROM orders WHERE sales_date IS NOT NULL ORDER BY 1 DESC").pluck().all() as string[]
  ).map(Number);
}

export const CONTACT_DAYS = 90;
export const SYSTEM_CHANGED_BY = "system";

/**
 * Removes the contact details of orders closed more than 90 days ago, for
 * good (they were never in the history). Returns how many were removed. Run
 * whenever the orders pages are used, so no background job is needed.
 */
export function removeExpiredContacts(db: DB, now: Date = new Date()): number {
  const cutoff = new Date(now.getTime() - CONTACT_DAYS * 24 * 60 * 60 * 1000).toISOString();
  const rows = db
    .prepare("SELECT id, document FROM orders WHERE closed_at IS NOT NULL AND closed_at < ? AND json_extract(document, '$.contactRemoved') = 0")
    .all(cutoff) as { id: string; document: string }[];
  for (const row of rows) {
    const o = parse(row.id, row.document);
    writeOrder(
      db,
      { ...o, contactRemoved: true },
      { changedBy: SYSTEM_CHANGED_BY, reason: `Contact details removed, ${CONTACT_DAYS} days after the order was closed.`, at: now.toISOString() },
      NO_CONTACT,
    );
  }
  return rows.length;
}
