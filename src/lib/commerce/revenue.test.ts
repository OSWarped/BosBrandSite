import type Stripe from "stripe";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { SalesLimitError, assertWithinSalesLimit, offWebsiteSalesCents, otherSalesCents, resetSalesCache, salesStatus, startOfTexasYear, websiteSalesCents } from "./revenue";

const session = (id: string, total: number, tax = 0, source = "bos-website") =>
  ({ id, amount_total: total, total_details: { amount_tax: tax }, metadata: { source } }) as unknown as Stripe.Checkout.Session;

function fakeStripe(pages: Stripe.Checkout.Session[][]) {
  return {
    checkout: {
      sessions: {
        list: vi.fn(async (params: Stripe.Checkout.SessionListParams) => {
          const index = params.starting_after ? pages.findIndex((p) => p.at(-1)?.id === params.starting_after) + 1 : 0;
          return { data: pages[index] ?? [], has_more: index < pages.length - 1 };
        }),
      },
    },
  };
}

beforeEach(() => resetSalesCache());

describe("otherSalesCents", () => {
  it("reads YEAR:DOLLARS for the current year only", () => {
    expect(otherSalesCents("2027:1834.5", 2027)).toBe(183450);
    expect(otherSalesCents("2027:12", 2027)).toBe(1200);
    expect(() => otherSalesCents("2026:100", 2027)).toThrow(SalesLimitError);
    expect(() => otherSalesCents(undefined, 2027)).toThrow(SalesLimitError);
  });
});

describe("websiteSalesCents", () => {
  it("totals this site's completed sessions for the Texas calendar year, excluding tax", async () => {
    const stripe = fakeStripe([[session("a", 1200, 100), session("b", 5000, 0, "other")], [session("c", 800)]]);
    expect(await websiteSalesCents(stripe, 2027)).toBe(1100 + 800);
    const params = stripe.checkout.sessions.list.mock.calls[0][0];
    expect(params).toMatchObject({ status: "complete", created: { gte: startOfTexasYear(2027), lt: startOfTexasYear(2028) } });
    expect(new Date(startOfTexasYear(2027) * 1000).toISOString()).toBe("2027-01-01T06:00:00.000Z");
  });
});

describe("offWebsiteSalesCents", () => {
  it("needs OTHER_SALES_YTD for this year when there is no database", () => {
    expect(offWebsiteSalesCents({ year: 2027, otherSales: "2027:12.5", log: null })).toBe(1250);
    expect(() => offWebsiteSalesCents({ year: 2027, otherSales: undefined, log: null })).toThrow(SalesLimitError);
    expect(() => offWebsiteSalesCents({ year: 2027, otherSales: "2026:0", log: null })).toThrow(SalesLimitError);
  });

  it("adds the sales log and OTHER_SALES_YTD, if set", () => {
    const log = vi.fn((year: number) => (year === 2027 ? 245_50 : 0));
    expect(offWebsiteSalesCents({ year: 2027, otherSales: undefined, log })).toBe(245_50);
    expect(offWebsiteSalesCents({ year: 2027, otherSales: "2027:100", log })).toBe(345_50);
    expect(log).toHaveBeenCalledWith(2027);
    // A stale setting still stops checkout: remove it or update it.
    expect(() => offWebsiteSalesCents({ year: 2027, otherSales: "2026:100", log })).toThrow(SalesLimitError);
  });

  it("refuses when the log can't be read", () => {
    const log = () => {
      throw new Error("no such table: sales_entries");
    };
    expect(() => offWebsiteSalesCents({ year: 2027, otherSales: "2027:0", log })).toThrow(/sales log couldn't be read/);
  });
});

describe("assertWithinSalesLimit", () => {
  it("allows orders under the limit and reports the warning level", async () => {
    const stripe = fakeStripe([[session("a", 100_000_00)]]);
    const status = await assertWithinSalesLimit(stripe, { year: 2027, otherCents: 3000000, orderCents: 2400 });
    expect(status.totalCents).toBe(130_000_00);
    expect(status.threshold?.action).toBe("Escalated compliance warning");
  });

  it("refuses an order that would pass $150,000", async () => {
    const stripe = fakeStripe([[session("a", 149_990_00)]]);
    await expect(assertWithinSalesLimit(stripe, { year: 2027, otherCents: 0, orderCents: 10_01 })).rejects.toThrow(SalesLimitError);
    await expect(assertWithinSalesLimit(stripe, { year: 2027, otherCents: 0, orderCents: 10_00 })).resolves.toBeTruthy();
  });

  it("refuses when sales can't be confirmed", async () => {
    const failing = { checkout: { sessions: { list: vi.fn(async () => Promise.reject(new Error("Stripe down"))) } } };
    await expect(assertWithinSalesLimit(failing, { year: 2027, otherCents: 0, orderCents: 1 })).rejects.toThrow("Stripe down");
  });

  it("has no warning below $75,000", () => {
    expect(salesStatus(2027, 74_999_99).threshold).toBeNull();
    expect(salesStatus(2027, 140_000_00).threshold?.level).toBe("review");
  });
});
