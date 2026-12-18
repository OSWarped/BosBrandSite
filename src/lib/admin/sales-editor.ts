import type { DB } from "@/lib/db/database";
import { readMarket } from "@/lib/db/market-store";
import type { OrderSale } from "@/lib/db/order-store";
import { ADMIN_CHANGED_BY_PREFIX } from "@/lib/db/product-store";
import {
  type Change,
  type SalesEntry,
  newSalesEntryId,
  readSalesEntry,
  removeSalesEntry,
  writeSalesEntry,
} from "@/lib/db/sales-store";
import { ANNUAL_SALES_LIMIT_CENTS } from "@/lib/regulatory";

/**
 * The sales log in /admin/sales: one entry per market day or other sale,
 * as a total. Every change is recorded in sales_revisions.
 */

export type Values = Record<string, string>;
export type Errors = Record<string, string>;
export type Result<T> = { ok: true; value: T } | { ok: false; errors: Errors };

type Who = { username: string; today: string; now?: Date };
const change = (who: Pick<Who, "username" | "now">, reason: string): Change => ({
  changedBy: `${ADMIN_CHANGED_BY_PREFIX}${who.username}`,
  reason,
  at: (who.now ?? new Date()).toISOString(),
});

/** The `where` value for a sale not made at one of the markets. */
export const OTHER_PLACE = "other";
const EARLIEST = "2020-01-01";
const text = (values: Values, key: string) => (values[key] ?? "").trim();
const validDate = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && new Date(`${s}T12:00:00Z`).toISOString().slice(0, 10) === s;

/**
 * Dollars as typed ("1,234.50", "$85", "85.5") to cents, or null. No
 * negatives: refunds aren't subtracted, so the total errs on the high side.
 */
export function parseDollars(value: string): number | null {
  const cleaned = value.trim().replace(/^\$\s*/, "").replace(/,(?=\d{3}(\D|$))/g, "");
  const match = cleaned.match(/^(\d+)(?:\.(\d{1,2}))?$/);
  if (!match) return null;
  return Number(match[1]) * 100 + Number((match[2] ?? "0").padEnd(2, "0"));
}

/** Cents as plain dollars for the form and CSV ("1234.50"). */
export const plainDollars = (cents: number) => `${Math.floor(cents / 100)}.${String(cents % 100).padStart(2, "0")}`;

export const entryToValues = (e: SalesEntry): Values => ({
  date: e.date,
  where: e.marketId ?? OTHER_PLACE,
  otherPlace: e.marketId ? "" : e.place,
  amount: plainDollars(e.amountCents),
  note: e.note,
});

/** Checks the form. `base` is the entry being edited, so its market name stays if the market is later renamed or deleted. */
export function entryFromValues(db: DB, values: Values, id: string, today: string, base?: SalesEntry): Result<SalesEntry> {
  const errors: Errors = {};
  const date = text(values, "date");
  if (!validDate(date)) errors.date = "Enter the date of the sale.";
  else if (date > today) errors.date = "The date can’t be in the future.";
  else if (date < EARLIEST) errors.date = `Enter a date from ${EARLIEST.slice(0, 4)} on.`;

  const amountText = text(values, "amount");
  const amountCents = parseDollars(amountText);
  if (!amountText) errors.amount = "Enter the total sales, in dollars.";
  else if (amountCents === null) errors.amount = "Enter dollars and cents, e.g. 245.50.";
  else if (amountCents === 0) errors.amount = "Enter an amount above $0.";
  else if (amountCents > ANNUAL_SALES_LIMIT_CENTS) errors.amount = "That’s more than the whole year’s limit. Check the amount.";

  const where = text(values, "where");
  let marketId: string | null = null;
  let place = "";
  if (where === OTHER_PLACE) {
    place = text(values, "otherPlace");
    if (!place) errors.otherPlace = "Say where the sale was made, e.g. Private order.";
    else if (place.length > 120) errors.otherPlace = "Keep it to 120 characters or fewer.";
  } else if (where) {
    if (base?.marketId === where) {
      marketId = where;
      place = readMarket(db, where)?.name ?? base.place;
    } else {
      const market = readMarket(db, where);
      if (!market) errors.where = "Choose a market, or Somewhere else.";
      else [marketId, place] = [market.id, market.name];
    }
  } else errors.where = "Choose a market, or Somewhere else.";

  const note = text(values, "note");
  if (note.length > 300) errors.note = "Keep the note to 300 characters or fewer.";

  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return { ok: true, value: { id, date, amountCents: amountCents!, marketId, place, note } };
}

export function addSale(db: DB, values: Values, who: Who): Result<SalesEntry> {
  const checked = entryFromValues(db, values, newSalesEntryId(), who.today);
  if (!checked.ok) return checked;
  writeSalesEntry(db, checked.value, change(who, "Added."));
  return checked;
}

export function updateSale(db: DB, id: string, values: Values, who: Who): Result<{ changed: boolean; entry: SalesEntry }> {
  return db.transaction((): Result<{ changed: boolean; entry: SalesEntry }> => {
    const existing = readSalesEntry(db, id);
    if (!existing) return { ok: false, errors: { form: "That sale isn’t in the log any more." } };
    const checked = entryFromValues(db, values, id, who.today, existing);
    if (!checked.ok) return checked;
    if (JSON.stringify(checked.value) === JSON.stringify(existing)) return { ok: true, value: { changed: false, entry: existing } };
    writeSalesEntry(db, checked.value, change(who, "Edited."));
    return { ok: true, value: { changed: true, entry: checked.value } };
  })();
}

export function deleteSale(db: DB, id: string, who: Pick<Who, "username" | "now">): SalesEntry {
  const existing = readSalesEntry(db, id);
  if (!existing) throw new Error("That sale isn’t in the log any more.");
  removeSalesEntry(db, id, change(who, "Removed."));
  return existing;
}

/** A CSV cell: quoted, and text that a spreadsheet would run as a formula made inert. */
const cell = (value: string) => {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return `"${safe.replaceAll('"', '""')}"`;
};

/**
 * The year's entries and orders as CSV, oldest first, for records or an
 * accountant. Orders appear by number only: no customer details.
 */
export function salesCsv(entries: SalesEntry[], orders: OrderSale[] = []): string {
  const rows = [
    ...entries.map((e) => ({ date: e.date, cells: [e.date, e.place, plainDollars(e.amountCents), e.note] })),
    ...orders.map((o) => ({ date: o.date, cells: [o.date, `Order #${o.number}`, plainDollars(o.amountCents), ""] })),
  ]
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((r) => r.cells.map(cell).join(","));
  return `${["Date", "Where", "Amount (USD)", "Note"].map(cell).join(",")}\r\n${rows.map((r) => `${r}\r\n`).join("")}`;
}
