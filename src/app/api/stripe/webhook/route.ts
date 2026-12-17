import type Stripe from "stripe";
import { getEnv } from "@/config/env";
import { features } from "@/config/features";
import { handleStripeEvent } from "@/lib/commerce/order-notifications";
import { producerLine } from "@/lib/commerce/orders";
import { salesStatus, websiteSalesCents } from "@/lib/commerce/revenue";
import { otherSalesThisYear } from "@/lib/commerce/sales-log";
import { getStripe } from "@/lib/commerce/stripe";
import { todayInTexas } from "@/lib/content";
import { sendSiteEmail } from "@/lib/forms/delivery";
import { COTTAGE_FOOD_DISCLOSURE } from "@/lib/regulatory";

/**
 * Stripe webhook: order notifications. In the Stripe Dashboard (Developers →
 * Webhooks) point an endpoint at https://<site>/api/stripe/webhook with the
 * events checkout.session.completed, checkout.session.async_payment_succeeded
 * and checkout.session.async_payment_failed, and put its signing secret in
 * STRIPE_WEBHOOK_SECRET.
 *
 * Every request's signature is verified, so nobody else can fake an order.
 * A non-2xx answer makes Stripe retry (for up to three days), which is what
 * we want if an email couldn't be sent; duplicates are prevented in
 * handleStripeEvent.
 */
export async function POST(request: Request) {
  if (!features.commerce) return new Response("Not found", { status: 404 });

  const env = getEnv();
  const secret = env.STRIPE_WEBHOOK_SECRET;
  if (!secret) {
    console.error("[stripe webhook] STRIPE_WEBHOOK_SECRET is not set");
    return new Response("Not configured", { status: 500 });
  }

  const stripe = getStripe();
  let event: Stripe.Event;
  try {
    // The raw body, exactly as sent: re-serialized JSON would fail the signature check.
    event = await stripe.webhooks.constructEventAsync(await request.text(), request.headers.get("stripe-signature") ?? "", secret);
  } catch {
    console.warn("[stripe webhook] rejected a request with a missing or invalid signature");
    return new Response("Invalid signature", { status: 400 });
  }

  try {
    const year = Number(todayInTexas().slice(0, 4));
    const result = await handleStripeEvent(event, {
      stripe,
      send: (email, source) => sendSiteEmail(env, email, source),
      sales: async () => {
        try {
          return salesStatus(year, (await websiteSalesCents(stripe, year)) + otherSalesThisYear(year));
        } catch {
          return null;
        }
      },
      producer: producerLine(env, features.regulatoryMode),
      disclosure: features.regulatoryMode === "cottage" ? COTTAGE_FOOD_DISCLOSURE : null,
      siteUrl: env.siteUrl,
    });
    console.info(`[stripe webhook] ${event.type} ${event.id}: ${result}`);
    return Response.json({ received: true });
  } catch (error) {
    // Never log order details; Stripe will retry.
    console.error(`[stripe webhook] ${event.type} ${event.id} failed: ${error instanceof Error ? error.message : "unknown error"}`);
    return new Response("Could not process the event", { status: 500 });
  }
}
