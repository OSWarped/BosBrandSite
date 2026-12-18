import "server-only";
import type Stripe from "stripe";
import type { PricedLine } from "./catalog";
import type { FulfillmentChoice } from "./fulfillment";

/**
 * Builds a Stripe Checkout Session for a bag that has already been priced on
 * the server (see priceBag). Takes the Stripe client as a parameter so it can
 * be tested without network access.
 *
 * Safety rules:
 * - Stripe charges its own Price, so the Price found by lookup key (= SKU)
 *   must match the site's confirmed price exactly, or checkout is refused.
 * - Orders are delivered by Bo’s or picked up in person (Texas Cottage Food
 *   Law). Stripe never collects a shipping address; the delivery address is
 *   checked against the delivery area before the session is created.
 */

export class CheckoutError extends Error {
  constructor(
    /** Safe to show to the shopper. */
    public readonly publicMessage: string,
    /** For the server log only (never shown). */
    detail: string,
  ) {
    super(detail);
  }
}

const UNAVAILABLE = "Online checkout isn’t available right now. Please try again later, or find us at the market.";

type StripeLike = {
  prices: { list: (params: Stripe.PriceListParams) => PromiseLike<{ data: Stripe.Price[] }> };
  checkout: {
    sessions: { create: (params: Stripe.Checkout.SessionCreateParams) => PromiseLike<Stripe.Checkout.Session> };
  };
};

/** Finds each SKU's Stripe Price and checks it against the site's confirmed price. */
export async function resolveStripePrices(stripe: StripeLike, lines: PricedLine[]): Promise<Map<string, string>> {
  const skus = lines.map((l) => l.sku);
  const ids = new Map<string, string>();
  // Stripe accepts up to 10 lookup keys per request.
  for (let i = 0; i < skus.length; i += 10) {
    const { data } = await stripe.prices.list({ lookup_keys: skus.slice(i, i + 10), active: true, limit: 10 });
    for (const price of data) if (price.lookup_key) ids.set(price.lookup_key, price.id);
    for (const line of lines.slice(i, i + 10)) {
      const price = data.find((p) => p.lookup_key === line.sku);
      if (!price) throw new CheckoutError(UNAVAILABLE, `No active Stripe Price with lookup_key ${line.sku}`);
      if (price.type !== "one_time" || price.currency !== "usd" || price.unit_amount !== line.unitAmountCents) {
        throw new CheckoutError(
          UNAVAILABLE,
          `Stripe Price for ${line.sku} (${price.type}, ${price.currency} ${price.unit_amount}) doesn’t match the site price (usd ${line.unitAmountCents})`,
        );
      }
    }
  }
  return ids;
}

export type CheckoutOptions = {
  siteUrl: URL;
  fulfillment: FulfillmentChoice;
  automaticTax: boolean;
  promotionCodes: boolean;
  /** Cottage food mode: show the required disclosure on Stripe's page, before payment. */
  disclosure: string | null;
  /** For pickup orders: what happens if the order isn't collected (Bo’s own wording), if set. */
  missedPickupNote?: string | null;
};

/** Stripe metadata values are limited to 500 characters. */
const meta = (value: string) => value.slice(0, 500);

export async function createCheckoutSession(
  stripe: StripeLike,
  lines: PricedLine[],
  options: CheckoutOptions,
): Promise<string> {
  if (lines.length === 0) throw new CheckoutError("Your bag is empty.", "Empty bag");

  const priceIds = await resolveStripePrices(stripe, lines);
  const choice = options.fulfillment;
  const url = (path: string) => new URL(path, options.siteUrl).toString();

  // The delivery fee comes from the site's verified settings (never a carrier
  // rate). It's a line item, so it shows on Stripe's page and the receipt.
  const deliveryFee: Stripe.Checkout.SessionCreateParams.LineItem[] =
    choice.method === "delivery" && choice.feeCents > 0
      ? [
          {
            price_data: {
              currency: "usd",
              unit_amount: choice.feeCents,
              tax_behavior: "exclusive",
              product_data: { name: "Local delivery by Bo’s" },
            },
            quantity: 1,
          },
        ]
      : [];

  // What the shopper sees beside the Pay button: how they'll get the order,
  // then (in cottage food mode) the required label disclosure.
  const submitMessage = [
    choice.method === "delivery"
      ? `Local delivery by Bo’s on ${choice.day}.`
      : `Pickup at ${choice.location.name}, ${choice.window}.`,
    options.disclosure,
  ]
    .filter(Boolean)
    .join(" ")
    .slice(0, 1200);

  const session = await stripe.checkout.sessions.create({
    mode: "payment",
    line_items: [
      ...lines.map((line) => ({ price: priceIds.get(line.sku)!, quantity: line.quantity })),
      ...deliveryFee,
    ],
    // The delivery address was collected and checked against the delivery area
    // on this site; Stripe's own address form can't be limited to ZIP codes.
    ...(choice.method === "delivery" && {
      payment_intent_data: {
        shipping: {
          name: choice.address.name,
          phone: choice.address.phone,
          address: {
            line1: choice.address.line1,
            ...(choice.address.line2 && { line2: choice.address.line2 }),
            city: choice.address.city,
            state: "TX",
            postal_code: choice.address.zip,
            country: "US",
          },
        },
      },
    }),
    billing_address_collection: "auto",
    automatic_tax: { enabled: options.automaticTax },
    ...(options.promotionCodes && { allow_promotion_codes: true }),
    custom_text: { submit: { message: submitMessage } },
    // Stripe fills in {CHECKOUT_SESSION_ID} itself.
    success_url: `${url("/order/confirmed")}?session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: url("/cart"),
    metadata: {
      source: "bos-website",
      fulfillment: choice.method,
      ...(choice.method === "delivery"
        ? {
            delivery_day: meta(choice.day),
            delivery_date: choice.date,
            delivery_zip: choice.address.zip,
            ...(choice.distance && { delivery_distance: meta(choice.distance) }),
          }
        : {
            pickup_location: meta(choice.location.name),
            pickup_window: meta(choice.window),
            pickup_date: choice.location.date,
            pickup_address: meta(choice.location.address),
            pickup_details: meta(choice.location.details),
            pickup_map: meta(choice.location.mapUrl),
            ...(options.missedPickupNote && { pickup_missed: meta(options.missedPickupNote) }),
          }),
      // The label (recipe version) each product was sold under, for traceability.
      labels: meta(lines.map((l) => `${l.sku}@${l.recipeVersion}`).join(",")),
    },
  });

  if (!session.url) throw new CheckoutError(UNAVAILABLE, "Stripe returned a session without a URL");
  return session.url;
}
