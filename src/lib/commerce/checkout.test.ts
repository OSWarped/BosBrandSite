import type Stripe from "stripe";
import { describe, expect, it, vi } from "vitest";
import type { PricedLine } from "./catalog";
import { CheckoutError, createCheckoutSession, findShippingRates, resolveStripePrices } from "./checkout";
import { loadOrder, orderReference } from "./orders";

const line = (sku: string, unitAmountCents = 1200, quantity = 1): PricedLine =>
  ({ sku, unitAmountCents, quantity, lineTotalCents: unitAmountCents * quantity }) as PricedLine;

const price = (lookup_key: string, unit_amount = 1200, extra: Partial<Stripe.Price> = {}) =>
  ({ id: `price_${lookup_key}`, lookup_key, unit_amount, currency: "usd", type: "one_time", ...extra }) as Stripe.Price;

const rate = (id: string, method: string, amount: number, currency = "usd") =>
  ({ id, metadata: { bos_method: method }, fixed_amount: { amount, currency } }) as unknown as Stripe.ShippingRate;

function fakeStripe({ prices = [price("BOS-ORIGINAL-4OZ")], rates = [rate("shr_ship", "shipping", 800)] } = {}) {
  return {
    prices: {
      list: vi.fn(async (params: Stripe.PriceListParams) => ({
        data: prices.filter((p) => params.lookup_keys?.includes(p.lookup_key!)),
      })),
    },
    shippingRates: { list: vi.fn(async () => ({ data: rates })) },
    checkout: {
      sessions: {
        create: vi.fn<(params: Stripe.Checkout.SessionCreateParams) => Promise<Stripe.Checkout.Session>>(
          async () => ({ url: "https://checkout.stripe.com/c/pay/cs_test_1" }) as Stripe.Checkout.Session,
        ),
      },
    },
  };
}

const options = { siteUrl: new URL("https://bos.example"), fulfillment: "shipping" as const, automaticTax: false, promotionCodes: false };

describe("resolveStripePrices", () => {
  it("maps each SKU to its Stripe Price", async () => {
    const ids = await resolveStripePrices(fakeStripe(), [line("BOS-ORIGINAL-4OZ")]);
    expect(ids.get("BOS-ORIGINAL-4OZ")).toBe("price_BOS-ORIGINAL-4OZ");
  });

  it("refuses when Stripe's price differs from the site's", async () => {
    const stripe = fakeStripe({ prices: [price("BOS-ORIGINAL-4OZ", 1100)] });
    await expect(resolveStripePrices(stripe, [line("BOS-ORIGINAL-4OZ", 1200)])).rejects.toThrow(/doesn’t match/);
  });

  it("refuses recurring or non-USD prices", async () => {
    for (const bad of [{ type: "recurring" as const }, { currency: "cad" }]) {
      const stripe = fakeStripe({ prices: [price("BOS-ORIGINAL-4OZ", 1200, bad)] });
      await expect(resolveStripePrices(stripe, [line("BOS-ORIGINAL-4OZ")])).rejects.toBeInstanceOf(CheckoutError);
    }
  });

  it("refuses a SKU with no Stripe Price, with a shopper-safe message", async () => {
    const error = await resolveStripePrices(fakeStripe(), [line("BOS-MISSING")]).catch((e) => e);
    expect(error).toBeInstanceOf(CheckoutError);
    expect(error.message).toContain("BOS-MISSING");
    expect(error.publicMessage).not.toContain("BOS-MISSING");
  });

  it("looks up at most 10 SKUs per request", async () => {
    const skus = Array.from({ length: 12 }, (_, i) => `SKU-${i}`);
    const stripe = fakeStripe({ prices: skus.map((s) => price(s)) });
    await resolveStripePrices(stripe, skus.map((s) => line(s)));
    expect(stripe.prices.list).toHaveBeenCalledTimes(2);
    expect(stripe.prices.list.mock.calls[0][0].lookup_keys).toHaveLength(10);
  });
});

describe("findShippingRates", () => {
  const rates = [
    rate("shr_ship_fast", "shipping", 1500),
    rate("shr_ship", "shipping", 800),
    rate("shr_pickup", "pickup", 0),
    rate("shr_cad", "shipping", 500, "cad"),
    { id: "shr_untagged", metadata: {}, fixed_amount: { amount: 100, currency: "usd" } } as unknown as Stripe.ShippingRate,
  ];

  it("picks this method's USD rates, cheapest first", async () => {
    const stripe = fakeStripe({ rates });
    expect(await findShippingRates(stripe, "shipping")).toEqual(["shr_ship", "shr_ship_fast"]);
    expect(await findShippingRates(stripe, "pickup")).toEqual(["shr_pickup"]);
  });

  it("refuses when no rate is set up for the method", async () => {
    await expect(findShippingRates(fakeStripe({ rates: [] }), "pickup")).rejects.toBeInstanceOf(CheckoutError);
  });
});

describe("createCheckoutSession", () => {
  it("creates a payment session from Stripe's own prices and rates", async () => {
    const stripe = fakeStripe();
    const url = await createCheckoutSession(stripe, [line("BOS-ORIGINAL-4OZ", 1200, 3)], options);
    expect(url).toBe("https://checkout.stripe.com/c/pay/cs_test_1");

    const params = stripe.checkout.sessions.create.mock.calls[0][0];
    expect(params).toMatchObject({
      mode: "payment",
      line_items: [{ price: "price_BOS-ORIGINAL-4OZ", quantity: 3 }],
      shipping_options: [{ shipping_rate: "shr_ship" }],
      shipping_address_collection: { allowed_countries: ["US"] },
      automatic_tax: { enabled: false },
      success_url: "https://bos.example/order/confirmed?session_id={CHECKOUT_SESSION_ID}",
      cancel_url: "https://bos.example/cart",
      metadata: { source: "bos-website", fulfillment: "shipping" },
    });
    expect(params).not.toHaveProperty("allow_promotion_codes");
  });

  it("skips the delivery address for pickup and passes the tax and promo settings", async () => {
    const stripe = fakeStripe({ rates: [rate("shr_pickup", "pickup", 0)] });
    await createCheckoutSession(stripe, [line("BOS-ORIGINAL-4OZ")], {
      ...options,
      fulfillment: "pickup",
      automaticTax: true,
      promotionCodes: true,
    });
    const params = stripe.checkout.sessions.create.mock.calls[0][0];
    expect(params).not.toHaveProperty("shipping_address_collection");
    expect(params).toMatchObject({ automatic_tax: { enabled: true }, allow_promotion_codes: true });
  });

  it("never creates a session when a price doesn't match", async () => {
    const stripe = fakeStripe({ prices: [price("BOS-ORIGINAL-4OZ", 999)] });
    await expect(createCheckoutSession(stripe, [line("BOS-ORIGINAL-4OZ")], options)).rejects.toBeInstanceOf(CheckoutError);
    expect(stripe.checkout.sessions.create).not.toHaveBeenCalled();
  });

  it("refuses an empty bag", async () => {
    await expect(createCheckoutSession(fakeStripe(), [], options)).rejects.toBeInstanceOf(CheckoutError);
  });
});

describe("loadOrder", () => {
  const ID = "cs_test_a1B2c3D4e5F6g7H8";
  const session = (extra: Partial<Stripe.Checkout.Session> = {}) =>
    ({
      id: ID,
      status: "complete",
      payment_status: "paid",
      metadata: { source: "bos-website", fulfillment: "pickup" },
      amount_subtotal: 2400,
      amount_total: 2400,
      total_details: { amount_shipping: 0, amount_tax: 0, amount_discount: 0 },
      customer_details: { email: "shopper@example.com", name: "A Shopper" },
      line_items: { data: [{ description: "The Original", quantity: 2, amount_total: 2400 }] },
      ...extra,
    }) as unknown as Stripe.Checkout.Session;
  const stripeWith = (s: Stripe.Checkout.Session | Error) => ({
    checkout: { sessions: { retrieve: vi.fn(async () => (s instanceof Error ? Promise.reject(s) : s)) } },
  });

  it("summarises a completed order without personal details", async () => {
    const order = await loadOrder(stripeWith(session()), ID);
    expect(order).toEqual({
      reference: orderReference(ID),
      payment: "paid",
      fulfillment: "pickup",
      lines: [{ description: "The Original", quantity: 2, totalCents: 2400 }],
      subtotalCents: 2400,
      shippingCents: 0,
      taxCents: 0,
      discountCents: 0,
      totalCents: 2400,
    });
    expect(JSON.stringify(order)).not.toMatch(/shopper|Shopper/);
  });

  it("rejects malformed IDs without calling Stripe", async () => {
    const stripe = stripeWith(session());
    for (const id of [undefined, ["cs_test_x"], "pi_123", "cs_test_../../x", ""]) {
      expect(await loadOrder(stripe, id)).toBeNull();
    }
    expect(stripe.checkout.sessions.retrieve).not.toHaveBeenCalled();
  });

  it("ignores unfinished sessions, other sources and Stripe errors", async () => {
    expect(await loadOrder(stripeWith(session({ status: "open" })), ID)).toBeNull();
    expect(await loadOrder(stripeWith(session({ metadata: {} })), ID)).toBeNull();
    expect(await loadOrder(stripeWith(new Error("No such checkout.session")), ID)).toBeNull();
  });

  it("reports delayed payments as processing", async () => {
    expect((await loadOrder(stripeWith(session({ payment_status: "unpaid" })), ID))?.payment).toBe("processing");
  });
});
