import type Stripe from "stripe";
import { describe, expect, it, vi } from "vitest";
import type { SiteEmail } from "@/lib/forms/delivery";
import { type NotificationDeps, handleStripeEvent } from "./order-notifications";
import { producerLine } from "./orders";

const ID = "cs_test_a1B2c3D4e5F6g7H8";

/** Test data, not real customers. */
const session = (extra: Partial<Stripe.Checkout.Session> = {}, metadata: Record<string, string> = {}) =>
  ({
    id: ID,
    livemode: false,
    status: "complete",
    payment_status: "paid",
    metadata: {
      source: "bos-website",
      fulfillment: "delivery",
      delivery_day: "Tuesday evening",
      delivery_zip: "77441",
      labels: "BOS-ORIGINAL-4OZ@r1",
      ...metadata,
    },
    customer_details: { name: "Ada Shopper", email: "ada@example.com", phone: null },
    amount_subtotal: 2900,
    amount_total: 2900,
    total_details: { amount_discount: 0, amount_tax: 0, amount_shipping: 0 },
    line_items: {
      data: [
        { description: "The Original", quantity: 2, amount_subtotal: 2400, amount_total: 2400 },
        { description: "Local delivery by Bo’s", quantity: 1, amount_subtotal: 500, amount_total: 500 },
      ],
    },
    payment_intent: {
      id: "pi_123",
      metadata: {},
      shipping: {
        name: "Ada Shopper",
        phone: "2815550100",
        address: { line1: "1 Main St", line2: "Apt 2", city: "Fulshear", state: "TX", postal_code: "77441", country: "US" },
      },
    },
    ...extra,
  }) as unknown as Stripe.Checkout.Session;

const event = (type: string, object: Stripe.Checkout.Session) => ({ id: "evt_1", type, data: { object } }) as unknown as Stripe.Event;

function deps(stored: Stripe.Checkout.Session = session(), overrides: Partial<NotificationDeps> = {}) {
  const sent: SiteEmail[] = [];
  const d = {
    stripe: {
      checkout: { sessions: { retrieve: vi.fn(async () => stored) } },
      paymentIntents: { update: vi.fn(async () => ({}) as Stripe.PaymentIntent) },
      promotionCodes: {
        retrieve: vi.fn(async (id: string) => {
          if (id === "promo_gone") throw new Error("No such promotion code");
          return { id, code: "TESTCODE10" } as Stripe.PromotionCode;
        }),
      },
    },
    send: vi.fn(async (email: SiteEmail) => void sent.push(email)),
    sales: async () => ({ year: 2027, totalCents: 126_000_00, threshold: { atCents: 125_000_00, level: "warning", action: "Escalated compliance warning" } as const }),
    producer: producerLine({ DSHS_REGISTRATION_NUMBER: "TEST-123" }, "cottage"),
    disclosure: "THE DISCLOSURE.",
    siteUrl: new URL("https://bos.example"),
    ...overrides,
  };
  return { d, sent };
}

describe("handleStripeEvent", () => {
  it("emails Bo’s everything needed to deliver a paid order, then the customer", async () => {
    const { d, sent } = deps();
    expect(await handleStripeEvent(event("checkout.session.completed", session()), d)).toBe("notified");
    expect(sent).toHaveLength(2);

    const [business, customer] = sent;
    expect(business.to).toBeUndefined();
    expect(business.subject).toBe("[TEST] New order E5F6G7H8: Local delivery on Tuesday evening");
    expect(business.replyTo).toBe("ada@example.com");
    expect(business.idempotencyKey).toBe(`order-${ID}`);
    for (const text of ["1 Main St", "Apt 2", "Fulshear TX 77441", "Phone: 2815550100", "2 × The Original  $24.00", "Total paid  $29.00", "BOS-ORIGINAL-4OZ@r1", "$126,000.00 of $150,000: ESCALATED COMPLIANCE WARNING", "dashboard.stripe.com/test/payments/pi_123", "No carriers"]) {
      expect(business.text).toContain(text);
    }

    expect(customer).toMatchObject({ to: "ada@example.com", subject: "Your Bo’s order E5F6G7H8", idempotencyKey: `confirmation-${ID}` });
    expect(customer.text).toContain("Thank you for your order, Ada!");
    expect(customer.text).toContain("We’ll deliver it ourselves on Tuesday evening, to 1 Main St, Apt 2, Fulshear TX 77441.");
    expect(customer.text).toContain("Producer: Bo’s, Texas cottage food registration TEST-123");
    expect(customer.text).toContain("THE DISCLOSURE.");

    expect(d.stripe.paymentIntents.update).toHaveBeenCalledWith("pi_123", { metadata: { bos_notified: "true" } });
  });

  it("tells Bo’s the delivery distance, and warns loudly when it wasn't checked", async () => {
    const checked = session({}, { delivery_distance: "3.2 miles" });
    const one = deps(checked);
    await handleStripeEvent(event("checkout.session.completed", checked), one.d);
    expect(one.sent[0].text).toContain("About 3.2 miles from your base (straight line).");
    expect(one.sent[1].text).not.toContain("3.2 miles");

    const unchecked = session({}, { delivery_distance: "not checked" });
    const two = deps(unchecked);
    await handleStripeEvent(event("checkout.session.completed", unchecked), two.d);
    expect(two.sent[0].text).toContain("Distance NOT CHECKED");
    expect(two.sent[1].text).not.toContain("NOT CHECKED");
  });

  it("describes pickup orders", async () => {
    const pickup = session(
      {},
      {
        fulfillment: "pickup",
        pickup_location: "Market booth",
        pickup_window: "Sat 9–11",
        pickup_address: "1 Main St, Fulshear, TX 77441",
        pickup_details: "North end, navy tent",
        pickup_map: "https://www.google.com/maps/search/?api=1&query=1",
        pickup_missed: "Collect it at the next market.",
      },
    );
    const { d, sent } = deps(pickup);
    await handleStripeEvent(event("checkout.session.completed", pickup), d);
    expect(sent[0].subject).toContain("Pickup at Market booth, Sat 9–11");
    expect(sent[0].text).not.toContain("Deliver to:");
    expect(sent[1].text).toContain("Pickup: Market booth, Sat 9–11.");
    expect(sent[1].text).toContain("Address: 1 Main St, Fulshear, TX 77441");
    expect(sent[1].text).toContain("Where to find us: North end, navy tent");
    expect(sent[1].text).toContain("Map: https://www.google.com/maps/search/?api=1&query=1");
    expect(sent[1].text).toContain("If you can’t make it: Collect it at the next market.");
  });

  it("names the discount code used", async () => {
    const discounted = session({
      amount_total: 2660,
      total_details: {
        amount_discount: 240,
        amount_tax: 0,
        amount_shipping: 0,
        breakdown: { discounts: [{ amount: 240, discount: { promotion_code: "promo_1" } }], taxes: [] },
      },
    } as unknown as Partial<Stripe.Checkout.Session>);
    const { d, sent } = deps(discounted);
    await handleStripeEvent(event("checkout.session.completed", discounted), d);
    expect(d.stripe.checkout.sessions.retrieve).toHaveBeenCalledWith(ID, {
      expand: ["line_items", "payment_intent", "total_details.breakdown"],
    });
    expect(d.stripe.promotionCodes.retrieve).toHaveBeenCalledWith("promo_1");
    for (const email of sent) {
      expect(email.text).toContain("Discount (TESTCODE10)  −$2.40");
      expect(email.text).toContain("Total paid  $26.60");
    }
  });

  it("still sends the emails if the discount code can't be looked up", async () => {
    const discounted = session({
      amount_total: 2660,
      total_details: {
        amount_discount: 240,
        amount_tax: 0,
        amount_shipping: 0,
        breakdown: { discounts: [{ amount: 240, discount: { promotion_code: "promo_gone" } }], taxes: [] },
      },
    } as unknown as Partial<Stripe.Checkout.Session>);
    const { d, sent } = deps(discounted);
    expect(await handleStripeEvent(event("checkout.session.completed", discounted), d)).toBe("notified");
    expect(sent).toHaveLength(2);
    expect(sent[0].text).toContain("Discount  −$2.40");
  });

  it("announces an order a discount code made free (no PaymentIntent)", async () => {
    const free = session({
      payment_status: "no_payment_required",
      payment_intent: null,
      amount_total: 0,
      total_details: { amount_discount: 2900, amount_tax: 0, amount_shipping: 0 },
    } as unknown as Partial<Stripe.Checkout.Session>);
    const { d, sent } = deps(free);
    expect(await handleStripeEvent(event("checkout.session.completed", free), d)).toBe("notified");
    expect(sent).toHaveLength(2);
    expect(sent[0].text).toContain("Total paid  $0.00");
    expect(sent[0].text).not.toContain("dashboard.stripe.com");
    expect(d.stripe.paymentIntents.update).not.toHaveBeenCalled();
  });

  it("never sends twice when Stripe resends the event", async () => {
    const notified = session({ payment_intent: { id: "pi_123", metadata: { bos_notified: "true" } } as unknown as Stripe.PaymentIntent });
    const { d, sent } = deps(notified);
    expect(await handleStripeEvent(event("checkout.session.completed", notified), d)).toBe("already-notified");
    expect(sent).toEqual([]);
  });

  it("doesn't mark the order as notified if an email fails, so Stripe retries", async () => {
    const { d } = deps(session(), { send: vi.fn(async () => Promise.reject(new Error("Resend responded with HTTP 500"))) });
    await expect(handleStripeEvent(event("checkout.session.completed", session()), d)).rejects.toThrow("HTTP 500");
    expect(d.stripe.paymentIntents.update).not.toHaveBeenCalled();
  });

  it("waits for delayed payments, then announces them", async () => {
    const unpaid = session({ payment_status: "unpaid" });
    const { d, sent } = deps();
    expect(await handleStripeEvent(event("checkout.session.completed", unpaid), d)).toBe("awaiting-payment");
    expect(sent).toEqual([]);
    expect(await handleStripeEvent(event("checkout.session.async_payment_succeeded", session()), d)).toBe("notified");
    expect(sent).toHaveLength(2);
  });

  it("tells Bo’s not to fulfill an order whose payment failed", async () => {
    const { d, sent } = deps();
    expect(await handleStripeEvent(event("checkout.session.async_payment_failed", session()), d)).toBe("payment-failed");
    expect(sent).toHaveLength(1);
    expect(sent[0].subject).toBe("[TEST] Payment failed for order E5F6G7H8: don’t fulfill");
    expect(sent[0].idempotencyKey).toBe(`failed-${ID}`);
  });

  it("ignores other events and other sources", async () => {
    const { d, sent } = deps();
    expect(await handleStripeEvent(event("payment_intent.succeeded", session()), d)).toBe("ignored");
    expect(await handleStripeEvent(event("checkout.session.completed", session({ metadata: { source: "elsewhere" } })), d)).toBe("ignored");
    expect(sent).toEqual([]);
  });

  it("still notifies Bo’s when the customer left no email or sales can't be totalled", async () => {
    const noEmail = session({ customer_details: null });
    const { d, sent } = deps(noEmail, { sales: async () => null });
    await handleStripeEvent(event("checkout.session.completed", noEmail), d);
    expect(sent).toHaveLength(1);
    expect(sent[0].text).toContain("Couldn't be calculated");
  });

  it("drops the TEST markers in live mode", async () => {
    const live = session({ livemode: true });
    const { d, sent } = deps(live);
    await handleStripeEvent(event("checkout.session.completed", live), d);
    expect(sent[0].subject).toMatch(/^New order/);
    expect(sent[0].text).not.toContain("TEST MODE");
    expect(sent[0].text).toContain("dashboard.stripe.com/payments/pi_123");
  });
});

describe("producerLine", () => {
  it("prefers the DSHS registration number and applies only in cottage food mode", () => {
    expect(producerLine({ DSHS_REGISTRATION_NUMBER: "A1", OPERATOR_LABEL_ADDRESS: "x" }, "cottage")).toContain("registration A1");
    expect(producerLine({ OPERATOR_LABEL_ADDRESS: "1 Somewhere" }, "cottage")).toBe("Bo’s, 1 Somewhere");
    expect(producerLine({ DSHS_REGISTRATION_NUMBER: "A1" }, "commercial")).toBeNull();
  });
});
