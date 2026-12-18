import type { Product } from "@/content/schema";
import type { DB } from "@/lib/db/database";
import { readMarket } from "@/lib/db/market-store";
import { ADMIN_CHANGED_BY_PREFIX } from "@/lib/db/product-store";
import { newSalesEntryId, readSalesEntry, removeSalesEntry, writeSalesEntry } from "@/lib/db/sales-store";
import {
  type Change,
  type StockEntry,
  type StockLine,
  jarsOnHand,
  jarsSetAside,
  jarsToMake,
  newStockEntryId,
  readStockEntry,
  removeStockEntry,
  writeStockEntry,
} from "@/lib/db/stock-store";
import { ANNUAL_SALES_LIMIT_CENTS } from "@/lib/regulatory";
import { type Item, OTHER_WHERE, QTY } from "./order-labels";
import { orderableItems } from "./order-editor";
import { parseDollars } from "./sales-editor";

/**
 * Stock in /admin/stock: recording batches made, market sales, jars given
 * away or damaged, and counts; removing a mistake; and the summary of jars
 * on hand, set aside for orders, and still to make. Warnings only: stock
 * never stops an order.
 */

export type Values = Record<string, string>;
export type Errors = Record<string, string>;
export type Result<T> = { ok: true; value: T } | { ok: false; errors: Errors };
export type Who = { username: string; today: string; now?: Date };

const change = (who: Pick<Who, "username" | "now">, reason: string): Change => ({
  changedBy: `${ADMIN_CHANGED_BY_PREFIX}${who.username}`,
  reason,
  at: (who.now ?? new Date()).toISOString(),
});

export const STOCK_FORMS = ["batch", "market", "write-off", "count"] as const;
export type StockForm = (typeof STOCK_FORMS)[number];

export const KIND_LABELS = {
  batch: "Batch made",
  market: "Sold without an order",
  "write-off": "Given away or damaged",
  count: "Counted",
  order: "Order handed over",
} as const;

/** What can be stocked: every size on sale or sold out, plus any size with jars still recorded. */
export function stockItems(db: DB, products: readonly Product[]): Item[] {
  const items = orderableItems(products);
  const extra = db
    .prepare(
      `SELECT s.sku AS sku,
         (SELECT json_extract(l.value, '$.name') FROM stock_entries e, json_each(e.document, '$.lines') l
           WHERE json_extract(l.value, '$.sku') = s.sku ORDER BY e.updated_at DESC LIMIT 1) AS name,
         (SELECT json_extract(l.value, '$.productSlug') FROM stock_entries e, json_each(e.document, '$.lines') l
           WHERE json_extract(l.value, '$.sku') = s.sku ORDER BY e.updated_at DESC LIMIT 1) AS productSlug
       FROM stock_lines s GROUP BY s.sku HAVING SUM(s.quantity) <> 0`,
    )
    .all() as { sku: string; name: string; productSlug: string }[];
  return [...items, ...extra.filter((x) => !items.some((i) => i.sku === x.sku)).map((x) => ({ ...x, unitCents: null }))];
}

export type StockRow = {
  sku: string;
  name: string;
  /** Recorded jars, including those set aside. */
  onHand: number;
  setAside: number;
  /** On hand and not set aside. */
  available: number;
  /** On orders still to make. */
  toMake: number;
  /** How many more to make for those orders, after the jars available. */
  makeMore: number;
};

export function stockSummary(db: DB, items: readonly Item[]): StockRow[] {
  const [onHand, setAside, toMake] = [jarsOnHand(db), jarsSetAside(db), jarsToMake(db)];
  return items.map((i) => {
    const row = { onHand: onHand.get(i.sku) ?? 0, setAside: setAside.get(i.sku) ?? 0, toMake: toMake.get(i.sku) ?? 0 };
    const available = row.onHand - row.setAside;
    return { sku: i.sku, name: i.name, ...row, available, makeMore: Math.max(0, row.toMake - Math.max(0, available)) };
  });
}

// --- Recording -----------------------------------------------------------------------

const EARLIEST = "2020-01-01";
const text = (values: Values, key: string) => (values[key] ?? "").trim();
const validDate = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && new Date(`${s}T12:00:00Z`).toISOString().slice(0, 10) === s;

const REASONS: Record<StockForm, string> = {
  batch: "Batch recorded.",
  market: "Sale recorded.",
  "write-off": "Recorded as given away or damaged.",
  count: "Count recorded.",
};

/**
 * Records a batch, a sale without an order, jars given away or damaged, or
 * a count. A sale with a total is added to the sales log too.
 */
export function recordStock(db: DB, form: StockForm, values: Values, items: readonly Item[], who: Who): Result<StockEntry> {
  const errors: Errors = {};

  const date = text(values, "date");
  if (!validDate(date)) errors.date = "Enter the date.";
  else if (date > who.today) errors.date = "The date can’t be in the future.";
  else if (date < EARLIEST) errors.date = `Enter a date from ${EARLIEST.slice(0, 4)} on.`;

  const counting = form === "count";
  const onHand = counting ? jarsOnHand(db) : null;
  const lines: StockLine[] = [];
  for (const i of items) {
    const raw = text(values, `${QTY}${i.sku}`);
    // For a count, an empty box means "not counted"; 0 means none on the shelf.
    if (!raw && counting) continue;
    const n = /^\d{1,4}$/.test(raw || "0") ? Number(raw || "0") : null;
    if (n === null) {
      errors[`${QTY}${i.sku}`] = "Enter a number of jars from 0 to 9999.";
      continue;
    }
    const line = { sku: i.sku, productSlug: i.productSlug, name: i.name };
    if (counting) lines.push({ ...line, quantity: n - (onHand!.get(i.sku) ?? 0), counted: n });
    else if (n > 0) lines.push({ ...line, quantity: form === "batch" ? n : -n, counted: null });
  }
  if (lines.length === 0 && !Object.keys(errors).some((k) => k.startsWith(QTY)))
    errors.lines = counting ? "Enter the jars counted for at least one size." : "Add at least one jar.";

  const note = text(values, "note");
  if (note.length > 300) errors.note = "Keep the note to 300 characters or fewer.";
  else if (form === "write-off" && !note) errors.note = "Say what happened, e.g. Samples at the market, or Broken jar.";

  const recipeVersion = form === "batch" ? text(values, "recipeVersion") : "";
  if (recipeVersion.length > 60) errors.recipeVersion = "Keep it to 60 characters or fewer.";

  let place: StockEntry["place"] = null;
  let amountCents: number | null = null;
  if (form === "market") {
    const where = text(values, "where");
    if (where === OTHER_WHERE) {
      const label = text(values, "otherPlace");
      if (!label) errors.otherPlace = "Say where, e.g. A one-off event.";
      else if (label.length > 120) errors.otherPlace = "Keep it to 120 characters or fewer.";
      else place = { marketId: null, label };
    } else if (where) {
      const market = readMarket(db, where);
      if (!market) errors.where = "Choose a market, or Somewhere else.";
      else place = { marketId: market.id, label: market.name };
    } else errors.where = "Choose a market, or Somewhere else.";

    const amountText = text(values, "amount");
    if (amountText) {
      amountCents = parseDollars(amountText);
      if (amountCents === null) errors.amount = "Enter dollars and cents, e.g. 245.50, or leave it empty.";
      else if (amountCents === 0) errors.amount = "Enter an amount above $0, or leave it empty.";
      else if (amountCents > ANNUAL_SALES_LIMIT_CENTS) errors.amount = "That’s more than the whole year’s limit. Check the amount.";
    }
  }

  if (Object.keys(errors).length > 0) return { ok: false, errors };

  return db.transaction((): Result<StockEntry> => {
    const c = change(who, REASONS[form]);
    let salesEntryId: string | null = null;
    if (amountCents !== null && place) {
      salesEntryId = newSalesEntryId();
      const jars = lines.reduce((n, l) => n - l.quantity, 0);
      writeSalesEntry(
        db,
        { id: salesEntryId, date, amountCents, marketId: place.marketId, place: place.label, note: `${jars} ${jars === 1 ? "jar" : "jars"}, from Stock.` },
        { ...c, reason: "Added with a stock entry." },
      );
    }
    const entry: StockEntry = { id: newStockEntryId(), kind: form, date, lines, note, recipeVersion, place, salesEntryId, orderId: null };
    writeStockEntry(db, entry, c);
    return { ok: true, value: entry };
  })();
}

/** Removes a mistake, and the sales log entry recorded with it if it's still there. */
export function removeStock(db: DB, id: string, who: Pick<Who, "username" | "now">): StockEntry {
  return db.transaction(() => {
    const entry = readStockEntry(db, id);
    if (!entry) throw new Error("That stock entry isn’t there any more.");
    if (entry.kind === "order") throw new Error("This follows its order: change the order instead.");
    const c = change(who, "Removed.");
    if (entry.salesEntryId && readSalesEntry(db, entry.salesEntryId))
      removeSalesEntry(db, entry.salesEntryId, { ...c, reason: "Removed with its stock entry." });
    removeStockEntry(db, id, c);
    return entry;
  })();
}

/** How an entry reads in a list, e.g. "+12 The Original, 4 oz". */
export const signed = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : "±0");
