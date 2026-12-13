"use server";

import { redirect } from "next/navigation";
import { getEnv } from "@/config/env";
import { features } from "@/config/features";
import { priceBag, sanitizeBag } from "@/lib/commerce/catalog";
import { CheckoutError, createCheckoutSession } from "@/lib/commerce/checkout";
import { type Fulfillment, fulfillmentMethods } from "@/lib/commerce/fulfillment";
import { getStripe } from "@/lib/commerce/stripe";
import { clientKey } from "@/lib/client-key";
import { getCatalog } from "@/lib/content";
import { createRateLimiter } from "@/lib/forms/spam";

export type CheckoutState = { status: "idle" | "error"; message?: string };

const limiter = createRateLimiter({ limit: 10, windowMs: 10 * 60 * 1000 });
const UNAVAILABLE = "Online checkout isn’t available right now. Please try again later, or find us at the market.";

/**
 * Re-prices the bag on the server, checks it against Stripe and sends the
 * shopper to Stripe Checkout. Nothing from the browser is trusted except
 * which SKUs, how many, and the fulfillment choice.
 */
export async function startCheckout(_prev: CheckoutState, formData: FormData): Promise<CheckoutState> {
  const methods = fulfillmentMethods(features);
  if (!features.commerce || methods.length === 0) return { status: "error", message: UNAVAILABLE };

  const choice = formData.get("fulfillment");
  const fulfillment = (typeof choice === "string" ? choice : methods[0]) as Fulfillment;
  if (!methods.includes(fulfillment)) return { status: "error", message: "Please choose shipping or pickup." };

  let raw: unknown = [];
  try {
    raw = JSON.parse(String(formData.get("bag") ?? "[]"));
  } catch {
    // Treated as an empty bag below.
  }
  const { lines, unavailable } = priceBag(sanitizeBag(raw), getCatalog());
  if (unavailable.length > 0) {
    return { status: "error", message: "Some items in your bag aren’t available. Please remove them and try again." };
  }
  if (lines.length === 0) return { status: "error", message: "Your bag is empty." };

  if (!limiter.hit(await clientKey())) {
    return { status: "error", message: "Too many checkout attempts. Please wait a few minutes and try again." };
  }

  let url: string;
  try {
    const env = getEnv();
    url = await createCheckoutSession(getStripe(), lines, {
      siteUrl: env.siteUrl,
      fulfillment,
      automaticTax: env.STRIPE_AUTOMATIC_TAX === "true",
      promotionCodes: features.discountCodes,
    });
  } catch (error) {
    // Log the reason (no customer data is involved yet); show a safe message.
    console.error(`[checkout] could not start: ${error instanceof Error ? error.message : "unknown error"}`);
    return { status: "error", message: error instanceof CheckoutError ? error.publicMessage : UNAVAILABLE };
  }

  // Outside the try: redirect() works by throwing.
  redirect(url);
}
