import type Stripe from "stripe";
import { describe, expect, it, vi } from "vitest";
import type { PricedLine } from "./catalog";
import { CheckoutError, createCheckoutSession, resolveStripePrices } from "./checkout";
import type { FulfillmentChoice } from "./fulfillment";
import { loadOrder, orderReference } from "./orders";

const line = (sku: string, unitAmountCents = 1200, quantity = 1): PricedLine =>
  ({ sku, unitAmountCents, quantity, lineTotalCents: unitAmountCents * quantity, recipeVersion: "r1" }) as PricedLine;

const price = (lookup_key: string, unit_amount = 1200, extra: Partial<Stripe.Price> = {}) =>
  ({ id: `price_${lookup_key}`, lookup_key, unit_amount, currency: "usd", type: "one_time", ...extra }) as Stripe.Price;

function fakeStripe({ prices = [price("BOS-ORIGINAL-4OZ")] } = {}) {
  return {
    prices: {
      list: vi.fn(async (params: Stripe.PriceListParams) => ({
        data: prices.filter((p) => params.lookup_keys?.includes(p.lookup_key!)),
      })),
    },
    checkout: {
      sessions: {
        create: vi.fn<(params: Stripe.Checkout.SessionCreateParams) => Promise<Stripe.Checkout.Session>>(
          async () => ({ url: "https://checkout.stripe.com/c/pay/cs_test_1" }) as Stripe.Checkout.Session,
        ),
      },
    },
  };
}

const options = {
  siteUrl: new URL("https://bos.example"),
  fulfillment: {
    method: "pickup",
    location: { id: "x", name: "X", details: "", address: "1 Main St", mapUrl: "https://www.google.com/maps/", date: "2027-01-16", when: "Now" },
    window: "Now",
  } as FulfillmentChoice,
  automaticTax: false,
  promotionCodes: false,
  disclosure: null,
};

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

describe("createCheckoutSession", () => {
  const delivery: FulfillmentChoice = {
    method: "delivery",
    date: "2027-01-19",
    day: "Tuesday, January 19",
    feeCents: 500,
    address: { name: "A Shopper", line1: "1 Main St", line2: "", city: "Fulshear", zip: "77441", phone: "2815550100" },
  };
  const pickup: FulfillmentChoice = {
    method: "pickup",
    location: { id: "market", name: "Market booth", details: "By the gate", address: "1 Main St, Fulshear, TX 77441", mapUrl: "https://www.google.com/maps/search/?api=1&query=29.693100%2C-95.898700", date: "2027-01-16", when: "Saturday, January 16, 9 am – 11 am" },
    window: "Saturday, January 16, 9 am – 11 am",
  };

  it("creates a payment session from Stripe's own prices, with a local delivery fee", async () => {
    const stripe = fakeStripe();
    const url = await createCheckoutSession(stripe, [line("BOS-ORIGINAL-4OZ", 1200, 3)], { ...options, fulfillment: delivery });
    expect(url).toBe("https://checkout.stripe.com/c/pay/cs_test_1");

    const params = stripe.checkout.sessions.create.mock.calls[0][0];
    expect(params).toMatchObject({
      mode: "payment",
      line_items: [
        { price: "price_BOS-ORIGINAL-4OZ", quantity: 3 },
        { price_data: { unit_amount: 500, currency: "usd", product_data: { name: "Local delivery by Bo’s" } }, quantity: 1 },
      ],
      payment_intent_data: {
        shipping: {
          name: "A Shopper",
          address: { line1: "1 Main St", city: "Fulshear", state: "TX", postal_code: "77441", country: "US" },
        },
      },
      automatic_tax: { enabled: false },
      success_url: "https://bos.example/order/confirmed?session_id={CHECKOUT_SESSION_ID}",
      cancel_url: "https://bos.example/cart",
      metadata: {
        source: "bos-website",
        fulfillment: "delivery",
        delivery_day: "Tuesday, January 19",
        delivery_date: "2027-01-19",
        delivery_zip: "77441",
        labels: "BOS-ORIGINAL-4OZ@r1",
      },
    });
    expect(params.payment_intent_data?.shipping?.address).not.toHaveProperty("line2");
    // No distance recorded when the range wasn't checked at all.
    expect(params.metadata).not.toHaveProperty("delivery_distance");
    expect(params).not.toHaveProperty("allow_promotion_codes");
  });

  it("records the delivery distance for Bo’s", async () => {
    const stripe = fakeStripe();
    await createCheckoutSession(stripe, [line("BOS-ORIGINAL-4OZ", 1200, 3)], { ...options, fulfillment: { ...delivery, distance: "not checked" } });
    expect(stripe.checkout.sessions.create.mock.calls[0][0].metadata).toMatchObject({ delivery_distance: "not checked" });
  });

  it("never asks Stripe to collect or ship to an address", async () => {
    const stripe = fakeStripe();
    for (const fulfillment of [delivery, pickup]) {
      await createCheckoutSession(stripe, [line("BOS-ORIGINAL-4OZ")], { ...options, fulfillment });
    }
    for (const [params] of stripe.checkout.sessions.create.mock.calls) {
      expect(params).not.toHaveProperty("shipping_address_collection");
      expect(params).not.toHaveProperty("shipping_options");
    }
  });

  it("shows the cottage food disclosure next to the Pay button", async () => {
    const stripe = fakeStripe();
    await createCheckoutSession(stripe, [line("BOS-ORIGINAL-4OZ")], { ...options, fulfillment: pickup, disclosure: "DISCLOSURE." });
    const params = stripe.checkout.sessions.create.mock.calls[0][0];
        expect((params.custom_text?.submit as { message: string }).message).toBe("Pickup at Market booth, Saturday, January 16, 9 am – 11 am. DISCLOSURE.");
  });

  it("adds no fee or address for pickup, and passes the tax and promo settings", async () => {
    const stripe = fakeStripe();
    await createCheckoutSession(stripe, [line("BOS-ORIGINAL-4OZ")], {
      ...options,
      fulfillment: pickup,
      automaticTax: true,
      promotionCodes: true,
      missedPickupNote: "Collect it at the next market.",
    });
    const params = stripe.checkout.sessions.create.mock.calls[0][0];
    expect(params.line_items).toHaveLength(1);
    expect(params).not.toHaveProperty("payment_intent_data");
    expect(params).toMatchObject({
      automatic_tax: { enabled: true },
      allow_promotion_codes: true,
      metadata: {
        fulfillment: "pickup",
        pickup_location: "Market booth",
        pickup_window: "Saturday, January 16, 9 am – 11 am",
        pickup_date: "2027-01-16",
        pickup_address: "1 Main St, Fulshear, TX 77441",
        pickup_details: "By the gate",
        pickup_map: "https://www.google.com/maps/search/?api=1&query=29.693100%2C-95.898700",
        pickup_missed: "Collect it at the next market.",
      },
    });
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
      metadata: { source: "bos-website", fulfillment: "pickup", pickup_location: "Market booth", pickup_window: "Sat 9am" },
      amount_subtotal: 2400,
      amount_total: 2400,
      total_details: { amount_shipping: 0, amount_tax: 0, amount_discount: 0 },
      customer_details: { email: "shopper@example.com", name: "A Shopper" },
      line_items: { data: [{ description: "The Original", quantity: 2, amount_subtotal: 2400, amount_total: 2400 }] },
      ...extra,
    }) as unknown as Stripe.Checkout.Session;
  const stripeWith = (s: Stripe.Checkout.Session | Error) => ({
    checkout: { sessions: { retrieve: vi.fn(async () => (s instanceof Error ? Promise.reject(s) : s)) } },
  });

  it("carries the pickup place's address, brief, map link and missed-pickup note", async () => {
    const order = await loadOrder(
      stripeWith(
        session({
          metadata: {
            source: "bos-website",
            fulfillment: "pickup",
            pickup_location: "Market booth",
            pickup_window: "Sat 9am",
            pickup_address: "1 Main St",
            pickup_details: "By the gate",
            pickup_map: "https://www.google.com/maps/search/?api=1&query=1",
            pickup_missed: "Next market",
          },
        }),
      ),
      ID,
    );
    expect(order?.fulfillment).toEqual({
      method: "pickup",
      location: "Market booth",
      window: "Sat 9am",
      address: "1 Main St",
      details: "By the gate",
      mapUrl: "https://www.google.com/maps/search/?api=1&query=1",
      missedNote: "Next market",
    });
    // Only map links this site makes.
    const odd = await loadOrder(stripeWith(session({ metadata: { source: "bos-website", fulfillment: "pickup", pickup_map: "javascript:alert(1)" } })), ID);
    expect(odd?.fulfillment).not.toHaveProperty("mapUrl");
  });

  it("summarises a completed order without personal details", async () => {
    const order = await loadOrder(stripeWith(session()), ID);
    expect(order).toEqual({
      reference: orderReference(ID),
      payment: "paid",
      fulfillment: { method: "pickup", location: "Market booth", window: "Sat 9am" },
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

  it("lists items before discount and tax, which get their own rows", async () => {
    const discounted = session({
      amount_total: 2333,
      total_details: { amount_shipping: 0, amount_tax: 173, amount_discount: 240 },
      line_items: { data: [{ description: "The Original", quantity: 2, amount_subtotal: 2400, amount_total: 2333 }] },
    } as unknown as Partial<Stripe.Checkout.Session>);
    const order = await loadOrder(stripeWith(discounted), ID);
    expect(order?.lines[0].totalCents).toBe(2400);
    expect(order).toMatchObject({ subtotalCents: 2400, discountCents: 240, taxCents: 173, totalCents: 2333 });
  });

  it("reports delayed payments as processing", async () => {
    expect((await loadOrder(stripeWith(session({ payment_status: "unpaid" })), ID))?.payment).toBe("processing");
  });
});
