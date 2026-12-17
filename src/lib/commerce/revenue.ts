import "server-only";
import type Stripe from "stripe";
import { ANNUAL_SALES_LIMIT_CENTS, SALES_THRESHOLDS } from "@/lib/regulatory";

/**
 * Tracks gross sales against the cottage food annual limit ($150,000).
 *
 * - Website sales: completed Stripe Checkout Sessions from this site in the
 *   current calendar year (Texas time), excluding sales tax. Refunds are not
 *   subtracted, so the total errs on the high side.
 * - Everything else (markets, wholesale, other direct sales): the sales log
 *   in /admin/sales whenever the site has a database, plus OTHER_SALES_YTD
 *   ("YEAR:DOLLARS") if it is set. Without a database OTHER_SALES_YTD is
 *   required. Both are added, so the total can only err on the high side.
 *
 * Checkout refuses an order that would take the year past the limit, and
 * refuses everything when the figures can't be confirmed (Stripe unreachable,
 * the sales log unreadable, OTHER_SALES_YTD missing without a database or
 * from another year).
 */

type StripeLike = {
  checkout: {
    sessions: {
      list: (params: Stripe.Checkout.SessionListParams) => PromiseLike<{ data: Stripe.Checkout.Session[]; has_more: boolean }>;
    };
  };
};

export class SalesLimitError extends Error {}

/** Parses OTHER_SALES_YTD ("2027:1834.50") for the given year, in cents. */
export function otherSalesCents(value: string | undefined, year: number): number {
  const match = value?.match(/^(\d{4}):(\d+)(?:\.(\d{1,2}))?$/);
  if (!match) throw new SalesLimitError("OTHER_SALES_YTD is not set");
  if (Number(match[1]) !== year) {
    throw new SalesLimitError(`OTHER_SALES_YTD is for ${match[1]}, not ${year}: update it with this year's sales`);
  }
  return Number(match[2]) * 100 + Number((match[3] ?? "0").padEnd(2, "0"));
}

/**
 * Sales away from the website this year, in cents: the sales log (`log`,
 * null when there is no database) plus OTHER_SALES_YTD if it is set.
 */
export function offWebsiteSalesCents(opts: {
  year: number;
  otherSales: string | undefined;
  log: ((year: number) => number) | null;
}): number {
  if (!opts.log) return otherSalesCents(opts.otherSales, opts.year);
  let logged: number;
  try {
    logged = opts.log(opts.year);
  } catch (error) {
    throw new SalesLimitError(`The sales log couldn't be read: ${error instanceof Error ? error.message : "unknown error"}`);
  }
  return logged + (opts.otherSales ? otherSalesCents(opts.otherSales, opts.year) : 0);
}

/** Start of the calendar year in Texas (America/Chicago), as a Unix timestamp. */
export function startOfTexasYear(year: number): number {
  // Midnight Jan 1 in Texas is 06:00 UTC (CST, UTC−6; no daylight saving in January).
  return Date.UTC(year, 0, 1, 6) / 1000;
}

export async function websiteSalesCents(stripe: StripeLike, year: number): Promise<number> {
  let total = 0;
  let starting_after: string | undefined;
  for (let page = 0; page < 1000; page++) {
    const { data, has_more } = await stripe.checkout.sessions.list({
      status: "complete",
      created: { gte: startOfTexasYear(year), lt: startOfTexasYear(year + 1) },
      limit: 100,
      ...(starting_after && { starting_after }),
    });
    for (const session of data) {
      if (session.metadata?.source !== "bos-website") continue;
      total += (session.amount_total ?? 0) - (session.total_details?.amount_tax ?? 0);
    }
    if (!has_more || data.length === 0) return total;
    starting_after = data[data.length - 1].id;
  }
  throw new SalesLimitError("Too many sessions to total");
}

export type SalesStatus = {
  year: number;
  totalCents: number;
  /** The highest internal threshold reached, if any. */
  threshold: (typeof SALES_THRESHOLDS)[number] | null;
};

export function salesStatus(year: number, totalCents: number): SalesStatus {
  const threshold = [...SALES_THRESHOLDS].reverse().find((t) => totalCents >= t.atCents) ?? null;
  return { year, totalCents, threshold };
}

// A short cache so a burst of checkouts doesn't page through Stripe each time.
let cache: { year: number; cents: number; at: number } | null = null;
const CACHE_MS = 60_000;

/**
 * Throws SalesLimitError if this order would take the year's gross sales past
 * the limit, or if the year's sales can't be confirmed. Returns the status
 * before this order.
 */
export async function assertWithinSalesLimit(
  stripe: StripeLike,
  opts: { year: number; otherCents: number; orderCents: number; now?: number },
): Promise<SalesStatus> {
  const now = opts.now ?? Date.now();
  const other = opts.otherCents;
  if (!cache || cache.year !== opts.year || now - cache.at > CACHE_MS) {
    cache = { year: opts.year, cents: await websiteSalesCents(stripe, opts.year), at: now };
  }
  const status = salesStatus(opts.year, cache.cents + other);
  if (status.totalCents + opts.orderCents > ANNUAL_SALES_LIMIT_CENTS) {
    throw new SalesLimitError(
      `Order would exceed the annual cottage food sales limit (${status.totalCents} + ${opts.orderCents} cents)`,
    );
  }
  return status;
}

/** For tests. */
export function resetSalesCache() {
  cache = null;
}
