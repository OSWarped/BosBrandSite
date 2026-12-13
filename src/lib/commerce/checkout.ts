import "server-only";
import type Stripe from "stripe";
import type { PricedLine } from "./catalog";
import type { Fulfillment } from "./fulfillment";

/**
 * Builds a Stripe Checkout Session for a bag that has already been priced on
 * the server (see priceBag). Takes the Stripe client as a parameter so it can
 * be tested without network access.
 *
 * Safety rules:
 * - Stripe charges its own Price, so the Price found by lookup key (= SKU)
 *   must match the site's confirmed price exactly, or checkout is refused.
 * - Shipping and pickup charges are Shipping Rates set up in the Stripe
 *   Dashboard (never invented here), marked with metadata
 *   `bos_method = shipping | pickup`.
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
  shippingRates: { list: (params: Stripe.ShippingRateListParams) => PromiseLike<{ data: Stripe.ShippingRate[] }> };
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

/** Active Shipping Rates set up in Stripe for this fulfillment method (Checkout allows up to 5). */
export async function findShippingRates(stripe: StripeLike, method: Fulfillment): Promise<string[]> {
  const { data } = await stripe.shippingRates.list({ active: true, limit: 100 });
  const ids = data
    .filter((rate) => rate.metadata?.bos_method === method && rate.fixed_amount?.currency === "usd")
    .sort((a, b) => (a.fixed_amount?.amount ?? 0) - (b.fixed_amount?.amount ?? 0))
    .slice(0, 5)
    .map((rate) => rate.id);
  if (ids.length === 0) {
    throw new CheckoutError(UNAVAILABLE, `No active Stripe Shipping Rate with metadata bos_method=${method}`);
  }
  return ids;
}

export type CheckoutOptions = {
  siteUrl: URL;
  fulfillment: Fulfillment;
  automaticTax: boolean;
  promotionCodes: boolean;
};

export async function createCheckoutSession(
  stripe: StripeLike,
  lines: PricedLine[],
  options: CheckoutOptions,
): Promise<string> {
  if (lines.length === 0) throw new CheckoutError("Your bag is empty.", "Empty bag");

  const [priceIds, shippingRates] = await Promise.all([
    resolveStripePrices(stripe, lines),
    findShippingRates(stripe, options.fulfillment),
  ]);

  const url = (path: string) => new URL(path, options.siteUrl).toString();
  const session = await stripe.checkout.sessions.create({
    mode: "payment",
    line_items: lines.map((line) => ({ price: priceIds.get(line.sku)!, quantity: line.quantity })),
    shipping_options: shippingRates.map((id) => ({ shipping_rate: id })),
    // Pickup orders don't need a delivery address.
    ...(options.fulfillment === "shipping" && { shipping_address_collection: { allowed_countries: ["US"] } }),
    billing_address_collection: "auto",
    automatic_tax: { enabled: options.automaticTax },
    ...(options.promotionCodes && { allow_promotion_codes: true }),
    // Stripe fills in {CHECKOUT_SESSION_ID} itself.
    success_url: `${url("/order/confirmed")}?session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: url("/cart"),
    metadata: { source: "bos-website", fulfillment: options.fulfillment },
  });

  if (!session.url) throw new CheckoutError(UNAVAILABLE, "Stripe returned a session without a URL");
  return session.url;
}
