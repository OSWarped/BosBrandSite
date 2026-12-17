import "server-only";
import type Stripe from "stripe";

/** Checkout Session IDs as Stripe issues them. Anything else is rejected before calling Stripe. */
const SESSION_ID = /^cs_(test|live)_[A-Za-z0-9]{10,200}$/;

/**
 * The label's operator identification, given to customers only after
 * payment (Texas Cottage Food Law): the DSHS registration number, or the
 * operator's address if not registered. Null outside cottage food mode.
 */
export function producerLine(
  env: { DSHS_REGISTRATION_NUMBER?: string; OPERATOR_LABEL_ADDRESS?: string },
  mode: "cottage" | "commercial",
): string | null {
  if (mode !== "cottage") return null;
  if (env.DSHS_REGISTRATION_NUMBER) return `Bo’s, Texas cottage food registration ${env.DSHS_REGISTRATION_NUMBER}`;
  if (env.OPERATOR_LABEL_ADDRESS) return `Bo’s, ${env.OPERATOR_LABEL_ADDRESS}`;
  return null;
}

/** The pickup place's address, brief, map link and missed-pickup note, when the order carries them. */
export function pickupExtras(m: Record<string, string>): { address?: string; details?: string; mapUrl?: string; missedNote?: string } {
  return {
    ...(m.pickup_address && { address: m.pickup_address }),
    ...(m.pickup_details && { details: m.pickup_details }),
    // Only a map link this site builds, never anything else.
    ...(m.pickup_map?.startsWith("https://www.google.com/maps/") && { mapUrl: m.pickup_map }),
    ...(m.pickup_missed && { missedNote: m.pickup_missed }),
  };
}

/** A short, readable order reference derived from the session ID (shown to shoppers and in order emails). */
export const orderReference = (sessionId: string) => sessionId.slice(-8).toUpperCase();

export type OrderSummary = {
  reference: string;
  payment: "paid" | "processing";
  fulfillment:
    | { method: "delivery"; day: string }
    | { method: "pickup"; location: string; window: string; address?: string; details?: string; mapUrl?: string; missedNote?: string }
    | null;
  lines: { description: string; quantity: number; totalCents: number }[];
  subtotalCents: number;
  shippingCents: number;
  taxCents: number;
  discountCents: number;
  totalCents: number;
};

type StripeLike = {
  checkout: {
    sessions: {
      retrieve: (id: string, params?: Stripe.Checkout.SessionRetrieveParams) => PromiseLike<Stripe.Checkout.Session>;
    };
  };
};

/**
 * Loads a completed order for the confirmation page. Returns null for
 * anything that isn't a finished checkout from this site. Deliberately leaves
 * out the shopper's name, email and address: the link could be shared.
 */
export async function loadOrder(stripe: StripeLike, sessionId: unknown): Promise<OrderSummary | null> {
  if (typeof sessionId !== "string" || !SESSION_ID.test(sessionId)) return null;

  let session: Stripe.Checkout.Session;
  try {
    session = await stripe.checkout.sessions.retrieve(sessionId, { expand: ["line_items"] });
  } catch {
    return null;
  }
  if (session.status !== "complete" || session.metadata?.source !== "bos-website") return null;

  const m = session.metadata ?? {};
  const fulfillment =
    m.fulfillment === "delivery"
      ? { method: "delivery" as const, day: m.delivery_day ?? "" }
      : m.fulfillment === "pickup"
        ? { method: "pickup" as const, location: m.pickup_location ?? "", window: m.pickup_window ?? "", ...pickupExtras(m) }
        : null;
  return {
    reference: orderReference(session.id),
    payment: session.payment_status === "unpaid" ? "processing" : "paid",
    fulfillment,
    lines: (session.line_items?.data ?? []).map((item) => ({
      description: item.description ?? "Item",
      quantity: item.quantity ?? 1,
      // Before discounts and tax, which are shown as their own rows.
      totalCents: item.amount_subtotal,
    })),
    subtotalCents: session.amount_subtotal ?? 0,
    shippingCents: session.total_details?.amount_shipping ?? 0,
    taxCents: session.total_details?.amount_tax ?? 0,
    discountCents: session.total_details?.amount_discount ?? 0,
    totalCents: session.amount_total ?? 0,
  };
}
