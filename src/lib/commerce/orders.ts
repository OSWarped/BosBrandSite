import "server-only";
import type Stripe from "stripe";
import type { Fulfillment } from "./fulfillment";

/** Checkout Session IDs as Stripe issues them. Anything else is rejected before calling Stripe. */
const SESSION_ID = /^cs_(test|live)_[A-Za-z0-9]{10,200}$/;

/** A short, readable order reference derived from the session ID (shown to shoppers and in order emails). */
export const orderReference = (sessionId: string) => sessionId.slice(-8).toUpperCase();

export type OrderSummary = {
  reference: string;
  payment: "paid" | "processing";
  fulfillment: Fulfillment | null;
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

  const fulfillment = session.metadata?.fulfillment;
  return {
    reference: orderReference(session.id),
    payment: session.payment_status === "unpaid" ? "processing" : "paid",
    fulfillment: fulfillment === "shipping" || fulfillment === "pickup" ? fulfillment : null,
    lines: (session.line_items?.data ?? []).map((item) => ({
      description: item.description ?? "Item",
      quantity: item.quantity ?? 1,
      totalCents: item.amount_total,
    })),
    subtotalCents: session.amount_subtotal ?? 0,
    shippingCents: session.total_details?.amount_shipping ?? 0,
    taxCents: session.total_details?.amount_tax ?? 0,
    discountCents: session.total_details?.amount_discount ?? 0,
    totalCents: session.amount_total ?? 0,
  };
}
