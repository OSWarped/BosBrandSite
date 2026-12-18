import "server-only";
import type Stripe from "stripe";
import type { SiteEmail } from "@/lib/forms/delivery";
import { formatCents } from "./catalog";
import { DISTANCE_NOT_CHECKED } from "./fulfillment";
import { orderReference, pickupExtras } from "./orders";
import type { SalesStatus } from "./revenue";

/**
 * Order notifications, driven by Stripe webhook events (see
 * src/app/api/stripe/webhook/route.ts).
 *
 * - A paid order emails Bo’s the details needed to fulfill it (delivery
 *   address and day, or pickup place and time) and emails the customer a
 *   confirmation with the producer identification the label requires.
 * - Orders paid by a delayed method (e.g. bank transfer) are announced only
 *   once the payment succeeds; a failed one emails Bo’s not to fulfill it.
 * - Stripe retries webhooks, so every email carries an idempotency key and
 *   the PaymentIntent is marked `bos_notified` once the emails are sent.
 *
 * Personal details go only into these emails, never into logs.
 */

type StripeLike = {
  checkout: {
    sessions: {
      retrieve: (id: string, params?: Stripe.Checkout.SessionRetrieveParams) => PromiseLike<Stripe.Checkout.Session>;
    };
  };
  paymentIntents: {
    update: (id: string, params: Stripe.PaymentIntentUpdateParams) => PromiseLike<Stripe.PaymentIntent>;
  };
  promotionCodes: {
    retrieve: (id: string) => PromiseLike<Stripe.PromotionCode>;
  };
};

export type PaidOrder = {
  sessionId: string;
  reference: string;
  livemode: boolean;
  paymentIntentId: string | null;
  alreadyNotified: boolean;
  customer: { name: string | null; email: string | null; phone: string | null };
  lines: { description: string; quantity: number; totalCents: number }[];
  subtotalCents: number;
  discountCents: number;
  /** The promotion codes the customer entered on Stripe's page (e.g. "MARKET10"). */
  discountCodes: string[];
  taxCents: number;
  totalCents: number;
  fulfillment:
    | {
        method: "delivery";
        day: string;
        /** "3.2 miles", "not checked", or null for orders from before the range check. */
        distance: string | null;
        recipient: string | null;
        phone: string | null;
        address: string[];
      }
    | { method: "pickup"; location: string; window: string; address?: string; details?: string; mapUrl?: string; missedNote?: string }
    | null;
  /** SKU@recipe-version for each product, for traceability. */
  labels: string;
};

export async function loadPaidOrder(stripe: StripeLike, sessionId: string): Promise<PaidOrder> {
  const session = await stripe.checkout.sessions.retrieve(sessionId, {
    expand: ["line_items", "payment_intent", "total_details.breakdown"],
  });
  const intent = typeof session.payment_intent === "object" ? session.payment_intent : null;
  const m = session.metadata ?? {};
  const shipping = intent?.shipping;
  const a = shipping?.address;

  return {
    sessionId: session.id,
    reference: orderReference(session.id),
    livemode: session.livemode,
    paymentIntentId: intent?.id ?? (typeof session.payment_intent === "string" ? session.payment_intent : null),
    alreadyNotified: intent?.metadata?.bos_notified === "true",
    customer: {
      name: session.customer_details?.name ?? null,
      email: session.customer_details?.email ?? null,
      phone: session.customer_details?.phone ?? null,
    },
    lines: (session.line_items?.data ?? []).map((item) => ({
      description: item.description ?? "Item",
      quantity: item.quantity ?? 1,
      // Before discounts and tax, which are shown as their own rows.
      totalCents: item.amount_subtotal,
    })),
    subtotalCents: session.amount_subtotal ?? 0,
    discountCents: session.total_details?.amount_discount ?? 0,
    discountCodes: await promotionCodes(stripe, session),
    taxCents: session.total_details?.amount_tax ?? 0,
    totalCents: session.amount_total ?? 0,
    fulfillment:
      m.fulfillment === "delivery"
        ? {
            method: "delivery",
            day: m.delivery_day ?? "",
            distance: m.delivery_distance ?? null,
            recipient: shipping?.name ?? null,
            phone: shipping?.phone ?? null,
            address: [a?.line1, a?.line2, [a?.city, a?.state, a?.postal_code].filter(Boolean).join(" ")].filter(
              (part): part is string => Boolean(part),
            ),
          }
        : m.fulfillment === "pickup"
          ? { method: "pickup", location: m.pickup_location ?? "", window: m.pickup_window ?? "", ...pickupExtras(m) }
          : null,
    labels: m.labels ?? "",
  };
}

/**
 * The codes behind the order's discounts. Stripe gives the promotion code's ID;
 * the code itself needs one more request. A failed lookup only loses the code's
 * name from the emails, so it never stops them being sent.
 */
async function promotionCodes(stripe: StripeLike, session: Stripe.Checkout.Session): Promise<string[]> {
  const codes: string[] = [];
  for (const { discount } of session.total_details?.breakdown?.discounts ?? []) {
    const promo = discount.promotion_code;
    if (!promo) continue;
    if (typeof promo === "object") {
      codes.push(promo.code);
      continue;
    }
    try {
      codes.push((await stripe.promotionCodes.retrieve(promo)).code);
    } catch {
      // Leave it out: the discount amount is still shown.
    }
  }
  return [...new Set(codes)];
}

// ---------------------------------------------------------------------------
// Emails (plain text)
// ---------------------------------------------------------------------------

function itemLines(order: PaidOrder) {
  return [
    ...order.lines.map((l) => `  ${l.quantity} × ${l.description}  ${formatCents(l.totalCents)}`),
    ...(order.discountCents > 0
      ? [
          `  Discount${order.discountCodes.length ? ` (${order.discountCodes.join(", ")})` : ""}  −${formatCents(order.discountCents)}`,
        ]
      : []),
    ...(order.taxCents > 0 ? [`  Sales tax  ${formatCents(order.taxCents)}`] : []),
    `  Total paid  ${formatCents(order.totalCents)}`,
  ];
}

function fulfillmentSummary(order: PaidOrder) {
  const f = order.fulfillment;
  if (f?.method === "delivery") return `Local delivery on ${f.day}`;
  if (f?.method === "pickup") return `Pickup at ${f.location}, ${f.window}`;
  return "Delivery or pickup not recorded: contact the customer";
}

export function formatBusinessEmail(order: PaidOrder, sales: SalesStatus | null): Omit<SiteEmail, "to"> {
  const f = order.fulfillment;
  const dashboard = order.paymentIntentId
    ? `https://dashboard.stripe.com/${order.livemode ? "" : "test/"}payments/${order.paymentIntentId}`
    : null;
  return {
    subject: `${order.livemode ? "" : "[TEST] "}New order ${order.reference}: ${fulfillmentSummary(order)}`,
    text: [
      order.livemode ? null : "TEST MODE: no real payment was taken. Don't fulfill this order.\n",
      `Order ${order.reference}`,
      fulfillmentSummary(order),
      ...(f?.method === "delivery"
        ? [
            "",
            "Deliver to:",
            ...[f.recipient, ...f.address, f.phone ? `Phone: ${f.phone}` : null].filter(Boolean).map((l) => `  ${l}`),
            f.distance === DISTANCE_NOT_CHECKED
              ? "  Distance NOT CHECKED: the address lookup couldn’t find it. Check it’s within your range before you go."
              : f.distance
                ? `  About ${f.distance} from your base (straight line).`
                : null,
          ].filter((line) => line !== null)
        : []),
      "",
      "Customer:",
      `  ${order.customer.name ?? "(no name)"}`,
      `  ${order.customer.email ?? "(no email)"}`,
      ...(order.customer.phone ? [`  ${order.customer.phone}`] : []),
      "",
      "Items:",
      ...itemLines(order),
      "",
      `Labels (SKU@recipe version): ${order.labels || "not recorded"}`,
      "",
      "Cottage food sales this year (website + sales log + OTHER_SALES_YTD), including this order:",
      sales
        ? `  ${formatCents(sales.totalCents)} of $150,000${sales.threshold ? `: ${sales.threshold.action.toUpperCase()}` : ""}`
        : "  Couldn't be calculated. Check Stripe, the sales log and OTHER_SALES_YTD.",
      "",
      "Remember: deliver it yourselves or hand it over in person. No carriers or couriers.",
      dashboard ? `\nIn Stripe: ${dashboard}` : null,
    ]
      .filter((line) => line !== null)
      .join("\n"),
    replyTo: order.customer.email ?? undefined,
    idempotencyKey: `order-${order.sessionId}`,
  };
}

export function formatCustomerEmail(
  order: PaidOrder,
  opts: { producer: string | null; disclosure: string | null; siteUrl: URL },
): SiteEmail | null {
  if (!order.customer.email) return null;
  const f = order.fulfillment;
  return {
    to: order.customer.email,
    subject: `Your Bo’s order ${order.reference}`,
    text: [
      `Thank you for your order${order.customer.name ? `, ${order.customer.name.split(" ")[0]}` : ""}!`,
      "",
      `Order reference: ${order.reference}`,
      f?.method === "delivery"
        ? `We’ll deliver it ourselves on ${f.day}, to ${f.address.join(", ")}.`
        : f?.method === "pickup"
          ? `Pickup: ${f.location}, ${f.window}.`
          : null,
      ...(f?.method === "pickup"
        ? [
            f.address ? `Address: ${f.address}` : null,
            f.details ? `Where to find us: ${f.details}` : null,
            f.mapUrl ? `Map: ${f.mapUrl}` : null,
            f.missedNote ? `If you can’t make it: ${f.missedNote}` : null,
          ]
        : []),
      "We’ll contact you if anything changes.",
      "",
      ...itemLines(order),
      "",
      opts.producer ? `Producer: ${opts.producer}` : null,
      opts.disclosure,
      "",
      `Ingredients, allergens and label information: ${new URL("/products", opts.siteUrl).toString()}`,
      "Questions about your order? Just reply to this email.",
      "",
      "Bo’s",
      "Short on Ingredients. Long on Flavor.",
    ]
      .filter((line) => line !== null)
      .join("\n"),
    idempotencyKey: `confirmation-${order.sessionId}`,
  };
}

// ---------------------------------------------------------------------------
// Event handling
// ---------------------------------------------------------------------------

export type NotificationDeps = {
  stripe: StripeLike;
  send: (email: SiteEmail, source: string) => Promise<void>;
  /** Year-to-date sales including this order, or null if they can't be worked out. */
  sales: () => Promise<SalesStatus | null>;
  producer: string | null;
  disclosure: string | null;
  siteUrl: URL;
};

export type HandleResult = "ignored" | "awaiting-payment" | "notified" | "already-notified" | "payment-failed";

export async function handleStripeEvent(event: Stripe.Event, deps: NotificationDeps): Promise<HandleResult> {
  if (
    event.type !== "checkout.session.completed" &&
    event.type !== "checkout.session.async_payment_succeeded" &&
    event.type !== "checkout.session.async_payment_failed"
  ) {
    return "ignored";
  }
  const session = event.data.object;
  if (session.metadata?.source !== "bos-website") return "ignored";

  if (event.type === "checkout.session.async_payment_failed") {
    await deps.send(
      {
        subject: `${session.livemode ? "" : "[TEST] "}Payment failed for order ${orderReference(session.id)}: don’t fulfill`,
        text: `The payment for order ${orderReference(session.id)} didn’t go through, so the order is cancelled. Don’t deliver or hand it over. Stripe has told the customer.`,
        idempotencyKey: `failed-${session.id}`,
      },
      "order webhook",
    );
    return "payment-failed";
  }

  // Delayed payment methods: wait for async_payment_succeeded.
  if (event.type === "checkout.session.completed" && session.payment_status === "unpaid") return "awaiting-payment";

  const order = await loadPaidOrder(deps.stripe, session.id);
  if (order.alreadyNotified) return "already-notified";

  await deps.send(formatBusinessEmail(order, await deps.sales()), "order webhook");
  const confirmation = formatCustomerEmail(order, deps);
  if (confirmation) await deps.send(confirmation, "order webhook");

  // Remember that this order has been announced (Stripe may resend the event).
  // An order made free by a discount code has no PaymentIntent; for those the
  // emails' idempotency keys are the only guard against a resent event.
  if (order.paymentIntentId) {
    await deps.stripe.paymentIntents.update(order.paymentIntentId, { metadata: { bos_notified: "true" } });
  }
  return "notified";
}
